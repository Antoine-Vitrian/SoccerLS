import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X, Shield, Check, ArrowUpRight, Play, Radio } from 'lucide-react'
import type { Team, Slot, FieldPlayer, MatchEvent, MatchSummary } from './types'
import { teamSigla } from './teamLabels'
import { Shirt, goalkeeperKit, teamKit } from './TeamKits'
import { PlayerMarkers, playerEvents } from './MatchSymbols'
import PositionRating from './PositionRating'

export function Crest({
  team,
  size = 42,
}: {
  team?: Parameters<typeof teamSigla>[0] & { color?: string; logo?: string | null }
  size?: number
}) {
  if (team?.logo)
    return (
      <img
        className="crest-image"
        src={team.logo}
        alt={`Escudo ${team.name}`}
        style={{ width: size, height: size }}
      />
    )
  return (
    <span
      className="crest"
      style={{ width: size, height: size * 1.12, color: team?.color || '#b9ee69' }}
      aria-label={`Escudo ${team?.name || ''}`}
    >
      <svg viewBox="0 0 48 54" fill="none">
        <path
          d="M24 2 44 9v20c0 11-20 22-20 22S4 40 4 29V9L24 2Z"
          fill="currentColor"
          fillOpacity=".12"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M24 7 39 12v16c0 8-15 17-15 17S9 36 9 28V12l15-5Z"
          stroke="currentColor"
          strokeOpacity=".3"
        />
        <path d="m24 13 2 4 4 .5-3 3 .7 4-3.7-2-3.7 2 .7-4-3-3 4-.5z" fill="currentColor" />
      </svg>
      <b style={{ fontSize: Math.max(9, size * 0.235) }}>{team ? teamSigla(team) : 'SLS'}</b>
    </span>
  )
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdropPress = useRef(false)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const titleId = useId()
  useEffect(() => {
    const node = dialog.current!
    if (!node.open) node.showModal()
    const handler = (event: Event) => {
      event.preventDefault()
      closeRef.current()
    }
    node.addEventListener('cancel', handler)
    return () => {
      node.removeEventListener('cancel', handler)
      node.close()
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className={`modal ${wide ? 'modal-wide' : ''}`}
      onPointerDown={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        backdropPress.current =
          event.target === event.currentTarget &&
          (event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom)
      }}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect()
        if (
          backdropPress.current &&
          e.target === e.currentTarget &&
          (e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom)
        )
          onClose()
        backdropPress.current = false
      }}
    >
      <div className="modal-heading">
        <div>
          <span className="eyebrow">SOCCERLS · SEU CAMPEONATO</span>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button type="button" className="icon-button" aria-label="Fechar" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function Empty({
  title,
  text,
  children,
}: {
  title: string
  text: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Shield size={27} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  )
}

export function Pitch({
  team,
  slots,
  field,
  interactive,
  selected,
  onSlot,
  onPlayerPointerDown,
  draggedId,
  dropSlot,
  awayKit = false,
  unavailableMap,
  showRoles = false,
  starterLineup = false,
  matchEvents,
  teamId,
  showMatchStatus = false,
}: {
  team: Team
  slots: Slot[]
  showRoles?: boolean
  field?: FieldPlayer[]
  interactive?: boolean
  selected?: number | null
  onSlot?: (slot: number) => void
  onPlayerPointerDown?: (id: string, event: React.PointerEvent<HTMLElement>) => void
  draggedId?: string | null
  dropSlot?: number | null
  awayKit?: boolean
  unavailableMap?: Record<string, string>
  starterLineup?: boolean
  matchEvents?: MatchEvent[]
  teamId?: number
  showMatchStatus?: boolean
}) {
  const players = new Map(team.players.map((p) => [p.id, p]))
  const kit = teamKit(team, awayKit)
  const gkKit = goalkeeperKit(team)
  const entries = starterLineup
    ? team.lineup.flatMap((id, slot) => (id ? [{ id, slot, energy: 100, yellow: 0 }] : []))
    : field || team.lineup.flatMap((id, slot) => (id ? [{ id, slot, energy: 100, yellow: 0 }] : []))
  return (
    <div
      className={`pitch ${interactive ? 'pitch-edit' : ''}`}
      aria-label={`Campo e escalação de ${team.name}`}
    >
      <div className="pitch-markings">
        <div className="pitch-half" />
        <div className="pitch-circle" />
        <div className="pitch-box pitch-box-top" />
        <div className="pitch-box pitch-box-bottom" />
        <div className="pitch-small pitch-small-top" />
        <div className="pitch-small pitch-small-bottom" />
        <div className="pitch-goal pitch-goal-top" />
        <div className="pitch-goal pitch-goal-bottom" />
      </div>
      {slots.map((slot, i) => {
        const entry = entries.find((p) => p.slot === i)
        const player = entry ? players.get(entry.id) : null
        const liveEntry = field?.find((p) => p.slot === i && p.id === entry?.id)
        const unavailableReason = player ? unavailableMap?.[player.id] : undefined
        const discipline =
          player && matchEvents && teamId !== undefined
            ? playerEvents(matchEvents, teamId, player.id)
            : null
        const yellowCount =
          discipline?.red && (discipline.red.second_yellow || discipline.yellow.length >= 2)
            ? 0
            : (liveEntry?.yellow ?? entry?.yellow ?? 0)
        return (
          <button
            key={i}
            type="button"
            className={`pitch-player ${selected === i ? 'selected' : ''} ${!player ? 'vacant' : ''} ${unavailableReason ? 'pitch-player-unavailable' : ''} ${draggedId && player?.id === draggedId ? 'lineup-drag-source' : ''} ${dropSlot === i ? 'lineup-drop-target' : ''} ${showMatchStatus ? 'pitch-player-status' : ''}`}
            data-lineup-slot={interactive ? i : undefined}
            onPointerDown={
              interactive && player && onPlayerPointerDown
                ? (event) => onPlayerPointerDown(player.id, event)
                : undefined
            }
            style={
              {
                left: `${slot.x}%`,
                top: `${slot.y}%`,
                '--team-color': team.color,
              } as React.CSSProperties
            }
            onClick={() => onSlot?.(i)}
            disabled={!interactive}
            aria-label={`${slot.position}: ${player?.name || 'Selecionar jogador'}`}
          >
            <span className="shirt-holder">
              <span className="shirt shirt-uniform">
                {player || interactive ? (
                  <>
                    <Shirt kit={i === 0 ? gkKit : kit} />
                    <b>{player ? player.number : interactive ? '+' : '—'}</b>
                  </>
                ) : (
                  <b>—</b>
                )}
                {!!yellowCount && !showMatchStatus && <i className="yellow-dot" />}
              </span>
              {showMatchStatus && player && matchEvents && teamId !== undefined && (
                <span className="pitch-status-markers">
                  <PlayerMarkers
                    layout="stacked"
                    playerId={player.id}
                    teamId={teamId}
                    events={matchEvents}
                  />
                </span>
              )}
                {player?.captain && <i className="captain-dot">C</i>}
                {showRoles && !!player?.penalty_order && (
                  <i className="penalty-dot" title={`${player.penalty_order}ª opção de pênalti`}>
                    P{player.penalty_order}
                  </i>
                )}
                {showRoles && player?.free_kick_taker && (
                  <i className="free-kick-dot" title="Batedor de falta">
                    F
                  </i>
                )}
                {showRoles && player?.corner_taker && (
                  <i className="corner-dot" title="Batedor de escanteio">
                    E
                  </i>
                )}
              {unavailableReason && (
                <i className="injury-dot" title={unavailableReason} aria-label={unavailableReason}>
                  +
                </i>
              )}
            </span>
            <strong>{player ? player.name.split(' ').slice(-1)[0] : slot.position}</strong>
            <small>
              {player && player.position !== slot.position
                ? `${player.position} → ${slot.position}`
                : slot.position}
            </small>
            {player && <PositionRating player={player} assigned={slot.position} />}
            {entry && !starterLineup && (!interactive || field) && (
              <span className="energy-bar" title={`Energia ${entry.energy}%`}>
                <i
                  style={{
                    width: `${entry.energy}%`,
                    background:
                      entry.energy < 65 ? '#ffbd69' : interactive ? '#a8f4ad' : team.color,
                  }}
                />
              </span>
            )}
          </button>
        )
      })}
      <span className="pitch-watermark">SOCCERLS</span>
    </div>
  )
}

export function Fixture({
  match,
  teams,
  nextId,
  onOpen,
  compact = false,
}: {
  match: MatchSummary
  teams: Team[]
  nextId: number | null
  onOpen: (id: number) => void
  compact?: boolean
}) {
  const home = teams.find((t) => t.id === match.home_id)!
  const away = teams.find((t) => t.id === match.away_id)!
  const next = match.id === nextId
  const live = match.status === 'live'
  const done = match.status === 'finished'
  return (
    <div className={`fixture ${compact ? 'fixture-compact' : ''} ${next ? 'fixture-next' : ''}`}>
      <div className="fixture-label">
        {(match.leg_count || 1) === 2 && (
          <span className="fixture-leg">{match.leg === 2 ? 'VOLTA' : 'IDA'}</span>
        )}
        {live ? (
          <span className="live-text">
            <Radio size={12} /> AO VIVO · {match.minute}'
          </span>
        ) : done ? (
          <span className="muted">
            <Check size={12} /> Encerrado
          </span>
        ) : (
          <span className={next ? 'accent' : 'muted'}>{next ? 'PRÓXIMA PARTIDA' : 'AGENDADO'}</span>
        )}
      </div>
      <div className="fixture-sides">
        <div className="fixture-team home">
          <span>{compact ? teamSigla(home) : home.name}</span>
          <Crest team={home} size={28} />
        </div>
        <b className={`fixture-score ${done || live ? 'has-score' : ''}`}>
          {done || live ? `${match.home_score} : ${match.away_score}` : 'vs'}
          {done && match.shootout_home !== null && (
            <small className="fixture-penalties">
              PEN {match.shootout_home}–{match.shootout_away}
            </small>
          )}
        </b>
        <div className="fixture-team">
          <Crest team={away} size={28} />
          <span>{compact ? teamSigla(away) : away.name}</span>
        </div>
      </div>
      <button
        className={next ? 'button button-small button-primary' : 'button button-small button-ghost'}
        onClick={() => onOpen(match.id)}
      >
        {live ? 'Acompanhar' : done ? 'Ver partida' : next ? 'Jogar' : 'Detalhes'}
        {next && !live ? <Play size={12} /> : <ArrowUpRight size={14} />}
      </button>
    </div>
  )
}
