import { useEffect, useRef } from 'react'

// Django's messages for one field, below that field.
export function FieldError({ id, messages }) {
  if (!messages) return null
  return <span id={id} className="field-error">{messages.join(' ')}</span>
}

// A window on top of the page. Escape, the × and a click next to it call onClose.
export default function Dialog({ title, onClose, children }) {
  const dialog = useRef(null)

  // showModal() is the browser's own window: it keeps the keyboard inside.
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} className="dialog" aria-labelledby="dialog-title" onCancel={onClose}
      onPointerDown={(event) => event.target === dialog.current && onClose()}>
      <div className="dialog-body">
        <h3 id="dialog-title">{title}</h3>
        {children}
        {/* Last, so the window opens with the cursor in the first field. CSS puts it in the corner. */}
        <button type="button" className="close" aria-label="Close" onClick={onClose}>×</button>
      </div>
    </dialog>
  )
}
