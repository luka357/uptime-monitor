import { useEffect, useRef, useState } from 'react'
import { sendJson } from './hooks.js'

const TEXTS = {
  login: { title: 'Log in', button: 'Log in', question: 'No account yet?', other: 'Sign up' },
  signup: { title: 'Make an account', button: 'Sign up', question: 'Already have an account?', other: 'Log in' },
}

// Django's messages for one field, below that field.
function FieldError({ id, messages }) {
  if (!messages) return null
  return <span id={id} className="field-error">{messages.join(' ')}</span>
}

// The window with the form for logging in or signing up.
function AccountDialog({ onDone, onClose }) {
  const [mode, setMode] = useState('login')
  const [errors, setErrors] = useState({}) // { username: [...], password: [...], detail: '...' }
  const [isSending, setIsSending] = useState(false)
  const dialog = useRef(null)
  const texts = TEXTS[mode]

  // showModal() is the browser's own window: it keeps the keyboard inside and closes with Escape.
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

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
    <dialog ref={dialog} className="account" aria-labelledby="account-title" onCancel={onClose}
      onPointerDown={(event) => event.target === dialog.current && onClose()}>
      <form onSubmit={onSubmit}>
        <h3 id="account-title">{texts.title}</h3>
        <label>
          Name
          <input name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" required
            maxLength={mode === 'signup' ? 30 : 150} aria-invalid={Boolean(errors.username)} aria-describedby="name-error" />
          <FieldError id="name-error" messages={errors.username} />
        </label>
        <label>
          Password
          {/* new-password: the browser offers to make a strong one */}
          <input name="password" type="password" required maxLength={128}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            aria-invalid={Boolean(errors.password)} aria-describedby="password-error" />
          <FieldError id="password-error" messages={errors.password} />
        </label>
        {errors.detail && <p className="field-error" role="alert">{errors.detail}</p>}
        <button className="submit" disabled={isSending}>{isSending ? 'One moment…' : texts.button}</button>
        <p className="muted">
          {texts.question}{' '}
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErrors({}) }}>
            {texts.other}
          </button>
        </p>
        {/* Last, so the window opens with the cursor in the name field. CSS puts it in the corner. */}
        <button type="button" className="close" aria-label="Close" onClick={onClose}>×</button>
      </form>
    </dialog>
  )
}

// In the page header: "Log in", or the user's name and "Log out".
export default function Account({ user, onChange }) {
  const [isOpen, setIsOpen] = useState(false)
  const [error, setError] = useState(false)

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
          <span className="account-name" title={user.username}>{user.username}</span>
          <button className="link" onClick={logOut}>{error ? 'Try again' : 'Log out'}</button>
        </>
      ) : (
        <button className="link" onClick={() => setIsOpen(true)}>Log in</button>
      )}
      {isOpen && (
        <AccountDialog onClose={() => setIsOpen(false)} onDone={(newUser) => { setIsOpen(false); onChange(newUser) }} />
      )}
    </div>
  )
}
