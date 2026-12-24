import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, ChartNoAxesColumnIncreasing, Flag, Medal, Trophy, Users } from 'lucide-react'
import { Crest, Empty } from './components'
import { FootballIcon } from './MatchSymbols'
import TablePagination, { paginateSlice, STATS_PAGE_SIZE } from './TablePagination'
import type { League, PlayerStats, Team } from './types'

const categories = [
  {
    id: 'goals',
    name: 'Artilharia',
    title: 'Gols',
    metric: 'GOLS NA TEMPORADA',
    description: 'Quem transformou chances em gols.',
    empty: 'O primeiro gol ainda está por vir.',
    icon: FootballIcon,
  },
  {
    id: 'assists',
    name: 'Assistências',
    title: 'Assistências',
    metric: 'ASSISTÊNCIAS NA TEMPORADA',
    description: 'O último passe antes da rede balançar.',
    empty: 'As primeiras assistências aparecem após os jogos.',
    icon: Users,
  },
  {
    id: 'ratings',
    name: 'Notas médias',
    title: 'Nota média',
    metric: 'MÉDIA DAS ATUAÇÕES',
    description: 'Consistência em cada minuto dentro de campo.',
    empty: 'Dispute uma partida para começar as avaliações.',
    icon: ChartNoAxesColumnIncreasing,
  },
  {
    id: 'cards',
    name: 'Disciplina',
    title: 'Cartões',
    metric: 'CARTÕES NA TEMPORADA',
    description: 'Os registros de disciplina desta edição.',
    empty: 'Nenhum cartão registrado nesta edição.',
    icon: Flag,
  },
  {
    id: 'motm',
    name: 'Melhor em campo',
    title: 'Prêmios',
    metric: 'PRÊMIOS DE MELHOR EM CAMPO',
    description: 'Quem assumiu o protagonismo em cada partida.',
    empty: 'O primeiro destaque aparece ao encerrar uma partida.',
    icon: Trophy,
  },
]
type Category = (typeof categories)[number]
function value(p: PlayerStats, tab: string) {
  return tab === 'ratings'
    ? p.average_rating
    : tab === 'cards'
      ? p.red * 3 + p.yellow
      : tab === 'motm'
        ? p.motm
        : p[tab as 'goals' | 'assists']
}

export default function SeasonStatistics({ league, teams }: { league: League; teams: Team[] }) {
  const [tab, setTab] = useState('goals')
  const [rankingPageIndex, setRankingPageIndex] = useState(0)
  const [disciplinePageIndex, setDisciplinePageIndex] = useState(0)
  const category = categories.find((c) => c.id === tab)!
  const rows = league.players
    .filter((p) => (tab === 'ratings' ? p.appearances > 0 : value(p, tab) > 0))
    .sort((a, b) => value(b, tab) - value(a, tab) || a.name.localeCompare(b.name))
  const best = rows[0]
  const appearances = league.players.reduce((n, p) => n + p.appearances, 0)
  const total =
    tab === 'ratings'
      ? appearances
        ? league.players.reduce((n, p) => n + p.average_rating * p.appearances, 0) / appearances
        : 0
      : league.players.reduce((n, p) => n + (tab === 'cards' ? p.yellow + p.red : value(p, tab)), 0)
  const number = tab === 'ratings' ? total.toFixed(2) : String(total).padStart(2, '0')
  const leaderValue = best
    ? tab === 'ratings'
      ? best.average_rating.toFixed(2)
      : tab === 'cards'
        ? `${best.yellow} A · ${best.red} V`
        : String(value(best, tab))
    : '—'
  const thirdLabel =
    tab === 'ratings'
      ? 'ATLETAS AVALIADOS'
      : tab === 'cards'
        ? 'CARTÕES VERMELHOS'
        : tab === 'motm'
          ? 'JOGADORES PREMIADOS'
          : tab === 'assists'
            ? 'JOGADORES COM ASSISTÊNCIAS'
            : 'JOGADORES COM GOLS'
  const thirdValue = tab === 'cards' ? league.players.reduce((n, p) => n + p.red, 0) : rows.length
  const suspended = useMemo(
    () => league.discipline.filter((d) => !d.available),
    [league.discipline],
  )
  const rankingPage = useMemo(() => paginateSlice(rows, rankingPageIndex), [rows, rankingPageIndex])
  const suspensionPage = useMemo(
    () => paginateSlice(suspended, disciplinePageIndex),
    [suspended, disciplinePageIndex],
  )
  useEffect(() => {
    setRankingPageIndex(0)
    setDisciplinePageIndex(0)
  }, [tab, league.id])
  return (
    <>
      <section className="season-statistics">
        <div className="statistics-intro">
          <div>
            <span className="eyebrow">OS NÚMEROS CONTAM A HISTÓRIA</span>
            <h2>Quem faz o campeonato acontecer</h2>
            <p>{category.description}</p>
          </div>
          <span className="tag">
            {league.edition}ª EDIÇÃO · {league.finished_matches} JOGOS
          </span>
        </div>
        <div
          className="statistics-categories"
          role="tablist"
          aria-label="Categoria das estatísticas"
        >
          {categories.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={tab === c.id}
              onClick={() => {
                setTab(c.id)
                setRankingPageIndex(0)
                setDisciplinePageIndex(0)
              }}
            >
              <c.icon size={17} />
              {c.name}
            </button>
          ))}
        </div>
        <div className="statistics-summary">
          <div className="panel stat-summary-total">
            <span className="stat-summary-icon">
              <category.icon size={22} />
            </span>
            <span>{category.metric}</span>
            <strong>{number}</strong>
            <small>
              {tab === 'ratings'
                ? 'Notas de 1 a 10'
                : tab === 'cards'
                  ? 'Amarelos e vermelhos'
                  : `Nesta edição de ${league.name}`}
            </small>
          </div>
          <div className="panel stat-summary-leader">
            <span className="eyebrow">
              {tab === 'cards' ? 'MAIOR REGISTRO DISCIPLINAR' : 'LÍDER DO RANKING'}
            </span>
            {best ? (
              <>
                <Crest team={teams.find((t) => t.id === best.team_id)} size={43} />
                <div>
                  <h3>{best.name}</h3>
                  <p>{teams.find((t) => t.id === best.team_id)?.name}</p>
                </div>
                <b>{leaderValue}</b>
              </>
            ) : (
              <div className="stat-leader-pending">
                <Medal size={27} />
                <p>A próxima partida pode revelar o primeiro nome.</p>
              </div>
            )}
          </div>
          <div className="panel stat-summary-third">
            <span>{thirdLabel}</span>
            <strong>{String(thirdValue).padStart(2, '0')}</strong>
            <small>
              {tab === 'cards'
                ? `Vermelho: ${league.red_suspension} jogo(s) de suspensão`
                : 'Uma disputa que muda a cada rodada'}
            </small>
          </div>
        </div>
        <section className="panel statistics-panel">
          <div className="section-heading">
            <div>
              <h2>{category.name}</h2>
              <p>
                {tab === 'ratings'
                  ? 'Média das notas de quem entrou em campo.'
                  : tab === 'cards'
                    ? `Suspensão a cada ${league.yellow_limit} amarelo(s).`
                    : 'Ranking de partidas encerradas.'}
              </p>
            </div>
            <span className="ranking-count">
              {rows.length} {rows.length === 1 ? 'JOGADOR' : 'JOGADORES'}
            </span>
          </div>
          {rows.length ? (
            <>
              <div className="table-scroll">
                <table
                  className="stats-table focused-stats-table"
                  aria-label={`Ranking de ${category.name.toLocaleLowerCase()}`}
                >
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Jogador</th>
                      <th>Clube</th>
                      <th>Posição</th>
                      {tab === 'cards' ? (
                        <>
                          <th>Amarelos</th>
                          <th>Vermelhos</th>
                        </>
                      ) : (
                        <th>{category.title}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rankingPage.slice.map((p, i) => (
                      <StatisticsRow
                        key={`${p.team_id}-${p.id}`}
                        player={p}
                        index={rankingPage.page * STATS_PAGE_SIZE + i}
                        team={teams.find((t) => t.id === p.team_id)!}
                        category={category}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              <TablePagination
                page={rankingPage.page}
                total={rows.length}
                onPage={setRankingPageIndex}
                label={`Paginação do ranking de ${category.name.toLocaleLowerCase()}`}
              />
            </>
          ) : (
            <Empty
              title={category.empty}
              text="Simule as partidas e acompanhe este ranking conforme a edição avança."
            />
          )}
        </section>
      </section>
      {tab === 'cards' && suspended.length > 0 && (
        <section className="panel suspension-panel">
          <div className="section-heading">
            <div>
              <h2>Fora da próxima partida</h2>
              <p>Suspensões e lesões atuais da edição.</p>
            </div>
            <Flag size={18} />
          </div>
          {suspensionPage.slice.map((d) => (
            <div className="suspension-row" key={`${d.team_id}-${d.player_id}`}>
              <strong>{d.name}</strong>
              <span>{teams.find((t) => t.id === d.team_id)?.name}</span>
              <span className="tag">
                {d.games ? `${d.games} jogo(s) suspenso` : ''}
                {d.injury_rounds ? ` · ${d.injury_rounds} rodada(s) lesionado` : ''}
              </span>
            </div>
          ))}
          <TablePagination
            page={suspensionPage.page}
            total={suspended.length}
            onPage={setDisciplinePageIndex}
            label="Paginação de suspensões e lesões"
          />
        </section>
      )}
    </>
  )
}

function StatisticsRow({
  player: p,
  index,
  team,
  category,
}: {
  player: PlayerStats
  index: number
  team: Team
  category: Category
}) {
  return (
    <tr className={index === 0 ? 'ranking-leader' : ''}>
      <td>
        <span className="ranking-position">
          {index === 0 ? <Trophy size={16} /> : String(index + 1).padStart(2, '0')}
        </span>
      </td>
      <td>
        <a className="rank-player" href={`#teams/${team.id}`}>
          <span className="rank-player-avatar">
            {p.name
              .split(' ')
              .map((n) => n[0])
              .slice(0, 2)
              .join('')}
          </span>
          <strong>{p.name}</strong>
          <ArrowUpRight size={13} />
        </a>
      </td>
      <td>
        <a className="rank-team" href={`#teams/${team.id}`}>
          <Crest team={team} size={29} />
          <span>{team.name}</span>
        </a>
      </td>
      <td>
        <span className="position">{p.position}</span>
      </td>
      {category.id === 'cards' ? (
        <>
          <td>
            <span className="discipline-number">
              <i className="small-card yellow" />
              {p.yellow}
            </span>
          </td>
          <td>
            <span className="discipline-number">
              <i className="small-card red" />
              {p.red}
            </span>
          </td>
        </>
      ) : (
        <td>
          <b className={`ranking-value ${category.id === 'ratings' ? 'is-grade' : ''}`}>
            {category.id === 'ratings' ? p.average_rating.toFixed(2) : value(p, category.id)}
          </b>
        </td>
      )}
    </tr>
  )
}
