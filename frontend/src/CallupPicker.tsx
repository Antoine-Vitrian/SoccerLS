import { useEffect, useMemo, useState } from 'react'
import { Check, Search, Shield, Sparkles, Users } from 'lucide-react'
import { api } from './api'
import { Modal } from './components'
import { normalize } from './competitionUtils'
import { formatMarketValue, marketValueMillions } from './marketValue'
import type { Player } from './types'
import './callup-board.css'

export const NATIONAL_SQUAD_LIMIT = 23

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
  const [players, setPlayers] = useState<Candidate[]>([])
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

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

  const existing = useMemo(() => new Set(roster.map((p) => p.id)), [roster])
  const positions = useMemo(
    () =>
      [...new Set(players.map((p) => p.position))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [players],
  )
  const visible = useMemo(
    () =>
      players
        .filter(
          (p) =>
            normalize(`${p.name} ${p.source_team_name} ${p.position}`).includes(normalize(query)) &&
            (!position || p.position === position),
        )
        .sort(
          (a, b) =>
            marketValueMillions(b) - marketValueMillions(a) ||
            b.ability - a.ability ||
            a.name.localeCompare(b.name, 'pt-BR'),
        ),
    [players, query, position],
  )
  const remaining = NATIONAL_SQUAD_LIMIT - roster.length
  const slotsUsed = roster.length + selected.length

  function toggle(id: string, on: boolean) {
    setSelected((ids) => {
      if (!on) return ids.filter((item) => item !== id)
      if (ids.length >= remaining) return ids
      return [...ids, id]
    })
  }

  function confirm() {
    const used = new Set(roster.map((p) => p.number))
    const called = players
      .filter((p) => selected.includes(p.id))
      .map((p) => {
        const number = used.has(p.number)
          ? Array.from({ length: 99 }, (_, i) => i + 1).find((n) => !used.has(n))!
          : p.number
        used.add(number)
        return {
          ...p,
          number,
          captain: false,
          penalty_order: 0,
          free_kick_taker: false,
          corner_taker: false,
        }
      })
    onSelect(called)
  }

  return (
    <Modal
      title="Central de convocação"
      subtitle={`${country} · convoque atletas de clubes. O cadastro original não muda.`}
      onClose={onClose}
      wide
    >
      <div className="callup-board">
        <header className="callup-board-head">
          <div>
            <span className="callup-board-kicker">
              <Shield size={15} />
              Lista definitiva · até {NATIONAL_SQUAD_LIMIT} atletas
            </span>
            <p>
              {players.length} elegíveis no país · {selected.length} marcados nesta leva
            </p>
          </div>
          <div className="callup-slots" aria-label="Vagas na seleção">
            <strong>
              {slotsUsed}/{NATIONAL_SQUAD_LIMIT}
            </strong>
            <span>na convocação</span>
            <i style={{ width: `${(slotsUsed / NATIONAL_SQUAD_LIMIT) * 100}%` }} />
          </div>
        </header>

        <div className="callup-board-toolbar">
          <div className="search-input callup-search">
            <Search size={16} />
            <input
              aria-label="Pesquisar atleta para convocar"
              placeholder="Nome, clube ou posição…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="callup-position-chips" role="group" aria-label="Filtrar por posição">
            <button
              type="button"
              className={position === '' ? 'active' : ''}
              onClick={() => setPosition('')}
            >
              Todas
            </button>
            {positions.map((pos) => (
              <button
                key={pos}
                type="button"
                className={position === pos ? 'active' : ''}
                onClick={() => setPosition(pos)}
              >
                {pos}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <CallupTip visible={!loading && !!visible.length} />

        <div className="callup-grid">
          {visible.map((p) => {
            const picked = existing.has(p.id) || selected.includes(p.id)
            const disabled =
              existing.has(p.id) || (!selected.includes(p.id) && selected.length >= remaining)
            return (
              <button
                key={p.id}
                type="button"
                className={`callup-card ${picked ? 'is-picked' : ''} ${disabled && !existing.has(p.id) ? 'is-disabled' : ''}`}
                disabled={disabled}
                aria-pressed={picked}
                onClick={() => {
                  if (existing.has(p.id)) return
                  toggle(p.id, !selected.includes(p.id))
                }}
              >
                <span className="callup-card-top">
                  <span className="position-pill">{p.position}</span>
                  <span className="callup-card-value" title="Valor de mercado estimado">
                    {formatMarketValue(p)}
                  </span>
                </span>
                <strong className="callup-card-name">{p.name}</strong>
                <span className="callup-card-club">{p.source_team_name}</span>
                <span className="callup-card-meta">
                  {p.age} anos · GER {p.ability}
                </span>
                <span className="callup-card-check" aria-hidden>
                  {existing.has(p.id) ? (
                    <small>Na lista</small>
                  ) : picked ? (
                    <Check size={18} />
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>

        {!visible.length && (
          <div className="callup-board-empty">
            <Users size={28} />
            <h3>{loading ? 'Montando a lista…' : 'Nenhum atleta encontrado'}</h3>
            <p>
              {loading
                ? 'Buscando jogadores com esta nacionalidade nos clubes.'
                : 'Cadastre atletas em um clube ou ajuste os filtros.'}
            </p>
          </div>
        )}

        <footer className="callup-board-foot modal-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={!selected.length}
            onClick={confirm}
          >
            <Check size={15} />
            Convocar {selected.length} atleta(s)
          </button>
        </footer>
      </div>
    </Modal>
  )
}

function motionBackdrop() {
  return null
}

function CallupTip({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <p className="callup-board-tip">
      <Sparkles size={14} />
      Ordenado por valor de mercado. Toque nos cartões para montar a lista de 23.
    </p>
  )
}