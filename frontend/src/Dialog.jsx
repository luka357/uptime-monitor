import { useEffect, useRef } from 'react'

// Django's message for one field, below that field. Only the first: one thing to fix at a time.
export function FieldError({ id, messages }) {
  if (!messages) return null
  return <span id={id} className="field-error">{messages[0]}</span>
}

// A window on top of the page. Only Escape and the × close it: a tap next to it, easy to do
// by accident on a phone, would throw away what is typed.
export default function Dialog({ title, onClose, children }) {
  const dialog = useRef(null)

  // showModal() is the browser's own window: it keeps the keyboard inside.
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onCancel={onClose}>
      <div className="dialog-body">
        <h3 id="dialog-title">{title}</h3>
        {children}
        {/* Last, so the window opens with the cursor in the first field. CSS puts it in the corner. */}
        <button type="button" className="close" aria-label="Close" onClick={onClose}>×</button>
      </div>
    </dialog>
  )
}
