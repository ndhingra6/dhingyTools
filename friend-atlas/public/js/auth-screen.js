// Sign-in / create-account screen (server mode only).

export function showAuthScreen(store, { registrationOpen }) {
  const screen = document.getElementById('auth-screen');
  const form = document.getElementById('auth-form');
  const title = document.getElementById('auth-title');
  const subtitle = document.getElementById('auth-subtitle');
  const submit = document.getElementById('auth-submit');
  const switchBtn = document.getElementById('auth-switch');
  const error = document.getElementById('auth-error');
  const password = form.elements.password;

  // With "first-user" registration and an empty database, start on sign-up.
  let registering = registrationOpen;
  switchBtn.hidden = !registrationOpen;

  function render() {
    title.textContent = registering ? 'Create your account' : 'Sign in';
    subtitle.textContent = registering
      ? 'Your friends list is private to this account.'
      : 'Welcome back.';
    submit.textContent = registering ? 'Create account' : 'Sign in';
    switchBtn.textContent = registering ? 'I already have an account' : 'Create an account';
    password.autocomplete = registering ? 'new-password' : 'current-password';
    error.textContent = '';
  }

  switchBtn.onclick = () => {
    registering = !registering;
    render();
  };

  render();
  screen.hidden = false;
  form.elements.username.focus();

  return new Promise((resolve) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      error.textContent = '';
      const username = form.elements.username.value.trim();
      if (registering && password.value.length < 8) {
        error.textContent = 'Password must be at least 8 characters';
        return;
      }
      submit.disabled = true;
      try {
        const { user } = registering
          ? await store.register(username, password.value)
          : await store.login(username, password.value);
        form.reset();
        screen.hidden = true;
        resolve(user);
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    };
  });
}
