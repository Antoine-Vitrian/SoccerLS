import { useMemo, useState } from 'react'
import { ArrowLeftRight, Play } from 'lucide-react'
import { Crest, Modal } from './components'
import { Shirt, teamKit } from './TeamKits'
import { ratingColor } from './TeamRatings'
import type { Bootstrap, Match, Player, Team } from './types'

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
      init[String(team.id)] = team.lineup.map((id) => id || '')
    }
    return init
  })

  const remainingIssues = affected.reduce((count, t) => {
    const outIds = new Set(getUnavailable(t).map((u) => u.id))
    const arr = lineups[String(t.id)] || []
    return count + arr.filter((id) => !id || outIds.has(id)).length
  }, 0)

  const valid =
    remainingIssues === 0 &&
    affected.every((t) => {
      const arr = lineups[String(t.id)] || []
      return arr.length === 11 && arr.every(Boolean) && new Set(arr).size === 11
    })

  function pickReplacement(teamId: number, slot: number, playerId: string) {
    setLineups((prev) => {
      const next = [...(prev[String(teamId)] || [])]
      next[slot] = playerId
      return { ...prev, [String(teamId)]: next }
    })
  }

  return (
    <Modal
      title="Substituir desfalque"
      subtitle="Selecione quem entra no lugar do titular indisponível."
      onClose={onClose}
    >
      <div className="prematch-cards">
        {affected.map((team) => {
          const slots = formations[team.formation] || []
          const unavailable = getUnavailable(team)
          const outMap = new Map(unavailable.map((u) => [u.id, u]))
          const byId = new Map(team.players.map((p) => [p.id, p]))
          const currentLineup = lineups[String(team.id)] || []
          const usedIds = new Set(currentLineup)
          const kit = teamKit(team)

          const injuredSlots = team.lineup
            .map((origId, slot) => ({ origId, slot, out: origId ? outMap.get(origId) : undefined }))
            .filter(
              (item): item is { origId: string; slot: number; out: UnavailableInfo } => !!item.out,
            )

          return (
            <div key={team.id} className="prematch-team-block">
              <div className="prematch-team-head">
                <Crest team={team} size={20} />
                <strong>{team.name}</strong>
              </div>
              {injuredSlots.map(({ origId, slot, out }) => {
                const injured = byId.get(origId)
                const chosenId = currentLineup[slot]
                const chosen: Player | undefined =
                  chosenId && chosenId !== origId ? byId.get(chosenId) : undefined
                const slotPos =
                  slots[slot]?.position || injured?.position || (slot === 0 ? 'GOL' : 'MC')
                const isGk = slot === 0
                const reasonText = out.injury_rounds
                  ? `Lesionado · ${out.injury_rounds} rod.`
                  : 'Suspenso'

                const candidates = team.players
                  .filter(
                    (p) =>
                      !outMap.has(p.id) &&
                      (p.id === chosenId || !usedIds.has(p.id)) &&
                      isGk === (p.position === 'GOL'),
                  )
                  .sort(
                    (a, b) =>
                      (b.position === slotPos ? 30 : 0) +
                      b.ability -
                      ((a.position === slotPos ? 30 : 0) + a.ability),
                  )

                return (
                  <div key={`${team.id}-${slot}`} className="fifa-swap-row">
                    <div className="fifa-player-card fifa-card-out">
                      <div className="fifa-card-top">
                        <div className="fifa-card-ovr">
                          <strong style={{ color: ratingColor(injured?.ability || 70) }}>
                            {injured?.ability ?? '—'}
                          </strong>
                          <span>{slotPos}</span>
                        </div>
                        <span className="shirt-holder">
                          <Shirt kit={kit} />
                          <i className="injury-dot" title={reasonText}>
                            +
                          </i>
                        </span>
                      </div>
                      <div className="fifa-card-name" title={injured?.name || out.name}>
                        {injured?.name || out.name}
                      </div>
                      <div className="fifa-card-status">{reasonText}</div>
                    </div>

                    <div className="fifa-swap-arrow" aria-hidden="true">
                      <ArrowLeftRight size={16} />
                    </div>

                    <div className="fifa-bench-panel">
                      <div className="fifa-bench-head">
                        <span>{chosen ? `Entra: ${chosen.name}` : 'Escolha o substituto'}</span>
                      </div>
                      <div className="fifa-bench-list">
                        {candidates.map((p) => {
                          const active = chosenId === p.id
                          return (
                            <button
                              key={p.id}
                              type="button"
                              className={`fifa-bench-row${active ? ' active' : ''}`}
                              onClick={() => pickReplacement(team.id, slot, p.id)}
                            >
                              <span className="fifa-bench-pos">{p.position}</span>
                              <span className="fifa-bench-name">{p.name}</span>
                              <strong style={{ color: ratingColor(p.ability) }}>{p.ability}</strong>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )
              })}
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
          {remainingIssues > 0 ? 'Selecione o substituto' : 'Confirmar e iniciar'}
        </button>
      </div>
    </Modal>
  )
}
