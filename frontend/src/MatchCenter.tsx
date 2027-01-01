import { teamKit } from './TeamKits'
import PreMatchLineupModal, { affectedTeamsForMatch } from './PreMatchLineupModal'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowDownUp,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Activity,
  FastForward,
  Flag,
  HeartPulse,
  LayoutGrid,
  BarChart3,
  CircleDot,
  Pause,
  Play,
  Radio,
  Trophy,
  Users,
} from 'lucide-react'
import { api, post } from './api'
import { Crest, Empty, Modal } from './components'
import PenaltyScene, { useBroadcastMatch } from './PenaltyScene'
import { MatchLineups, MatchPitch } from './MatchPitch'
import { CardIcon, FootballIcon, PlayerKit, matchMinute } from './MatchSymbols'
import type { Bootstrap, League, Match, MatchEvent, Team } from './types'
import { useAuth } from './AuthContext'
import { matchColors } from './matchColors'
import MatchChanges, { type MatchChangePayload } from './MatchChanges'
import { CrowdControl, MatchMoment, useMatchAtmosphere } from './MatchAtmosphere'
import ShootoutBoard from './ShootoutBoard'
import './lineups-board.css'
import useMatchPlayback from './useMatchPlayback'
import type { LiveGame } from './CompactScoreboard'

const eventNames: Record<string, string> = {
  goal: 'GOL',
  yellow: 'CARTÃO AMARELO',
  red: 'CARTÃO VERMELHO',
  substitution: 'SUBSTITUIÇÃO',
  penalty: 'PÊNALTI MARCADO',
  penalty_miss: 'PÊNALTI PERDIDO',
  injury: 'LESÃO',
  halftime: 'INTERVALO',
  fulltime: 'APITO FINAL',
  kickoff: 'BOLA ROLANDO',
  added_time: 'ACRÉSCIMOS',
  save: 'DEFESA',
  shot: 'FINALIZAÇÃO',
  corner: 'ESCANTEIO',
  foul: 'FALTA MARCADA',
  offside: 'IMPEDIMENTO',
  throw_in: 'ARREMESSO LATERAL',
  abandoned: 'ENCERRADO',
  tackle: 'DESARME',
  shootout_start: 'DECISÃO POR PÊNALTIS',
  shootout_goal: 'COBRANÇA CONVERTIDA',
  shootout_miss: 'COBRANÇA PERDIDA',
  shootout_ready: 'PREPARAÇÃO DA COBRANÇA',
  tactical_change: 'ALTERAÇÃO TÁTICA',
}
/** Only the match milestones requested for the minute-by-minute feed. */
const keyMoments = new Set([
  'kickoff',
  'substitution',
  'goal',
  'yellow',
  'red',
  'penalty',
  'penalty_miss',
  'added_time',
  'halftime',
  'fulltime',
  'abandoned',
  'shootout_start',
  'shootout_goal',
  'shootout_miss',
])

export default function MatchCenter({
  id,
  data,
  league,
  onBack,
  onOpen,
  onFinished,
  notify,
  onScoreVisibility,
  onBroadcastScore,
}: {
  id: number
  data: Bootstrap
  league: League | null
  onBack: (friendly?: boolean) => void
  onOpen: (id: number) => void
  onFinished: () => void
  notify: (text: string, error?: boolean) => void
  onScoreVisibility: (hidden: boolean) => void
  onBroadcastScore?: (score: LiveGame | null) => void
}) {
  const { user, requireLogin } = useAuth()
  const scoreboardRef = useRef<HTMLElement | null>(null)
  const [game, setMatch] = useState<Match | null>(null)
  const [motion, setMotion] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [immediateResult, setImmediateResult] = useState(false)
  const playback = useMatchPlayback(game, immediateResult)
  const match = useBroadcastMatch(playback, motion)
  const inPenalty = !!match?.frame?.tracking?.penalty
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState('overview')
  const atmosphere = useMatchAtmosphere(match, motion)
  const [showChanges, setShowChanges] = useState(false)
  const [showPreMatch, setShowPreMatch] = useState(false)
  const [resumeOnApply, setResumeOnApply] = useState(false)
  const matchViewRef = useRef<HTMLDivElement>(null)
  const finished = useRef(false)
  const receivedMinute = useRef(-1)
  const revision = useRef(0)
  const commandPending = useRef(false)
  const callbacks = useRef({ onFinished })
  callbacks.current = { onFinished }
  useEffect(() => {
    onBroadcastScore?.(
      match?.status === 'live'
        ? {
            id: match.id,
            league_id: match.league_id,
            minute: match.minute,
            paused: match.paused,
            first_half_added: match.first_half_added,
            home: match.home,
            away: match.away,
            home_score: match.home_score,
            away_score: match.away_score,
            shootout: match.frame?.shootout ?? null,
          }
        : null,
    )
  }, [
    match?.id,
    match?.status,
    match?.minute,
    match?.paused,
    match?.home_score,
    match?.away_score,
    match?.frame?.shootout?.[0],
    match?.frame?.shootout?.[1],
    onBroadcastScore,
  ])
  useEffect(() => () => onBroadcastScore?.(null), [onBroadcastScore])
  useEffect(() => {
    if (match?.status === 'finished' && !finished.current) {
      finished.current = true
      callbacks.current.onFinished()
    }
  }, [match?.status])
  useEffect(() => {
    if (!match || !scoreboardRef.current) return
    const observer = new IntersectionObserver(
      ([entry]) => onScoreVisibility(!inPenalty && entry.boundingClientRect.bottom <= 8),
      { rootMargin: '-8px 0px 0px 0px', threshold: 0 },
    )
    observer.observe(scoreboardRef.current)
    return () => {
      observer.disconnect()
      onScoreVisibility(false)
    }
  }, [match?.id, onScoreVisibility, inPenalty])
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    finished.current = false
    setShowChanges(false)
    setImmediateResult(false)
    setMatch(null)
    receivedMinute.current = -1
    async function poll() {
      const requestRevision = revision.current
      let delay = 1000
      try {
        let game = await api<Match>(`/matches/${id}`)
        if (receivedMinute.current >= 0 && game.minute - receivedMinute.current > 10) {
          game = await api<Match>(`/matches/${id}?after_minute=${receivedMinute.current}`)
        }
        if (!active) return
        if (requestRevision === revision.current && !commandPending.current) {
          if (game.status === 'live' && !game.paused && game.step_seconds) {
            const untilNext = (1 - (game.frame_progress ?? 0)) * game.step_seconds * 1000
            delay = Math.max(180, Math.min(800, untilNext + 15))
          }
          setMatch(game)
          receivedMinute.current = game.minute
          setError('')
          if (game.status === 'finished') return
        }
      } catch (e) {
        if (active) setError((e as Error).message)
      }
      if (active) timer = setTimeout(poll, delay)
    }
    poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [id])
  async function action(type: string, openEditor = false, lineups?: Record<string, string[]>) {
    if (!user) {
      requireLogin(() => {})
      return
    }
    if (!match || busy) return
    if (type === 'finish' && game?.status === 'finished') {
      setImmediateResult(true)
      return
    }
    atmosphere.unlock()
    if (type === 'start' && !lineups && affectedTeamsForMatch(match).length > 0) {
      setShowPreMatch(true)
      return
    }
    revision.current += 1
    commandPending.current = true
    setBusy(true)
    try {
      const updated =
        type === 'start'
          ? await post<Match>(`/matches/${id}/start`, {
              lineups,
            })
          : await post<Match>(`/matches/${id}/control`, { action: type })
      if (type === 'finish') setImmediateResult(true)
      if (type === 'start') receivedMinute.current = updated.minute
      setMatch(updated)
      setShowPreMatch(false)
      if (openEditor && updated.paused && updated.minute < (updated.regular_duration ?? 93)) {
        setResumeOnApply(true)
        setShowChanges(true)
      }
      if (type === 'resume') setShowChanges(false)
      if (updated.status === 'finished' && !finished.current) {
        finished.current = true
        callbacks.current.onFinished()
      }
    } catch (e) {
      notify((e as Error).message, true)
    } finally {
      revision.current += 1
      commandPending.current = false
      setBusy(false)
    }
  }
  function closeEditor() {
    setShowChanges(false)
    requestAnimationFrame(() => matchViewRef.current?.scrollIntoView({ block: 'start' }))
  }
  async function applyChanges(payload: MatchChangePayload[]) {
    revision.current += 1
    commandPending.current = true
    setBusy(true)
    try {
      const updated = await post<Match>(
        `/matches/${id}/changes${resumeOnApply ? '?resume=true' : ''}`,
        payload,
      )
      setMatch(updated)
      closeEditor()
      notify(
        resumeOnApply
          ? 'Alterações aplicadas. Bola rolando!'
          : 'Alterações aplicadas. A partida continua pausada.',
      )
    } finally {
      revision.current += 1
      commandPending.current = false
      setBusy(false)
    }
  }
  if (!match) return <div className="loading-state">{error || 'Preparando o gramado…'}</div>
  const live = match.status === 'live',
    done = match.status === 'finished'
  const friendly = match.stage === 'friendly'
  const nextId = friendly ? null : league?.next_match_id
  const inShootout = match.events.some((e) => e.type === 'shootout_start')
  const canEdit =
    !!user &&
    live &&
    game?.status === 'live' &&
    !inShootout &&
    match.minute < (match.regular_duration ?? 93)
  const editing = showChanges && canEdit && !!match.paused
  const visibleEvents = match.events.filter((e) => keyMoments.has(e.type))
  const latestAdded = match.events.filter((e) => e.type === 'added_time').at(-1)
  const addedTime =
    live &&
    latestAdded &&
    match.minute >= latestAdded.minute &&
    (latestAdded.period === 2 || match.minute <= 45 + (match.first_half_added ?? 0))
      ? latestAdded.added_minutes
      : null
  const winner = match.winner_id === match.home_id ? match.home : match.away
  return (
    <div className="match-broadcast">
      <div className="page-heading match-heading">
        <div>
          <button className="text-button back" onClick={() => onBack(friendly)}>
            <ArrowLeft size={15} />
            {friendly ? 'Voltar aos amistosos' : 'Voltar à liga'}
          </button>
          <span className="eyebrow broadcast-eyebrow">MATCHDAY · CENTRAL DA PARTIDA</span>
          <h1>É aqui que tudo acontece.</h1>
          <p>
            {friendly
              ? 'Amistoso'
              : ['knockout', 'third_place'].includes(match.stage)
                ? match.stage_label
                : match.stage === 'groups'
                  ? `Grupo ${match.group_name} · Rodada ${match.round}`
                  : `Rodada ${match.round}`}
            <span className="dot-sep">·</span>
            {(match.leg_count || 1) === 2 && (
              <>
                {match.leg === 2 ? 'Volta' : 'Ida'}
                <span className="dot-sep">·</span>
              </>
            )}
            {match.neutral ? 'Campo neutro' : match.home.stadium || 'Estádio do mandante'}
          </p>
        </div>
        <span className={`status-pill ${live ? 'live' : ''}`}>
          <i />
          {live ? (match.paused ? 'PARTIDA PAUSADA' : 'AO VIVO') : done ? 'ENCERRADO' : 'PRÉ-JOGO'}
        </span>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          Conexão interrompida. Tentando reconectar… {error}
        </div>
      )}
      <section
        ref={scoreboardRef}
        className={`scoreboard panel broadcast-scoreboard ${live ? 'is-live' : ''}`}
      >
        <div className="broadcast-lights" aria-hidden="true" />
        {match.aggregate && (
          <div className="aggregate-banner">
            <span>PLACAR AGREGADO</span>
            <strong>
              {match.home.short_name} {match.aggregate[0]} × {match.aggregate[1]}{' '}
              {match.away.short_name}
            </strong>
            <small>
              Ida: {match.first_leg_score?.[0]} × {match.first_leg_score?.[1]} · sem gol qualificado
            </small>
          </div>
        )}
        <div className="scoreboard-top">
          <span>
            <Trophy size={14} />
            {match.competition.name}
            {!friendly && (
              <>
                <i />
                {match.competition.edition}ª edição
              </>
            )}
          </span>
          <span>
            <Radio size={13} />
            {done ? 'RESUMO DA PARTIDA' : live ? 'TRANSMISSÃO AO VIVO' : 'PRÉ-JOGO'}
          </span>
        </div>
        <div className="scoreboard-main">
          <div className="scoreboard-team">
            <Crest team={match.home} size={78} />
            <h2>{match.home.name}</h2>
            <small>MANDANTE · {match.home.formation}</small>
          </div>
          <div className="scoreboard-center">
            <span className={`match-clock ${live && !match.paused ? 'ticking' : ''}`}>
              {done
                ? 'FIM DE JOGO'
                : inShootout
                  ? 'PÊNALTIS'
                  : matchMinute(match.minute, match.first_half_added)}
              {addedTime && !inShootout ? (
                <small className="added-time-chip">+{addedTime} MIN</small>
              ) : null}
            </span>
            <div className="big-score">
              <span>{match.home_score}</span>
              <i>:</i>
              <span>{match.away_score}</span>
            </div>
            {(match.frame?.shootout || match.shootout_home !== null) && (
              <span className="shootout-score">
                Pênaltis: {match.frame?.shootout?.[0] ?? match.shootout_home} ×{' '}
                {match.frame?.shootout?.[1] ?? match.shootout_away}
              </span>
            )}
            <span className="score-period">
              {done
                ? 'Resultado confirmado'
                : match.paused
                  ? 'Relógio pausado'
                  : match.status === 'scheduled'
                    ? 'Aguardando o apito inicial'
                    : inShootout
                      ? 'Decisão por pênaltis'
                      : match.minute <= 45 + (match.first_half_added ?? 0)
                        ? 'PRIMEIRO TEMPO'
                        : 'SEGUNDO TEMPO'}
            </span>
          </div>
          <div className="scoreboard-team">
            <Crest team={match.away} size={78} />
            <h2>{match.away.name}</h2>
            <small>VISITANTE · {match.away.formation}</small>
          </div>
        </div>
        <div className="scoreboard-scorers">
          {[match.home, match.away].map((t) => {
            const scorers = t.players.filter((p) =>
              match.events.some(
                (e) => e.type === 'goal' && e.team_id === t.id && e.player_id === p.id,
              ),
            )
            const expelled = t.players.filter((p) =>
              match.events.some(
                (e) => e.type === 'red' && e.team_id === t.id && e.player_id === p.id,
              ),
            )
            return (
              <div key={t.id} className="team-scorers" aria-label={`Gols e expulsões de ${t.name}`}>
                <FootballIcon size={14} />
                <div>
                  {scorers.length ? (
                    scorers.map((p) => (
                      <span key={`g-${p.id}`} className="team-scorer-line">
                        <i className="team-scorer-glyph" aria-hidden="true" />
                        <b>{p.number}</b>
                        <strong>{p.name}</strong>
                        <small>
                          {match.events
                            .filter(
                              (e) =>
                                e.type === 'goal' && e.team_id === t.id && e.player_id === p.id,
                            )
                            .map(
                              (e) =>
                                `${matchMinute(e.minute, match.first_half_added)}${e.penalty ? ' (P)' : ''}`,
                            )
                            .join(', ')}
                        </small>
                      </span>
                    ))
                  ) : (
                    <small>
                      {match.status === 'scheduled'
                        ? 'Os autores dos gols aparecem aqui'
                        : 'Ainda sem gols'}
                    </small>
                  )}
                  {expelled.map((p) => {
                    const card = match.events.find(
                      (e) => e.type === 'red' && e.team_id === t.id && e.player_id === p.id,
                    )!
                    return (
                      <span key={`r-${p.id}`} className="team-scorer-line team-scorer-red">
                        <i className="team-scorer-glyph" aria-hidden="true">
                          <CardIcon red size={12} />
                        </i>
                        <b>{p.number}</b>
                        <strong>{p.name}</strong>
                        <small>{matchMinute(card.minute, match.first_half_added)}</small>
                      </span>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <div className="match-progress">
          <i style={{ width: `${Math.min(100, (match.minute / match.duration) * 100)}%` }} />
        </div>
        <div className="match-controls">
          {!done && <CrowdControl atmosphere={atmosphere} />}
          {match.status === 'scheduled' ? (
            <>
              <span className="control-message">
                <Radio size={14} />
                {nextId === id
                  ? 'Tudo pronto para o apito inicial.'
                  : 'Aguarde os jogos anteriores do calendário.'}
              </span>
              <button
                className="button button-primary"
                disabled={busy || nextId !== id}
                onClick={() => action('start')}
              >
                <Play size={15} />
                {busy ? 'Preparando…' : 'Simular jogo'}
              </button>
            </>
          ) : live ? (
            <>
              <button
                className="button button-secondary button-small"
                disabled={busy || editing || game?.status === 'finished'}
                onClick={() => action(match.paused ? 'resume' : 'pause')}
              >
                {match.paused ? <Play size={14} /> : <Pause size={14} />}{' '}
                {match.paused ? 'Continuar' : 'Pausar'}
              </button>
              <span className="clock-help">Ritmo padrão · Jogadas completas</span>
              {canEdit && !editing && (
                <button
                  type="button"
                  className="button button-secondary button-small"
                  disabled={busy}
                  onClick={() => {
                    if (!match.paused) void action('pause', true)
                    else {
                      setResumeOnApply(false)
                      setShowChanges(true)
                    }
                  }}
                >
                  <ArrowLeftRight size={15} /> Alterar equipe
                </button>
              )}
              <button
                className="button button-ghost button-small finish-button"
                disabled={busy || editing}
                onClick={() => action('finish')}
              >
                Ir ao resultado
                <FastForward size={14} />
              </button>
            </>
          ) : (
            <>
              <span className="result-message">
                <Trophy size={17} />
                {match.stage === 'knockout'
                  ? match.leg_count === 2 && match.leg === 1
                    ? 'Jogo de ida encerrado. A decisão será na volta.'
                    : `${winner.name} ${match.stage_label === 'Final' ? 'é campeão!' : 'avança de fase.'}`
                  : match.stage === 'third_place'
                    ? `${winner.name} conquista o terceiro lugar.`
                    : match.home_score === match.away_score
                      ? 'Um ponto para cada lado.'
                      : `${match.home_score > match.away_score ? match.home.name : match.away.name} fica com os três pontos.`}
              </span>
              {nextId && nextId !== id && (
                <button
                  className="button button-primary button-small"
                  onClick={() => onOpen(nextId)}
                >
                  Próximo jogo
                  <ArrowRight size={14} />
                </button>
              )}
            </>
          )}
        </div>
        {match.status === 'scheduled' && (
          <p className="duration-note">
            Cada minuto da partida dura um segundo. Os pênaltis mantêm a câmera em ritmo lento.
          </p>
        )}
      </section>
      <div
        ref={matchViewRef}
        className="broadcast-navigation"
        role="tablist"
        aria-label="Visualização da partida"
      >
        {[
          { id: 'overview', name: 'Visão geral', icon: LayoutGrid },
          { id: 'simulation', name: 'Simulação', icon: CircleDot },
          { id: 'lineups', name: 'Escalações', icon: Users },
          { id: 'stats', name: 'Estatísticas', icon: BarChart3 },
          { id: 'ratings', name: 'Notas', icon: Trophy },
        ].map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={view === tab.id}
            onClick={() => {
              atmosphere.unlock()
              setView(tab.id)
            }}
          >
            <tab.icon size={16} />
            {tab.name}
            {tab.id === 'ratings' && done && <i />}
          </button>
        ))}
        <span>
          <Radio size={12} />
          {done ? 'DADOS FINAIS' : 'DADOS EM TEMPO REAL'}
        </span>
      </div>
      {editing && (
        <MatchChanges
          key={match.id + ':' + match.minute + ':' + game?.events.length}
          match={game ?? match}
          formations={data.formations}
          onApply={applyChanges}
          busy={busy}
          resume={resumeOnApply}
          onCancel={() => {
            if (resumeOnApply) void action('resume')
            closeEditor()
          }}
        />
      )}
      {showPreMatch && match.status === 'scheduled' && (
        <PreMatchLineupModal
          match={match}
          formations={data.formations}
          busy={busy}
          onClose={() => setShowPreMatch(false)}
          onConfirm={(lineups) => void action('start', false, lineups)}
        />
      )}
      <div className="broadcast-tab-panel" hidden={view !== 'overview'}>
        <MatchTimeline match={match} visibleEvents={visibleEvents} />
      </div>
      <div className="broadcast-tab-panel broadcast-simulation-view" hidden={view !== 'simulation'}>
        <div className="broadcast-pitch-stage">
          <MatchPitch
            match={match}
            formations={data.formations}
            motion={motion}
            setMotion={setMotion}
          />
        </div>
      </div>
      <MatchMoment match={match} atmosphere={atmosphere} />
      {view === 'stats' && <MatchStats match={match} />}
      {view === 'lineups' && <MatchLineups match={match} formations={data.formations} />}
      {view === 'ratings' && <MatchRatings match={match} />}
    </div>
  )
}

function MatchTimeline({ match, visibleEvents }: { match: Match; visibleEvents: MatchEvent[] }) {
  return (
    <section className="panel timeline-panel broadcast-timeline broadcast-feed-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">LANCE A LANCE</span>
          <h2>
            <Activity size={17} />
            Minuto a minuto
          </h2>
        </div>
        <span className="timeline-curated">MOMENTOS DO JOGO</span>
      </div>
      {match.shootout_home !== null && <ShootoutBoard match={match} />}
      <div className="timeline timeline-split">
        {visibleEvents.length ? (
          visibleEvents
            .map((event, index) => ({ event, index }))
            .reverse()
            .map(({ event, index }) => {
              const isHome = event.team_id === match.home_id
              const isAway = event.team_id === match.away_id
              const team = isHome ? match.home : isAway ? match.away : undefined
              const minuteLabel = event.type.startsWith('shootout')
                ? 'PEN'
                : matchMinute(event.minute, match.first_half_added)
              if (!isHome && !isAway) {
                return (
                  <div key={`${event.minute}-${index}`} className="timeline-split-neutral">
                    <EventRow match={match} event={event} team={team} split />
                  </div>
                )
              }
              return (
                <div key={`${event.minute}-${index}`} className="timeline-split-row">
                  <div className="timeline-split-cell is-home">
                    {isHome && (
                      <EventRow match={match} event={event} team={team} away={false} split />
                    )}
                  </div>
                  <div className="timeline-split-minute">{minuteLabel}</div>
                  <div className="timeline-split-cell is-away">
                    {isAway && <EventRow match={match} event={event} team={team} away split />}
                  </div>
                </div>
              )
            })
        ) : (
          <Empty
            title="Tudo pronto para a bola rolar"
            text="Acompanhe gols, cartões, substituições, pênaltis, acréscimos e os apitos da partida."
          />
        )}
      </div>
    </section>
  )
}

function EventRow({
  match,
  event,
  team,
  away = false,
  split = false,
}: {
  match: Match
  event: MatchEvent
  team?: Team
  away?: boolean
  split?: boolean
}) {
  const [replay, setReplay] = useState(false)
  const p = team?.players.find((p) => p.id === event.player_id)
  const outgoing = team?.players.find((p) => p.id === event.out_id)
  const goal = event.type === 'goal'
  const sub = event.type === 'substitution'
  const icon =
    goal || event.type === 'shootout_goal' ? (
      <FootballIcon size={19} />
    ) : event.type === 'yellow' ? (
      <CardIcon size={16} />
    ) : event.type === 'red' ? (
      <CardIcon red size={16} />
    ) : sub ? (
      <ArrowDownUp size={18} />
    ) : event.type === 'injury' ? (
      <HeartPulse size={17} />
    ) : (
      <Activity size={16} />
    )
  return (
    <article className={`event event-${event.type} ${split ? 'event-split' : ''}`}>
      {!split && (
        <span className="event-minute">
          {event.type.startsWith('shootout')
            ? 'PEN'
            : matchMinute(event.minute, match.first_half_added)}
        </span>
      )}
      <span className="event-icon">{icon}</span>
      <div className="event-body">
        <div className="event-type">
          {eventNames[event.type] || 'LANCE'}
          {goal && event.penalty && <small>PÊNALTI</small>}
          {team && <span style={{ color: team.color }}>{team.short_name}</span>}
        </div>
        {sub ? (
          <div className="substitution-players">
            <div className="sub-enter">
              <ArrowUpRight size={14} />
              {p && team && (
                <PlayerKit
                  kit={teamKit(team, away)}
                  player={p}
                  color={team.color}
                  teamId={team.id}
                  markers={false}
                />
              )}
              <span>
                <small>ENTRA</small>
                <strong>{event.player_name}</strong>
              </span>
            </div>
            <div className="sub-leave">
              <ArrowDownLeft size={14} />
              {outgoing && team && (
                <PlayerKit
                  kit={teamKit(team, away)}
                  player={outgoing}
                  color={team.color}
                  teamId={team.id}
                  markers={false}
                />
              )}
              <span>
                <small>SAI</small>
                <strong>{event.out_name}</strong>
              </span>
            </div>
          </div>
        ) : p && team ? (
          <div className="event-actor">
            <PlayerKit
              kit={teamKit(team, away)}
              player={p}
              color={team.color}
              teamId={team.id}
              markers={false}
            />
            <div>
              <strong>{p.name}</strong>
              <p>
                {goal
                  ? event.assist_name
                    ? `Assistência de ${event.assist_name}`
                    : 'Finalização sem assistência registrada'
                  : event.type === 'yellow'
                    ? 'Advertido com cartão amarelo.'
                    : event.type === 'red'
                      ? 'Expulso com cartão vermelho.'
                      : event.text}
              </p>
            </div>
          </div>
        ) : (
          <p>{event.text}</p>
        )}
        {event.kick && (
          <button type="button" className="kick-replay" onClick={() => setReplay(true)}>
            <Play size={13} /> Rever cobrança
          </button>
        )}
        {sub && event.reason && (
          <div className="substitution-reason">
            <p>{event.reason}.</p>
            {event.out_energy !== undefined && (
              <small>
                {event.out_name} saiu com {event.out_energy}% de energia.
              </small>
            )}
          </div>
        )}
        {event.kick && replay && (
          <Modal title="Replay do pênalti" onClose={() => setReplay(false)}>
            <PenaltyScene
              match={match}
              motion={!window.matchMedia('(prefers-reduced-motion: reduce)').matches}
              replay={event.kick}
            />
          </Modal>
        )}
      </div>
    </article>
  )
}

function MatchStats({ match }: { match: Match }) {
  const colors = matchColors(match)
  return (
    <div className="broadcast-stats-view">
      <div className="broadcast-quick-stats">
        {[
          ['shots', 'Finalizações'],
          ['on_target', 'No alvo'],
          ['possession', 'Posse de bola'],
          ['corners', 'Escanteios'],
        ].map(([key, label]) => (
          <div key={key}>
            <b style={{ color: colors[0] }}>
              {match.frame?.stats[0][key] ?? (key === 'possession' ? 50 : 0)}
              {key === 'possession' ? '%' : ''}
            </b>
            <span>{label}</span>
            <b style={{ color: colors[1] }}>
              {match.frame?.stats[1][key] ?? (key === 'possession' ? 50 : 0)}
              {key === 'possession' ? '%' : ''}
            </b>
          </div>
        ))}
      </div>
      <MatchNumbers match={match} />
    </div>
  )
}

function MatchNumbers({ match }: { match: Match }) {
  const colors = matchColors(match)
  const stats = [
    ['possession', 'Posse de bola', '%'],
    ['shots', 'Finalizações', ''],
    ['on_target', 'No alvo', ''],
    ['xg', 'Gols esperados (xG)', ''],
    ['saves', 'Defesas', ''],
    ['corners', 'Escanteios', ''],
    ['fouls', 'Faltas', ''],
    ['yellow', 'Cartões amarelos', ''],
    ['red', 'Cartões vermelhos', ''],
    ['substitutions', 'Substituições', ''],
  ]
  return (
    <section className="panel match-stats broadcast-numbers">
      <div className="section-heading">
        <div>
          <span className="eyebrow">O JOGO EM NÚMEROS</span>
          <h2>Além do placar</h2>
        </div>
        <div className="numbers-crests">
          <Crest team={match.home} size={23} />
          <span>×</span>
          <Crest team={match.away} size={23} />
        </div>
      </div>
      {stats.map(([key, label, suffix]) => {
        const a = match.frame?.stats[0][key] ?? (key === 'possession' ? 50 : 0),
          b = match.frame?.stats[1][key] ?? (key === 'possession' ? 50 : 0)
        const share = a + b ? (a / (a + b)) * 100 : 50
        return (
          <div className="match-stat" key={key}>
            <div>
              <b style={{ color: colors[0] }}>
                {a}
                {suffix}
              </b>
              <span>{label}</span>
              <b style={{ color: colors[1] }}>
                {b}
                {suffix}
              </b>
            </div>
            <div className="comparison-bar">
              <i style={{ width: `${share}%`, background: colors[0] }} />
              <i style={{ width: `${100 - share}%`, background: colors[1] }} />
            </div>
          </div>
        )
      })}
    </section>
  )
}

function MatchRatings({ match }: { match: Match }) {
  const done = match.status === 'finished'
  const best = match.player_ratings[0]
  return (
    <section className="panel player-ratings-panel">
      <div className="section-heading">
        <div>
          <h2>
            <Trophy size={17} />
            Notas da partida
          </h2>
          <p>
            {done
              ? 'Avaliação final de cada jogador que entrou em campo.'
              : 'Avaliações ao vivo, baseadas apenas nos lances já disputados.'}
          </p>
        </div>
        <span className="tag">ESCALA DE 1 A 10</span>
      </div>
      {!best ? (
        <Empty
          title="As notas começam no apito inicial"
          text="Acompanhe o desempenho individual após iniciar a partida."
        />
      ) : (
        <>
          {done && (
            <div className="man-of-match">
              <Trophy size={28} />
              <div>
                <small>MELHOR EM CAMPO</small>
                <strong>{best.name}</strong>
                <span>{best.team_id === match.home_id ? match.home.name : match.away.name}</span>
              </div>
              <b>{best.rating.toFixed(1)}</b>
            </div>
          )}
          <div className="rating-teams-grid">
            {[match.home, match.away].map((t) => (
              <div key={t.id}>
                <h3>
                  <Crest team={t} size={26} />
                  {t.name}
                </h3>
                <div className="ratings-list">
                  {match.player_ratings
                    .filter((p) => p.team_id === t.id)
                    .map((p) => {
                      const player = t.players.find((player) => player.id === p.id)
                      return (
                        <div className="player-rating-row" key={p.id}>
                          {player && (
                            <PlayerKit
                              player={player}
                              kit={teamKit(t, t.id === match.away.id)}
                              color={t.color}
                              teamId={t.id}
                              events={match.events}
                            />
                          )}
                          <span>
                            <strong>{p.name}</strong>
                            <small>
                              {p.position} · {p.minutes} minutos
                            </small>
                          </span>
                          <b
                            className={`match-rating ${p.rating >= 7.5 ? 'great' : p.rating < 5.5 ? 'poor' : ''}`}
                          >
                            {p.rating.toFixed(1)}
                          </b>
                        </div>
                      )
                    })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
