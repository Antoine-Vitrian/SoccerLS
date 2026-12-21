import { Trophy } from 'lucide-react'
import Standings from './Standings'
import { TournamentBoard } from './CompetitionViews'
import type { League, Team } from './types'

export default function TablePage({
  league,
  teams,
  onOpen,
}: {
  league: League
  teams: Team[]
  onOpen: (id: number) => void
}) {
  if (league.format === 'knockout')
    return (
      <div className="standings-page">
        <TournamentBoard league={league} teams={teams} onOpen={onOpen} />
      </div>
    )
  const groups =
    league.format === 'groups_knockout'
      ? league.groups
      : [{ name: '', standings: league.standings }]
  return (
    <div className="standings-page">
      {groups.map((group) => (
        <section className="panel full-standings" key={group.name}>
          <div className="section-heading">
            <div>
              <h2>{group.name ? `Grupo ${group.name}` : 'Tabela do campeonato'}</h2>
              <p>
                {league.name} · {league.edition}ª edição
                {group.name ? ` · ${league.advance_per_group} classificado(s)` : ''}
              </p>
            </div>
            <span className="tag">
              {league.status === 'finished'
                ? 'CLASSIFICAÇÃO FINAL'
                : `RODADA ${league.current_round} / ${league.total_rounds}`}
            </span>
          </div>
          <Standings league={{ ...league, standings: group.standings }} teams={teams} />
          <div className="standings-footnote">
            <span>
              <Trophy size={13} />
              {group.name
                ? `${league.advance_per_group} avançam por grupo`
                : league.format === 'league_playoffs'
                  ? `${league.playoff_teams} equipes avançam aos playoffs · somente fase de liga`
                  : 'Vitória: 3 pontos · Empate: 1 ponto'}
            </span>
            <span>Desempate: vitórias, saldo de gols e gols marcados.</span>
          </div>
        </section>
      ))}
      <p className="standings-abbreviations">
        <b>J</b> Jogos <b>V</b> Vitórias <b>E</b> Empates <b>D</b> Derrotas <b>GP</b> Gols pró{' '}
        <b>GC</b> Gols contra <b>SG</b> Saldo de gols
      </p>
    </div>
  )
}
