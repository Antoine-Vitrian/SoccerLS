import { ChevronLeft, ChevronRight } from 'lucide-react'

export const STATS_PAGE_SIZE = 10

export function paginateSlice<T>(items: T[], page: number, pageSize = STATS_PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const safe = Math.min(Math.max(0, page), totalPages - 1)
  const start = safe * pageSize
  return {
    page: safe,
    totalPages,
    slice: items.slice(start, start + pageSize),
    from: items.length ? start + 1 : 0,
    to: Math.min(items.length, start + pageSize),
    total: items.length,
  }
}

export default function TablePagination({
  page,
  total,
  pageSize = STATS_PAGE_SIZE,
  onPage,
  label = 'Paginação da lista',
}: {
  page: number
  total: number
  pageSize?: number
  onPage: (page: number) => void
  label?: string
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safe = Math.min(Math.max(0, page), totalPages - 1)
  if (total <= pageSize) return null
  const from = safe * pageSize + 1
  const to = Math.min(total, (safe + 1) * pageSize)
  return (
    <nav className="table-pagination" aria-label={label}>
      <button
        type="button"
        className="button button-secondary button-small"
        disabled={safe <= 0}
        onClick={() => onPage(safe - 1)}
      >
        <ChevronLeft size={15} />
        Anterior
      </button>
      <span className="table-pagination-status">
        {from}–{to} de {total}
        <small>
          Página {safe + 1} de {totalPages}
        </small>
      </span>
      <button
        type="button"
        className="button button-secondary button-small"
        disabled={safe >= totalPages - 1}
        onClick={() => onPage(safe + 1)}
      >
        Próxima
        <ChevronRight size={15} />
      </button>
    </nav>
  )
}