import { useEffect, useRef, useState } from 'react'
import { Activity, ArrowRight, Expand, Route, Users, CircleDot, MoveRight } from 'lucide-react'
import { RadarScene, previewFrame, radarColors } from './radarScene'
import type { BallAction, Bootstrap, Match, Player, Team, TrackingFrame } from './types'
import { matchMinute } from './MatchSymbols'
import './radar.css'
import PenaltyScene from './PenaltyScene'

const placement = (action: BallAction) =>
  ['goal_kick_setup', 'corner_setup', 'throw_in_setup'].includes(action.kind)

function PlayNames({ action, teams }: { action: BallAction; teams: Team[] }) {
  const side = action.team_id === teams[0].id ? 0 : 1
  const from = teams[side].players.find((p) => p.id === action.from_id)
  const targetSide =
    action.to_team_id !== undefined
      ? Number(action.to_team_id === teams[1].id)
      : action.kind === 'save'
        ? 1 - side
        : side
  const to = teams[targetSide].players.find((p) => p.id === action.to_id)
  const player = (p: Player) => (
    <span className="radar-play-name" title={p.name}>
      <b>{p.number}</b> {p.name.split(' ').at(-1)}
    </span>
  )
  return (
    <span className="radar-play-names">
      {from && player(from)}
      {from && to && action.kind !== 'carry' && <ArrowRight size={14} />}
      {to && action.kind !== 'carry' && player(to)}
    </span>
  )
}

export default function MatchRadar({
  match,
  formations,
  onSelect,
  motion,
  setMotion,
}: {
  motion: boolean
  setMotion: (v: boolean) => void
  match: Match
  formations: Bootstrap['formations']
  onSelect: (team: Team, player: Player) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const scene = useRef<RadarScene | null>(null)
  const latest = useRef({ match, onSelect })
  latest.current = { match, onSelect }
  const [names, setNames] = useState(false)
  const [trail, setTrail] = useState(true)
  const [selected, setSelected] = useState('')
  const [cursor, setCursor] = useState({ minute: match.minute, segment: 0 })
  const [fullscreenError, setFullscreenError] = useState('')
  const colors = radarColors(match)
  const snapshot = match.frame?.tracking
    ? { minute: match.minute, fields: match.frame.fields, tracking: match.frame.tracking }
    : previewFrame(match, formations)
  const frames: TrackingFrame[] = match.tracking_frames?.length ? match.tracking_frames : [snapshot]
  const tracking = snapshot.tracking
  const pendingGoal =
    tracking.event_type === 'goal' &&
    match.status === 'live' &&
    !match.events.some((event) => event.minute === match.minute && event.type === 'goal')
  const phase = pendingGoal ? 'Ataque em andamento' : tracking.phase
  const actionLabel = (action: BallAction, minute = match.minute) =>
    pendingGoal && minute === match.minute && action.kind === 'goal'
      ? 'Finalização no gol'
      : action.label
  const teams = [match.home, match.away]
  const visibleActions = frames
    .flatMap((f) =>
      (f.tracking.actions || []).map((action, index) => ({
        minute: f.minute,
        index,
        action,
      })),
    )
    .filter(
      (p) => p.minute < cursor.minute || (p.minute === cursor.minute && p.index <= cursor.segment),
    )
    .reverse()
  // A save, its rebound and the restart belong to the same minute's play.
  // Keep the main action in the list as its animation unfolds.
  const priority: Partial<Record<BallAction['kind'], number>> = {
    goal: 100,
    save: 90,
    shot: 80,
    foul: 75,
    offside: 70,
    corner: 65,
    free_kick: 65,
    goal_kick: 65,
    throw_in: 65,
    kickoff: 65,
    tackle: 60,
    pass: 40,
    cross: 40,
    carry: 40,
  }
  const highlights = new Map<number, (typeof visibleActions)[number]>()
  for (const play of visibleActions) {
    const previous = highlights.get(play.minute)
    if (!previous || (priority[play.action.kind] ?? 0) > (priority[previous.action.kind] ?? 0))
      highlights.set(play.minute, play)
  }
  const plays = [...highlights.values()]
  const shown = frames.find((frame) => frame.minute === cursor.minute) || snapshot
  const foulSegment = shown.tracking.actions?.findIndex((action) => action.kind === 'foul') ?? -1
  const contactPenalty = Boolean(
    shown.tracking.penalty &&
    !shown.tracking.penalty.shootout &&
    foulSegment >= 0 &&
    match.status === 'live',
  )
  const penaltyCam = Boolean(
    tracking.penalty &&
    (!contactPenalty || cursor.minute !== shown.minute || cursor.segment > foulSegment),
  )
  const current =
    visibleActions[0]?.minute === cursor.minute && !penaltyCam ? visibleActions[0].action : null
  const activeTeam = current?.to_team_id ?? current?.team_id ?? tracking.possession_team_id
  const possession = match.home.id === tracking.possession_team_id ? match.home : match.away
  const owner = possession.players.find((p) => p.id === tracking.carrier_id)
  const playing = match.status === 'live' && !match.paused
  const state =
    match.status === 'scheduled'
      ? 'PRÉ-JOGO'
      : match.status === 'finished'
        ? 'ENCERRADO'
        : match.paused
          ? 'PAUSADO'
          : 'AO VIVO'
  const stats = match.frame?.stats
  useEffect(() => {
    if (!container.current) return
    const engine = new RadarScene(
      container.current,
      latest.current.match,
      (team, player) => {
        setSelected(`${team.id}:${player.id}`)
        latest.current.onSelect(team, player)
      },
      (minute, segment) => setCursor({ minute, segment }),
    )
    scene.current = engine
    return () => {
      engine.destroy()
      scene.current = null
    }
  }, [match.id])
  const sceneClock = `${match.id}:${match.minute}:${(match.frame_progress ?? 0).toFixed(4)}:${match.paused}:${match.status}:${match.step_seconds}:${frames.length}:${frames.at(-1)?.minute}`
  useEffect(() => {
    scene.current?.apply(match, frames)
  }, [sceneClock, formations])
  useEffect(() => {
    scene.current?.setOptions({ names, trail, selected, motion })
  }, [names, trail, selected, motion])

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (panel.current?.requestFullscreen) await panel.current.requestFullscreen()
      else
        setFullscreenError(
          'Seu navegador não oferece tela cheia. Gire o celular para ampliar o campo.',
        )
    } catch {
      setFullscreenError('Não foi possível abrir a tela cheia neste navegador.')
    }
  }

  return (
    <div
      ref={panel}
      className="match-radar"
      data-minute={match.minute}
      data-state={playing ? 'playing' : state.toLowerCase()}
      data-player-count={snapshot.fields.reduce((total, field) => total + field.length, 0)}
      data-ball-x={tracking.ball.x}
      data-ball-y={tracking.ball.y}
      data-possession-team={tracking.possession_team_id}
      data-carrier={tracking.carrier_id || ''}
      data-restart={tracking.restart?.kind || ''}
    >
      <div className="radar-board">
        <div className="radar-topline">
          <span className={`radar-live ${playing ? 'is-live' : ''}`}>
            <i />
            {state}
          </span>
          <div className="radar-score">
            <time>
              {tracking.penalty?.shootout || match.frame?.shootout
                ? 'PEN'
                : matchMinute(match.minute, match.first_half_added)}
            </time>
            <strong style={{ color: colors[0] }}>{match.home.short_name}</strong>
            <b>
              {match.home_score} – {match.away_score}
            </b>
            <strong style={{ color: colors[1] }}>{match.away.short_name}</strong>
          </div>
          <span className="radar-speed">Ritmo padrão</span>
        </div>
        {!penaltyCam && (
          <div className="radar-action" data-action={current?.kind} aria-live="polite">
            <div>
              <span
                className="radar-possession-dot"
                style={{ background: colors[activeTeam === match.home.id ? 0 : 1] }}
              />
              <strong>{current ? actionLabel(current) : phase}</strong>
              {current && current.distance > 0 && !placement(current) && (
                <small>{current.distance} m</small>
              )}
            </div>
            {current ? (
              <PlayNames action={current} teams={teams} />
            ) : (
              <span>
                <CircleDot size={13} />
                {match.status === 'scheduled'
                  ? 'Tudo pronto para a bola rolar'
                  : owner
                    ? `${owner.number} · ${owner.name}`
                    : possession.name}
              </span>
            )}
          </div>
        )}
        <div
          className="radar-canvas-shell"
          role="group"
          aria-label={
            penaltyCam
              ? 'Câmera do pênalti'
              : `Simulação 2D de ${match.home.name} contra ${match.away.name}. ${phase}. ${owner ? `Bola com ${owner.name}.` : ''} Minuto ${match.minute}.`
          }
        >
          <div
            ref={container}
            className="radar-canvas"
            style={{ display: penaltyCam ? 'none' : undefined }}
          />
          {penaltyCam && <PenaltyScene match={match} motion={motion} />}
          <div
            className="radar-attack-direction"
            aria-hidden="true"
            style={{ display: penaltyCam ? 'none' : undefined }}
          >
            <span>{match.home.short_name}</span>
            <MoveRight
              size={16}
              className={match.minute > 45 + (match.first_half_added ?? 0) ? 'reverse' : ''}
            />
            <span>{match.away.short_name}</span>
          </div>
          {match.status === 'scheduled' && (
            <div className="radar-pregame">
              <CircleDot size={20} />
              <strong>O palco está pronto.</strong>
              <span>Inicie a partida para acompanhar as jogadas.</span>
            </div>
          )}
        </div>
      </div>
      <div className="radar-details">
        {!penaltyCam && match.frame && (
          <div className="radar-sequence">
            <div className="sequence-title">
              <Route size={14} /> Últimas jogadas <span>{phase}</span>
            </div>
            <ol aria-label="Sequência de jogadas">
              {plays.map(({ minute, index, action }, i) => {
                const side = action.team_id === match.home.id ? 0 : 1
                return (
                  <li
                    key={minute + '-' + index}
                    className={i === 0 && current ? 'current' : ''}
                    data-kind={action.kind}
                  >
                    <time>{matchMinute(minute, match.first_half_added)}</time>
                    <b style={{ color: colors[side] }}>{teams[side].short_name}</b>
                    <PlayNames action={action} teams={teams} />
                    <span>{actionLabel(action, minute)}</span>
                    <small>
                      {action.distance > 0 && !placement(action) ? `${action.distance} m` : ''}
                    </small>
                  </li>
                )
              })}
              {!plays.length && (
                <li className="sequence-empty">Acompanhe os passes e as finalizações aqui.</li>
              )}
            </ol>
          </div>
        )}
        {!penaltyCam && (
          <div className="radar-legend">
            {[match.home, match.away].map((team, i) => (
              <span key={team.id}>
                <i
                  style={{ background: colors[i], borderColor: i === 0 ? '#ffffff' : '#16243b' }}
                />
                <strong>{team.short_name}</strong>
                <small>{i === 0 ? 'Mandante' : 'Visitante'}</small>
              </span>
            ))}
            <span className="radar-ball-legend">
              <i />
              Bola
            </span>
          </div>
        )}
        {stats && !penaltyCam && (
          <div className="radar-possession">
            <div>
              <b>{stats[0].possession}%</b>
              <span>POSSE DE BOLA</span>
              <b>{stats[1].possession}%</b>
            </div>
            <div className="radar-possession-bar">
              <i style={{ width: `${stats[0].possession}%`, background: colors[0] }} />
              <i style={{ width: `${stats[1].possession}%`, background: colors[1] }} />
            </div>
          </div>
        )}
        <div className="radar-controls">
          <div className="radar-view-options">
            {!penaltyCam && (
              <>
                <button type="button" aria-pressed={names} onClick={() => setNames(!names)}>
                  <Users size={14} />
                  Nomes
                </button>
                <button type="button" aria-pressed={trail} onClick={() => setTrail(!trail)}>
                  <Route size={14} />
                  Trajetória
                </button>
              </>
            )}
            <button
              type="button"
              aria-pressed={motion}
              onClick={() => setMotion(!motion)}
              aria-label="Animar movimentação no campo"
            >
              <Activity size={14} />
              Animar
            </button>
            <button type="button" onClick={fullscreen} aria-label="Ampliar campo em tela cheia">
              <Expand size={14} />
              <span>Ampliar</span>
            </button>
          </div>
          {!penaltyCam && (
            <select
              aria-label="Destacar jogador no campo"
              value={selected}
              onChange={(event) => {
                const key = event.target.value
                setSelected(key)
                for (const team of [match.home, match.away]) {
                  const player = team.players.find((p) => `${team.id}:${p.id}` === key)
                  if (player) onSelect(team, player)
                }
              }}
            >
              <option value="">Destacar jogador</option>
              {[match.home, match.away].map((team, side) => (
                <optgroup key={team.id} label={team.name}>
                  {snapshot.fields[side].map((entry) => {
                    const player = team.players.find((p) => p.id === entry.id)
                    return player ? (
                      <option key={player.id} value={`${team.id}:${player.id}`}>
                        {player.number} · {player.name}
                      </option>
                    ) : null
                  })}
                </optgroup>
              ))}
            </select>
          )}
        </div>
        {fullscreenError && (
          <p className="help-text" role="status">
            {fullscreenError}
          </p>
        )}
        <p className="radar-footnote">
          {penaltyCam
            ? 'Use “Rever cobrança” no minuto a minuto para assistir de novo.'
            : 'Jogadas reconstruídas em 2D · Distâncias estimadas. Toque em um jogador para ver os detalhes.'}
        </p>
      </div>
    </div>
  )
}
