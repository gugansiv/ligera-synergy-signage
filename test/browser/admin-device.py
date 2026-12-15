"""Smoke test the built mobile admin UI using mock responses only."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST = Path(__file__).resolve().parents[2] / "dist"
ORIGIN = "https://studio.test"


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.set_default_timeout(5000)
        actions = []

        def route(request):
            url = request.request.url
            if not url.startswith(ORIGIN + "/"):
                return request.abort()
            path = url[len(ORIGIN) + 1:]
            if path == "api/admin-device":
                data = request.request.post_data_json
                action = data["action"]
                actions.append(action)
                if action == "status":
                    return request.fulfill(json={"configured": False, "trusted": trusted})
                if action == "setup":
                    assert data["password"] == "fixture"
                    return request.fulfill(json={
                        "uri": "otpauth://totp/Test?secret=" + "A" * 32 + "&digits=6",
                        "ticket": "mock",
                    })
                assert action == ("verify" if trusted else "confirm")
                assert "password" not in data and data["code"] == "123456"
                return request.fulfill(json={"token": "browser"})
            if not path:
                return request.fulfill(body="Success", content_type="text/html")
            if path == "admin":
                return request.fulfill(path=DIST / "admin.html")
            if path.startswith("assets/") and (DIST / path).resolve().is_relative_to(DIST):
                return request.fulfill(path=DIST / path)
            return request.abort()

        page.route("**/*", route)
        for trusted in (False, True):
            page.goto(ORIGIN + "/admin")
            if not trusted:
                page.check("#remember")
                page.fill("#password", "fixture")
                page.click("#submit")
                page.wait_for_selector("#qr")
                assert page.locator("#qr").evaluate("e => e.width") > 0
            page.fill("#code", "123456")
            assert not page.locator("#password").is_visible()
            assert page.evaluate("document.body.scrollWidth <= innerWidth")
            page.click("#submit")
            page.wait_for_url(ORIGIN + "/")
        assert actions == ["status", "setup", "confirm", "status", "verify"]
        browser.close()


if __name__ == "__main__":
    run()
    print("Mobile enrollment and trusted browser sign-in passed.")
