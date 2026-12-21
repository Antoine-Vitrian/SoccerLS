import { AlertTriangle, Check, Trash2 } from 'lucide-react'
import { Modal } from './components'
import type { ReactNode } from 'react'
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
  busy = false,
  danger = false,
  error = '',
}: {
  title: string
  children: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  busy?: boolean
  danger?: boolean
  error?: string
}) {
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      <div className={`confirmation-copy ${danger ? 'danger-confirmation' : ''}`}>
        <span>{danger ? <AlertTriangle size={25} /> : <Check size={25} />}</span>
        <div>{children}</div>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="modal-actions">
        <button className="button button-secondary" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
        <button
          className={`button ${danger ? 'button-danger' : 'button-primary'}`}
          disabled={busy}
          onClick={onConfirm}
        >
          {danger ? <Trash2 size={15} /> : <Check size={15} />} {busy ? 'Aguarde…' : confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
