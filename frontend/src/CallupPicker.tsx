import { useEffect, useState } from 'react'
import { Check, Search, Users } from 'lucide-react'
import { api } from './api'
import { Modal } from './components'
import { normalize } from './competitionUtils'
import type { Player } from './types'

type Candidate = Player & { source_team_id: number; source_team_name: string }
export default function CallupPicker({
  country,
  roster,
  teamId,
  onClose,
  onSelect,
}: {
  country: string
  roster: Player[]
  teamId: number
  onClose: () => void
  onSelect: (players: Player[]) => void
}) {
  const [players, setPlayers] = useState<Candidate[]>([]),
    [query, setQuery] = useState(''),
    [position, setPosition] = useState(''),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    api<Candidate[]>(`/players?country=${encodeURIComponent(country)}`)
      .then((data) => {
        if (active) setPlayers(data.filter((p) => p.source_team_id !== teamId))
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [country, teamId])
  const existing = new Set(roster.map((p) => p.id))
  const visible = players.filter(
    (p) =>
      normalize(p.name + ' ' + p.source_team_name).includes(normalize(query)) &&
      (!position || p.position === position),
  )
  const remaining = 50 - roster.length
  function confirm() {
    const used = new Set(roster.map((p) => p.number))
    const called = players
      .filter((p) => selected.includes(p.id))
      .map((p) => {
        const number = used.has(p.number)
          ? Array.from({ length: 99 }, (_, i) => i + 1).find((n) => !used.has(n))!
          : p.number
        used.add(number)
        return { ...p, number, captain: false, penalty_order: 0, free_kick_taker: false, corner_taker: false }
      })
    onSelect(called)
  }
  return (
    <Modal
      title={`Convocar para ${country}`}
      subtitle="O jogador continua no clube. Camisa, capitão e cobradores são definidos nesta seleção."
      onClose={onClose}
      wide
    >
      <div className="callup-filters">
        <div className="search-input">
          <Search size={15} />
          <input
            aria-label="Pesquisar atleta para convocar"
            placeholder="Nome do jogador ou equipe de origem…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="Filtrar convocação por posição"
          value={position}
          onChange={(e) => setPosition(e.target.value)}
        >
          <option value="">Todas as posições</option>
          {[...new Set(players.map((p) => p.position))].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      <p className="callup-summary">
        <Users size={15} /> {players.length} atletas de {country} · {selected.length} selecionados ·{' '}
        {remaining} vagas
      </p>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="callup-list">
        {visible.map((p) => (
          <label
            className={`callup-option ${selected.includes(p.id) ? 'selected' : ''}`}
            key={p.id}
          >
            <input
              type="checkbox"
              aria-label={`Convocar ${p.name}`}
              checked={existing.has(p.id) || selected.includes(p.id)}
              disabled={
                existing.has(p.id) || (!selected.includes(p.id) && selected.length >= remaining)
              }
              onChange={(e) =>
                setSelected((ids) =>
                  e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                )
              }
            />
            <span className="position-pill">{p.position}</span>
            <span className="callup-name">
              <strong>{p.name}</strong>
              <small>
                {p.source_team_name} · {p.age} anos · {p.nationality}
              </small>
            </span>
            <span className="rating">{p.ability}</span>
            {existing.has(p.id) && <small>Convocado</small>}
          </label>
        ))}
        {!visible.length && (
          <div className="empty">
            <h3>{loading ? 'Buscando atletas…' : 'Nenhum atleta encontrado'}</h3>
            <p>
              {loading
                ? 'Consultando os cadastros existentes.'
                : 'Cadastre jogadores com esta nacionalidade em um clube ou ajuste a pesquisa.'}
            </p>
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button className="button button-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button className="button button-primary" disabled={!selected.length} onClick={confirm}>
          <Check size={15} />
          Convocar {selected.length} atleta(s)
        </button>
      </div>
    </Modal>
  )
}
