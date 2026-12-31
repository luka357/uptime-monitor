import { useState } from 'react'
import Dialog, { FieldError } from './Dialog.jsx'
import { sendJson } from './hooks.js'

const MAX_SITES = 3 // the same as MAX_SITES_PER_USER in monitor/views.py, which is the one that counts
const NO_ANSWER = { detail: "Can't reach the server. Please try again." }

// People type "shop.com". The server needs the whole address.
function fullAddress(text) {
  const address = text.trim()
  return address === '' || address.includes('://') ? address : `https://${address}`
}

export function AddDialog({ onDone, onClose }) {
  const [errors, setErrors] = useState({}) // { name: [...], url: [...], detail: '...' }
  const [isSending, setIsSending] = useState(false)

  async function onSubmit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setIsSending(true)
    setErrors({})
    try {
      onDone(await sendJson('/api/sites/', { name: form.get('name'), url: fullAddress(form.get('url')) }))
    } catch (error) {
      setErrors(error.answer ?? NO_ANSWER)
      setIsSending(false)
    }
  }

  return (
    <Dialog title="Add a site" onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label>
          Name
          <input name="name" required maxLength={30} autoComplete="off" placeholder="My shop"
            aria-invalid={Boolean(errors.name)} aria-describedby="site-name-error" />
          <FieldError id="site-name-error" messages={errors.name} />
        </label>
        <label>
          Address
          {/* inputMode="url": phones show a keyboard with / and .com */}
          <input name="url" required maxLength={200} inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck="false"
            placeholder="shop.com" aria-invalid={Boolean(errors.url)} aria-describedby="site-url-error" />
          <FieldError id="site-url-error" messages={errors.url} />
        </label>
        {errors.detail && <p className="field-error" role="alert">{errors.detail}</p>}
        <button className="submit" disabled={isSending}>{isSending ? 'Opening the site…' : 'Add'}</button>
      </form>
    </Dialog>
  )
}

function DeleteDialog({ site, onDone, onClose }) {
  const [error, setError] = useState(null)
  const [isSending, setIsSending] = useState(false)

  async function onDelete() {
    setIsSending(true)
    try {
      await sendJson(`/api/sites/${site.id}/`, {}, 'DELETE')
      onDone()
    } catch (err) {
      setError((err.answer ?? NO_ANSWER).detail)
      setIsSending(false)
    }
  }

  return (
    <Dialog title={`Delete ${site.name}?`} onClose={onClose}>
      <p>All its checks are deleted too. This can't be undone.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="dialog-buttons">
        <button className="cancel" onClick={onClose}>Keep it</button>
        <button className="submit danger" disabled={isSending} onClick={onDelete}>Delete</button>
      </div>
    </Dialog>
  )
}

// Below the list, for users who are logged in: add a site, delete a site.
export default function MySites({ sites, onAdded, onDeleted }) {
  const [open, setOpen] = useState(null) // null, 'add', or the site to delete
  const mine = sites.filter((site) => site.is_mine)
  const close = () => setOpen(null)

  return (
    <div className="my-sites">
      {mine.length < MAX_SITES
        ? <button className="pill" onClick={() => setOpen('add')}>+ Add a site</button>
        : <span className="muted">You have {MAX_SITES} sites, the most possible.</span>}
      {mine.map((site) => (
        <button key={site.id} className="link muted" onClick={() => setOpen(site)}>Delete {site.name}</button>
      ))}
      {open === 'add' && <AddDialog onClose={close} onDone={(site) => { close(); onAdded(site) }} />}
      {open?.id && <DeleteDialog site={open} onClose={close} onDone={() => { close(); onDeleted() }} />}
    </div>
  )
}
