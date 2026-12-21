import { useMemo, useState } from 'react'
import { Play } from 'lucide-react'
import { Crest, Modal } from './components'
import type { Bootstrap, Match, Slot, Team } from './types'

type UnavailableInfo = {
  id: string
  name: string
  injury_rounds?: number
  games?: number
  reason?: string
}

function getUnavailable(team: Team): UnavailableInfo[] {
  return ((team as Team & { unavailable?: UnavailableInfo[] }).unavailable || []).filter(Boolean)
}

export function affectedTeamsForMatch(match: Match): Team[] {
  return [match.home, match.away].filter((team) => {
    const outIds = new Set(getUnavailable(team).map((u) => u.id))
    return team.lineup.some((id) => id && outIds.has(id))
  })
}

function buildInitialLineup(team: Team, slots: Slot[]): string[] {
  const outIds = new Set(getUnavailable(team).map((u) => u.id))
  const result = [...team.lineup]
  const used = new Set(result.filter((id): id is string => !!id && !outIds.has(id)))
  for (let i = 0; i < 11; i++) {
    const current = result[i]
    if (current && !outIds.has(current)) continue
    const wantPos = slots[i]?.position || (i === 0 ? 'GOL' : 'MC')
    const candidates = team.players
      .filter((p) => !outIds.has(p.id) && !used.has(p.id) && (i === 0) === (p.position === 'GOL'))
      .sort(
        (a, b) =>
          (b.position === wantPos ? 30 : 0) +
          b.ability -
          ((a.position === wantPos ? 30 : 0) + a.ability),
      )
    const pick = candidates[0]
    if (pick) {
      result[i] = pick.id
      used.add(pick.id)
    } else {
      result[i] = ''
    }
  }
  return result.map((id) => id || '')
}

export default function PreMatchLineupModal({
  match,
  formations,
  busy,
  onClose,
  onConfirm,
}: {
  match: Match
  formations: Bootstrap['formations']
  busy: boolean
  onClose: () => void
  onConfirm: (lineups: Record<string, string[]>) => void
}) {
  const affected = useMemo(() => affectedTeamsForMatch(match), [match])
  const [lineups, setLineups] = useState<Record<string, string[]>>(() => {
    const init: Record<string, string[]> = {}
    for (const team of affected) {
      init[String(team.id)] = buildInitialLineup(team, formations[team.formation] || [])
    }
    return init
  })

  const valid = affected.every((team) => {
    const arr = lineups[String(team.id)] || []
    return arr.length === 11 && arr.every(Boolean) && new Set(arr).size === 11
  })

  return (
    <Modal
      wide
      title="Escalação antes do apito inicial"
      subtitle="Há jogador(es) lesionado(s) ou suspenso(s) entre os titulares. Escolha quem entra em campo nesta partida."
      onClose={onClose}
    >
      <div className="prematch-teams">
        {affected.map((team) => {
          const slots = formations[team.formation] || []
          const unavailable = getUnavailable(team)
          const outMap = new Map(unavailable.map((u) => [u.id, u]))
          const currentLineup = lineups[String(team.id)] || []
          const availablePlayers = team.players.filter((p) => !outMap.has(p.id))

          return (
            <div className="prematch-team" key={team.id}>
              <div className="prematch-team-head">
                <Crest team={team} size={28} />
                <div>
                  <strong>{team.name}</strong>
                  <small>Formação {team.formation}</small>
                </div>
              </div>
              <div className="prematch-slots">
                {slots.map((slot, idx) => {
                  const origId = team.lineup[idx]
                  const outInfo = origId ? outMap.get(origId) : undefined
                  const selectedId = currentLineup[idx] || ''
                  const options = availablePlayers.filter(
                    (p) =>
                      (idx === 0) === (p.position === 'GOL') &&
                      (p.id === selectedId || !currentLineup.includes(p.id)),
                  )
                  return (
                    <label
                      key={idx}
                      className={`prematch-slot${outInfo ? ' is-replaced' : ''}`}
                    >
                      <span className="prematch-slot-meta">
                        <b>{slot.position}</b>
                        {outInfo && (
                          <span
                            className={`situation-badge ${outInfo.injury_rounds ? 'situation-injured' : 'situation-suspended'}`}
                          >
                            {outInfo.name} ·{' '}
                            {outInfo.injury_rounds
                              ? `Lesionado (${outInfo.injury_rounds} rod.)`
                              : 'Suspenso'}
                          </span>
                        )}
                      </span>
                      <select
                        aria-label={`${team.name} - ${slot.position} ${idx + 1}`}
                        value={selectedId}
                        onChange={(e) => {
                          const next = [...currentLineup]
                          next[idx] = e.target.value
                          setLineups((prev) => ({ ...prev, [String(team.id)]: next }))
                        }}
                      >
                        <option value="">Escolha um atleta…</option>
                        {options.map((p) => (
                          <option key={p.id} value={p.id}>
                            #{p.number} {p.name} ({p.position} · GER {p.ability})
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>
          Cancelar
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={busy || !valid}
          onClick={() => onConfirm(lineups)}
        >
          <Play size={15} />
          Confirmar escalação e iniciar
        </button>
      </div>
    </Modal>
  )
}
