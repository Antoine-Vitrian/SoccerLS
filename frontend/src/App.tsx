import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import {
  LayoutDashboard,
  Shield,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Radio,
  Plus,
  ArrowUpRight,
  ArrowRight,
  Play,
  Trophy,
  Users,
  Goal,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Check,
  X,
  CircleHelp,
  Menu,
  Sparkles,
  CheckCircle2,
  Volleyball,
  Settings2,
  Medal,
  Flag,
  ListOrdered,
  LogIn,
  LogOut,
  Trash2,
  LayoutGrid,
  List,
  Gamepad2,
} from 'lucide-react'
import { api } from './api'
import { Crest, Empty, Fixture, Modal } from './components'
import TeamEditor from './TeamEditor'
import TeamList from './TeamList'
import './teams.css'
import DeleteTeamDialog from './DeleteTeamDialog'
import MatchCenter from './MatchCenter'
import Friendlies from './Friendlies'
import Statistics from './SeasonStatistics'
import Standings from './Standings'
import TablePage from './TablePage'
import LeagueManager from './LeagueManager'
import LeaguePlayers from './LeaguePlayers'
import { StarRating, ratingColor, sectorRatings } from './TeamRatings'
import { teamSigla } from './teamLabels'
import LoginPage from './LoginPage'
import CompactScoreboard, { type LiveGame } from './CompactScoreboard'
import { useAuth } from './AuthContext'
import CompetitionForm from './CompetitionForm'
import HallOfChampions, {
  CompetitionRules,
  TournamentBoard,
  TournamentDashboard,
} from './CompetitionViews'
import { applyTheme, formatNames, locationLabel, normalize } from './competitionUtils'
import type { Bootstrap, League, Team } from './types'

const PenaltyDuel = lazy(() => import('./PenaltyDuel'))
const navigation = [
  { id: 'dashboard', label: 'Visão geral', icon: LayoutDashboard },
  { id: 'teams', label: 'Times e elencos', icon: Shield },
  { id: 'friendlies', label: 'Amistosos', icon: Gamepad2 },
  { id: 'penalties', label: 'Duelo de pênaltis', icon: Goal },
  { id: 'manage', label: 'Campeonatos', icon: ListOrdered },
  { id: 'hall', label: 'Hall dos Campeões', icon: Trophy },
]
const go = (path: string) => {
  window.location.hash = path
}

export default function App() {
  const { user, loading: authLoading, logout, requireLogin } = useAuth()
  const initials = user
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : null
  const [scoreOffscreen, setScoreOffscreen] = useState(false)
  const [broadcastScore, setBroadcastScore] = useState<LiveGame | null>(null)
  const [path, setPath] = useState(window.location.hash.slice(1) || 'dashboard')
  const [data, setData] = useState<Bootstrap | null>(null)
  const [leagueId, setLeagueId] = useState<number | null>(
    () => Number(localStorage.getItem('soccerls-league')) || null,
  )
  const [league, setLeague] = useState<League | null>(null)
  const [creatingTeamId, setCreatingTeamId] = useState<number | null>(null)
  const [help, setHelp] = useState(false)
  const [menu, setMenu] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)
  const notify = useCallback((text: string, error = false) => setToast({ text, error }), [])

  const load = useCallback(async () => {
    const bootstrap = await api<Bootstrap>('/bootstrap')
    setData(bootstrap)
    setLeagueId((current) =>
      bootstrap.leagues.some((l) => l.id === current) ? current : bootstrap.leagues[0]?.id || null,
    )
    setError('')
  }, [])
  const reloadLeague = useCallback(async () => {
    if (leagueId) setLeague(await api<League>(`/leagues/${leagueId}`))
  }, [leagueId])

  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [load])
  useEffect(() => {
    const handler = () => {
      setPath(window.location.hash.slice(1) || 'dashboard')
      setMenu(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])
  useEffect(() => {
    if (!leagueId) return
    localStorage.setItem('soccerls-league', String(leagueId))
    let active = true
    const refresh = () =>
      api<League>(`/leagues/${leagueId}`)
        .then((l) => {
          if (active) setLeague(l)
        })
        .catch((e) => {
          if (active) notify(e.message, true)
        })
    refresh()
    const timer = setInterval(refresh, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [leagueId, notify])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  async function saved(team: Team) {
    setData((bootstrap) => {
      if (!bootstrap) return bootstrap
      const teams = bootstrap.teams.some((t) => t.id === team.id)
        ? bootstrap.teams.map((t) => (t.id === team.id ? { ...t, ...team } : t))
        : [...bootstrap.teams, team]
      return { ...bootstrap, teams }
    })
    if (window.location.hash === '#teams/new') {
      setCreatingTeamId(team.id)
      go(`teams/${team.id}`)
    }
  }
  async function created(l: League) {
    await load()
    setLeagueId(l.id)
    setLeague(l)
    go('dashboard')
    notify(
      path.includes('/edition')
        ? `${l.edition}ª edição criada. O histórico anterior foi preservado.`
        : 'Liga criada. O calendário já está pronto para o apito inicial.',
    )
  }
  const openMatch = (id: number) => {
    localStorage.setItem('soccerls-watched-match', String(id))
    go(`match/${id}`)
  }
  async function refreshManagement() {
    await load()
    setLeague(null)
    if (leagueId)
      try {
        setLeague(await api<League>(`/leagues/${leagueId}`))
      } catch {}
  }
  const segments = path.split('/')
  const page = segments[0]
  const selectedTeam = segments[1]
  const creatingLeague = page === 'manage' && segments[1] === 'new'
  const creatingEdition =
    page === 'manage' && !!segments[1] && /^\d+$/.test(segments[1]) && segments[2] === 'edition'
  const selectedLeagueParam =
    page === 'manage' && segments[1] && /^\d+$/.test(segments[1]) ? Number(segments[1]) : null
  const manageTab = (
    ['table', 'calendar', 'stats', 'players'].includes(segments[2]) ? segments[2] : 'table'
  ) as 'table' | 'calendar' | 'stats' | 'players'
  const currentNav = navigation.find((n) => n.id === page)
  useEffect(() => {
    if (selectedLeagueParam) {
      setLeagueId(selectedLeagueParam)
      setLeague(null)
    }
  }, [selectedLeagueParam])
  useEffect(() => {
    if (
      page !== 'teams' ||
      (selectedTeam && selectedTeam !== 'new' && selectedTeam !== String(creatingTeamId))
    ) {
      setCreatingTeamId(null)
    }
  }, [page, selectedTeam, creatingTeamId])
  useEffect(() => {
    applyTheme()
  }, [])
  const competitionId = data?.leagues.find((l) => l.id === leagueId)?.competition_id
  const competitions =
    data?.leagues.filter(
      (l, index, all) =>
        all.findIndex((other) => other.competition_id === l.competition_id) === index,
    ) || []

  return (
    <div className="app-shell">
      {menu && (
        <button className="mobile-scrim" aria-label="Fechar menu" onClick={() => setMenu(false)} />
      )}
      <aside className={`sidebar ${menu ? 'is-open' : ''}`}>
        <a href="#dashboard" className="brand">
          <span className="brand-mark">
            <Volleyball size={27} strokeWidth={1.6} />
          </span>
          <span>
            Soccer<span>LS</span>
            <small>LEAGUE SIMULATOR</small>
          </span>
        </a>
        <div className="sidebar-label">SEU UNIVERSO DO FUTEBOL</div>
        <nav>
          {navigation.map((n) => (
            <a
              href={`#${n.id}`}
              className={page === n.id ? 'nav-link active' : 'nav-link'}
              key={n.id}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {page === n.id && <i />}
            </a>
          ))}
          <div className="nav-divider" />
          <button
            className={`nav-link ${page === 'match' ? 'active' : ''}`}
            onClick={() =>
              league?.next_match_id
                ? openMatch(league.next_match_id)
                : notify('Crie uma liga ou escolha uma partida no calendário.')
            }
          >
            <Radio size={18} />
            <span>Central da partida</span>
            <span className="live-dot" />
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-promo">
            <span className="promo-icon">
              <Trophy size={21} />
            </span>
            <strong>
              A próxima história
              <br />é você quem escreve.
            </strong>
            <p>Monte a liga. Escale os craques. Viva cada minuto.</p>
            <button onClick={() => requireLogin(() => go('manage/new'))}>
              Criar uma liga
              <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-wrapper">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Abrir menu"
              onClick={() => setMenu(true)}
            >
              <Menu size={20} />
            </button>
            <span>Meu espaço</span>
            <ChevronRight size={13} />
            <strong>
              {page === 'match'
                ? 'Central da partida'
                : page === 'login'
                  ? 'Acesso à conta'
                  : currentNav?.label || 'Times e elencos'}
            </strong>
          </div>
          <div className="topbar-right">
            <span className="local-status">
              <i /> {user ? 'Acesso compartilhado' : 'Visitante · somente leitura'}
            </span>
            <span className="topbar-divider" />
            <button
              className="icon-button"
              aria-label="Como funciona"
              onClick={() => setHelp(true)}
            >
              <CircleHelp size={18} />
            </button>
            {user ? (
              <>
                <button
                  type="button"
                  className="user-avatar small user-avatar-button"
                  title={`${user.name} — conta e exportação`}
                  aria-label="Abrir conta e exportação de dados"
                  onClick={() => go('login')}
                >
                  {initials}
                </button>
                <button
                  className="icon-button"
                  aria-label="Sair da conta"
                  title="Sair da conta"
                  onClick={() =>
                    logout()
                      .then(() => notify('Você saiu da conta. A consulta continua disponível.'))
                      .catch((e) => notify(e.message, true))
                  }
                >
                  <LogOut size={17} />
                </button>
              </>
            ) : (
              <button
                className="button button-secondary button-small auth-enter"
                disabled={authLoading}
                onClick={() => requireLogin(() => {})}
              >
                <LogIn size={14} />
                {authLoading ? 'Aguarde…' : 'Entrar'}
              </button>
            )}
          </div>
        </header>
        <main>
          {!data ? (
            <div className="loading-state">
              <Volleyball size={34} />
              <h2>
                {error ? 'O servidor ainda não entrou em campo.' : 'Preparando sua temporada…'}
              </h2>
              <p>{error || 'Organizando times, elencos e campeonatos.'}</p>
              {error && (
                <button
                  className="button button-primary"
                  onClick={() => load().catch((e) => setError(e.message))}
                >
                  Tentar novamente
                </button>
              )}
            </div>
          ) : (
            <>
              {!path.includes('/') && !['login', 'friendlies', 'penalties'].includes(page) && (
                <div className="page-heading">
                  <div>
                    <div className="eyebrow">O JOGO É SEU.</div>
                    <h1>
                      {page === 'teams'
                        ? 'Grandes histórias, grandes times.'
                        : page === 'table'
                          ? 'Tabela do campeonato.'
                          : page === 'manage'
                            ? 'Seus campeonatos, em um só lugar.'
                            : page === 'calendar'
                              ? 'O caminho até a taça.'
                              : page === 'hall'
                                ? 'Hall dos Campeões.'
                                : page === 'stats'
                                  ? 'Os protagonistas da temporada.'
                                  : 'Seu campeonato começa aqui.'}
                    </h1>
                    <p>
                      {page === 'teams'
                        ? 'Crie clubes, descubra talentos e encontre a escalação ideal.'
                        : page === 'table'
                          ? 'A classificação completa da edição selecionada.'
                          : page === 'manage'
                            ? 'Consulte, edite e organize as ligas do espaço compartilhado.'
                            : page === 'calendar'
                              ? 'Cada rodada, um novo capítulo. Acompanhe todos os confrontos.'
                              : page === 'hall'
                                ? 'As taças, os campeões e todas as edições que fizeram história.'
                                : page === 'stats'
                                  ? 'Cada gol, cada passe e cada lance contam uma história.'
                                  : 'Decida fora de campo. Torça por cada minuto dentro dele.'}
                    </p>
                  </div>
                  <button
                    className="button button-primary"
                    onClick={() =>
                      requireLogin(() => (page === 'teams' ? go('teams/new') : go('manage/new')))
                    }
                  >
                    <Plus size={16} />
                    {page === 'teams' ? 'Novo time' : 'Criar liga'}
                  </button>
                </div>
              )}
              {!['teams', 'match', 'hall', 'manage', 'login', 'friendlies', 'penalties'].includes(
                page,
              ) && (
                <div className="league-toolbar">
                  <div className="league-selector">
                    {league?.logo ? (
                      <img
                        className="league-mini-logo"
                        src={league.logo}
                        alt="Logo do campeonato"
                      />
                    ) : (
                      <Trophy size={17} />
                    )}
                    <select
                      aria-label="Selecionar liga"
                      value={competitionId || ''}
                      onChange={(e) => {
                        setLeague(null)
                        setLeagueId(
                          data.leagues.find((l) => l.competition_id === +e.target.value)?.id ||
                            null,
                        )
                      }}
                    >
                      {data.leagues.length ? (
                        competitions.map((l) => (
                          <option value={l.competition_id} key={l.competition_id}>
                            {l.competition_name || l.name}
                          </option>
                        ))
                      ) : (
                        <option value="">Nenhuma liga criada</option>
                      )}
                    </select>
                    <ChevronDown size={14} />
                  </div>
                  <select
                    className="edition-selector"
                    aria-label="Filtrar por edição"
                    value={leagueId || ''}
                    onChange={(e) => {
                      setLeague(null)
                      setLeagueId(+e.target.value)
                    }}
                  >
                    {data.leagues
                      .filter((l) => l.competition_id === competitionId)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.edition}ª edição{l.status === 'finished' ? ' · Encerrada' : ''}
                        </option>
                      ))}
                  </select>
                  {league && (
                    <div className="season-meta">
                      <span className="season-tag">
                        {league.status === 'finished'
                          ? 'TEMPORADA ENCERRADA'
                          : 'TEMPORADA EM ANDAMENTO'}
                      </span>
                      <span>
                        {league.team_ids.length} times<span className="dot-sep">·</span>
                        {formatNames[league.format]} · {locationLabel(league)}
                      </span>
                    </div>
                  )}
                  {league && (
                    <div className="edition-actions">
                      <button
                        className="button button-secondary button-small"
                        onClick={() => requireLogin(() => go(`manage/${league.id}/edition`))}
                      >
                        <Plus size={13} />
                        Nova edição
                      </button>
                    </div>
                  )}
                </div>
              )}
              {page === 'login' ? (
                <LoginPage leagues={data?.leagues ?? []} teams={data?.teams ?? []} />
              ) : page === 'friendlies' ? (
                <Friendlies data={data} onOpen={openMatch} />
              ) : page === 'penalties' ? (
                <Suspense fallback={<p role="status">Preparando o duelo…</p>}>
                  <PenaltyDuel teams={data.teams} />
                </Suspense>
              ) : page === 'manage' ? (
                creatingLeague || creatingEdition ? (
                  !user ? (
                    <section className="panel">
                      <Empty
                        title="Entre para criar uma liga"
                        text="Você pode consultar os clubes e campeonatos como visitante."
                      >
                        <button
                          className="button button-primary"
                          onClick={() => requireLogin(() => {})}
                        >
                          Entrar na minha conta
                        </button>
                      </Empty>
                    </section>
                  ) : creatingEdition && (!league || league.id !== selectedLeagueParam) ? (
                    <section className="panel loading">
                      <span className="spinner" />
                      <p>Carregando dados do campeonato…</p>
                    </section>
                  ) : (
                    <CompetitionForm
                      key={creatingEdition ? `edition-${league?.id}` : 'new-league'}
                      teams={data.teams}
                      initial={
                        creatingEdition && league
                          ? {
                              ...league,
                              edition: Math.max(
                                ...(data.leagues
                                  .filter((l) => l.competition_id === league.competition_id)
                                  .map((l) => l.edition) || [league.edition]),
                              ),
                            }
                          : undefined
                      }
                      onClose={() => go(creatingEdition && league ? 'dashboard' : 'manage')}
                      onCreated={created}
                    />
                  )
                ) : selectedLeagueParam ? (
                  !league || league.id !== selectedLeagueParam ? (
                    <section className="panel loading">
                      <span className="spinner" />
                      <p>Carregando dados do campeonato…</p>
                    </section>
                  ) : (
                    <div className="competition-detail">
                      <div className="competition-detail-header">
                        <button
                          type="button"
                          className="button button-secondary button-small"
                          onClick={() => go('manage')}
                        >
                          <ChevronLeft size={15} />
                          Voltar aos campeonatos
                        </button>
                        <div className="competition-detail-title">
                          <strong>{league.name}</strong>
                          <span className="tag">
                            {league.edition}ª edição ·{' '}
                            {league.status === 'finished' ? 'Encerrado' : 'Em andamento'}
                          </span>
                        </div>
                      </div>
                      <div className="tabs" role="tablist" aria-label="Seções do campeonato">
                        {(
                          [
                            { id: 'table', label: 'Tabela', icon: ListOrdered },
                            { id: 'calendar', label: 'Calendário', icon: CalendarDays },
                            {
                              id: 'stats',
                              label: 'Estatísticas',
                              icon: ChartNoAxesColumnIncreasing,
                            },
                            { id: 'players', label: 'Atletas', icon: Users },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={manageTab === t.id}
                            className={manageTab === t.id ? 'tab active' : 'tab'}
                            onClick={() => go(`manage/${league.id}/${t.id}`)}
                          >
                            <t.icon size={15} />
                            {t.label}
                          </button>
                        ))}
                      </div>
                      {manageTab === 'table' ? (
                        <TablePage league={league} teams={data.teams} onOpen={openMatch} />
                      ) : manageTab === 'calendar' ? (
                        <Calendar
                          key={league.id}
                          league={league}
                          teams={data.teams}
                          onOpen={openMatch}
                        />
                      ) : manageTab === 'stats' ? (
                        <Statistics league={league} teams={data.teams} />
                      ) : (
                        <LeaguePlayers league={league} teams={data.teams} />
                      )}
                    </div>
                  )
                ) : (
                  <LeagueManager
                    data={data}
                    onReload={refreshManagement}
                    onSelect={(id) => {
                      setLeagueId(id)
                      if (id !== leagueId) setLeague(null)
                      go(`manage/${id}/table`)
                    }}
                    notify={notify}
                    onNew={() => requireLogin(() => go('manage/new'))}
                  />
                )
              ) : page === 'teams' ? (
                selectedTeam ? (
                  selectedTeam === 'new' && !user ? (
                    <section className="panel">
                      <Empty
                        title="Entre para criar um time"
                        text="Você pode consultar os clubes e campeonatos como visitante."
                      >
                        <button
                          className="button button-primary"
                          onClick={() => requireLogin(() => {})}
                        >
                          Entrar na minha conta
                        </button>
                      </Empty>
                    </section>
                  ) : selectedTeam === 'new' || data.teams.some((t) => t.id === +selectedTeam) ? (
                    <TeamEditor
                      key={
                        selectedTeam === 'new' ||
                        (creatingTeamId !== null && selectedTeam === String(creatingTeamId))
                          ? 'creating-team'
                          : selectedTeam
                      }
                      initial={data.teams.find((t) => t.id === +selectedTeam)}
                      data={data}
                      onSaved={saved}
                      onBack={() => go('teams')}
                      notify={notify}
                    />
                  ) : (
                    <Empty
                      title="Time não encontrado"
                      text="Volte à lista para escolher um clube."
                    />
                  )
                ) : (
                  <Teams
                    teams={data.teams}
                    onEdit={(id) => go(`teams/${id}`)}
                    onNew={() => requireLogin(() => go('teams/new'))}
                    onDeleted={async (team) => {
                      await load()
                      notify(team.kind === 'national' ? 'Seleção excluída.' : 'Time excluído.')
                    }}
                  />
                )
              ) : page === 'match' ? (
                <MatchCenter
                  key={selectedTeam}
                  id={+selectedTeam}
                  data={data}
                  league={league}
                  onBack={(friendly) => go(friendly ? 'friendlies' : 'dashboard')}
                  onOpen={openMatch}
                  onFinished={() => reloadLeague().catch((e) => notify(e.message, true))}
                  notify={notify}
                  onScoreVisibility={setScoreOffscreen}
                  onBroadcastScore={setBroadcastScore}
                />
              ) : page === 'hall' ? (
                <HallOfChampions
                  onSelect={(id) => {
                    setLeagueId(id)
                    if (id === leagueId) {
                      reloadLeague().catch((e) => notify(e.message, true))
                    } else {
                      setLeague(null)
                    }
                    go('dashboard')
                  }}
                />
              ) : !league ? (
                data.leagues.length ? (
                  <div className="loading-state">Carregando a liga…</div>
                ) : (
                  <section className="panel">
                    <Empty
                      title="Nenhum campeonato cadastrado"
                      text="Crie uma liga para organizar os primeiros confrontos."
                    >
                      <button
                        className="button button-primary"
                        onClick={() => requireLogin(() => go('manage/new'))}
                      >
                        Criar liga
                      </button>
                    </Empty>
                  </section>
                )
              ) : page === 'table' ? (
                <TablePage league={league} teams={data.teams} onOpen={openMatch} />
              ) : page === 'calendar' ? (
                <Calendar key={league.id} league={league} teams={data.teams} onOpen={openMatch} />
              ) : page === 'stats' ? (
                <Statistics league={league} teams={data.teams} />
              ) : league.format !== 'league' ? (
                <TournamentDashboard league={league} teams={data.teams} onOpen={openMatch} />
              ) : (
                <Dashboard
                  league={league}
                  teams={data.teams}
                  onOpen={openMatch}
                  onNew={() => requireLogin(() => go('manage/new'))}
                />
              )}
            </>
          )}
        </main>
        <footer className="main-footer">
          <span>
            SoccerLS <span className="dot-sep">·</span> Futebol feito de possibilidades.
          </span>
          <span>Seu campeonato. Suas regras. Sua história.</span>
        </footer>
      </div>
      <CompactScoreboard
        path={path}
        leagueId={leagueId}
        scoreOffscreen={scoreOffscreen}
        broadcastScore={broadcastScore}
        onOpen={openMatch}
      />
      {help && (
        <Modal
          title="Do primeiro escudo à taça."
          subtitle="Seu guia rápido para começar no SoccerLS."
          onClose={() => setHelp(false)}
        >
          <div className="guide-steps">
            {[
              [
                '01',
                'Monte seus times',
                'Cadastre até 50 atletas por clube. Defina habilidade e posição de cada um.',
              ],
              [
                '02',
                'Leve a ideia para o campo',
                'Escolha a formação, escale 11 titulares e defina o capitão e os cobradores de pênalti entre eles. As alterações do time salvam sozinhas.',
              ],
              [
                '03',
                'Crie sua liga',
                'Escolha pontos corridos, mata-mata ou grupos com mata-mata. Cadastre o logo, a região e as regras. O calendário é criado automaticamente.',
              ],
              [
                '04',
                'Viva cada minuto',
                'Abra o próximo jogo e simule. Na velocidade 1×, um minuto passa perto de 3 segundos. Você pode pausar ou acelerar.',
              ],
            ].map(([n, t, p]) => (
              <div key={n}>
                <b>{n}</b>
                <div>
                  <h3>{t}</h3>
                  <p>{p}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="guide-note">
            <Sparkles size={18} />
            <p>
              Quatro times e uma liga já estão prontos para testar. A habilidade pesa, mas o futebol
              sempre reserva uma surpresa.
            </p>
          </div>
          <div className="modal-actions">
            <button className="button button-primary" onClick={() => setHelp(false)}>
              Vamos para o jogo
              <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div
          role={toast.error ? 'alert' : 'status'}
          className={`toast ${toast.error ? 'toast-error' : ''}`}
        >
          {toast.error ? <Flag size={19} /> : <CheckCircle2 size={19} />}
          <span>{toast.text}</span>
          <button
            className="icon-button"
            aria-label="Dispensar aviso"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

function Dashboard({
  league,
  teams,
  onOpen,
  onNew,
}: {
  league: League
  teams: Team[]
  onOpen: (id: number) => void
  onNew: () => void
}) {
  const next = league.matches.find((m) => m.id === league.next_match_id)
  const home = teams.find((t) => t.id === next?.home_id),
    away = teams.find((t) => t.id === next?.away_id)
  const leader = teams.find((t) => t.id === league.standings[0]?.team_id)
  const topScorers = league.players.filter((p) => p.goals > 0).slice(0, 3)
  const progress = Math.round((league.finished_matches / league.total_matches) * 100)
  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <span className="hero-kicker">
            <i />{' '}
            {league.status === 'finished'
              ? 'UMA TEMPORADA PARA A HISTÓRIA'
              : 'A EMOÇÃO NÃO SE SIMULA. SE VIVE.'}
          </span>
          <h2>
            {league.status === 'finished' ? (
              <>
                {leader?.name},<br />o topo é seu.
              </>
            ) : (
              <>
                A bola vai rolar.
                <br />A história é sua.
              </>
            )}
          </h2>
          <p>
            {league.status === 'finished'
              ? 'A liga chegou ao fim. Os números ficam, a próxima disputa já pode começar.'
              : 'Cada escalação, uma possibilidade. Cada partida, uma surpresa. O próximo capítulo está nas suas mãos.'}
          </p>
          <button
            className="button button-primary"
            onClick={() => (next ? onOpen(next.id) : onNew())}
          >
            {next ? (
              <>
                <Play size={15} />
                {next.status === 'live' ? 'Acompanhar partida' : 'Ir para o próximo jogo'}
              </>
            ) : (
              <>
                <Plus size={15} />
                Começar outra história
              </>
            )}
            <ArrowUpRight size={16} />
          </button>
          <span className="hero-caption">
            <CheckCircle2 size={12} /> {league.team_ids.length} times prontos para fazer história
          </span>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orb orb-one" />
          <div className="orb orb-two" />
          <div className="hero-pitch">
            <div className="h-line" />
            <div className="h-circle" />
            <div className="h-box h-box-a" />
            <div className="h-box h-box-b" />
            {[
              [17, 30],
              [38, 18],
              [60, 27],
              [81, 16],
              [28, 53],
              [52, 49],
              [75, 57],
              [18, 78],
              [48, 79],
              [80, 82],
              [51, 94],
            ].map(([x, y], i) => (
              <span key={i} className="hero-player" style={{ left: `${x}%`, top: `${y}%` }}>
                {[11, 9, 7, 10, 8, 5, 6, 3, 4, 2, 1][i]}
              </span>
            ))}
          </div>
          <span className="art-label">
            <Volleyball size={17} /> BUILT FOR THE BEAUTIFUL GAME
          </span>
        </div>
      </section>
      <div className="metric-grid">
        <Metric
          title="TIMES NA DISPUTA"
          value={String(league.team_ids.length).padStart(2, '0')}
          note="Um único objetivo: a taça"
          icon={Shield}
        />
        <Metric
          title="RODADA ATUAL"
          value={String(league.current_round).padStart(2, '0')}
          suffix={`/ ${league.total_rounds}`}
          note={`${league.finished_matches} de ${league.total_matches} jogos concluídos`}
          icon={CalendarDays}
        />
        <Metric
          title="GOLS NA TEMPORADA"
          value={String(league.total_goals).padStart(2, '0')}
          note={`${league.finished_matches ? (league.total_goals / league.finished_matches).toFixed(2) : '0,00'} gols por partida`}
          icon={Goal}
        />
        <Metric
          title="PROGRESSO DA LIGA"
          value={String(progress)}
          suffix="%"
          note={
            league.status === 'finished' ? 'Uma história completa' : 'O melhor ainda está por vir'
          }
          icon={Trophy}
          progress={progress}
        />
      </div>
      <div className="dashboard-grid">
        <section className="panel standings-panel">
          <div className="section-heading">
            <div>
              <h2>
                De olho na taça <Trophy size={16} />
              </h2>
              <p>A classificação da sua temporada.</p>
            </div>
            <span className="tag">
              {league.status === 'finished'
                ? 'CLASSIFICAÇÃO FINAL'
                : `RODADA ${league.current_round}`}
            </span>
          </div>
          <Standings league={league} teams={teams} />
          <div className="table-legend">
            <span>
              <i className="leader-marker" /> Liderança
            </span>
            <span>
              Vitória <b>3 pts</b>
              <span className="dot-sep">·</span>Empate <b>1 pt</b>
            </span>
          </div>
        </section>
        <section className="panel next-match">
          <div className="section-heading">
            <h2>{next ? 'Prepare a torcida' : 'Temos um campeão!'}</h2>
            {next ? <span className="tiny-label">PRÓXIMO JOGO</span> : <Trophy size={18} />}
          </div>
          {next && home && away ? (
            <>
              <div className="next-round">
                <span className="round-line" />
                RODADA {next.round}
                <span className="round-line" />
              </div>
              <div className="next-teams">
                <div>
                  <Crest team={home} size={65} />
                  <strong>{home.short_name}</strong>
                  <small>{home.name}</small>
                </div>
                <span>vs</span>
                <div>
                  <Crest team={away} size={65} />
                  <strong>{away.short_name}</strong>
                  <small>{away.name}</small>
                </div>
              </div>
              <div className="venue">
                <span>{home.stadium || 'Estádio do mandante'}</span>
                <small>{home.city || 'Jogo da liga'}</small>
              </div>
              <button className="button button-primary full-width" onClick={() => onOpen(next.id)}>
                <Play size={15} />
                {next.status === 'live' ? 'Acompanhar jogo' : 'Simular jogo'}
                <ArrowUpRight size={16} />
              </button>
              <p className="next-note">
                <Radio size={12} /> Minuto a minuto, emoção de verdade.
              </p>
            </>
          ) : (
            <div className="champion">
              <Crest team={leader} size={100} />
              <h2>{leader?.name}</h2>
              <p>{league.standings[0].points} pontos. Uma campanha para lembrar.</p>
              <button className="button button-primary" onClick={onNew}>
                Criar nova liga
                <Plus size={15} />
              </button>
            </div>
          )}
        </section>
        <section className="panel round-panel">
          <div className="section-heading">
            <div>
              <h2>A rodada em campo</h2>
              <p>Os confrontos do capítulo atual.</p>
            </div>
            <a className="text-button" href={`#manage/${league.id}/calendar`}>
              Ver calendário
              <ArrowUpRight size={15} />
            </a>
          </div>
          {league.matches
            .filter((m) => m.round === league.current_round)
            .map((m) => (
              <Fixture
                key={m.id}
                match={m}
                teams={teams}
                nextId={league.next_match_id}
                onOpen={onOpen}
                compact
              />
            ))}
        </section>
        <section className="panel spotlight">
          <div className="section-heading">
            <h2>
              Top 3 artilheiros <Sparkles size={16} />
            </h2>
          </div>
          {topScorers.length ? (
            <>
              <span className="spotlight-kicker">OS GOLEADORES DA LIGA</span>
              <div className="top-scorers-list">
                {topScorers.map((scorer, index) => (
                  <div className="scorer-card" key={`${scorer.team_id}-${scorer.id}`}>
                    <div className="scorer-avatar">{index + 1}º</div>
                    <span>
                      <strong>{scorer.name}</strong>
                      <small>
                        {teams.find((t) => t.id === scorer.team_id)?.name} · {scorer.position}
                      </small>
                    </span>
                    <b>
                      {scorer.goals}
                      <small>{scorer.goals === 1 ? 'GOL' : 'GOLS'}</small>
                    </b>
                  </div>
                ))}
              </div>
              <a className="text-button" href={`#manage/${league.id}/stats`}>
                Ver estatísticas do campeonato
                <ArrowUpRight size={14} />
              </a>
            </>
          ) : (
            <div className="spotlight-empty">
              <span>
                <Medal size={30} />
              </span>
              <strong>Quem vai deixar sua marca?</strong>
              <p>
                O primeiro gol ainda está por vir.
                <br />A artilharia começa no apito inicial.
              </p>
            </div>
          )}
        </section>
      </div>
      <div className="bottom-note">
        <Volleyball size={17} />
        <p>
          A habilidade faz a diferença. A posição, a tática e o fôlego também. Mas a bola sempre
          pode surpreender.
        </p>
        <span>ISSO É FUTEBOL.</span>
      </div>
      <CompetitionRules league={league} />
    </>
  )
}

function Metric({
  title,
  value,
  suffix,
  note,
  icon: Icon,
  progress,
}: {
  title: string
  value: string
  suffix?: string
  note: string
  icon: typeof Shield
  progress?: number
}) {
  return (
    <div className="metric panel">
      <div className="metric-top">
        <span>{title}</span>
        <Icon size={17} />
      </div>
      <div className="metric-value">
        {value}
        <small>{suffix}</small>
      </div>
      {progress !== undefined && (
        <div className="mini-progress">
          <i style={{ width: `${progress}%` }} />
        </div>
      )}
      <p>{note}</p>
    </div>
  )
}

function Teams({
  teams,
  onEdit,
  onNew,
  onDeleted,
}: {
  teams: Team[]
  onEdit: (id: number) => void
  onNew: () => void
  onDeleted: (team: Team) => Promise<void>
}) {
  const { requireLogin } = useAuth()
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('')
  const [kind, setKind] = useState('')
  const [removing, setRemoving] = useState<Team | null>(null)
  const [teamView, setTeamView] = useState<'cards' | 'table'>(() =>
    localStorage.getItem('soccerls-team-view') === 'table' ? 'table' : 'cards',
  )
  const filtered = teams.filter(
    (t) =>
      normalize(`${t.name} ${t.city}`).includes(normalize(query)) &&
      (!kind || (t.kind || 'club') === kind) &&
      (!country || t.country === country),
  )
  return (
    <>
      <div className="list-toolbar">
        <span>
          <b>{teams.length}</b> equipes no seu universo <span className="dot-sep">·</span>{' '}
          {new Set(teams.flatMap((t) => t.players.map((p) => p.id))).size} jogadores
        </span>
        <select
          className="country-filter"
          aria-label="Filtrar times por país"
          value={country}
          onChange={(e) => setCountry(e.target.value)}
        >
          <option value="">Todos os países</option>
          {[...new Set(teams.map((t) => t.country))].sort().map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          className="country-filter"
          aria-label="Filtrar equipes por tipo"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">Clubes e seleções</option>
          <option value="club">Clubes</option>
          <option value="national">Seleções</option>
        </select>
        <div className="search-input">
          <Search size={16} />
          <input
            aria-label="Buscar time"
            placeholder="Buscar time ou cidade…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="teams-view-toolbar">
        <span>
          {filtered.length} {filtered.length === 1 ? 'equipe encontrada' : 'equipes encontradas'}
        </span>
        <div className="pitch-view-switch" role="group" aria-label="Visualização dos times">
          {(['cards', 'table'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={teamView === mode}
              onClick={() => {
                setTeamView(mode)
                localStorage.setItem('soccerls-team-view', mode)
              }}
            >
              {mode === 'cards' ? <LayoutGrid size={15} /> : <List size={15} />}
              {mode === 'cards' ? 'Cards' : 'Lista / tabela'}
            </button>
          ))}
        </div>
      </div>
      {teamView === 'table' ? (
        <TeamList
          teams={filtered}
          onEdit={onEdit}
          onRemove={(team) => requireLogin(() => setRemoving(team))}
        />
      ) : (
        <div className="teams-grid">
          {filtered.map((t) => {
            const sectors = sectorRatings(t)
            return (
              <article
                key={t.id}
                className="panel team-card"
                style={{ '--team-color': t.color } as React.CSSProperties}
              >
                <div className="team-card-top">
                  <span className="tag">
                    {t.kind === 'national' ? 'SELEÇÃO' : 'CLUBE'} · {t.country}
                  </span>
                  <span className="team-rating" style={{ color: ratingColor(t.rating) }}>
                    {t.rating || '—'}
                    <small>GER</small>
                  </span>
                </div>
                <div className="team-card-identity">
                  <Crest team={t} size={85} />
                  <h2>{t.name}</h2>
                  <StarRating rating={t.rating} />
                  <span>
                    {teamSigla(t)} <span className="dot-sep">·</span>{' '}
                    {t.stadium || 'Estádio não informado'}
                  </span>
                </div>
                <div className="team-card-sectors" aria-label="Geral por setor">
                  <div>
                    <b style={{ color: ratingColor(sectors.def) }}>{sectors.def || '—'}</b>
                    <span>DEF</span>
                  </div>
                  <div>
                    <b style={{ color: ratingColor(sectors.mid) }}>{sectors.mid || '—'}</b>
                    <span>MEI</span>
                  </div>
                  <div>
                    <b style={{ color: ratingColor(sectors.att) }}>{sectors.att || '—'}</b>
                    <span>ATA</span>
                  </div>
                </div>
                <div className="team-card-numbers">
                  <div>
                    <Users size={16} />
                    <b>{t.players.length}</b>
                    <span>atletas</span>
                  </div>
                  <div>
                    <Settings2 size={16} />
                    <b>{t.formation}</b>
                    <span>formação</span>
                  </div>
                  <div>
                    <Shield size={16} />
                    <b>{t.lineup.filter(Boolean).length}/11</b>
                    <span>titulares</span>
                  </div>
                </div>
                <div className="team-card-bottom">
                  <span className={t.ready_error ? 'draft-label' : 'ready-label'}>
                    {t.ready_error ? (
                      <>
                        <i />
                        Em preparação
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={13} />
                        Pronto para jogar
                      </>
                    )}
                  </span>
                  <div className="team-card-actions">
                    <button
                      type="button"
                      className="icon-button danger"
                      aria-label={`Excluir ${t.name}`}
                      title={t.kind === 'national' ? 'Excluir seleção' : 'Excluir time'}
                      onClick={() => requireLogin(() => setRemoving(t))}
                    >
                      <Trash2 size={15} />
                    </button>
                    <button
                      className="button button-small button-secondary"
                      onClick={() => onEdit(t.id)}
                    >
                      Gerenciar
                      <ArrowUpRight size={14} />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
          <button className="new-team-card" onClick={onNew}>
            <span>
              <Plus size={25} />
            </span>
            <h3>
              Mais um escudo.
              <br />
              Uma nova história.
            </h3>
            <p>Crie seu próximo time</p>
          </button>
        </div>
      )}
      {!filtered.length && (
        <Empty
          title="Nenhum time por aqui"
          text="Tente outro nome ou ajuste os filtros de país e tipo."
        />
      )}
      {removing && (
        <DeleteTeamDialog
          team={removing}
          onClose={() => setRemoving(null)}
          onDeleted={async () => {
            const team = removing
            setRemoving(null)
            await onDeleted(team)
          }}
        />
      )}
    </>
  )
}

function Calendar({
  league,
  teams,
  onOpen,
}: {
  league: League
  teams: Team[]
  onOpen: (id: number) => void
}) {
  const [round, setRound] = useState(league.current_round)
  const [filter, setFilter] = useState('all')
  useEffect(() => {
    setRound(league.current_round)
  }, [league.id])
  const matches = league.matches.filter(
    (m) => m.round === round && (filter === 'all' || m.status === filter),
  )
  const playing = new Set(
    league.matches.filter((m) => m.round === round).flatMap((m) => [m.home_id, m.away_id]),
  )
  const bye = league.format === 'league' ? league.team_ids.filter((id) => !playing.has(id)) : []
  return (
    <>
      <div className="calendar-top">
        <div className="round-navigation">
          <button
            className="icon-button"
            aria-label="Rodada anterior"
            disabled={round <= 1}
            onClick={() => setRound((r) => r - 1)}
          >
            <ChevronLeft size={19} />
          </button>
          <div>
            <span className="eyebrow">CALENDÁRIO DA LIGA</span>
            <h2>
              Rodada {String(round).padStart(2, '0')}
              <small> / {league.total_rounds}</small>
            </h2>
          </div>
          <button
            className="icon-button"
            aria-label="Próxima rodada"
            disabled={round >= league.total_rounds}
            onClick={() => setRound((r) => r + 1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
        <div className="segmented">
          {[
            ['all', 'Todos'],
            ['scheduled', 'Agendados'],
            ['finished', 'Encerrados'],
          ].map(([id, label]) => (
            <button
              key={id}
              className={filter === id ? 'active' : ''}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="round-chips">
        {Array.from({ length: league.total_rounds }, (_, i) => (
          <button
            className={round === i + 1 ? 'active' : ''}
            key={i}
            onClick={() => setRound(i + 1)}
          >
            {String(i + 1).padStart(2, '0')}
            {i + 1 === league.current_round && <i />}
          </button>
        ))}
      </div>
      <section className="panel calendar-fixtures">
        <div className="section-heading">
          <div>
            <h2>Os duelos da rodada</h2>
            <p>
              {league.format !== 'league'
                ? league.bracket.find((s) => s.round === round)?.label || 'Fase de grupos'
                : league.double_round && round > league.total_rounds / 2
                  ? 'Returno'
                  : 'Primeiro turno'}{' '}
              · {league.matches.filter((m) => m.round === round).length} confrontos
            </p>
          </div>
          <CalendarDays size={20} />
        </div>
        {matches.length ? (
          matches.map((m) => (
            <Fixture
              key={m.id}
              match={m}
              teams={teams}
              nextId={league.next_match_id}
              onOpen={onOpen}
            />
          ))
        ) : (
          <Empty
            title={
              league.format !== 'league'
                ? 'Confrontos aguardando definição'
                : 'Nenhuma partida neste filtro'
            }
            text={
              league.format !== 'league'
                ? 'Conclua a fase anterior para definir os classificados e gerar os próximos confrontos.'
                : 'Mude o filtro para ver os confrontos da rodada.'
            }
          />
        )}
        {bye.map((id) => (
          <div className="bye-note" key={id}>
            <ClockIcon />
            {teams.find((t) => t.id === id)?.name} folga nesta rodada.
          </div>
        ))}
      </section>
      <div className="calendar-note">
        <CircleHelp size={17} />
        <p>
          Os jogos seguem a ordem do calendário.{' '}
          {league.format === 'league'
            ? 'Vitória vale 3 pontos; empate, 1. Desempate por vitórias, saldo de gols e gols marcados.'
            : 'Os confrontos do mata-mata são gerados após a definição dos classificados. Empates vão para os pênaltis.'}{' '}
          {league.yellow_limit} amarelo(s) suspendem por um jogo; vermelho, por{' '}
          {league.red_suspension}.{' '}
          {league.injuries_enabled
            ? `Lesões afastam o atleta por ${league.injury_min_rounds} a ${league.injury_max_rounds} rodada(s).`
            : 'Lesões desativadas nesta edição.'}
        </p>
      </div>
    </>
  )
}
function ClockIcon() {
  return <CalendarDays size={15} />
}
