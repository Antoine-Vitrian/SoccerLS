import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, Pencil, Trash2 } from 'lucide-react'
import { Crest } from './components'
import { ratingColor, sectorRatings } from './TeamRatings'
import TablePagination, { paginateSlice } from './TablePagination'
import type { Team } from './types'
import { teamSigla } from './teamLabels'

const TEAM_LIST_PAGE_SIZE = 20

type SortKey = 'name' | 'country' | 'rating' | 'def' | 'mid' | 'att' | 'players'

export default function TeamList({
  teams,
  onEdit,
  onRemove,
}: {
  teams: Team[]
  onEdit: (id: number) => void
  onRemove: (team: Team) => void
}) {
  const [sort, setSort] = useState<SortKey>('rating')
  const [ascending, setAscending] = useState(false)
  const [page, setPage] = useState(0)
  const rows = useMemo(() => {
    const list = teams.map((team) => ({ team, ...sectorRatings(team) }))
    const value = (row: (typeof list)[number], key: SortKey): string | number =>
      key === 'players'
        ? row.team.players.length
        : key === 'def' || key === 'mid' || key === 'att'
          ? row[key]
          : row.team[key] || (key === 'rating' ? 0 : '')
    list.sort((a, b) => {
      const av = value(a, sort),
        bv = value(b, sort)
      const compared =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'pt-BR')
      return (compared || a.team.name.localeCompare(b.team.name, 'pt-BR')) * (ascending ? 1 : -1)
    })
    return list
  }, [teams, sort, ascending])
  useEffect(() => setPage(0), [teams.length, sort, ascending])
  const pageData = paginateSlice(rows, page, TEAM_LIST_PAGE_SIZE)
  const headers: { key: SortKey; label: string }[] = [
    { key: 'name', label: 'Equipe' },
    { key: 'country', label: 'País' },
    { key: 'rating', label: 'GER' },
    { key: 'def', label: 'DEF' },
    { key: 'mid', label: 'MEI' },
    { key: 'att', label: 'ATA' },
    { key: 'players', label: 'Elenco' },
  ]
  return (
    <div
      className="panel teams-table-scroll"
      role="region"
      aria-label="Lista de times"
      tabIndex={0}
    >
      <table className="teams-table">
        <caption className="sr-only">Equipes e elencos. Clique nos títulos para ordenar.</caption>
        <thead>
          <tr>
            {headers.map(({ key, label }) => (
              <th
                key={key}
                scope="col"
                aria-sort={sort === key ? (ascending ? 'ascending' : 'descending') : 'none'}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSort(key)
                    setAscending(sort === key ? !ascending : key === 'name' || key === 'country')
                  }}
                >
                  {label}
                  {sort === key ? (
                    ascending ? (
                      <ArrowUp size={12} />
                    ) : (
                      <ArrowDown size={12} />
                    )
                  ) : (
                    <ArrowUpDown size={12} />
                  )}
                </button>
              </th>
            ))}
            <th scope="col">Formação</th>
            <th scope="col">Situação</th>
            <th scope="col">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {pageData.slice.map(({ team, def, mid, att }) => (
            <tr
              key={team.id}
              className="teams-table-row-clickable"
              onClick={() => onEdit(team.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onEdit(team.id)
                }
              }}
              tabIndex={0}
              aria-label={`Editar ${team.name}`}
            >
              <td>
                <div className="team-row-name">
                  <Crest team={team} size={38} />
                  <span>
                    <strong>{team.name}</strong>
                    <small>
                      {teamSigla(team)} · {team.kind === 'national' ? 'Seleção' : 'Clube'}
                      {team.city ? ` · ${team.city}` : ''}
                    </small>
                  </span>
                </div>
              </td>
              <td>{team.country}</td>
              {[team.rating, def, mid, att].map((rating, index) => (
                <td key={index}>
                  <b
                    className={index === 0 ? 'team-row-rating' : ''}
                    style={{ color: ratingColor(rating) }}
                  >
                    {rating || '—'}
                  </b>
                </td>
              ))}
              <td>
                {team.players.length} <small>atletas</small>
              </td>
              <td>{team.formation}</td>
              <td>
                <span
                  className={team.ready_error ? 'draft-label' : 'ready-label'}
                  title={team.ready_error || 'Escalação completa'}
                >
                  {team.ready_error ? (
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
              </td>
              <td>
                <div
                  className="team-row-actions"
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Editar ${team.name}`}
                    title="Editar"
                    onClick={() => onEdit(team.id)}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button danger"
                    aria-label={`Excluir ${team.name}`}
                    onClick={() => onRemove(team)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <TablePagination
        page={pageData.page}
        total={rows.length}
        pageSize={TEAM_LIST_PAGE_SIZE}
        onPage={setPage}
        label="Paginação da lista de times"
      />
    </div>
  )
}
