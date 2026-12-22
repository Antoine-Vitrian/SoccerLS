import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from './api'
import { Empty } from './components'
import { normalize } from './competitionUtils'
import type { Team } from './types'

type TeamPlayerStat = {
  id: string
  name: string
  position: string
  number: number
  appearances: number
  minutes: number
  goals: number
  assists: number
  yellow: number
  red: number
  average_rating: number
  motm: number
}

type TeamStatsResponse = {
  matches_played: number
  players: TeamPlayerStat[]
}

export default function TeamStats({ team }: { team: Team }) {
  const [stats, setStats] = useState<TeamStatsResponse | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!team.id) return
    let active = true
    api<TeamStatsResponse>(`/teams/${team.id}/stats`)
      .then((res) => {
        if (active) {
          setStats(res)
          setError('')
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message)
      })
    return () => {
      active = false
    }
  }, [team.id])

  const rows = useMemo(() => {
    if (!stats) return []
    const q = normalize(query.trim())
    return q
      ? stats.players.filter((p) => normalize(`${p.name} ${p.position}`).includes(q))
      : stats.players
  }, [stats, query])

  if (!team.id) {
    return (
      <section className="panel">
        <Empty
          title="As estatísticas aparecem depois do cadastro"
          text="As estatísticas gerais dos atletas aparecem aqui conforme o time disputar partidas."
        />
      </section>
    )
  }

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <h2>Estatísticas gerais do elenco</h2>
          <p>
            Números acumulados em todos os campeonatos disputados por {team.name}
            {stats
              ? ` (${stats.matches_played} jogo${stats.matches_played === 1 ? '' : 's'}).`
              : '.'}
          </p>
        </div>
        {stats && <span className="tag">{rows.length} atletas</span>}
      </div>
      {error && <div className="error-banner">{error}</div>}
      {!stats ? (
        <div className="loading">
          <span className="spinner" />
          <p>Carregando estatísticas gerais…</p>
        </div>
      ) : (
        <>
          <div className="roster-tools league-players-tools">
            <div className="search-input">
              <Search size={15} />
              <input
                aria-label="Buscar atleta nas estatísticas gerais"
                placeholder="Buscar jogador ou posição…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="table-scroll">
            <table className="roster-table" aria-label="Estatísticas gerais do elenco">
              <thead>
                <tr>
                  <th>Nº</th>
                  <th>Jogador</th>
                  <th>Posição</th>
                  <th>Jogos</th>
                  <th>Min</th>
                  <th>Gols</th>
                  <th>Assist.</th>
                  <th>Cartões</th>
                  <th>Nota média</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>{p.number}</td>
                    <td>
                      <strong>{p.name}</strong>
                    </td>
                    <td>{p.position}</td>
                    <td>{p.appearances}</td>
                    <td>{p.minutes}&apos;</td>
                    <td>
                      <b>{p.goals}</b>
                    </td>
                    <td>{p.assists}</td>
                    <td>{p.yellow || p.red ? `${p.yellow}A · ${p.red}V` : '—'}</td>
                    <td>
                      {p.appearances > 0 ? (
                        <span className="rating">{p.average_rating.toFixed(1)}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={9} className="muted">
                      Nenhum atleta encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
