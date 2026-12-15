import { requestJSON } from './network.js';


const $ = (id) => document.getElementById(id);
const form = document.querySelector('form');
const password = $('password'),
  code = $('code'),
  submit = $('submit'),
  remember = $('remember');
const error = $('error');
let mode = 'password',
  ticket = '',
  trusted = false,
  configured = false,
  busy = false;
const changed = sessionStorage.getItem('adminPasswordChanged') === '1';
sessionStorage.removeItem('adminPasswordChanged');

function reveal(visible) {
  password.type = visible ? 'text' : 'password';
  $('show').textContent = visible ? 'Hide' : 'Show';
}
$('show').onclick = () => reveal(password.type === 'password');
function render(next) {
  mode = next;
  const normal = mode === 'password';
  if (mode !== 'confirm') {
    ticket = '';
    $('qr').width = 0;
  }
  reveal(false);
  if (!normal) password.value = '';
  $('credentials').hidden = password.disabled = !normal;
  password.required = normal;
  $('mfa').hidden = code.disabled = normal && !configured;
  code.required = !code.disabled;
  code.value = '';
  $('trust').hidden = !normal || trusted;
  remember.checked = false;
  $('pairing').hidden = mode !== 'confirm';
  $('switch').hidden = normal && !trusted;
  $('switch').textContent = normal ? 'Use authenticator code' : 'Use password';
  $('forget').hidden = !trusted;
  $('hint').textContent = normal
    ? configured
      ? 'Enter your password and authenticator code.'
      : 'Enter your password to sign in or set up quicker access.'
    : mode === 'confirm'
      ? 'Link your authenticator to this browser.'
      : 'This browser is trusted. Enter your current code to sign in.';
  error.textContent = '';
  label();
}
function label() {
  submit.textContent =
    mode === 'confirm'
      ? 'Verify and sign in →'
      : remember.checked && !configured
        ? 'Set up authenticator →'
        : 'Sign in as administrator →';
}
remember.onchange = label;
$('switch').onclick = () => {
  if (!busy) render(mode === 'password' ? 'verify' : 'password');
};
async function post(body, path = 'admin-device') {
  const { data } = await requestJSON(
    '/api/' + path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-studio-browser': '1' },
      body: JSON.stringify(body),
    },
    body.action === 'status' ? 8000 : 60000
  );
  return data;
}
$('forget').onclick = async () => {
  if (busy) return;
  busy = submit.disabled = true;
  try {
    await post({ action: 'forget' });
    trusted = false;
    render('password');
  } catch (e) {
    error.textContent = e.message;
  } finally {
    busy = submit.disabled = false;
  }
};
form.onsubmit = async (event) => {
  event.preventDefault();
  if (busy || submit.disabled) return;
  busy = submit.disabled = true;
  remember.disabled = true;
  reveal(false);
  error.textContent = '';
  submit.textContent = 'Checking…';
  try {
    const normal = mode === 'password';
    const data = normal
      ? await post(
          {
            password: password.value,
            ...(configured ? { code: code.value } : {}),
            ...(remember.checked ? { action: 'setup' } : {}),
          },
          remember.checked ? 'admin-device' : 'admin-session'
        )
      : await post({ action: mode, code: code.value, ticket });
    if (data?.uri && data.ticket) {
      const { default: QRCode } = await import('qrcode');
      await QRCode.toCanvas($('qr'), data.uri, { width: 224, margin: 4 });
      ticket = data.ticket;
      render('confirm');
      code.focus();
      return;
    }
    if (data?.token !== 'browser') throw Error('Sign-in could not be confirmed. Please try again.');
    form.reset();
    $('qr').width = 0;
    for (const name of ['selectedStudio', 'studioPage', 'openStudioOnce'])
      sessionStorage.removeItem(name);
    sessionStorage.setItem('studioSession', 'browser');
    sessionStorage.setItem('studioAdminEntry', '1');
    location.replace('/');
  } catch (e) {
    code.value = '';
    if (e.status === 403) {
      trusted = false;
      render('password');
    }
    error.textContent = e.message;
  } finally {
    busy = submit.disabled = remember.disabled = false;
    label();
  }
};
async function init() {
  try {
    ({ trusted, configured } = await post({ action: 'status' }));
    render(trusted ? 'verify' : 'password');
    if (changed) $('hint').textContent = 'Password changed. Sign in again to trust this browser.';
    submit.disabled = false;
  } catch (err) {
    render('password');
    $('trust').hidden = true;
    if (err.status === 503) {
      submit.disabled = true;
      error.textContent = err.message;
      return;
    }
    error.textContent =
      'Could not check this browser. Refresh to retry or sign in with your password.';
    submit.disabled = false;
  }
}
init();
