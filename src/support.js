export function supportPage({
  panel,
  state,
  api,
  esc,
  form,
  label,
  modal,
  notice,
  openTicket,
  goToScreens,
}) {
  const root = document.createElement('section');
  root.className = 'support-center';
  panel.replaceChildren(root);
  const statuses = ['Open', 'In progress', 'Resolved'];
  const stamp = (time) =>
    new Date(time).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const action = (name, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.onclick = () => Promise.resolve(fn()).catch((e) => notice(e.message));
    return b;
  };
  const messageBox = (required) =>
    '<textarea name="message" rows="5" maxlength="4000" ' +
    (required ? 'required' : '') +
    '></textarea>';
  let serial = 0,
    timer,
    refreshView,
    delay;
  function schedule() {
    clearTimeout(timer);
    if (refreshView && !document.hidden) timer = setTimeout(tick, delay);
  }
  async function tick() {
    const run = serial;
    try {
      await refreshView?.();
    } catch {
      if (run === serial) {
        const hint = root.querySelector('[data-live]');
        if (hint) hint.textContent = 'Connection interrupted · retrying';
      }
    } finally {
      if (run === serial) schedule();
    }
  }
  function watch(fn, ms) {
    refreshView = fn;
    delay = ms;
    schedule();
  }
  function reset() {
    clearTimeout(timer);
    refreshView = null;
    return ++serial;
  }
  function visibility() {
    clearTimeout(timer);
    if (!document.hidden && refreshView) timer = setTimeout(tick, 0);
  }
  document.addEventListener('visibilitychange', visibility);
  const liveHint = '<small data-live>Auto-refresh on</small>';
  async function queue() {
    const run = reset();
    root.innerHTML =
      '<div class="sectionhead"><h2>Support tickets</h2>' +
      liveHint +
      '<div class="head-tools"></div></div><div class="box" data-list aria-live="polite">Loading tickets…</div>';
    const tools = root.querySelector('.head-tools'),
      rows = root.querySelector('[data-list]');
    tools.append(action('Refresh', queue));
    if (!state.global)
      tools.append(
        action('Raise a ticket', () => {
          const id = crypto.randomUUID();
          form(
            'Raise a support ticket',
            label('Subject', '<input name="subject" maxlength="120" required>') +
              label('How can we help?', messageBox(true)),
            'Submit ticket',
            async (fd) => {
              await api('support', {
                action: 'create',
                id,
                requestId: id,
                ...Object.fromEntries(fd),
              });
              modal.close();
              notice('Ticket submitted.');
              if (root.isConnected) await thread(id, state.studio);
            }
          );
        })
      );
    const pages = [];
    let busy = false;
    async function sync(more = false) {
      if (busy) return;
      busy = true;
      try {
        const next = [];
        let cursor = null,
          changed = false;
        const count = Math.max(1, pages.length + (more ? 1 : 0));
        for (let i = 0; i < count; i++) {
          const params = new URLSearchParams();
          if (cursor) params.set('cursor', cursor);
          const old = pages[i];
          if (old?.start === cursor) params.set('version', old.version);
          const result = await api('support?' + params);
          if (!root.isConnected || run !== serial) return;
          next.push(result.unchanged ? old : { ...result, start: cursor });
          changed ||= !result.unchanged;
          cursor = result.cursor;
          if (!cursor) break;
        }
        root.querySelector('[data-live]').textContent = 'Auto-refresh on';
        if (!changed && next.length === pages.length) return;
        pages.splice(0, pages.length, ...next);
        const tickets = [
          ...new Map(pages.flatMap((p) => p.tickets).map((t) => [t.id, t])).values(),
        ].sort((a, b) => b.updated.localeCompare(a.updated));
        rows.replaceChildren();
        for (const t of tickets) {
          const row = document.createElement('article');
          row.className = 'account-row';
          row.innerHTML =
            '<div><b>' +
            esc(t.subject) +
            '</b><p>' +
            esc(t.status) +
            ' · ' +
            (state.global ? esc(t.business) + ' · ' : '') +
            esc(stamp(t.updated)) +
            '</p></div>';
          row.append(action('View ticket', () => thread(t.id, t.studio)));
          rows.append(row);
        }
        if (!tickets.length)
          rows.textContent = state.global
            ? 'No support tickets yet.'
            : 'No tickets yet. Raise a ticket to contact support.';
        if (cursor) {
          const more = action('Load more', async () => {
            more.disabled = true;
            try {
              await sync(true);
            } finally {
              more.disabled = false;
            }
          });
          rows.append(more);
        }
      } finally {
        busy = false;
      }
    }
    watch(sync, 15000);
    await sync();
  }
  async function thread(id, studio) {
    const run = reset();
    const base = studio === 'public' ? 'support?inbox=public&' : 'support?';
    const scope = studio === 'public' ? '' : studio;
    const t = await api(base + 'id=' + encodeURIComponent(id), undefined, scope);
    if (!root.isConnected || run !== serial) return;
    root.innerHTML =
      '<div class="sectionhead"><h2>' +
      esc(t.subject) +
      '</h2></div><p>' +
      esc(t.business) +
      ' · ' +
      esc(t.status) +
      '</p>' +
      liveHint +
      '<div class="box" data-history role="log" aria-label="Ticket conversation" aria-live="polite"></div>';
    root.querySelector('.sectionhead').append(action('All tickets', queue));
    const history = root.querySelector('[data-history]');
    let last,
      busy = false;
    function append(messages) {
      for (const m of messages) {
        const entry = document.createElement('article');
        entry.className = 'support-entry';
        entry.innerHTML =
          '<strong>' +
          esc(m.author) +
          '</strong> · ' +
          esc(stamp(m.time)) +
          ' · ' +
          esc(m.status) +
          (m.message ? '<p>' + esc(m.message) + '</p>' : '');
        if (m.paymentUrl && t.awaitingPayment) {
          history.querySelectorAll('[data-payment]').forEach((link) => link.remove());
          const url = new URL(m.paymentUrl);
          if (url.protocol === 'https:') {
            const link = document.createElement('a');
            link.dataset.payment = 'true';
            link.href = url.href;
            link.rel = 'noopener noreferrer';
            link.target = '_blank';
            link.textContent = 'Pay for this screen on ' + url.hostname + ' ↗';
            entry.append(link);
          }
        }
        history.append(entry);
        last = m.requestId;
      }
    }
    if (t.contact) {
      const details = document.createElement('p');
      details.textContent =
        'Public enquiry · ' + [t.contact.name, t.contact.email, t.contact.phone].join(' · ');
      history.before(details);
    }
    append(t.messages);
    watch(async () => {
      if (busy) return;
      busy = true;
      try {
        const update = await api(
          base + 'id=' + encodeURIComponent(id) + '&after=' + encodeURIComponent(last),
          undefined,
          scope
        );
        if (!root.isConnected || run !== serial) return;
        if (t.screenId && t.awaitingPayment !== update.awaitingPayment) return thread(id, studio);
        if (update.id) history.replaceChildren();
        append(update.messages);
        t.status = update.status;
        root.querySelector('.sectionhead + p').textContent = t.business + ' · ' + t.status;
        root.querySelector('[data-live]').textContent = 'Auto-refresh on';
      } finally {
        busy = false;
      }
    }, 4000);
    if (t.screenId)
      root.append(
        action(state.global ? 'Review screens' : 'Manage screens', () => goToScreens(studio))
      );
    if (state.global && t.awaitingPayment)
      root.append(
        action('Send payment link', () => {
          const requestId = crypto.randomUUID();
          form(
            'Send payment link',
            '<p>' +
              esc(t.business) +
              ' · ' +
              esc(t.subject) +
              '</p>' +
              label(
                'External payment link',
                '<input name="paymentUrl" type="url" required placeholder="https://" maxlength="2048">'
              ) +
              '<p>Check the recipient, amount and destination. This will not activate the screen.</p>',
            'Send in ticket',
            async (fd) => {
              await api(
                base,
                {
                  action: 'update',
                  status: 'In progress',
                  requestId,
                  id,
                  paymentUrl: fd.get('paymentUrl'),
                  message:
                    'Screen licence · £2/month. After paying, reply with your payment reference. Please do not send card details. Your screen will stay paused until we verify payment and authorise it.',
                },
                scope
              );
              modal.close();
              if (root.isConnected) await thread(id, studio);
            }
          );
        })
      );
    const reply = state.global ? 'Update ticket' : 'Reply';
    root.append(
      action(reply, () => {
        const requestId = crypto.randomUUID();
        const status = state.global
          ? label(
              'Ticket status',
              '<select name="status">' +
                statuses
                  .map(
                    (s) => '<option' + (s === t.status ? ' selected' : '') + '>' + s + '</option>'
                  )
                  .join('') +
                '</select>'
            )
          : '';
        form(
          reply,
          status +
            label(
              t.contact
                ? 'Internal note (contact the requester by email or phone)'
                : state.global
                  ? 'Reply (optional when changing status)'
                  : 'Message',
              messageBox(!state.global)
            ),
          state.global ? 'Save update' : 'Send reply',
          async (fd) => {
            await api(
              base,
              {
                id,
                requestId,
                action: state.global ? 'update' : 'reply',
                ...Object.fromEntries(fd),
              },
              scope
            );
            modal.close();
            notice('Ticket updated.');
            if (root.isConnected) await thread(id, studio);
          }
        );
      })
    );
  }
  (openTicket ? thread(openTicket.id, openTicket.studio) : queue()).catch((e) => {
    if (openTicket) {
      notice(e.message);
      return queue();
    }
    if (root.isConnected) {
      const rows = root.querySelector('[data-list]');
      if (rows) rows.textContent = e.message;
    }
  });
  return () => {
    reset();
    document.removeEventListener('visibilitychange', visibility);
  };
}
