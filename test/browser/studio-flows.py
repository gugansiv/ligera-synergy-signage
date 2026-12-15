"""Run after npm run check. All API requests are intercepted locally."""
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[2] / "dist"
ORIGIN = "https://studio.test/"


def run(browser):
    page = browser.new_page(service_workers="block")
    page.set_default_timeout(6000)
    page.add_init_script("sessionStorage.setItem('studioSession','browser')")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    screens = [
        dict(id=str(i), name=name, location="Shop", playlist="1", rules=[],
             licensed=i == 0, licenceStatus=status)
        for i, (name, status) in enumerate([
            ("Front counter", "free"), ("Collection point", "pending"), ("Window", "issued")
        ])
    ]
    workspace = dict(
        business="Demo", studio="demo", role="owner", version="one",
        screens=screens, groups=[], assets=[],
        playlists=[dict(id="1", name="Daily", items=[]), dict(id="2", name="Lunch", items=[])],
        licence=dict(limit=1, additional=0, paused=2, freeAvailable=False),
    )
    ticket = dict(
        business="Demo", subject="Extra screen", id="demo", status="Open", awaitingPayment=True,
        screenId="1", messages=[dict(author="Support", message="Waiting", status="Open",
                                    time="2026-12-15T09:00:00Z", requestId="r")],
    )
    posts = []

    def route(r):
        if not r.request.url.startswith(ORIGIN):
            return r.abort()
        path = urlsplit(r.request.url).path
        if r.request.method == "POST":
            body = r.request.post_data_json
            posts.append(body)
            if path == "/api/profile":
                return r.fulfill(json={"token": "browser"})
            if path == "/api/support":
                if "paymentUrl" in body:
                    ticket["messages"].append(dict(**body, author="Support", time="2026-12-15T10:00:00Z"))
                return r.fulfill(json={"id": "demo"})
            if body.get("decision") == "issue":
                return r.fulfill(json={"key": "DEMO-KEY"})
            return r.fulfill(json={"pending": True, "ticket": "demo"})
        if path == "/api/workspace":
            return r.fulfill(json=workspace)
        if path == "/api/profile":
            return r.fulfill(json=dict(username="customer", version="one", business="Demo"))
        if path == "/api/support":
            return r.fulfill(json=ticket)
        if path == "/api/crm-dashboard":
            return r.fulfill(json={"studios": [dict(
                id="demo", name="Demo", history=[], status="active", accounts=1, assets=0,
                playlists=2, screens=3, crm={}, screenRequests=[screens[1]],
            )]})
        asset = (DIST / (path.lstrip("/") or "index.html")).resolve()
        if asset.is_relative_to(DIST) and asset.is_file():
            return r.fulfill(path=asset)
        return r.abort()

    page.route("**/*", route)

    def tab(name):
        page.locator(f'#tabs [data-tab="{name}"]').click()

    def click(label):
        page.get_by_text(label, exact=True).first.click()

    for w in [1300,360]:
        page.set_viewport_size(dict(width=w,height=800))
        page.goto('https://studio.test/')
        page.wait_for_selector('.metrics')
        if w==360:page.locator('#menu').click()
        if w==1300:
            page.locator('[data-action=myProfile]').click()
            assert not page.locator('[name=currentPassword]').is_visible()
            page.locator('#profile-password').click()
        else:page.locator('#tabs [data-action=customerPassword]').click()
        page.wait_for_selector("#editor [name=newPassword]")
        assert page.locator('#editor input[type=password]').count()==2
        page.locator('[name=newPassword]').fill('dummy-secret-new')
        page.locator('[name=confirmPassword]').fill('dummy-secret-bad')
        page.get_by_text('Save new password',exact=True).click()
        page.get_by_text('The new passwords do not match.',exact=True).first.wait_for()
        assert page.evaluate('document.querySelector("#modal").scrollWidth<=document.querySelector("#modal").clientWidth+1')
        page.locator('[name=confirmPassword]').fill('dummy-secret-new')
        page.get_by_text('Save new password',exact=True).click()
        page.wait_for_selector('#modal',state='hidden')
        assert posts[-1]['action']=='changeOwnPassword' and 'currentPassword' not in posts[-1]
        print(w,'passed')
    assert len(posts)==2

    page.set_viewport_size(dict(width=1300, height=860))
    page.goto(ORIGIN)
    tab('Screens')
    click('Add screen')
    page.locator('#editor [name=name]').fill('Extra')
    click('Send request')
    page.wait_for_selector('#modal', state='hidden')
    assert posts[-1]['action']=='screen'
    assert page.locator('[data-action=licence]').count()==0
    click('Enter licence key')
    page.locator('[name=key]').fill('DEMO')
    click('Activate screen')
    page.wait_for_selector('#modal', state='hidden')
    assert posts[-1]['action']=='activateScreen'
    click('Payment ticket')
    page.get_by_text('Waiting',exact=True).wait_for()
    assert page.get_by_text('Send payment link',exact=True).count()==0
    workspace['global']=True
    page.reload()
    tab('Dashboard')
    page.get_by_text('Screen requests · 1').wait_for()
    tab('Screens')
    click('Payment ticket')
    click('Send payment link')
    page.locator('[name=paymentUrl]').fill('https://payments.example.org/test')
    click('Send in ticket')
    page.locator('a[data-payment]').wait_for()
    tab('Screens')
    click('Review request')
    page.locator('[name=decision]').select_option('issue')
    page.locator('[name=verified]').check()
    click('Confirm decision')
    page.locator('#one-time-key').wait_for()
    assert posts[-1]['paymentVerified']==True
    print('PASS', [p['action'] for p in posts])

    workspace['global'] = False
    import copy
    page.add_init_script("sessionStorage.setItem('studioSession','browser');sessionStorage.setItem('studioPage','Screens')")
    for mode in ['unrelated','conflicting']:
        data=copy.deepcopy(workspace)
        data['version']='v1'
        data['licence']['paused']=0
        data['screens']=[dict(screens[0],name='Display',id='display',playlist=None)]
        data['playlists'][0].update(id='dd',name='dd')
        writes=[]
        def save(r):
            if r.request.method=='GET':return r.fulfill(json=data)
            cmd=r.request.post_data_json
            writes.append(cmd)
            if len(writes)==1:
                data['version']='v2'
                if mode=='conflicting':data['screens'][0]['playlist']='2'
                return r.fulfill(status=409,json={'error':'Workspace changed. Refresh and retry.'})
            data['screens'][0]['playlist']=cmd['playlist']
            return r.fulfill(json={'saved':True})
        page.route('**/api/workspace*',save)
        page.set_viewport_size(dict(width=1280,height=800))
        page.goto('https://studio.test/')
        page.locator('[data-action=program]').first.click()
        page.select_option('#editor [name=base]','dd')
        if mode=='conflicting':
            page.click('#appendRule')
            page.fill('#rules input[name=start]','09:15')
        page.get_by_text('Publish schedule',exact=True).click()
        if mode=='conflicting':
            page.locator('#dialogbody [role=status]').get_by_text('Your draft is still open',exact=False).or_(page.locator('#dialogbody [role=status]').filter(has_text='draft is still open')).first.wait_for()
            assert len(writes)==1 and page.input_value('#rules input[name=start]')=='09:15' and page.input_value('#editor [name=base]')=='dd'
        else:
            page.wait_for_selector('#editor',state='hidden')
            assert len(writes)==2 and writes[1]['version']=='v2' and writes[1]['playlist']=='dd' and writes[1]['id']=='display'
        print(mode,'passed')
        page.unroute('**/api/workspace*',save)

    assert not errors, errors
    page.close()


if __name__ == "__main__":
    with sync_playwright() as runtime:
                    chrome = runtime.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
                    run(chrome)
                    chrome.close()
