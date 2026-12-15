import { requestJSON } from './network.js';

const form = document.querySelector('form');
const password = form.elements.password;
const code = form.elements.code;
const show = document.querySelector('#show');
const submit = document.querySelector('#submit');
const mfa = document.querySelector('#mfa');
const error = document.querySelector('#error');

if (sessionStorage.getItem('adminPasswordChanged') === '1') {
  sessionStorage.removeItem('adminPasswordChanged');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.textContent = 'Password changed. Sign in with your new password.';
  form.before(status);
}
function reveal(visible) {
  password.type = visible ? 'text' : 'password';
  show.textContent = visible ? 'Hide' : 'Show';
}
show.onclick = () => reveal(password.type === 'password');
mfa.ontoggle = () => {
  code.disabled = !mfa.open;
  if (!mfa.open) code.value = '';
};
code.disabled = !mfa.open;
form.onsubmit = async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  reveal(false);
  error.textContent = '';
  submit.textContent = 'Signing in…';
  try {
    const { data } = await requestJSON(
      '/api/admin-session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-studio-browser': '1' },
        body: JSON.stringify({
          password: password.value,
          ...(mfa.open ? { code: code.value } : {}),
        }),
      },
      60000
    );
    if (data?.token !== 'browser') throw Error('Sign-in could not be confirmed. Please try again.');
    form.reset();
    for (const name of ['selectedStudio', 'studioPage', 'openStudioOnce'])
      sessionStorage.removeItem(name);
    sessionStorage.setItem('studioSession', 'browser');
    sessionStorage.setItem('studioAdminEntry', '1');
    location.replace('/');
  } catch (e) {
    if (e.status === 401) {
      mfa.open = true;
      code.value = '';
      error.textContent =
        'Check your password and, if enabled, enter a current authenticator code.';
    } else error.textContent = e.message;
    submit.disabled = false;
    submit.textContent = 'Sign in as administrator →';
  }
};
submit.disabled = false;
