import { useState, type ReactNode, type PointerEvent } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from 'lucide-react'
import { normalize } from './competitionUtils'
import type { Player } from './types'
import './players.css'
import PositionRating from './PositionRating'
import { positionRating } from './positionFit'
import { formatMarketValue, marketValueMillions } from './marketValue'
import { PlayerNumberKit } from './PlayerNumberKit'
import type { Team } from './types'

type Column =
  | 'number'
  | 'name'
  | 'position'
  | 'age'
  | 'ability'
  | 'market'
  | 'nationality'
  | 'foot'
  | 'role'
const columns: { key: Column; label: string }[] = [
  { key: 'number', label: 'Nº' },
  { key: 'name', label: 'Jogador' },
  { key: 'position', label: 'Posição' },
  { key: 'ability', label: 'GER' },
  { key: 'market', label: 'Valor' },
  { key: 'age', label: 'Idade' },
  { key: 'nationality', label: 'Nacionalidade' },
  { key: 'foot', label: 'Pé' },
  { key: 'role', label: 'Função' },
]

export default function PlayerTable({
  team,
  players,
  lineup,
  actions,
  initialSort = 'number',
  label = 'Elenco',
  visibleColumns,
  onPlayerPointerDown,
  draggedId,
  onPlayerSelect,
  selectedPlayerId,
  targetPosition,
}: {
  team: Team
  players: Player[]
  lineup: (string | null)[]
  actions?: (player: Player) => ReactNode
  initialSort?: Column
  label?: string
  visibleColumns?: Column[]
  onPlayerPointerDown?: (id: string, event: PointerEvent<HTMLElement>) => void
  draggedId?: string | null
  onPlayerSelect?: (id: string) => void
  selectedPlayerId?: string | null
  targetPosition?: string
}) {
  const activeColumns = visibleColumns
    ? columns.filter((column) => visibleColumns.includes(column.key))
    : columns
  const [query, setQuery] = useState('')
  const [position, setPosition] = useState('')
  const [sort, setSort] = useState<Column>(initialSort)
  const [descending, setDescending] = useState(initialSort === 'ability')
  const positionOrder = ['GOL', 'ZAG', 'LE', 'LD', 'VOL', 'MC', 'MEI', 'PE', 'PD', 'ATA']
  const positions = [...new Set(players.map((p) => p.position))].sort((a, b) => {
    const ia = positionOrder.indexOf(a)
    const ib = positionOrder.indexOf(b)
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b, 'pt-BR')
  })
  const value = (p: Player, key: Column): string | number =>
    key === 'role'
      ? [
          lineup.includes(p.id) ? 'Titular' : 'Reserva',
          p.captain ? 'Capitão C' : '',
          p.penalty_order ? `P${p.penalty_order}` : '',
          p.free_kick_taker ? 'Falta F' : '',
          p.corner_taker ? 'Escanteio E' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : key === 'ability'
        ? positionRating(p, targetPosition).overall
        : key === 'market'
          ? marketValueMillions(p)
          : p[key]
  const shown = players
    .filter(
      (p) =>
        (!position || p.position === position) &&
        normalize(activeColumns.map((c) => value(p, c.key)).join(' ')).includes(
          normalize(query.trim()),
        ),
    )
    .sort((a, b) => {
      const av = value(a, sort),
        bv = value(b, sort)
      const comparison =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'pt-BR', { numeric: true, sensitivity: 'base' })
      return (descending ? -comparison : comparison) || a.number - b.number
    })

  return (
    <div className="player-browser">
      <div className="roster-tools">
        <div className="search-input">
          <Search size={15} />
          <input
            aria-label={label === 'Elenco' ? 'Buscar jogador' : 'Buscar jogador para escalar'}
            placeholder="Buscar jogadores…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          className="position-filter"
          aria-label="Filtrar por posição"
          value={position}
          onChange={(e) => setPosition(e.target.value)}
        >
          <option value="">Todas as posições</option>
          {positions.map((pos) => (
            <option key={pos} value={pos}>
              {pos}
            </option>
          ))}
        </select>
        <span className="muted">
          {shown.length} de {players.length} jogadores
        </span>
        {(query || position) && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setQuery('')
              setPosition('')
            }}
          >
            Limpar busca
          </button>
        )}
      </div>
      <p className="help-text player-filter-help">Clique no título de uma coluna para ordenar.</p>
      {targetPosition && (
        <p className="position-rating-note">
          GER ao atuar como {targetPosition}. A seta indica a perda em relação ao geral natural.
        </p>
      )}
      <div className={`table-scroll${visibleColumns ? ' table-scroll-fit' : ''}`}>
        <table
          className={`roster-table player-browser-table${visibleColumns ? ' player-browser-table-fit' : ''}`}
          aria-label={label}
        >
          <thead>
            <tr>
              {activeColumns.map(({ key, label: title }) => (
                <th
                  key={key}
                  aria-sort={sort === key ? (descending ? 'descending' : 'ascending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (sort === key) setDescending(!descending)
                      else {
                        setSort(key)
                        setDescending(false)
                      }
                    }}
                  >
                    {title}
                    {sort === key ? (
                      descending ? (
                        <ArrowDown size={13} />
                      ) : (
                        <ArrowUp size={13} />
                      )
                    ) : (
                      <ArrowUpDown size={13} />
                    )}
                  </button>
                </th>
              ))}
              {actions && <th>Ações</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr
                key={p.id}
                className={`${draggedId === p.id ? 'lineup-drag-source' : ''} ${onPlayerSelect ? 'lineup-player-row' : ''} ${selectedPlayerId === p.id ? 'lineup-player-picked' : ''}`}
                tabIndex={onPlayerSelect ? 0 : undefined}
                aria-selected={onPlayerSelect ? selectedPlayerId === p.id : undefined}
                onPointerDown={
                  onPlayerPointerDown ? (event) => onPlayerPointerDown(p.id, event) : undefined
                }
                onClick={onPlayerSelect ? () => onPlayerSelect(p.id) : undefined}
                onKeyDown={
                  onPlayerSelect
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          onPlayerSelect(p.id)
                        }
                      }
                    : undefined
                }
              >
                {activeColumns.map(({ key }) => (
                  <td key={key} className={key === 'number' ? 'roster-number-cell' : undefined}>
                    {key === 'number' ? (
                      <PlayerNumberKit
                        team={team}
                        player={p}
                        assigned={targetPosition}
                        compact
                      />
                    ) : key === 'name' ? (
                      <strong>{p.name}</strong>
                    ) : key === 'ability' ? (
                      <PositionRating player={p} assigned={targetPosition} tone="team" />
                    ) : key === 'market' ? (
                      <span className="market-value">{formatMarketValue(p)}</span>
                    ) : key === 'role' ? (
                      <span className="role-badges">
                        {p.captain && <b title="Capitão">C</b>}
                        {!!p.penalty_order && (
                          <b title="Prioridade nos pênaltis">P{p.penalty_order}</b>
                        )}
                        {p.free_kick_taker && <b title="Batedor de falta">F</b>}
                        {p.corner_taker && <b title="Batedor de escanteio">E</b>}
                        <span className="muted">
                          {lineup.includes(p.id) ? 'Titular' : 'Reserva'}
                        </span>
                      </span>
                    ) : (
                      value(p, key)
                    )}
                  </td>
                ))}
                {actions && <td>{actions(p)}</td>}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={columns.length + (actions ? 1 : 0)} className="muted">
                  Nenhum jogador encontrado para estes filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
