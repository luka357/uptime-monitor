import { useState } from 'react'
import Dialog, { FieldError } from './Dialog.jsx'
import { sendJson } from './hooks.js'

const TEXTS = {
  login: { title: 'Log in', button: 'Log in', question: 'No account yet?', other: 'Sign up' },
  signup: { title: 'Make an account', button: 'Sign up', question: 'Already have an account?', other: 'Log in' },
}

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
const firstMessage = Object.hasOwn(LOGIN_RESULTS, loginResult ?? '') ? LOGIN_RESULTS[loginResult] : null

// The password field with an eye button that shows or hides what is typed.
function PasswordInput(props) {
  const [isVisible, setIsVisible] = useState(false)
  return (
    <div className="password">
      {/* The only difference: "text" shows the letters, "password" shows dots. */}
      <input {...props} type={isVisible ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck="false" />
      {/* type="button": without it, a click would send the form.
          preventDefault: the cursor stays in the field, so a phone keeps its keyboard open. */}
      <button type="button" className="eye" aria-label="Show password" aria-pressed={isVisible}
        onMouseDown={(event) => event.preventDefault()} onClick={() => setIsVisible(!isVisible)}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {isVisible && <path d="M4 20 20 4" />}
        </svg>
      </button>
    </div>
  )
}

function GithubLogo() {
  return (
    <svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}

// The window behind the user's name: connect GitHub to this account.
function UserDialog({ user, message, onClose }) {
  const [error, setError] = useState(null)
  const [isSending, setIsSending] = useState(false)

  async function connect() {
    setIsSending(true)
    setError(null)
    try {
      const { url } = await sendJson('/api/auth/github/connect/')
      window.location.assign(url) // leave our page and go to GitHub
    } catch (err) {
      setError(err.answer?.detail ?? "Can't reach the server. Please try again.")
      setIsSending(false)
    }
  }

  return (
    <Dialog title={user.username} onClose={onClose}>
      {message && <p role="status">{message}</p>}
      {user.github_connected ? (
        <p className="connected muted"><GithubLogo /> GitHub is connected</p>
      ) : (
        <>
          <p className="muted">Connect GitHub, and you can log in to this account without your password.</p>
          <button className="provider" disabled={isSending} onClick={connect}><GithubLogo /> Connect GitHub</button>
        </>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </Dialog>
  )
}

// The window with the form for logging in or signing up.
function AccountDialog({ hasGithub, error, onDone, onClose }) {
  const [mode, setMode] = useState('login')
  const [errors, setErrors] = useState(error ? { detail: error } : {}) // { username: [...], password: [...], detail: '...' }
  const [isSending, setIsSending] = useState(false)
  const texts = TEXTS[mode]

  async function onSubmit(event) {
    event.preventDefault() // don't load a new page
    const form = new FormData(event.currentTarget)
    setIsSending(true)
    setErrors({})
    try {
      onDone(await sendJson(`/api/auth/${mode}/`, Object.fromEntries(form)))
    } catch (error) {
      setErrors(error.answer ?? { detail: "Can't reach the server. Please try again." })
      setIsSending(false)
    }
  }

  return (
    <Dialog title={texts.title} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Name
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" required
            maxLength={mode === 'signup' ? 30 : 150} aria-invalid={Boolean(errors.username)} aria-describedby="name-error" />
          <FieldError id="name-error" messages={errors.username} />
        </label>
        <div className="field">
          <label htmlFor="password">Password</label>
          {/* new-password: the browser offers to make a strong one. key: hidden again in the other form. */}
          <PasswordInput key={mode} id="password" name="password" required maxLength={128}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            aria-invalid={Boolean(errors.password)} aria-describedby="password-error" />
          <FieldError id="password-error" messages={errors.password} />
        </div>
        {mode === 'signup' && (
          <p className="muted hint">
            {!errors.password && 'At least 8 characters. '}Keep it safe: it can't be reset by email yet.
          </p>
        )}
        {errors.detail && <p className="field-error" role="alert">{errors.detail}</p>}
        <button className="submit" disabled={isSending}>{isSending ? 'One moment…' : texts.button}</button>
        {hasGithub && (
          <>
            <p className="or muted">or</p>
            {/* A link, not a button: the browser really leaves our page and goes to GitHub. */}
            <a className="provider" href="/api/auth/github/">
              <GithubLogo />
              Continue with GitHub
            </a>
          </>
        )}
        <p className="muted">
          {texts.question}{' '}
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErrors({}) }}>
            {texts.other}
          </button>
        </p>
      </form>
    </Dialog>
  )
}

// In the page header: "Log in", or the user's name and "Log out".
export default function Account({ user, onChange }) {
  const [message, setMessage] = useState(firstMessage) // what happened at GitHub, until the window is closed
  const [isOpen, setIsOpen] = useState(firstMessage !== null)
  const [error, setError] = useState(false)

  function close() {
    setIsOpen(false)
    setMessage(null)
  }

  async function logOut() {
    try {
      await sendJson('/api/auth/logout/')
      setError(false)
      onChange({ username: null })
    } catch {
      setError(true)
    }
  }

  if (!user) return null // not known yet: show nothing instead of a wrong button
  return (
    <div className="account-head mono">
      {user.username ? (
        <>
          {user.github || user.github_connected ? (
            <button className="link account-name" title="Your account" onClick={() => setIsOpen(true)}>{user.username}</button>
          ) : (
            <span className="account-name" title={user.username}>{user.username}</span>
          )}
          <button className="link" onClick={logOut}>{error ? 'Try again' : 'Log out'}</button>
        </>
      ) : (
        <button className="link" onClick={() => setIsOpen(true)}>Log in</button>
      )}
      {isOpen && user.username && <UserDialog user={user} message={message} onClose={close} />}
      {isOpen && !user.username && (
        <AccountDialog hasGithub={user.github} error={message}
          onClose={close} onDone={(newUser) => { close(); onChange(newUser) }} />
      )}
    </div>
  )
}
