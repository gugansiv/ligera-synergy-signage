import { confirmsBusinessName } from '../lib/business-name.js';
export function businessCRM({ api, esc, btn, label, form, dialog, modal, notice }) {
  let directory,
    filter = 'active',
    query = '';
  async function show(panel, studio) {
    panel.innerHTML =
      '<div class="sectionhead"><h2>Business directory</h2>' +
      btn('newBusiness', 'Create business') +
      '</div><div class="box" id="crm">Loading businesses…</div>';
    const host = panel.querySelector('#crm');
    const data = await api('studios');
    if (!host.isConnected) return;
    directory = data;
    host.innerHTML =
      '<div class="crm-tools">' +
      label(
        'Find a business',
        '<input type="search" id="crm-query" placeholder="Business, owner or contact" value="' +
          esc(query) +
          '">'
      ) +
      label(
        'Business status',
        '<select id="crm-status">' +
          ['active', 'suspended', 'deleted', 'all']
            .map(
              (x) =>
                '<option value="' +
                x +
                '" ' +
                (filter === x ? 'selected' : '') +
                '>' +
                x[0].toUpperCase() +
                x.slice(1) +
                ' (' +
                (x === 'all'
                  ? data.studios.length
                  : data.studios.filter((s) => s.status === x).length) +
                ')</option>'
            )
            .join('') +
          '</select>'
      ) +
      '</div><div id="crm-results"></div>';
    function rows() {
      const items = data.studios.filter(
        (s) =>
          (filter === 'all' || s.status === filter) &&
          [s.name, s.owner, ...Object.values(s.crm)].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(query.trim().toLowerCase())
          )
      );
      host.querySelector('#crm-results').innerHTML =
        items
          .map(
            (s) =>
              '<article class="account-row"><div><b>' +
              esc(s.name) +
              '</b><p>' +
              esc(s.owner || 'Platform administrator') +
              ' · ' +
              s.accounts +
              ' business account' +
              (s.accounts === 1 ? '' : 's') +
              ' · ' +
              esc(s.status) +
              '</p>' +
              (s.crm.contact ? '<p>' + esc(s.crm.contact) + '</p>' : '') +
              '</div><div>' +
              btn('crmRecord', 'Manage business', s.id) +
              ' ' +
              btn('crmPasswords', 'Change passwords', s.id) +
              ' ' +
              btn('openStudio', 'Open studio', s.id) +
              '</div></article>'
          )
          .join('') || '<p>No matching businesses.</p>';
    }
    host.querySelector('#crm-query').oninput = (e) => {
      query = e.target.value;
      rows();
    };
    host.querySelector('#crm-status').onchange = (e) => {
      filter = e.target.value;
      rows();
    };
    rows();
  }
  async function overview(panel, studio, page, dashboard) {
    panel.innerHTML = '<div class="crm-shell" aria-live="polite">Loading platform records…</div>';
    const host = panel.firstElementChild;
    let data;
    try {
      data = await (page === 'Dashboard' ? dashboard || api('crm-dashboard') : api('studios'));
    } catch (error) {
      if (!host.isConnected) return;
      host.innerHTML = '<p>Could not load platform records.</p>' + btn('refresh', 'Try again');
      throw error;
    }
    if (!host.isConnected) return;
    directory = data;
    const all = data.studios,
      active = all.filter((s) => s.status === 'active');
    const activity = all
      .flatMap((s) => s.history.map((e) => ({ ...e, id: s.id, name: s.name })))
      .sort((a, b) => b.time.localeCompare(a.time));
    const title = {
      Dashboard: 'Platform overview',
      Contacts: 'Business contacts',
      Activity: 'CRM activity',
    }[page];
    const date = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'long',
      timeZone: 'Europe/London',
    }).format(new Date());
    const heading =
      '<div class="crm-banner"><div><p>' +
      esc(date) +
      '</p><h1>' +
      title +
      '</h1></div>' +
      (page === 'Dashboard' ? btn('adminPassword', 'Change password') : '') +
      btn('newBusiness', 'Create business') +
      '</div>';
    const recordButton = (s) => btn('crmRecord', 'Manage', s.id);
    const status = (s) => '<span class="crm-badge ' + s.status + '">' + esc(s.status) + '</span>';
    const card = (title, content, tab = '') =>
      '<section class="crm-panel"><div class="crm-panel-head"><h3>' +
      title +
      '</h3>' +
      (tab ? '<button data-tab="' + tab + '">View all →</button>' : '') +
      '</div>' +
      content +
      '</section>';
    const stamp = (t) =>
      new Date(t).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/London',
      });
    const actions = {
      create: 'Business registered',
      contact: 'Contact details updated',
      delete: 'Business deleted',
      suspend: 'Business suspended',
      restore: 'Business restored',
    };
    const eventRows = (items) =>
      items
        .map(
          (e) =>
            '<div class="crm-line"><div><b>' +
            esc(e.name) +
            '</b><p>' +
            esc(actions[e.action] || e.action) +
            ' · ' +
            esc(stamp(e.time)) +
            '</p></div>' +
            recordButton(e) +
            '</div>'
        )
        .join('') || '<p>Contact edits and business status changes will appear here.</p>';
    if (page === 'Dashboard') {
      const sum = (key) => active.reduce((v, s) => v + s[key], 0);
      const metrics = [
        ['Businesses', all.length, 'Across the platform'],
        ['Team and owner accounts', sum('accounts'), 'In active businesses'],
        ['Screens', sum('screens'), 'In active businesses'],
        ['Media assets', sum('assets'), sum('playlists') + ' playlists in active businesses'],
      ];
      const tiles =
        '<div class="crm-kpis">' +
        metrics
          .map(
            ([name, value, detail]) =>
              '<article><span>' +
              name +
              '</span><strong>' +
              value +
              '</strong><small>' +
              detail +
              '</small></article>'
          )
          .join('') +
        '</div>';
      const portfolio = all
        .slice()
        .sort((a, b) => b.screens - a.screens || a.name.localeCompare(b.name))
        .slice(0, 8)
        .map(
          (s) =>
            '<div class="crm-line"><div><b>' +
            esc(s.name) +
            '</b><p>' +
            s.screens +
            ' screens · ' +
            s.accounts +
            ' accounts</p></div>' +
            status(s) +
            recordButton(s) +
            '</div>'
        )
        .join('');
      const breakdown = ['active', 'suspended', 'deleted']
        .map((k) => {
          const n = all.filter((s) => s.status === k).length;
          return (
            '<div class="crm-bar"><span>' +
            k +
            '</span><b>' +
            n +
            '</b><progress aria-label="' +
            k +
            ' businesses" value="' +
            n +
            '" max="' +
            Math.max(1, all.length) +
            '"></progress></div>'
          );
        })
        .join('');
      const due = all
        .filter((s) => s.status !== 'deleted' && s.crm.followUp)
        .sort((a, b) => a.crm.followUp.localeCompare(b.crm.followUp));
      const appointments =
        due
          .map(
            (s) =>
              '<div class="crm-line"><div><b>' +
              esc(s.name) +
              '</b><p>' +
              esc(s.crm.followUp) +
              ' · ' +
              esc(s.crm.contact || s.owner || 'Platform administrator') +
              '</p></div>' +
              recordButton(s) +
              '</div>'
          )
          .join('') || '<p>Set a next follow-up date in a business record to see it here.</p>';
      const waiting = active.flatMap((s) =>
        (s.screenRequests || []).map(
          (r) =>
            '<div class="crm-line request-line"><div><b>' +
            esc(s.name) +
            ' · ' +
            esc(r.name) +
            '</b><p>' +
            esc(r.location) +
            ' · ' +
            (r.licenceStatus === 'issued'
              ? 'Key issued'
              : r.licenceStatus === 'expired'
                ? 'Key expired'
                : 'Awaiting payment and approval') +
            '</p></div>' +
            btn('openStudio', 'Review screens', s.id) +
            '</div>'
        )
      );
      host.innerHTML =
        heading +
        (waiting.length ? card('Screen requests · ' + waiting.length, waiting.join('')) : '') +
        tiles +
        '<div class="crm-columns">' +
        card('Business portfolio', portfolio, 'Businesses') +
        card('Business status', breakdown) +
        '</div>' +
        '<div class="crm-columns">' +
        card('Recent activity', eventRows(activity.slice(0, 5)), 'Activity') +
        card('Upcoming follow-ups', appointments) +
        '</div>';
      return;
    }
    host.innerHTML =
      heading +
      '<section class="crm-panel"><input type="search" aria-label="Search records" placeholder="' +
      (page === 'Contacts' ? 'Search names, email or phone' : 'Search business or activity') +
      '"><div class="crm-search-results"></div></section>';
    const results = host.querySelector('.crm-search-results');
    function render(q) {
      const contains = (values) =>
        values.some((v) =>
          String(v || '')
            .toLowerCase()
            .includes(q)
        );
      if (page === 'Activity') {
        const matches = activity.filter((e) => contains([e.name, actions[e.action]]));
        results.innerHTML =
          matches.length || !q ? eventRows(matches) : '<p>No matching activity.</p>';
        return;
      }
      results.innerHTML =
        all
          .filter((s) => contains([s.name, s.owner, s.crm.contact, s.crm.email, s.crm.phone]))
          .map(
            (s) =>
              '<div class="crm-line"><div><b>' +
              esc(s.crm.contact || s.name) +
              '</b><p>' +
              esc(
                [s.crm.contact ? s.name : '', s.crm.email, s.crm.phone]
                  .filter(Boolean)
                  .join(' · ') || 'Contact details pending'
              ) +
              '</p></div>' +
              recordButton(s) +
              '</div>'
          )
          .join('') || '<p>No matching contacts.</p>';
    }
    host.querySelector('input').oninput = (e) => render(e.target.value.trim().toLowerCase());
    render('');
  }
  async function passwords(id) {
    const business = directory.studios.find((s) => s.id === id);
    if (!business) return;
    const { users, version } = await api('accounts', undefined, id);
    const title = 'Change password · ' + business.name;
    if (!users.length) {
      dialog(title, '<p>This business has no owner or employee logins.</p>');
      return;
    }
    const choices = users
      .map(
        (u) =>
          '<option value="' +
          esc(u.id) +
          '">' +
          esc(u.username) +
          ' · ' +
          (u.founder ? 'Business owner' : 'Employee') +
          (u.enabled ? '' : ' · Disabled') +
          '</option>'
      )
      .join('');
    const field = (name) =>
      '<input name="' +
      name +
      '" type="password" autocomplete="new-password" minlength="12" maxlength="256" required>';
    const fields =
      label(
        'Account',
        '<select name="account" required><option value="">Choose an account</option>' +
          choices +
          '</select>'
      ) +
      label('New password (12–256 characters)', field('password')) +
      label('Confirm new password', field('confirmation')) +
      '<p>The selected user will need to sign in again.</p>';
    form(title, fields, 'Change password', async (fd) => {
      const account = users.find((u) => u.id === fd.get('account'));
      if (!account) throw Error('Choose an account.');
      const password = fd.get('password');
      if (password !== fd.get('confirmation')) throw Error('The two passwords must match.');
      try {
        await api('accounts', { action: 'password', id: account.id, version, password }, id);
      } catch (e) {
        if (e.status !== 409) throw e;
        await passwords(id);
        notice('Accounts changed. Select the account again.');
        return;
      }
      modal.close();
      notice('Password changed for ' + account.username + '.');
    });
  }
  function record(id, panel, studio, redraw) {
    const s = directory.studios.find((x) => x.id === id),
      version = directory.version;
    const input = (key, type, max) =>
      '<input name="' +
      key +
      '" type="' +
      type +
      '" maxlength="' +
      max +
      '" value="' +
      esc(s.crm[key]) +
      '">';
    const fields =
      label('Contact name', input('contact', 'text', 120)) +
      label('Email', input('email', 'email', 254)) +
      label('Phone', input('phone', 'tel', 50)) +
      label('Next follow-up', input('followUp', 'date', 10)) +
      label(
        'Private admin notes',
        '<textarea name="notes" rows="4" maxlength="3000">' + esc(s.crm.notes) + '</textarea>'
      );
    const controls = s.purging
      ? ['purge']
      : s.status === 'deleted'
        ? ['restore', 'purge']
        : s.status === 'active'
          ? ['suspend', 'delete']
          : ['restore', 'delete'];
    const events = s.history
      .map(
        (e) =>
          '<li>' +
          esc(
            {
              create: 'Business registered',
              contact: 'Updated contact record',
              suspend: 'Suspended business',
              delete: 'Deleted business',
              restore: 'Restored access',
            }[e.action] || e.action
          ) +
          ' · ' +
          esc(new Date(e.time).toLocaleString()) +
          '</li>'
      )
      .join('');
    async function save(cmd) {
      try {
        await api('studios', { ...cmd, id, version });
      } catch (e) {
        if (e.status !== 409) throw e;
        modal.close();
        redraw();
        notice('Directory refreshed. Review the business and confirm the action again.');
        return;
      }
      modal.close();
      if (cmd.action === 'purge' && (sessionStorage.getItem('selectedStudio') || 'cafe') === id) {
        sessionStorage.removeItem('selectedStudio');
        location.reload();
        return;
      }
      redraw();
      notice(cmd.action === 'purge' ? 'Business permanently deleted.' : 'Business record updated.');
    }
    const names = {
      purge: s.purging ? 'Resume permanent deletion' : 'Delete permanently',
      suspend: 'Suspend business',
      delete: 'Delete business',
      restore: 'Restore business',
    };
    form(s.name, fields, 'Save contact details', (fd) =>
      save({ action: 'contact', ...Object.fromEntries(fd) })
    );
    const extra = document.createElement('div');
    extra.innerHTML =
      '<hr><div class="crm-controls">' +
      '<button type="button" data-crm="passwords">Change passwords</button>' +
      controls
        .map((a) => '<button class="quiet" data-crm="' + a + '">' + names[a] + '</button>')
        .join('') +
      '</div>' +
      (events ? '<details><summary>CRM activity</summary><ul>' + events + '</ul></details>' : '');
    modal.querySelector('#dialogbody').append(extra);
    extra.onclick = async (e) => {
      const action = e.target.closest('button')?.dataset.crm;
      if (!action) return;
      if (action === 'passwords') {
        try {
          await passwords(id);
        } catch (e) {
          notice(e.message);
        }
        return;
      }
      const text =
        action === 'purge'
          ? 'This permanently removes the business, owner and employee logins, uploaded media, screens, playlists and reports. It cannot be restored. Copies already downloaded to offline displays may continue playing.'
          : action === 'restore'
            ? 'Business users can sign in again and paired screens can reconnect.'
            : 'Business sign-in and online player requests will be blocked. Previously downloaded offline loops can continue playing.';
      const confirm = ['delete', 'purge'].includes(action)
        ? label(
            'Type <strong>' + esc(s.name) + '</strong> to confirm',
            '<input name="confirmation" required autocomplete="off" autocapitalize="none" spellcheck="false">'
          )
        : '';
      form(
        names[action] + ' · ' + s.name,
        '<p>' +
          text +
          (action === 'delete' ? ' The business moves to Deleted and can be restored.' : '') +
          '</p>' +
          confirm,
        names[action],
        (fd) => save({ action, ...Object.fromEntries(fd) })
      );
      if (confirm) {
        const editor = modal.querySelector('#editor'),
          input = editor.elements.confirmation;
        const submit = editor.querySelector('button');
        const validate = () => {
          submit.disabled = !confirmsBusinessName(input.value, s.name);
        };
        input.addEventListener('input', validate);
        validate();
        input.focus();
      }
    };
  }
  return { show, record, overview, passwords };
}
