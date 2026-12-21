import { useEffect, useState } from 'react'
import { HeartPulse, ShieldCheck, Flag, Search } from 'lucide-react'
import { api } from './api'
import { Empty } from './components'
import { normalize } from './competitionUtils'
import type { Team, TeamAvailability as EditionAvailability } from './types'

export default function TeamAvailability({ team }: { team: Team }) {
  const [editions, setEditions] = useState<EditionAvailability[]>([])
  const [selected, setSelected] = useState(0)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!team.id) {
      setLoading(false)
      return
    }
    let active = true
    const refresh = () =>
      api<EditionAvailability[]>(`/teams/${team.id}/availability`)
        .then((data) => {
          if (active) {
            setEditions(data)
            setSelected(
              (s) =>
                s || data.find((e) => e.status === 'active')?.league_id || data[0]?.league_id || 0,
            )
            setLoading(false)
            setError('')
          }
        })
        .catch((e) => {
          if (active) {
            setError(e.message)
            setLoading(false)
          }
        })
    refresh()
    const timer = setInterval(refresh, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [team.id])
  const edition = editions.find((e) => e.league_id === selected)
  if (loading) return <div className="loading-state">Consultando o elenco…</div>
  if (error) return <div className="error-banner">{error}</div>
  if (!edition)
    return (
      <section className="panel">
        <Empty
          title="O time ainda não entrou em uma competição"
          text="Cadastre o time em um campeonato para acompanhar cartões, suspensões e recuperação de lesões por edição."
        />
      </section>
    )
  return (
    <section className="panel availability-panel">
      <div className="section-heading">
        <div>
          <h2>
            <HeartPulse size={17} />
            Condição do elenco
          </h2>
          <p>Suspensões por jogo e recuperação por rodada. Os dados são separados por edição.</p>
        </div>
        <select
          aria-label="Campeonato da disponibilidade"
          value={selected}
          onChange={(e) => setSelected(+e.target.value)}
        >
          {editions.map((e) => (
            <option value={e.league_id} key={e.league_id}>
              {e.name} · {e.edition}ª edição{e.status === 'finished' ? ' · Encerrada' : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="availability-summary">
        <span>
          <ShieldCheck size={17} />
          <b>{edition.players.filter((p) => p.available).length}</b>Disponíveis
        </span>
        <span>
          <Flag size={17} />
          <b>{edition.players.filter((p) => p.games > 0).length}</b>Suspensos
        </span>
        <span>
          <HeartPulse size={17} />
          <b>{edition.players.filter((p) => p.injury_rounds > 0).length}</b>Lesionados
        </span>
      </div>
      <div className="roster-tools">
        <div className="search-input">
          <Search size={15} />
          <input
            aria-label="Pesquisar disponibilidade"
            placeholder="Buscar jogador…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <span className="muted">Limite de amarelos: {edition.yellow_limit}</span>
      </div>
      <div className="table-scroll">
        <table className="availability-table">
          <thead>
            <tr>
              <th>Jogador</th>
              <th>Condição</th>
              <th>Amarelos</th>
              <th>Suspensão restante</th>
              <th>Recuperação</th>
              <th>Retorno após lesão</th>
            </tr>
          </thead>
          <tbody>
            {edition.players
              .filter((p) => normalize(p.name).includes(normalize(query)))
              .map((p) => (
                <tr key={p.player_id}>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  <td>
                    <span className={`availability-badge ${p.available ? 'available' : 'out'}`}>
                      {p.available
                        ? 'Disponível'
                        : p.games && p.injury_rounds
                          ? 'Suspenso e lesionado'
                          : p.games
                            ? 'Suspenso'
                            : 'Lesionado'}
                    </span>
                  </td>
                  <td>
                    {p.yellows}/{edition.yellow_limit}
                  </td>
                  <td>{p.games ? `${p.games} jogo(s)` : '—'}</td>
                  <td>{p.injury_rounds ? `${p.injury_rounds} rodada(s)` : '—'}</td>
                  <td>{p.return_round ? `Rodada ${p.return_round}` : '—'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p className="availability-note">
        Lesões contam rodadas do campeonato, incluindo folgas. Suspensões são cumpridas nos jogos do
        clube. Reservas disponíveis completam automaticamente a escalação; mantenha opções no banco.{' '}
        {edition.status === 'finished'
          ? 'Esta edição foi encerrada. A próxima começa com os atletas recuperados e cartões zerados.'
          : ''}
      </p>
    </section>
  )
}
