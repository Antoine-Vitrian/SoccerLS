import { useEffect, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Cpu,
  Crosshair,
  Goal,
  MapPin,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  UserRound,
  X,
} from 'lucide-react'
import { Crest, Empty } from './components'
import { Keeper, Stadium } from './PenaltyScene'
import { Shirt, teamKit } from './TeamKits'
import { teamSigla } from './teamLabels'
import {
  compatible,
  computerLane,
  keeperFor,
  lanes,
  takersFor,
  tally,
  winner,
  type DuelKick,
  type Lane,
  type Side,
} from './penaltyDuelRules'
import type { Player, Team } from './types'
import './penalty-duel.css'

function TeamPicker({
  team,
  options,
  cpu,
  onChange,
}: {
  team: Team
  options: Team[]
  cpu?: boolean
  onChange: (id: number) => void
}) {
  const label = cpu ? 'Computador' : 'Seu time'
  return (
    <section className="duel-team" style={{ '--club': team.color } as CSSProperties}>
      <label>
        <span className="duel-label">
          {cpu ? <Cpu size={15} /> : <UserRound size={15} />}
          {label}
        </span>
        <span className="duel-team-identity">
          <Crest team={team} size={54} />
          <span>
            <small>{team.country}</small>
            <strong>{team.name}</strong>
          </span>
        </span>
        <select
          aria-label={label}
          value={team.id}
          onChange={(e) => onChange(Number(e.target.value))}
        >
          {options.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <span className="duel-shirt">
        <Shirt kit={teamKit(team)} />
      </span>
    </section>
  )
}

function SetupHeader() {
  return (
    <header className="duel-hero">
      <svg viewBox="0 0 800 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <Stadium />
      </svg>
      <div>
        <span className="duel-label">
          <Goal size={16} /> Você × computador
        </span>
        <h1>Duelo de pênaltis</h1>
        <p>Escolha o canto, vença o goleiro e depois defenda a sua meta.</p>
      </div>
    </header>
  )
}

function OrderPicker({
  team,
  order,
  onChange,
}: {
  team: Team
  order: Player[]
  onChange: (order: Player[]) => void
}) {
  function swap(slot: number, id: string) {
    const other = order.findIndex((p) => p.id === id)
    const next = [...order]
    ;[next[slot], next[other]] = [next[other], next[slot]]
    onChange(next)
  }
  return (
    <section className="duel-order panel">
      <h2>Ordem dos batedores</h2>
      <p>Escolha quem bate em cada rodada pelo {team.name}.</p>
      <ol>
        {order.slice(0, 5).map((p, i) => (
          <li key={i}>
            <span className="duel-order-number">{i + 1}º</span>
            <select
              aria-label={'Batedor ' + (i + 1)}
              value={p.id}
              onChange={(e) => swap(i, e.target.value)}
            >
              {order.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
            <small>
              {p.position} · Camisa {p.number}
            </small>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ScoreSide({ team, side, kicks }: { team: Team; side: Side; kicks: DuelKick[] }) {
  const attempts = kicks.filter((kick) => kick.side === side)
  const first = Math.max(0, Math.ceil(kicks.length / 2) - 5)
  return (
    <div className={'duel-score-side duel-score-' + side}>
      <Crest team={team} size={34} />
      <div>
        <small>{side === 'user' ? 'Você' : 'Computador'}</small>
        <strong>{teamSigla(team)}</strong>
        <div className="duel-dots">
          {Array.from({ length: 5 }, (_, i) => {
            const kick = attempts[first + i]
            const goal = kick && kick.shot !== kick.dive
            const label =
              first + i + 1 + 'ª cobrança · ' + (!kick ? 'Pendente' : goal ? 'Gol' : 'Defesa')
            return (
              <span
                key={i}
                role="img"
                aria-label={label}
                title={label}
                className={!kick ? '' : goal ? 'goal' : 'save'}
              >
                {kick && (goal ? <Check size={10} /> : <X size={10} />)}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Turn({
  home,
  away,
  homeOrder,
  awayOrder,
  history,
  onNext,
  onRematch,
  onSetup,
}: {
  home: Team
  away: Team
  homeOrder: Player[]
  awayOrder: Player[]
  history: DuelKick[]
  onNext: (kick: DuelKick) => void
  onRematch: () => void
  onSetup: () => void
}) {
  const attacking = history.length % 2 === 0
  const side = attacking ? 'user' : 'cpu'
  const round = 1 + Math.floor(history.length / 2)
  const order = attacking ? homeOrder : awayOrder
  const taker = order[(round - 1) % order.length]
  const keeper = keeperFor(attacking ? away : home)!
  const [cpu] = useState(() => computerLane(side, history))
  const [choice, choose] = useState<Lane | null>(null)
  const [revealed, reveal] = useState(false)
  useEffect(() => {
    if (choice === null) return
    const timer = window.setTimeout(
      () => reveal(true),
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 720,
    )
    return () => window.clearTimeout(timer)
  }, [choice])
  const shot = attacking ? choice : cpu
  const dive = attacking ? cpu : choice
  const kick: DuelKick | null =
    shot !== null && dive !== null ? { side, player: taker.name, shot, dive } : null
  const shown = revealed && kick ? [...history, kick] : history
  const won = winner(shown)
  const goal = shot !== dive
  const result = attacking
    ? goal
      ? 'Gol do seu time!'
      : 'O goleiro defendeu!'
    : goal
      ? 'Gol do computador!'
      : 'Você defendeu!'
  const ballX = kick ? 400 + (kick.shot - 1) * 207 : 400
  const ballY = kick ? (kick.shot === 1 ? 138 : 159) : 424
  const lean = kick ? kick.dive - 1 : 0
  const prompt = attacking ? 'Onde você vai bater?' : 'Onde você vai defender?'
  return (
    <div className="duel-game">
      <header className="duel-game-title">
        <div>
          <span className="duel-label">
            <Goal size={15} /> Duelo de pênaltis
          </span>
          <h1>
            {won
              ? won === 'user'
                ? 'Você venceu!'
                : 'Vitória do computador'
              : revealed
                ? result
                : prompt}
          </h1>
        </div>
        <span className="duel-round">
          {round > 5 ? 'Alternadas' : 'Série de cinco'} <b>{round}ª rodada</b>
        </span>
      </header>
      <div className="duel-game-grid">
        <section className="duel-arena">
          <div className="duel-score">
            <ScoreSide team={home} side="user" kicks={shown} />
            <strong aria-label="Placar" className="duel-scoreline">
              {tally(shown, 'user').goals}
              <i>×</i>
              {tally(shown, 'cpu').goals}
            </strong>
            <ScoreSide team={away} side="cpu" kicks={shown} />
          </div>
          <div className="duel-field">
            <svg viewBox="0 0 800 460" aria-hidden="true">
              <Stadium />
              <g
                className="duel-gloves"
                style={{
                  transform:
                    'translate(' +
                    (400 + lean * 150) +
                    'px,' +
                    (lean ? 179 : 178) +
                    'px) rotate(' +
                    lean * 72 +
                    'deg)',
                }}
              >
                <Keeper x={0} y={0} lean={0} dive={kick ? 1 : 0} />
              </g>
              <g
                className="duel-ball"
                style={{
                  transform:
                    'translate(' +
                    ballX +
                    'px,' +
                    ballY +
                    'px) scale(' +
                    (kick ? 0.7 : 1) +
                    ') rotate(' +
                    (kick ? 240 : 0) +
                    'deg)',
                }}
              >
                <circle r="14" fill="white" stroke="#102335" strokeWidth="2" />
                <path
                  fill="#102335"
                  d="m0 -6 6 4 -2 7h-8l-2-7z M-6 -13h12L0 -9z M13 -5l1 8-5-3z M-13 -5l-1 8 5-3z M-7 12l5 2-2-5z M7 12l-5 2 2-5z"
                />
              </g>
            </svg>
            {!kick && (
              <div className="duel-targets" role="group" aria-label={prompt}>
                {lanes.map((lane, i) => (
                  <button
                    key={lane}
                    onClick={() => choose(i as Lane)}
                    aria-label={(attacking ? 'Chutar' : 'Defender') + ' · ' + lane}
                  >
                    {attacking ? <Crosshair /> : <Shield />}
                    <span>{lane}</span>
                  </button>
                ))}
              </div>
            )}
            {revealed && kick && (
              <div role="status" className="duel-feedback">
                {won ? <Trophy size={18} /> : goal ? <Goal size={18} /> : <Shield size={18} />}
                {result}{' '}
                <small>
                  Chute · {lanes[kick.shot]}　/　Goleiro · {lanes[kick.dive]}
                </small>
              </div>
            )}
          </div>
          <div className="duel-pair">
            <div>
              <small>
                <Crosshair size={14} /> Batedor
              </small>
              <b>{taker.name}</b>
            </div>
            <div>
              <small>
                <Shield size={14} /> Goleiro
              </small>
              <b>{keeper.name}</b>
            </div>
          </div>
        </section>
        <aside className="duel-game-panel panel">
          <span className="duel-label">
            <UserRound size={15} /> {home.name}
          </span>
          <h2>{won ? 'Fim de disputa' : 'Seus batedores'}</h2>
          {won && (
            <p className="duel-win-note">
              {(won === 'user' ? home : away).name} venceu por{' '}
              {Math.max(tally(shown, 'user').goals, tally(shown, 'cpu').goals)} a{' '}
              {Math.min(tally(shown, 'user').goals, tally(shown, 'cpu').goals)}.
            </p>
          )}
          <ol className="duel-queue">
            {Array.from({ length: 5 }, (_, i) => {
              const index = Math.floor((round - 1) / 5) * 5 + i
              const p = homeOrder[index % homeOrder.length]
              const attempt = shown[index * 2]
              return (
                <li className={index === round - 1 && !attempt ? 'current' : ''} key={index}>
                  <span>{index + 1}º</span>
                  <b>{p.name}</b>
                  {attempt &&
                    (attempt.shot !== attempt.dive ? (
                      <Check aria-label="Gol" size={16} />
                    ) : (
                      <X aria-label="Defesa" size={16} />
                    ))}
                </li>
              )
            })}
          </ol>
          <div className="duel-actions">
            {won ? (
              <>
                <button className="button button-primary" onClick={onRematch}>
                  <RotateCcw size={16} /> Revanche
                </button>
                <button className="button button-secondary" onClick={onSetup}>
                  Trocar times
                </button>
              </>
            ) : revealed && kick ? (
              <button autoFocus className="button button-primary" onClick={() => onNext(kick)}>
                {attacking ? 'Ir para a defesa' : 'Ir para a cobrança'}
                <ArrowRight size={16} />
              </button>
            ) : (
              <p>
                {kick
                  ? 'Bola em jogo…'
                  : attacking
                    ? 'Escolha um dos três alvos na rede para chutar.'
                    : 'Escolha na rede o lado que seu goleiro vai cobrir.'}
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

export default function PenaltyDuel({ teams }: { teams: Team[] }) {
  const eligible = teams.filter((t) => keeperFor(t) && takersFor(t).length >= 5)
  const options = eligible.filter((t) => eligible.some((other) => compatible(t, other)))
  const [homeId, setHome] = useState<number>()
  const [awayId, setAway] = useState<number>()
  const [customOrder, setOrder] = useState<Player[] | null>(null)
  const [phase, setPhase] = useState<'teams' | 'order' | 'play'>('teams')
  const [history, setHistory] = useState<DuelKick[]>([])
  const [game, setGame] = useState(0)
  const home = options.find((t) => t.id === homeId) ?? options[0]
  const rivals = home ? eligible.filter((t) => compatible(home, t)) : []
  const away = rivals.find((t) => t.id === awayId) ?? rivals[0]
  function start() {
    setHistory([])
    setGame((n) => n + 1)
    setPhase('play')
  }
  if (!home || !away)
    return (
      <div className="duel">
        <SetupHeader />
        <Empty
          title="Faltam equipes para o duelo"
          text="Escolha ou monte dois elencos sem atletas em comum, cada um com um goleiro e pelo menos cinco jogadores de linha."
        />
        <a className="button button-secondary" href="#teams">
          Ver times e elencos
        </a>
      </div>
    )
  const order = customOrder ?? takersFor(home)
  return (
    <div className="duel">
      {phase === 'play' ? (
        <Turn
          key={game + '-' + history.length}
          home={home}
          away={away}
          homeOrder={order}
          awayOrder={takersFor(away)}
          history={history}
          onNext={(k) => setHistory([...history, k])}
          onRematch={start}
          onSetup={() => setPhase('teams')}
        />
      ) : (
        <>
          <SetupHeader />
          {phase === 'teams' ? (
            <>
              <div className="duel-step">
                <div>
                  <h2>Escolha o confronto</h2>
                  <p>Cinco cobranças por time. Em caso de empate, uma rodada por vez.</p>
                </div>
              </div>
              <div className="duel-pickers">
                <TeamPicker
                  team={home}
                  options={options}
                  onChange={(id) => {
                    setHome(id)
                    setOrder(null)
                    if (id === away.id) setAway(home.id)
                  }}
                />
                <span aria-hidden="true" className="duel-vs">
                  ×
                </span>
                <TeamPicker cpu team={away} options={rivals} onChange={setAway} />
              </div>
              <div className="duel-bottom">
                <span>
                  <MapPin size={16} />
                  {home.stadium || 'Estádio do mandante'}
                </span>
                <button className="button button-primary" onClick={() => setPhase('order')}>
                  Escolher batedores <ArrowRight size={16} />
                </button>
              </div>
            </>
          ) : (
            <>
              <OrderPicker team={home} order={order} onChange={setOrder} />
              <div className="duel-bottom">
                <button className="button button-secondary" onClick={() => setPhase('teams')}>
                  <ArrowLeft size={16} /> Times
                </button>
                <button className="button button-primary" onClick={start}>
                  <Play size={16} /> Iniciar disputa
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
