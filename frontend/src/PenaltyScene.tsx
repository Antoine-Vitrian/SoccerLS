import { memo, useEffect, useId, useState } from 'react'
import { Crosshair, RotateCcw, Shield } from 'lucide-react'
import type { Match, Penalty } from './types'
import { matchColors } from './matchColors'
import ShootoutBoard from './ShootoutBoard'
import './penalties.css'

const clamp = (v: number) => Math.max(0, Math.min(1, v))
const ease = (v: number) => v * v * (3 - 2 * v)
const direction = (n: number) => (n < 0 ? 'Esquerda' : n > 0 ? 'Direita' : 'Centro')

const timing = (runUp: boolean) =>
  runUp ? { contact: 0.42, impact: 0.65 } : { contact: 0.04, impact: 0.43 }

// The field contact finishes before the dedicated penalty camera starts its clock.
export function penaltyOffset(game: Match | null) {
  const tracking = game?.frame?.tracking
  if (!tracking?.penalty || tracking.penalty.shootout) return 0
  const actions = tracking.actions ?? []
  const contact = actions.findIndex((action) => action.kind === 'foul')
  if (contact < 0) return 0
  const weights = actions.map((action) => action.duration || 1)
  const contactProgress =
    weights.slice(0, contact + 1).reduce((sum, weight) => sum + weight, 0) /
    Math.max(
      0.01,
      weights.reduce((sum, weight) => sum + weight, 0),
    )
  const camera = tracking.penalty.stage === 'result' ? 5.5 : 4.5
  return Math.max(0, Math.min(contactProgress, 1 - camera / (game?.step_seconds ?? camera)))
}

// The server commits events at the start of the frame. Reveal goals at impact.
export function useBroadcastMatch(game: Match | null, motion: boolean) {
  const [revealed, setRevealed] = useState('')
  const kick = game?.frame?.tracking?.penalty
  const minute = game?.minute ?? -1
  const revealKey = `${game?.id}:${minute}`
  const paused = game?.paused
  const actions = game?.frame?.tracking?.actions ?? []
  const goalIndex = actions.findIndex((action) => action.kind === 'goal')
  const openGoal =
    !kick && goalIndex >= 0
      ? game?.events.find((event) => event.minute === minute && event.type === 'goal')
      : undefined
  const weights = actions.map((action) => action.duration || 1)
  const goalImpact =
    goalIndex >= 0
      ? (weights.slice(0, goalIndex).reduce((sum, value) => sum + value, 0) +
          weights[goalIndex] * 0.97) /
        weights.reduce((sum, value) => sum + value, 0)
      : 0
  const offset = penaltyOffset(game)
  const penaltyImpact = offset + (1 - offset) * timing(!kick?.shootout).impact
  const remaining =
    kick?.stage === 'result' || openGoal
      ? ((openGoal ? goalImpact : penaltyImpact) - (game?.frame_progress ?? 0)) *
        (game?.step_seconds ?? 3) *
        1000
      : 0
  const pending = motion && game?.status === 'live' && remaining > 0 && revealed !== revealKey
  useEffect(() => {
    if (!pending || paused) return
    const timer = window.setTimeout(() => setRevealed(revealKey), remaining)
    return () => window.clearTimeout(timer)
  }, [revealKey, remaining, paused, pending])
  if (!game?.frame || !pending) return game
  if (openGoal) {
    const side = Number(openGoal.team_id === game.away.id)
    const score = game.frame.score.map((goals, index) =>
      Math.max(0, goals - Number(index === side)),
    )
    return {
      ...game,
      home_score: score[0],
      away_score: score[1],
      aggregate: game.aggregate?.map((goals, index) => Math.max(0, goals - Number(index === side))),
      events: game.events.filter((event) => event !== openGoal),
      frame: { ...game.frame, score },
    }
  }
  if (!kick) return game
  const side = Number(kick.team_id === game.away.id)
  const before = (score: number[], shootout: boolean) =>
    score.map((goals, i) =>
      kick.converted && kick.shootout === shootout && i === side ? Math.max(0, goals - 1) : goals,
    )
  const score = before(game.frame.score, false)
  return {
    ...game,
    home_score: score[0],
    away_score: score[1],
    events: game.events.filter(
      (e) =>
        e.minute !== minute ||
        e.team_id !== kick.team_id ||
        !(e.penalty || ['penalty_miss', 'shootout_goal', 'shootout_miss'].includes(e.type)),
    ),
    aggregate: game.aggregate && before(game.aggregate, false),
    frame: {
      ...game.frame,
      score,
      stats: game.frame.stats.map((s, i) =>
        kick.shootout || i !== side
          ? s
          : {
              ...s,
              shots: Math.max(0, s.shots - 1),
              on_target: Math.max(0, s.on_target - Number(kick.converted)),
              xg: Math.max(0, Math.round((s.xg - 0.76) * 100) / 100),
            },
      ),
      shootout: game.frame.shootout && before(game.frame.shootout, true),
    },
  }
}

function useKickClock(progress: number, duration: number, running: boolean, animated: boolean) {
  const [time, setTime] = useState(progress)
  useEffect(() => {
    setTime(progress)
    if (!running || !animated) return
    let frame = 0
    const origin = performance.now()
    const tick = (now: number) => {
      const next = clamp(progress + (now - origin) / (duration * 1000))
      setTime(next)
      if (next < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [progress, duration, running, animated])
  return animated ? time : 1
}

export const Stadium = memo(function Stadium() {
  const id = useId()
  const paint = (key: string) => 'url(#' + id + key + ')'
  return (
    <g>
      <defs>
        <linearGradient id={id + 'grass'} x2="0" y2="1">
          <stop stopColor="#247952" />
          <stop offset=".52" stopColor="#145e47" />
          <stop offset="1" stopColor="#082d2e" />
        </linearGradient>
        <radialGradient id={id + 'light'}>
          <stop stopColor="#bcfaff" stopOpacity=".6" />
          <stop offset="1" stopColor="#6ab5ff" stopOpacity="0" />
        </radialGradient>
        <pattern id={id + 'crowd'} width="56" height="26" patternUnits="userSpaceOnUse">
          {Array.from({ length: 14 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 13) % 56}
              cy={(i * 17) % 26}
              r={i % 3 === 0 ? 2.5 : 1.7}
              fill={['#acc6ec', '#215087', '#5994b6', '#ebfaff', '#c27f63'][i % 5]}
              opacity={0.16 + (i % 4) * 0.1}
            />
          ))}
        </pattern>
        <pattern id={id + 'net'} width="15" height="14" patternUnits="userSpaceOnUse">
          <path
            d="M0 7 7.5 0 15 7 7.5 14Z"
            fill="none"
            stroke="#d1f7fc"
            opacity=".45"
            strokeWidth="1"
          />
        </pattern>
        <pattern id={id + 'bulbs'} width="11" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="5" rx="1" fill="#e7fbff" />
        </pattern>
      </defs>
      <rect width="800" height="500" fill="#0a1b30" />
      <path d="M0 20Q400 85 800 20V240H0Z" fill={paint('crowd')} />
      <path
        d="M0 52 Q400 117 800 52 M0 115 Q400 164 800 115"
        stroke="#0a172e"
        strokeWidth="10"
        fill="none"
      />
      <path
        d="M0 45 Q400 110 800 45 M0 108 Q400 157 800 108"
        stroke="#5785a7"
        strokeWidth="2"
        fill="none"
        opacity=".65"
      />
      {[70, 730].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="30" rx="210" ry="130" fill={paint('light')} />
          <path d={'M' + (x - 53) + ' 30h106l105 250h-310Z'} fill="#cdedff" opacity=".045" />
          <rect x={x - 53} y="13" width="106" height="22" fill={paint('bulbs')} />
        </g>
      ))}
      <path d="M0 176H800V211H0Z" fill="#164370" />
      <path d="M0 176H800M0 211H800" stroke="#78b6e9" strokeWidth="2" />
      {[51, 225, 400, 575, 749].map((x) => (
        <text
          key={x}
          x={x}
          y="199"
          textAnchor="middle"
          fontSize="13"
          letterSpacing="2"
          fontWeight="900"
          fill="#b4dcff"
        >
          SOCCERLS
        </text>
      ))}
      <path d="M0 214H800V500H0Z" fill={paint('grass')} />
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d={'M' + (i * 110 - 40) + ' 214h55L' + (i * 200 - 300) + ' 500h-100Z'}
          fill="#caffd4"
          opacity=".055"
        />
      ))}
      <path
        d="M0 257H800 M30 257 -134 351H934L770 257 M210 500Q400 444 590 500"
        stroke="#c7f1df"
        strokeWidth="3"
        opacity=".67"
        fill="none"
      />
      <ellipse cx="400" cy="255" rx="302" ry="11" fill="#06182355" />
      <g strokeLinejoin="round">
        <path d="M133 255V77H667V255L638 224H162Z" fill="#05162499" />
        <path d="M133 255V77H667V255L638 224H162Z" fill={paint('net')} />
        <path
          d="M133 77 162 99H638L667 77 M162 99V224L133 255 M638 99V224L667 255"
          stroke="#b4d1db"
          strokeWidth="2"
          opacity=".75"
          fill="none"
        />
        <path d="M133 255V77H667V255" stroke="#405269" fill="none" strokeWidth="13" />
        <path d="M133 255V77H667V255" stroke="#f7ffff" fill="none" strokeWidth="9" />
        <path d="M133 256H667" stroke="#e6fff4" opacity=".76" strokeWidth="3" />
      </g>
      <ellipse cx="400" cy="424" rx="14" ry="5" fill="#dafff2" />
    </g>
  )
})

export function Keeper({ x, y, lean, dive }: { x: number; y: number; lean: number; dive: number }) {
  return (
    <g className="penalty-keeper" transform={'translate(' + x + ' ' + y + ') rotate(' + lean + ')'}>
      <g fill="none" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round">
        {[-1, 1].map((s) => (
          <g key={s} transform={'scale(' + s + ' 1)'}>
            <path d={`M7 27 L${21 - dive * 12} 46 L${28 - dive * 18} 72`} stroke="#122240" />
            <path d={`M${26 - dive * 17} 71l8 1`} stroke="#f2fbff" strokeWidth="8" />
            <path
              d={`M11 0 L${30 - dive * 16} ${6 - dive * 34} L${43 - dive * 34} ${-9 - dive * 48}`}
              stroke="#ffb533"
            />
            <path
              d={`M${43 - dive * 34} ${-9 - dive * 48}l${4 - dive * 4} -6`}
              stroke="#f3ffff"
              strokeWidth="14"
            />
          </g>
        ))}
      </g>
      <path d="M-17 -4Q0 -12 17 -4L13 25H-13Z" fill="#ffcf57" stroke="#fba930" strokeWidth="3" />
      <path d="M-15 20H15L16 35H-16Z" fill="#101e34" />
      <path d="M-14 2L0 10 14 2" stroke="#e7982a" strokeWidth="4" fill="none" />
      <circle cy="-19" r="12" fill="#f0b281" />
      <path d="M-12 -18Q-15 -36 2 -32Q14 -32 12 -18L6 -23H-6Z" fill="#182132" />
    </g>
  )
}

export default function PenaltyScene({
  match,
  motion,
  replay,
}: {
  match: Match
  motion: boolean
  replay?: Penalty
}) {
  const [take, setTake] = useState(0)
  const penalty = replay ?? match.frame!.tracking!.penalty!
  return (
    <Kick
      key={replay ? 'replay-' + take : match.minute}
      match={match}
      motion={motion}
      penalty={penalty}
      replay={!!replay}
      repeat={() => setTake(take + 1)}
    />
  )
}

function Kick({
  match,
  motion,
  penalty,
  replay,
  repeat,
}: {
  match: Match
  motion: boolean
  penalty: Penalty
  replay: boolean
  repeat: () => void
}) {
  const teams = [match.home, match.away]
  const colors = matchColors(match)
  const side = penalty.team_id === match.home.id ? 0 : 1
  const team = teams[side]
  const taker = team.players.find((p) => p.id === penalty.taker_id)
  const intro = penalty.stage === 'intro'
  const result = penalty.stage === 'result'
  const offset = penaltyOffset(match)
  const time = useKickClock(
    replay ? 0 : clamp(((match.frame_progress ?? 0) - offset) / Math.max(0.01, 1 - offset)),
    replay ? 4.8 : (match.step_seconds ?? 3) * (1 - offset),
    replay || (match.status === 'live' && !match.paused),
    motion && (replay || match.status === 'live'),
  )
  const runUp = replay || !penalty.shootout
  const { contact, impact } = timing(runUp)
  const run = result && !runUp ? 1 : ease(clamp((time - 0.08) / ((result ? contact : 0.97) - 0.08)))
  const t = result ? clamp((time - contact) / (impact - contact)) : 0
  const landed = t >= 1
  const lane = penalty.shot_lane ?? 0
  const diveLane = penalty.keeper_lane ?? 0
  const outcome = penalty.outcome ?? (penalty.converted ? 'goal' : 'save')
  const saved = outcome === 'save'
  const targetX = 400 + lane * (outcome === 'wide' ? 309 : 207)
  const targetY = penalty.shot_height === 'high' ? 106 : penalty.shot_height === 'low' ? 226 : 164
  const ballX = 400 + (targetX - 400) * t
  const ballY = 424 + (targetY - 424) * t - 4 * 44 * t * (1 - t)
  const dive = 1 - (1 - clamp((t - 0.07) / 0.93)) ** 2
  const keeperX = 400 + diveLane * 146 * dive
  const keeperY =
    178 +
    ((saved ? targetY + (diveLane ? 18 : 5) : diveLane ? 163 : 178) - 178) * dive -
    28 * Math.sin(dive * Math.PI)
  const height =
    penalty.shot_height === 'high'
      ? 'alto'
      : penalty.shot_height === 'low'
        ? 'rasteiro'
        : 'meia altura'
  const shotLabel = direction(lane) + ' · ' + height
  const location = lane === 0 ? 'pelo centro' : 'à ' + direction(lane).toLowerCase()
  const summary =
    outcome === 'wide'
      ? 'Fora, ' + location
      : (penalty.shot_height === 'high'
          ? 'No alto, '
          : penalty.shot_height === 'low'
            ? 'Rasteiro, '
            : 'À meia altura, ') + location
  const keeperLabel =
    diveLane === 0 ? 'Ficou no centro' : 'Pulou à ' + direction(diveLane).toLowerCase()
  const title = outcome === 'goal' ? 'GOL!' : saved ? 'DEFENDEU!' : 'PARA FORA!'
  const ink = penalty.converted ? '#aeffca' : '#ffc39c'
  const shotCurve = `M400 424 Q${400 + (ballX - 400) / 2} ${424 + ((targetY - 424) / 2 - 88) * t} ${ballX} ${ballY}`
  return (
    <div className={'penalty-broadcast penalty-' + penalty.stage} data-stage={penalty.stage}>
      <div className="penalty-heading">
        <span>
          {replay ? 'REPLAY' : penalty.shootout ? 'DISPUTA DE PÊNALTIS' : 'PÊNALTI'} · VISÃO DO
          COBRADOR
        </span>
        <strong>
          {intro
            ? 'Tudo se decide na marca da cal'
            : landed
              ? summary
              : result && t > 0
                ? 'Partiu para a bola…'
                : 'Preparando a cobrança'}
        </strong>
      </div>
      <svg
        className="penalty-stadium"
        viewBox="0 0 800 500"
        role="img"
        aria-label={
          intro
            ? 'Gol visto da marca do pênalti'
            : 'Pênalti de ' +
              penalty.taker_name +
              (landed ? '. ' + title + ' ' + summary + '. ' + keeperLabel + '.' : '')
        }
      >
        <Stadium />
        {!intro && (
          <>
            <ellipse cx={keeperX} cy="255" rx={40 + 24 * dive} ry="7" fill="#04161b66" />
            {t > 0 && diveLane !== 0 && (
              <path
                className="keeper-line"
                d={`M400 180 Q${(400 + keeperX) / 2} 112 ${keeperX} ${keeperY}`}
                fill="none"
                stroke="#ffd66c"
                strokeWidth="5"
                strokeDasharray="7 7"
                strokeLinecap="round"
              />
            )}
            <Keeper
              x={keeperX}
              y={Math.min(diveLane ? 239 : 182, keeperY)}
              dive={Math.abs(diveLane) * dive}
              lean={diveLane * 73 * dive}
            />
            {t > 0 && (
              <g className="shot-trajectory">
                <path
                  d={shotCurve}
                  fill="none"
                  stroke="#77edff"
                  opacity=".2"
                  strokeWidth="15"
                  strokeLinecap="round"
                />
                <path
                  d={shotCurve}
                  fill="none"
                  stroke="#a8f6ff"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </g>
            )}
            {landed && (
              <g
                className="penalty-impact"
                data-outcome={outcome}
                transform={`translate(${targetX} ${targetY})`}
              >
                <circle r="29" stroke="#8cf8ff" strokeWidth="2" fill="#0cd8ed33" />
                <circle r="21" stroke="#c2ffff" strokeWidth="3" fill="none" />
                <path d="M0 -35v11M0 35v-11M-35 0h11M35 0H24" stroke="#cbffff" strokeWidth="4" />
              </g>
            )}
            <g
              className="penalty-taker"
              transform={`translate(${300 + 67 * run} ${475 - 36 * run})`}
            >
              <ellipse cy="17" rx="31" ry="8" fill="#00152266" />
              <circle r="24" fill={colors[side]} stroke="white" strokeWidth="3" />
              <text
                y="7"
                textAnchor="middle"
                fontWeight="900"
                fontSize="21"
                fill="white"
                stroke="#102037"
                paintOrder="stroke"
                strokeWidth="4"
              >
                {taker?.number ?? 'P'}
              </text>
            </g>
            <g
              className="penalty-ball"
              transform={`translate(${ballX} ${ballY}) scale(${1 - 0.37 * t}) rotate(${t * 360})`}
            >
              <circle r="14" fill="#fff" stroke="#0a2230" strokeWidth="2" />
              <path
                d="M0 -6 6 -2 4 5H-4L-6 -2Z M-5 -13H5L0 -9Z M13 -5 14 3 10 -1Z M-13 -5 -14 3 -10 -1Z M-8 11 -2 14 -4 9Z M8 11 2 14 4 9Z"
                fill="#15273a"
              />
            </g>
            {landed && (
              <g className="penalty-result">
                <rect
                  x="278"
                  y="299"
                  width="244"
                  height="52"
                  rx="10"
                  fill="#061724"
                  opacity=".94"
                />
                <text x="400" y="336" textAnchor="middle" fill={ink} fontSize="32" fontWeight="900">
                  {title}
                </text>
              </g>
            )}
          </>
        )}
      </svg>
      {!intro && (
        <div className="penalty-contestants">
          <div>
            <span>
              <Crosshair size={15} />
              Chute · {team.short_name}
            </span>
            <b>{penalty.taker_name}</b>
            <small>{landed ? shotLabel : 'Na marca do pênalti'}</small>
          </div>
          <div>
            <span>
              <Shield size={15} />
              Goleiro · {teams[1 - side].short_name}
            </span>
            <b>{penalty.keeper_name || 'Goleiro'}</b>
            <small>{landed ? keeperLabel : 'Na linha do gol'}</small>
          </div>
        </div>
      )}
      {penalty.shootout && !replay && <ShootoutBoard match={match} showWinner={false} />}
      {replay && motion && (
        <button className="kick-repeat" type="button" onClick={repeat}>
          <RotateCcw size={14} />
          Repetir cobrança
        </button>
      )}
    </div>
  )
}
