// Django sends people back from GitHub to our page with ?login=... when there is something to say.
const LOGIN_RESULTS = {
  connected: 'Done! From now on you can log in with GitHub too.',
  taken: 'This GitHub account already has its own account here. To use it, log out and continue with GitHub.',
  cancelled: 'You cancelled the login at GitHub.',
  busy: 'Too many logins right now. Please try again in a few minutes.',
  failed: "The login with GitHub didn't work. Please try again.",
}

// Read once, when the page opens. Only our own sentences are shown, never text from the address.
const loginResult = new URLSearchParams(window.location.search).get('login')
if (loginResult !== null) window.history.replaceState(null, '', window.location.pathname) // a reload shows it no more
export const firstMessage = Object.hasOwn(LOGIN_RESULTS, loginResult ?? '') ? LOGIN_RESULTS[loginResult] : null
