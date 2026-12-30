import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  MapPin,
  Play,
  Shuffle,
  Users,
} from 'lucide-react'
import { api, post } from './api'
import { useAuth } from './AuthContext'
import { Crest, Empty, Fixture, Pitch } from './components'
import { attackStrategies, defenseStrategies } from './competitionUtils'
import { StarRating, sectorRatings } from './TeamRatings'
import { Shirt, kitForVariant, type KitVariant } from './TeamKits'
import PositionRating from './PositionRating'
import { positionRating } from './positionFit'
import type { Bootstrap, Match, MatchSummary, Team } from './types'
import './friendlies.css'

type Selection = { country: string; teamId: number }
type Phase = 'teams' | 'kits'

const sortTeams = (teams: Team[]) =>
  [...teams].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

function countriesWithTeams(data: Bootstrap) {
  return [...new Set(data.teams.map((team) => team.country))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  )
}

function teamsForCountry(data: Bootstrap, country: string) {
  return sortTeams(data.teams.filter((team) => team.country === country))
}

function initialSelection(team: Team): Selection {
  return { country: team.country, teamId: team.id }
}

function teamsSharePlayers(a: Team, b: Team) {
  return a.players.some((player) => b.players.some((other) => other.id === player.id))
}

function randomValidPair(data: Bootstrap): [Selection, Selection] | null {
  const pool = [...data.teams].sort(() => Math.random() - 0.5)
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const home = pool[i]
      const away = pool[j]
      if (home.id === away.id || teamsSharePlayers(home, away)) continue
      return [initialSelection(home), initialSelection(away)]
    }
  }
  return null
}

function lineupError(team: Team): string | null {
  const players = new Map(team.players.map((p) => [p.id, p]))
  if (
    team.lineup.length !== 11 ||
    team.lineup.some((id) => !id || !players.has(id)) ||
    new Set(team.lineup).size !== 11
  )
    return 'Complete os 11 titulares, sem repetir jogadores.'
  if (
    players.get(team.lineup[0]!)?.position !== 'GOL' ||
    team.lineup.slice(1).some((id) => players.get(id!)?.position === 'GOL')
  )
    return 'Escale um goleiro no gol e jogadores de linha nas outras posições.'
  if (team.players.filter((p) => p.captain).length !== 1)
    return 'Defina um capitão na gestão do time.'
  if (!team.players.some((p) => p.penalty_order))
    return 'Defina um cobrador de pênaltis na gestão do time.'
  return null
}

function ArrowCycle({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { id: string; name: string }[]
  onChange: (id: string) => void
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  )
  const current = options[index] ?? options[0]
  function cycle(direction: number) {
    if (options.length < 2) return
    onChange(options[(index + direction + options.length) % options.length].id)
  }
  return (
    <div className="friendly-selector">
      <span>{label}</span>
      <div>
        <button
          type="button"
          aria-label={`${label} anterior`}
          disabled={options.length < 2}
          onClick={() => cycle(-1)}
        >
          <ChevronLeft size={18} />
        </button>
        <p className="friendly-selector-value" aria-live="polite">
          {current?.name ?? '—'}
        </p>
        <button
          type="button"
          aria-label={`${label} próximo`}
          disabled={options.length < 2}
          onClick={() => cycle(1)}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  )
}

function TeamSelector({
  data,
  selection,
  side,
  onChange,
}: {
  data: Bootstrap
  selection: Selection
  side: number
  onChange: (selection: Selection) => void
}) {
  const countries = countriesWithTeams(data)
  const teams = teamsForCountry(data, selection.country)
  const team = teams.find((t) => t.id === selection.teamId) || teams[0]
  const sectors = team ? sectorRatings(team) : null
  if (!team || !sectors) return null
  return (
    <section
      className={`friendly-team friendly-team-${side}`}
      aria-label={`Time ${side + 1}`}
      style={{ '--friendly-team-color': team.color } as CSSProperties}
    >
      <header>
        <span>
          <Gamepad2 size={15} /> TIME {side + 1}
        </span>
        <span>{side === 0 ? 'MANDANTE' : 'VISITANTE'}</span>
      </header>
      <ArrowCycle
        label="País"
        value={selection.country}
        options={countries.map((country) => ({ id: country, name: country }))}
        onChange={(country) => {
          const nextTeams = teamsForCountry(data, country)
          onChange({ country, teamId: nextTeams[0]?.id ?? selection.teamId })
        }}
      />
      <div className="friendly-team-preview" aria-live="polite">
        <Crest team={team} size={132} />
        <div className="friendly-identity-text">
          <small>
            {team.kind === 'national' ? 'SELEÇÃO NACIONAL' : team.country.toLocaleUpperCase('pt-BR')}
          </small>
          <h2>{team.name}</h2>
          <StarRating rating={team.rating} />
        </div>
        <div className="friendly-ratings friendly-ratings-compact">
          {[
            ['ATA', sectors.att],
            ['MEI', sectors.mid],
            ['DEF', sectors.def],
          ].map(([label, value]) => (
            <div key={label}>
              <strong>{value || '—'}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="friendly-club-selector">
        <ArrowCycle
          label="Equipe"
          value={String(team.id)}
          options={teams.map((t) => ({ id: String(t.id), name: t.name }))}
          onChange={(id) => onChange({ ...selection, teamId: Number(id) })}
        />
      </div>
      <footer>
        <Users size={13} /> {team.players.length} atletas <span>·</span> {team.formation}
      </footer>
    </section>
  )
}

function KitPicker({
  team,
  side,
  variant,
  onChange,
}: {
  team: Team
  side: number
  variant: KitVariant
  onChange: (variant: KitVariant) => void
}) {
  const options: { id: KitVariant; name: string }[] = [
    { id: 'home', name: 'Camisa titular' },
    { id: 'away', name: 'Camisa reserva' },
  ]
  const kit = kitForVariant(team, variant)
  return (
    <section
      className={`friendly-team friendly-team-kit friendly-team-${side}`}
      aria-label={`Uniforme do time ${side + 1}`}
      style={{ '--friendly-team-color': team.color } as CSSProperties}
    >
      <header>
        <span>
          <Gamepad2 size={15} /> TIME {side + 1}
        </span>
        <span>{side === 0 ? 'MANDANTE' : 'VISITANTE'}</span>
      </header>
      <div className="friendly-kit-head">
        <Crest team={team} size={44} />
        <div>
          <strong>{team.name}</strong>
          <span>Escolha o uniforme deste amistoso</span>
        </div>
      </div>
      <div className="friendly-shirt friendly-shirt-stage">
        <Shirt kit={kit} />
      </div>
      <ArrowCycle
        label="Uniforme"
        value={variant}
        options={options}
        onChange={(id) => onChange(id as KitVariant)}
      />
    </section>
  )
}

function LineupEditor({
  team,
  side,
  data,
  onChange,
  disabled,
  awayKit,
}: {
  team: Team
  side: number
  data: Bootstrap
  onChange: (team: Team) => void
  disabled: boolean
  awayKit: boolean
}) {
  const [slot, setSlot] = useState(0)
  const slots = data.formations[team.formation]
  const selectedId = team.lineup[slot]
  const candidates = [...team.players]
    .filter((p) => (slot === 0) === (p.position === 'GOL'))
    .sort(
      (a, b) =>
        positionRating(b, slots[slot].position).overall -
        positionRating(a, slots[slot].position).overall,
    )
  function pick(id: string) {
    const lineup = [...team.lineup]
    const previousSlot = lineup.indexOf(id)
    if (previousSlot >= 0) lineup[previousSlot] = lineup[slot]
    lineup[slot] = id
    onChange({ ...team, lineup })
  }
  return (
    <fieldset className="friendly-lineup-editor" disabled={disabled}>
      <div className="friendly-tactics">
        {[
          { key: 'formation', label: 'Formação', options: Object.keys(data.formations) },
          { key: 'mentality', label: 'Postura', options: ['Equilibrada', 'Ofensiva', 'Defensiva'] },
          { key: 'attack_strategy', label: 'Ataque', options: Object.keys(attackStrategies) },
          { key: 'defense_strategy', label: 'Defesa', options: Object.keys(defenseStrategies) },
        ].map(({ key, label, options }) => (
          <label key={key}>
            {label}
            <select
              aria-label={label}
              value={team[key as keyof Team] as string}
              onChange={(e) => onChange({ ...team, [key]: e.target.value })}
            >
              {options.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="friendly-lineup-grid">
        <Pitch
          team={team}
          slots={slots}
          interactive={!disabled}
          selected={slot}
          onSlot={setSlot}
          awayKit={awayKit}
        />
        <section className="friendly-squad" aria-label="Jogadores disponíveis">
          <header>
            <span className="eyebrow">ESCOLHA QUEM JOGA</span>
            <h3>
              {slots[slot].position} ·{' '}
              {team.players.find((p) => p.id === selectedId)?.name || 'Posição vazia'}
            </h3>
            <p>Clique no campo para escolher uma posição. Selecione um atleta para trocar.</p>
          </header>
          <div className="friendly-squad-list">
            {candidates.map((player) => (
              <button
                type="button"
                key={player.id}
                aria-pressed={selectedId === player.id}
                onClick={() => pick(player.id)}
              >
                <b>{player.number}</b>
                <span>
                  <strong>{player.name}</strong>
                  <small>
                    {player.position} · {team.lineup.includes(player.id) ? 'Titular' : 'Reserva'}
                    {player.captain ? ' · Capitão' : ''}
                  </small>
                </span>
                <PositionRating player={player} assigned={slots[slot].position} tone="team" />
                {selectedId === player.id && <Check size={16} />}
              </button>
            ))}
          </div>
        </section>
      </div>
    </fieldset>
  )
}

export default function Friendlies({
  data,
  onOpen,
}: {
  data: Bootstrap
  onOpen: (id: number) => void
}) {
  const { requireLogin } = useAuth()
  const [selections, setSelections] = useState<Selection[]>(() => {
    const savedIds = (sessionStorage.getItem('soccerls-friendly-teams') || '')
      .split(',')
      .map(Number)
    return [0, 1].flatMap((index) => {
      const team =
        data.teams.find((t) => t.id === savedIds[index]) || data.teams[index] || data.teams[0]
      return team ? [initialSelection(team)] : []
    })
  })
  const [phase, setPhase] = useState<Phase>('teams')
  const [kitVariants, setKitVariants] = useState<[KitVariant, KitVariant]>(['home', 'away'])
  const [drafts, setDrafts] = useState<Team[] | null>(null)
  const [activeSide, setActiveSide] = useState(0)
  const [confirmed, setConfirmed] = useState([false, false])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [randomHint, setRandomHint] = useState(false)
  const [recent, setRecent] = useState<MatchSummary[]>([])
  const [historyError, setHistoryError] = useState('')

  useEffect(() => {
    let active = true
    api<MatchSummary[]>('/friendlies')
      .then((matches) => {
        if (active) setRecent(matches)
      })
      .catch(() => {
        if (active) setHistoryError('Não foi possível carregar os últimos amistosos.')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (drafts || phase !== 'teams') return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'x' && event.key !== 'X') return
      const tag = (event.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      event.preventDefault()
      const pair = randomValidPair(data)
      if (pair) {
        updateSelections(pair)
        setKitVariants(['home', 'away'])
        setRandomHint(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drafts, phase, data])

  const teams = useMemo(
    () => selections.map((selection) => data.teams.find((t) => t.id === selection.teamId)!),
    [selections, data.teams],
  )
  const sameTeam = teams[0]?.id === teams[1]?.id
  const sharedPlayers = teams[0] && teams[1] && teamsSharePlayers(teams[0], teams[1])
  const selectionError = sameTeam
    ? 'Escolha duas equipes diferentes para jogar.'
    : sharedPlayers
      ? 'As equipes têm atletas em comum. Escolha equipes com elencos diferentes.'
      : ''
  const activeTeam = drafts?.[activeSide]
  const issue = activeTeam ? lineupError(activeTeam) : null

  function updateSelections(next: Selection[]) {
    setSelections(next)
    sessionStorage.setItem(
      'soccerls-friendly-teams',
      next.map((selection) => selection.teamId).join(','),
    )
    setRandomHint(false)
  }

  function useAwayKit(side: number) {
    return kitVariants[side] === 'away'
  }

  async function start() {
    if (!drafts || busy || !confirmed.every(Boolean) || drafts.some(lineupError)) return
    setBusy(true)
    setError('')
    try {
      const sides = drafts.map((team) => ({
        team_id: team.id,
        formation: team.formation,
        lineup: team.lineup,
        mentality: team.mentality,
        attack_strategy: team.attack_strategy,
        defense_strategy: team.defense_strategy,
      }))
      const match = await post<Match>('/friendlies', { home: sides[0], away: sides[1] })
      onOpen(match.id)
    } catch (startError) {
      setError((startError as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (data.teams.length < 2)
    return (
      <section className="panel">
        <Empty
          title="Dois times, um amistoso."
          text="Cadastre pelo menos duas equipes para montar seu confronto."
        >
          <a className="button button-primary" href="#teams">
            Ver times e elencos
          </a>
        </Empty>
      </section>
    )

  const stepTeamsDone = drafts !== null || phase === 'kits'
  const heading = drafts
    ? 'Acerte os últimos detalhes.'
    : phase === 'kits'
      ? 'Uniformes em campo.'
      : 'Seu time. Seu adversário. Seu jogo.'
  const subheading = drafts
    ? 'Revise e confirme a escalação de cada equipe antes do apito inicial.'
    : phase === 'kits'
      ? 'Defina a camisa de cada lado antes de ajustar as escalações.'
      : 'Escolha os dois lados do confronto e leve a rivalidade para o campo.'

  return (
    <div className="friendlies">
      <div className="page-heading">
        <div>
          <span className="eyebrow">JOGO RÁPIDO · AMISTOSOS</span>
          <h1>{heading}</h1>
          <p>{subheading}</p>
        </div>
        <Gamepad2 className="friendly-heading-icon" size={42} />
      </div>
      <ol className="friendly-steps" aria-label="Etapas do amistoso">
        <li className={!stepTeamsDone ? 'active' : 'complete'} aria-current={!stepTeamsDone && !drafts ? 'step' : undefined}>
          <span>{stepTeamsDone ? <Check size={13} /> : '01'}</span> Escolher times
        </li>
        <li
          className={phase === 'kits' ? 'active' : drafts ? 'complete' : ''}
          aria-current={phase === 'kits' ? 'step' : undefined}
        >
          <span>{drafts ? <Check size={13} /> : '02'}</span> Uniformes
        </li>
        <li className={drafts ? 'active' : ''} aria-current={drafts ? 'step' : undefined}>
          <span>03</span> Ajustar escalações
        </li>
        <li>
          <span>04</span> Jogar
        </li>
      </ol>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {randomHint && phase === 'teams' && !drafts && (
        <p className="friendly-random-note" role="status">
          <Shuffle size={16} aria-hidden />
          Times sorteados — confirme abaixo ou troque com as setas.
        </p>
      )}
      {!drafts ? (
        <>
          <div className="friendly-selection">
            {phase === 'teams' ? (
              <>
                <TeamSelector
                  data={data}
                  selection={selections[0]}
                  side={0}
                  onChange={(selection) => updateSelections([selection, selections[1]])}
                />
                <div className="friendly-versus">
                  <span>VS</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Inverter mandante e visitante"
                    onClick={() => {
                      updateSelections([selections[1], selections[0]])
                      setKitVariants(([a, b]) => [b, a])
                    }}
                  >
                    <ArrowLeftRight size={18} />
                  </button>
                </div>
                <TeamSelector
                  data={data}
                  selection={selections[1]}
                  side={1}
                  onChange={(selection) => updateSelections([selections[0], selection])}
                />
              </>
            ) : (
              <>
                <KitPicker
                  team={teams[0]}
                  side={0}
                  variant={kitVariants[0]}
                  onChange={(variant) => setKitVariants([variant, kitVariants[1]])}
                />
                <div className="friendly-versus">
                  <span>VS</span>
                </div>
                <KitPicker
                  team={teams[1]}
                  side={1}
                  variant={kitVariants[1]}
                  onChange={(variant) => setKitVariants([kitVariants[0], variant])}
                />
              </>
            )}
          </div>
          {phase === 'teams' && (
            <div className="friendly-match-info">
              <MapPin size={15} />
              <span>
                {teams[0].stadium || 'Estádio do mandante'}
                {teams[0].city ? ` · ${teams[0].city}` : ''}
              </span>
              <span>Partida única · empate permitido</span>
            </div>
          )}
          {phase === 'teams' && selectionError && (
            <p className="friendly-warning" role="alert">
              {selectionError}
            </p>
          )}
          <div className="friendly-bottom">
            <p>
              {phase === 'teams' ? (
                <>
                  Use as setas para país e equipe. Tecla <kbd>X</kbd> sorteia o confronto.
                  <br />
                  <small>Só aparecem países com times cadastrados.</small>
                </>
              ) : (
                <>
                  Escolha a camisa titular ou reserva de cada time.
                  <br />
                  <small>As camisas valem apenas neste amistoso.</small>
                </>
              )}
            </p>
            {phase === 'teams' ? (
              <button
                className="button button-primary"
                type="button"
                disabled={!!selectionError}
                onClick={() => {
                  updateSelections(selections)
                  setPhase('kits')
                  setError('')
                }}
              >
                Escolher uniformes <ArrowRight size={17} />
              </button>
            ) : (
              <div className="friendly-kit-actions">
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => setPhase('teams')}
                >
                  <ArrowLeft size={15} /> Voltar aos times
                </button>
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => {
                    requireLogin(() => {
                      setDrafts(structuredClone(teams))
                      setConfirmed([false, false])
                      setActiveSide(0)
                      setError('')
                    })
                  }}
                >
                  Ajustar escalações <ArrowRight size={17} />
                </button>
              </div>
            )}
          </div>
          {phase === 'teams' && (recent.length > 0 || historyError) && (
            <section className="panel friendly-history">
              <div className="section-heading">
                <div>
                  <h2>Últimos amistosos</h2>
                  <p>Volte à transmissão ou confira o resultado.</p>
                </div>
                <Gamepad2 size={20} />
              </div>
              {historyError && <p role="status">{historyError}</p>}
              {recent.map((match) => (
                <Fixture
                  key={match.id}
                  match={match}
                  teams={data.teams}
                  nextId={null}
                  onOpen={onOpen}
                />
              ))}
            </section>
          )}
        </>
      ) : (
        <section className="friendly-pregame panel">
          <button
            type="button"
            className="text-button back"
            disabled={busy}
            onClick={() => {
              setDrafts(null)
              setPhase('kits')
              setError('')
            }}
          >
            <ArrowLeft size={15} /> Voltar aos uniformes
          </button>
          <div className="friendly-lineup-tabs" role="tablist" aria-label="Escalações do amistoso">
            {drafts.map((team, index) => (
              <button
                type="button"
                role="tab"
                id={`friendly-tab-${index}`}
                aria-controls="friendly-lineup-panel"
                aria-selected={activeSide === index}
                key={index}
                disabled={busy}
                className={activeSide === index ? 'active' : ''}
                onClick={() => setActiveSide(index)}
              >
                <Crest team={team} size={29} />
                <span>
                  <small>{index === 0 ? 'MANDANTE' : 'VISITANTE'}</small>
                  <strong>{team.name}</strong>
                </span>
                {confirmed[index] ? (
                  <span className="friendly-confirmed">
                    <Check size={15} /> Confirmada
                  </span>
                ) : (
                  <span className="friendly-pending">Revisar</span>
                )}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id="friendly-lineup-panel"
            aria-labelledby={`friendly-tab-${activeSide}`}
          >
            <LineupEditor
              key={activeSide}
              team={activeTeam!}
              side={activeSide}
              data={data}
              disabled={busy}
              awayKit={useAwayKit(activeSide)}
              onChange={(team) => {
                setDrafts(drafts.map((t, i) => (i === activeSide ? team : t)))
                setConfirmed(confirmed.map((value, i) => (i === activeSide ? false : value)))
                setError('')
              }}
            />
            {issue && (
              <p className="friendly-warning" role="alert">
                {issue} <a href={`#teams/${activeTeam!.id}`}>Gerenciar equipe</a>
              </p>
            )}
            <div className="friendly-confirm-row">
              <span>As alterações valem somente para este amistoso.</span>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy || !!issue || confirmed[activeSide]}
                onClick={() => {
                  setConfirmed(
                    confirmed.map((value, index) => (index === activeSide ? true : value)),
                  )
                  if (!confirmed[1 - activeSide]) setActiveSide(1 - activeSide)
                }}
              >
                <Check size={16} />
                {confirmed[activeSide] ? 'Escalação confirmada' : 'Confirmar escalação'}
              </button>
            </div>
          </div>
          <div className="friendly-bottom">
            <p>
              {confirmed.every(Boolean)
                ? 'Tudo pronto. Os dois times estão escalados.'
                : 'Confirme a escalação dos dois times para iniciar.'}
              <br />
              <small>O resultado não altera tabelas, títulos ou suspensões dos campeonatos.</small>
            </p>
            <button
              type="button"
              className="button button-primary"
              disabled={busy || !confirmed.every(Boolean)}
              onClick={() =>
                requireLogin(() => {
                  void start()
                })
              }
            >
              <Play size={17} />
              {busy ? 'Preparando partida…' : 'Iniciar amistoso'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}