export function hostingPage({ panel, api, esc }) {
  const root = document.createElement('section');
  root.className = 'hosting-page';
  panel.replaceChildren(root);
  const format = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 4 });
  const stamp = (value) => new Date(value).toLocaleString('en-GB');
  const link = (url, title) =>
    '<a href="' + url + '" target="_blank" rel="noopener">' + title + ' ↗</a>';
  async function load() {
    root.innerHTML = '<h2>Hosting & usage</h2><p role="status">Checking hosting services…</p>';
    try {
      const { billing, checked, privateStore, mediaStore, network } = await api('hosting');
      if (!root.isConnected) return;
      const amounts = billing.allowances
        .map(
          (a) =>
            '<article><strong>' +
            esc(a.name) +
            '</strong><span>' +
            format.format(a.used) +
            ' / ' +
            format.format(a.limit) +
            ' ' +
            esc(a.unit) +
            '</span><progress aria-label="' +
            esc(a.name) +
            ' used" max="100" value="' +
            Number(a.percentUsed) +
            '"></progress></article>'
        )
        .join('');
      const store = (name, s) =>
        '<article><strong>' +
        name +
        '</strong><span>' +
        esc(s.status) +
        '</span>' +
        (s.count === undefined
          ? ''
          : '<p>' +
            format.format(s.count) +
            ' objects · ' +
            format.format(s.bytes / 1e6) +
            ' MB</p>') +
        '</article>';
      root.innerHTML =
        '<div class="sectionhead"><h2>Hosting & usage</h2><button data-refresh>Refresh health</button></div>' +
        '<section class="box"><h3>Team usage · ' +
        esc(billing.plan) +
        '</h3><p>' +
        (billing.period?.to
          ? 'Rolling 30-day snapshot ending ' +
            esc(stamp(billing.period.to)) +
            '. Includes all projects on this team.'
          : 'No usage snapshot configured.') +
        '</p><div class="hosting-grid">' +
        amounts +
        '</div>' +
        link('https://vercel.com/primedata/~/usage', 'Current team usage and billing') +
        '</section>' +
        '<section class="box"><h3>Connected storage</h3><div class="hosting-grid">' +
        store('Private studio data', privateStore) +
        store('Public media', mediaStore) +
        '</div><p>Hobby includes 1 GB-month of Blob storage. Inventory measures current object sizes. Billing uses average storage across the month.</p>' +
        link(
          'https://vercel.com/docs/vercel-blob/usage-and-pricing',
          'Blob transfer and operation allowances'
        ) +
        '</section>' +
        '<section class="box"><h3>Availability</h3><p>Signage API responded. Health sample: ' +
        esc(stamp(checked)) +
        ' · cached for up to five minutes.</p><strong>Vercel network · ' +
        esc(network.status) +
        '</strong>' +
        (network.incidents?.length
          ? network.incidents
              .map(
                (i) =>
                  '<p>' + esc(i.name) + ' · ' + esc(i.status) + ' · ' + esc(stamp(i.time)) + '</p>'
              )
              .join('')
          : network.incidents
            ? '<p>No active incidents or announced maintenance in the provider feed.</p>'
            : '') +
        (network.components
          ? '<details><summary>Provider services</summary>' +
            network.components
              .map((c) => '<p>' + esc(c.name) + ' · ' + esc(c.status.replaceAll('_', ' ')) + '</p>')
              .join('') +
            '</details>'
          : '') +
        link('https://www.vercel-status.com/history', 'Provider downtime history') +
        link(
          'https://vercel.com/primedata/ligera-signage-studio/observability',
          'Project errors and traffic'
        ) +
        '<p>Project-specific historical uptime is currently unmeasured.</p></section>';
    } catch (e) {
      root.innerHTML =
        '<h2>Hosting & usage</h2><p role="status">' +
        esc(e.message) +
        '</p><button data-refresh>Retry</button>';
    }
  }
  root.onclick = (e) => {
    if (e.target.closest('[data-refresh]')) load();
  };
  load();
}
