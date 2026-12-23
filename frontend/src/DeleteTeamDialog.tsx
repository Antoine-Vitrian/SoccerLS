import { useState } from 'react'
import { api } from './api'
import ConfirmDialog from './ConfirmDialog'
import type { Team } from './types'

export default function DeleteTeamDialog({
  team,
  onClose,
  onDeleted,
  beforeDelete,
  onFailed,
}: {
  team: Team
  onClose: () => void
  onDeleted: () => void | Promise<void>
  beforeDelete?: () => Promise<void>
  onFailed?: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const national = team.kind === 'national'
  const label = national ? 'seleção' : 'time'

  async function remove() {
    if (!team.id || busy) return
    setBusy(true)
    setError('')
    try {
      if (beforeDelete) await beforeDelete()
      await api(`/teams/${team.id}`, { method: 'DELETE' })
      await onDeleted()
    } catch (e) {
      onFailed?.()
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog
      title={national ? 'Excluir esta seleção?' : 'Excluir este time?'}
      confirmLabel={`Excluir ${label}`}
      danger
      busy={busy}
      error={error}
      onClose={onClose}
      onConfirm={() => void remove()}
    >
      <p>
        <strong>{team.name}</strong>
      </p>
      <p>
        {national
          ? 'A seleção e as convocações dela serão removidas. Os atletas continuam nos clubes de origem.'
          : 'O time e o elenco cadastrado nele serão removidos.'}{' '}
        Esta exclusão não pode ser desfeita.
      </p>
    </ConfirmDialog>
  )
}
