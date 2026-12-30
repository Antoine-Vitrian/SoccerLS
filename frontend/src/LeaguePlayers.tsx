import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Crest, Empty } from './components'
import { normalize } from './competitionUtils'
import TablePagination, { paginateSlice } from './TablePagination'
import { formatMarketValue } from './marketValue'
import type { League, Team } from './types'

export default function LeaguePlayers({ league, teams }: { league: League; teams: Team[] }) {
  const leagueTeams = useMemo(
    () => teams.filter((t) => league.team_ids.includes(t.id)),
    [teams, league.team_ids],
  )
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)

  const selectedTeam = useMemo(
    () => leagueTeams.find((t) => t.id === selectedTeamId) || null,
    [leagueTeams, selectedTeamId],
  )

  const statsMap = useMemo(() => {
    const map = new Map<string, League['players'][number]>()
    for (const p of league.players) map.set(`${p.team_id}:${p.id}`, p)
    return map
  }, [league.players])

  const disciplineMap = useMemo(() => {
    const map = new Map<string, League['discipline'][number]>()
    for (const d of league.discipline) map.set(`${d.team_id}:${d.player_id}`, d)
    return map
  }, [league.discipline])

  const rows = useMemo(() => {
    if (!selectedTeam) return []
    const q = normalize(query.trim())
    const list = selectedTeam.players.map((player) => {
      const key = `${selectedTeam.id}:${player.id}`
      const st = statsMap.get(key)
      const disc = disciplineMap.get(key)
      const injuryRounds = disc?.injury_rounds ?? 0
      const suspensionGames = disc?.games ?? 0
      const activeYellows = disc?.yellows ?? 0
      const status =
        injuryRounds > 0
          ? `Lesionado (${injuryRounds} rod.)`
          : suspensionGames > 0
            ? `Suspenso (${suspensionGames} jogo${suspensionGames > 1 ? 's' : ''})`
            : 'Disponível'
      return {
        key,
        player,
        status,
        injured: injuryRounds > 0,
        suspended: suspensionGames > 0,
        activeYellows,
        appearances: st?.appearances ?? 0,
        minutes: st?.minutes ?? 0,
        goals: st?.goals ?? 0,
        assists: st?.assists ?? 0,
        yellow: st?.yellow ?? 0,
        red: st?.red ?? 0,
        averageRating: st?.average_rating ?? 0,
      }
    })
    const filtered = q
      ? list.filter((r) =>
          normalize(`${r.player.name} ${r.player.position} ${r.status}`).includes(q),
        )
      : list
    return filtered.sort(
      (a, b) =>
        b.goals - a.goals ||
        b.averageRating - a.averageRating ||
        b.appearances - a.appearances ||
        a.player.name.localeCompare(b.player.name, 'pt-BR'),
    )
  }, [selectedTeam, query, statsMap, disciplineMap])

  const pageData = useMemo(() => paginateSlice(rows, page), [rows, page])

  useEffect(() => {
    setPage(0)
  }, [selectedTeamId, query, league.id])

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>Atletas no campeonato</h2>
          <p>
            Escolha um time para ver disponibilidade, lesões, suspensões, jogos, minutos, gols,
            assistências, cartões e nota média nesta edição.
          </p>
        </div>
        {selectedTeam && <span className="tag">{rows.length} atletas</span>}
      </div>
      <div className="league-team-pills" role="group" aria-label="Escolher time do campeonato">
        {leagueTeams.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`league-team-pill${selectedTeamId === t.id ? ' active' : ''}`}
            onClick={() => {
              setSelectedTeamId(t.id)
              setQuery('')
              setPage(0)
            }}
          >
            <Crest team={t} size={22} />
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      {!selectedTeam ? (
        <Empty
          title="Escolha um time"
          text="Selecione um dos times acima para visualizar a disponibilidade e as estatísticas de todos os atletas neste campeonato."
        />
      ) : (
        <>
          <div className="roster-tools league-players-tools">
            <div className="search-input">
              <Search size={15} />
              <input
                aria-label="Buscar atleta no campeonato"
                placeholder="Buscar jogador, posição ou situação…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <span className="muted">Limite de amarelos: {league.yellow_limit}</span>
          </div>
          <div className="table-scroll">
            <table
              className="roster-table"
              aria-label={`Atletas de ${selectedTeam.name} no campeonato`}
            >
              <thead>
                <tr>
                  <th>Jogador</th>
                  <th>Posição</th>
                  <th>Valor</th>
                  <th>Situação</th>
                  <th>Jogos</th>
                  <th>Min</th>
                  <th>Gols</th>
                  <th>Assist.</th>
                  <th>Cartões</th>
                  <th>Nota média</th>
                </tr>
              </thead>
              <tbody>
                {pageData.slice.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <strong>{r.player.name}</strong>
                    </td>
                    <td>{r.player.position}</td>
                    <td>
                      <span className="market-value">{formatMarketValue(r.player)}</span>
                    </td>
                    <td>
                      <span
                        className={`situation-badge ${r.injured ? 'situation-injured' : r.suspended ? 'situation-suspended' : 'situation-ok'}`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td>{r.appearances}</td>
                    <td>{r.minutes}&apos;</td>
                    <td>
                      <b>{r.goals}</b>
                    </td>
                    <td>{r.assists}</td>
                    <td>{r.yellow || r.red ? `${r.yellow}A · ${r.red}V` : '—'}</td>
                    <td>
                      {r.appearances > 0 ? (
                        <span className="rating">{r.averageRating.toFixed(1)}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={10} className="muted">
                      Nenhum atleta encontrado para este filtro.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={pageData.page}
            total={rows.length}
            onPage={setPage}
            label="Paginação dos atletas no campeonato"
          />
        </>
      )}
    </section>
  )
}
