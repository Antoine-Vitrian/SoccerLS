import { useEffect, useState } from 'react'
import { Trophy, Play, ArrowUpRight, Globe2, Medal, Shield, Flag, HeartPulse } from 'lucide-react'
import { api } from './api'
import { Crest, Empty } from './components'
import { formatNames, locationLabel } from './competitionUtils'
import type { HallEntry, League, Team } from './types'
import Standings from './Standings'

export function CompetitionRules({ league }: { league: League }) {
  return (
    <section className="panel competition-rules">
      <div className="section-heading">
        <h2>Regulamento da edição</h2>
        <span className="tag">{league.edition}ª EDIÇÃO</span>
      </div>
      <div className="rule-grid">
        {league.format !== 'league' && (
          <div>
            <Trophy size={18} />
            <strong>{league.knockout_legs === 2 ? 'Ida e volta' : 'Jogo único'}</strong>
            <span>
              Final {league.final_legs === 2 ? 'em ida e volta' : 'única'}
              {league.final_neutral || league.neutral_venue
                ? ' · campo neutro na final única'
                : ''}{' '}
              · empate decisivo vai aos pênaltis
            </span>
          </div>
        )}
        {league.third_place && league.format !== 'league' && (
          <div>
            <Medal size={18} />
            <strong>Terceiro lugar</strong>
            <span>Entre os derrotados das semifinais</span>
          </div>
        )}
        {league.neutral_venue && (
          <div>
            <Globe2 size={18} />
            <strong>Campo neutro</strong>
            <span>Sem vantagem de mando em todas as partidas</span>
          </div>
        )}
        <div>
          <Flag size={18} />
          <strong>{league.yellow_limit} amarelo(s)</strong>
          <span>Suspensão por um jogo</span>
        </div>
        <div>
          <Shield size={18} />
          <strong>{league.red_suspension} jogo(s)</strong>
          <span>Suspensão por cartão vermelho</span>
        </div>
        <div>
          <HeartPulse size={18} />
          <strong>
            {league.injuries_enabled
              ? `${league.injury_min_rounds} a ${league.injury_max_rounds} rodadas`
              : 'Desativadas'}
          </strong>
          <span>Tempo de recuperação de lesões</span>
        </div>
      </div>
    </section>
  )
}

export function TournamentBoard({
  league,
  teams,
  onOpen,
}: {
  league: League
  teams: Team[]
  onOpen: (id: number) => void
}) {
  const count =
    league.format === 'knockout'
      ? league.team_ids.length
      : league.format === 'league_playoffs'
        ? league.playoff_teams
        : league.group_count * league.advance_per_group
  const stages = Math.log2(count)
  return (
    <>
      {league.format === 'league_playoffs' && (
        <section className="panel playoff-table">
          <div className="section-heading">
            <div>
              <h2>Classificação da liga</h2>
              <p>
                Os {league.playoff_teams} melhores avançam aos playoffs. Os jogos eliminatórios não
                alteram esta tabela.
              </p>
            </div>
          </div>
          <Standings league={league} teams={teams} />
        </section>
      )}
      <div className="groups-grid">
        {league.groups.map((group) => (
          <section className="panel group-panel" key={group.name}>
            <div className="section-heading">
              <h2>Grupo {group.name}</h2>
              <span className="tag">{league.advance_per_group} CLASSIFICA(M)</span>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Clube</th>
                    <th>PTS</th>
                    <th>J</th>
                    <th>V</th>
                    <th>SG</th>
                  </tr>
                </thead>
                <tbody>
                  {group.standings.map((s, i) => (
                    <tr key={s.team_id} className={i < league.advance_per_group ? 'qualifier' : ''}>
                      <td>{i + 1}</td>
                      <td>
                        <span className="table-team">
                          <Crest team={teams.find((t) => t.id === s.team_id)} size={25} />
                          <strong>{teams.find((t) => t.id === s.team_id)?.name}</strong>
                        </span>
                      </td>
                      <td>
                        <b>{s.points}</b>
                      </td>
                      <td>{s.played}</td>
                      <td>{s.won}</td>
                      <td>
                        {s.gd > 0 ? '+' : ''}
                        {s.gd}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
      <section className="panel bracket-panel">
        <div className="section-heading">
          <div>
            <h2>
              <Trophy size={17} />O caminho até a taça
            </h2>
            <p>
              {league.knockout_legs === 2
                ? 'Ida e volta com placar agregado.'
                : 'Eliminatórias em jogo único.'}{' '}
              Final {league.final_legs === 2 ? 'em ida e volta' : 'única'}. Empate decisivo vai aos
              pênaltis.
            </p>
          </div>
          <span className="tag">MATA-MATA</span>
        </div>
        <div className="bracket-scroll">
          <div className="bracket-columns">
            {Array.from({ length: stages }, (_, index) => {
              const size = 2 ** (stages - index)
              const label = (
                {
                  2: 'Final',
                  4: 'Semifinal',
                  8: 'Quartas de final',
                  16: 'Oitavas de final',
                  32: '16 avos de final',
                } as Record<number, string>
              )[size]
              const stage = league.bracket.find((s) => s.label === label)
              const stageMatches = stage?.matches
                .slice()
                .sort(
                  (a, b) =>
                    (a.first_leg_id || a.id) - (b.first_leg_id || b.id) ||
                    (a.leg || 1) - (b.leg || 1),
                )
              return (
                <div className="bracket-column" key={index}>
                  <h3>{label}</h3>
                  <div className="bracket-stage-games">
                    {Array.from(
                      { length: Math.max(size / 2, stage?.matches.length || 0) },
                      (_, j) => {
                        const match = stageMatches?.[j]
                        const first = match?.first_leg_id
                          ? league.matches.find((m) => m.id === match.first_leg_id)
                          : null
                        return match ? (
                          <button
                            key={j}
                            className={`bracket-game ${match.id === league.next_match_id ? 'next' : ''}`}
                            onClick={() => onOpen(match.id)}
                          >
                            {[match.home_id, match.away_id].map((id, i) => (
                              <span className={match.winner_id === id ? 'winner' : ''} key={id}>
                                <Crest team={teams.find((t) => t.id === id)} size={24} />
                                <strong>{teams.find((t) => t.id === id)?.name}</strong>
                                <b>
                                  {match.status === 'scheduled'
                                    ? '—'
                                    : i === 0
                                      ? match.home_score
                                      : match.away_score}
                                </b>
                              </span>
                            ))}
                            {first?.status === 'finished' && (
                              <em className="tie-aggregate">
                                Agregado: {first.away_score + match.home_score} ×{' '}
                                {first.home_score + match.away_score}
                              </em>
                            )}
                            <small>
                              {match.leg_count === 2 && (
                                <b>{match.leg === 2 ? 'VOLTA · ' : 'IDA · '}</b>
                              )}
                              {match.shootout_home !== null
                                ? `Pênaltis: ${match.shootout_home} × ${match.shootout_away}`
                                : match.status === 'finished'
                                  ? 'Encerrado'
                                  : match.status === 'live'
                                    ? 'Ao vivo'
                                    : match.id === league.next_match_id
                                      ? 'Próxima partida'
                                      : 'Agendado'}
                              <ArrowUpRight size={12} />
                            </small>
                          </button>
                        ) : (
                          <div className="bracket-placeholder" key={j}>
                            <span>Classificado a definir</span>
                            <span>Classificado a definir</span>
                          </div>
                        )
                      },
                    )}
                  </div>
                </div>
              )
            })}
            {league.bracket
              .filter((s) => s.label === 'Terceiro lugar')
              .map((stage) => (
                <div className="bracket-column" key={stage.label}>
                  <h3>Terceiro lugar</h3>
                  {stage.matches.map((match) => (
                    <button
                      className="bracket-game"
                      key={match.id}
                      onClick={() => onOpen(match.id)}
                    >
                      {[match.home_id, match.away_id].map((id, i) => (
                        <span className={match.winner_id === id ? 'winner' : ''} key={id}>
                          <Crest team={teams.find((t) => t.id === id)} size={24} />
                          <strong>{teams.find((t) => t.id === id)?.name}</strong>
                          <b>
                            {match.status === 'scheduled'
                              ? '—'
                              : i === 0
                                ? match.home_score
                                : match.away_score}
                          </b>
                        </span>
                      ))}
                      <small>
                        {match.shootout_home !== null
                          ? `Pênaltis: ${match.shootout_home} × ${match.shootout_away}`
                          : match.status === 'finished'
                            ? 'Encerrado'
                            : 'Disputa pelo bronze'}
                        <ArrowUpRight size={12} />
                      </small>
                    </button>
                  ))}
                </div>
              ))}
          </div>
        </div>
      </section>
    </>
  )
}

export function TournamentDashboard({
  league,
  teams,
  onOpen,
}: {
  league: League
  teams: Team[]
  onOpen: (id: number) => void
}) {
  const next = league.matches.find((m) => m.id === league.next_match_id)
  return (
    <>
      <section className="competition-banner panel">
        <div className="competition-banner-title">
          <Crest
            team={{
              name: league.name,
              short_name: 'SLS',
              color: league.primary_color,
              logo: league.logo,
            }}
            size={76}
          />
          <div>
            <span className="eyebrow">
              {formatNames[league.format]} · {league.edition}ª EDIÇÃO
            </span>
            <h2>{league.name}</h2>
            <p>
              <Globe2 size={13} />
              {locationLabel(league)} · {league.finished_matches}/{league.total_matches} jogos
              disputados
            </p>
          </div>
        </div>
        {league.honors ? (
          <div className="banner-champion">
            <Trophy size={24} />
            <Crest team={league.honors.champion} size={49} />
            <div>
              <small>CAMPEÃO</small>
              <strong>{league.honors.champion.name}</strong>
            </div>
          </div>
        ) : (
          next && (
            <div className="banner-next">
              <small>PRÓXIMO CONFRONTO</small>
              <strong>
                {teams.find((t) => t.id === next.home_id)?.short_name} ×{' '}
                {teams.find((t) => t.id === next.away_id)?.short_name}
              </strong>
              <button className="button button-primary" onClick={() => onOpen(next.id)}>
                <Play size={14} />
                Simular jogo
              </button>
            </div>
          )
        )}
      </section>
      <TournamentBoard league={league} teams={teams} onOpen={onOpen} />
      <CompetitionRules league={league} />
    </>
  )
}

export default function HallOfChampions({ onSelect }: { onSelect: (id: number) => void }) {
  const [entries, setEntries] = useState<HallEntry[] | null>(null)
  const [error, setError] = useState('')
  const [competition, setCompetition] = useState('')
  const [country, setCountry] = useState('')
  const [edition, setEdition] = useState('')
  useEffect(() => {
    api<HallEntry[]>('/hall')
      .then(setEntries)
      .catch((e) => setError(e.message))
  }, [])
  if (!entries)
    return <div className="loading-state">{error || 'Abrindo o livro dos campeões…'}</div>
  const competitions = [...new Map(entries.map((e) => [e.competition_id, e.name])).entries()]
  const filtered = entries.filter(
    (e) =>
      (!competition || e.competition_id === +competition) &&
      (!country || locationLabel(e) === country) &&
      (!edition || e.edition === +edition),
  )
  const titles = new Map<number, { team: Team; count: number }>()
  for (const entry of filtered) {
    const previous = titles.get(entry.champion.id)
    titles.set(entry.champion.id, { team: entry.champion, count: (previous?.count || 0) + 1 })
  }
  return (
    <>
      <div className="hall-intro panel">
        <Trophy size={38} />
        <div>
          <span className="eyebrow">ONDE AS CONQUISTAS FICAM</span>
          <h2>O apito final passa. A glória fica.</h2>
          <p>Campeões e vices registrados por campeonato e edição, com o histórico preservado.</p>
        </div>
        <span className="hall-count">
          {entries.length}
          <small>EDIÇÕES CONCLUÍDAS</small>
        </span>
      </div>
      <div className="hall-filters">
        <label>
          Campeonato
          <select
            aria-label="Filtrar campeões por campeonato"
            value={competition}
            onChange={(e) => {
              setCompetition(e.target.value)
              setEdition('')
            }}
          >
            <option value="">Todos os campeonatos</option>
            {competitions.map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Região
          <select
            aria-label="Filtrar campeões por região"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          >
            <option value="">Todas as regiões</option>
            {[...new Set(entries.map(locationLabel))].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Edição
          <select
            aria-label="Filtrar campeões por edição"
            value={edition}
            onChange={(e) => setEdition(e.target.value)}
          >
            <option value="">Todas as edições</option>
            {[
              ...new Set(
                entries
                  .filter((e) => !competition || e.competition_id === +competition)
                  .map((e) => e.edition),
              ),
            ]
              .sort((a, b) => a - b)
              .map((n) => (
                <option value={n} key={n}>
                  {n}ª edição
                </option>
              ))}
          </select>
        </label>
      </div>
      {!filtered.length ? (
        <Empty
          title="A próxima taça ainda está em disputa"
          text="Conclua uma edição para registrar o campeão aqui. Você também pode ajustar os filtros."
        />
      ) : (
        <>
          <div className="hall-grid">
            {filtered.map((entry) => (
              <article
                className="panel honor-card"
                key={entry.id}
                style={{ '--honor-color': entry.primary_color } as React.CSSProperties}
              >
                <div className="honor-competition">
                  <Crest
                    team={{
                      name: entry.name,
                      short_name: 'SLS',
                      color: entry.primary_color,
                      logo: entry.logo,
                    }}
                    size={35}
                  />
                  <div>
                    <h3>{entry.name}</h3>
                    <small>
                      {entry.edition}ª edição · {formatNames[entry.format]}
                    </small>
                  </div>
                  <Medal size={20} />
                </div>
                <div className="honor-winner">
                  <span>CAMPEÃO</span>
                  <Crest team={entry.champion} size={93} />
                  <h2>{entry.champion.name}</h2>
                  <p>{locationLabel(entry)}</p>
                </div>
                <div className="honor-runner">
                  <span>VICE-CAMPEÃO</span>
                  <Crest team={entry.runner_up} size={25} />
                  <strong>{entry.runner_up.name}</strong>
                </div>
                {entry.third_place && (
                  <div className="honor-bronze">
                    <Medal size={15} />
                    <span>3º LUGAR</span>
                    <Crest team={entry.third_place} size={22} />
                    <strong>{entry.third_place.name}</strong>
                  </div>
                )}
                <button className="text-button" onClick={() => onSelect(entry.id)}>
                  Rever esta edição
                  <ArrowUpRight size={14} />
                </button>
              </article>
            ))}
          </div>
          <section className="panel title-ranking">
            <div className="section-heading">
              <h2>Os maiores vencedores</h2>
              <span className="tag">FILTROS ATUAIS</span>
            </div>
            {[...titles.values()]
              .sort((a, b) => b.count - a.count || a.team.name.localeCompare(b.team.name))
              .map(({ team, count }, i) => (
                <div className="title-ranking-row" key={team.id}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <Crest team={team} size={31} />
                  <strong>{team.name}</strong>
                  <b>
                    {count} {count === 1 ? 'título' : 'títulos'}
                  </b>
                </div>
              ))}
          </section>
        </>
      )}
    </>
  )
}
