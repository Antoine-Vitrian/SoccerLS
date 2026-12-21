import { useState } from 'react'
import { Eye, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { api } from './api'
import { useAuth } from './AuthContext'
import { Crest, Empty } from './components'
import CompetitionForm from './CompetitionForm'
import ConfirmDialog from './ConfirmDialog'
import { formatNames, locationLabel, normalize } from './competitionUtils'
import type { Bootstrap, League, LeagueMeta } from './types'
type Removal = {
  kind: 'edition' | 'competition'
  id: number
  name: string
  edition?: number
  count?: number
}
export default function LeagueManager({
  data,
  onReload,
  onSelect,
  notify,
  onNew,
}: {
  data: Bootstrap
  onReload: () => Promise<void>
  onSelect: (id: number) => void
  notify: (text: string, error?: boolean) => void
  onNew: () => void
}) {
  const { user, requireLogin } = useAuth()
  const [query, setQuery] = useState(''),
    [editing, setEditing] = useState<League | null>(null),
    [removal, setRemoval] = useState<Removal | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const families = [...new Set(data.leagues.map((l) => l.competition_id))]
    .map((id) => {
      const editions = data.leagues.filter((l) => l.competition_id === id)
      return { id, name: editions[0].competition_name || editions[0].name, editions }
    })
    .filter((f) =>
      normalize(f.name + ' ' + f.editions.map((e) => e.name).join(' ')).includes(normalize(query)),
    )
  async function edit(row: LeagueMeta) {
    try {
      setEditing(await api<League>(`/leagues/${row.id}`))
    } catch (e) {
      notify((e as Error).message, true)
    }
  }
  async function remove() {
    if (!removal) return
    setBusy(true)
    setError('')
    try {
      await api(`/${removal.kind === 'edition' ? 'leagues' : 'competitions'}/${removal.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm_name: removal.name }),
      })
      await onReload()
      setRemoval(null)
      notify(
        removal.kind === 'edition'
          ? 'Edição excluída. Os clubes foram preservados.'
          : 'Campeonato e edições excluídos. Os clubes foram preservados.',
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="management-toolbar">
        <p>
          <Users size={16} />
          {user
            ? 'Espaço compartilhado: todos os usuários conectados podem gerenciar estas ligas.'
            : 'Modo visitante: consulte todos os campeonatos. Entre para editar ou excluir.'}
        </p>
        <div className="search-input">
          <Search size={15} />
          <input
            aria-label="Buscar campeonato para gerenciar"
            placeholder="Buscar campeonato…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {!families.length ? (
        <section className="panel">
          <Empty
            title="Nenhum campeonato encontrado"
            text={
              query ? 'Tente outro nome.' : 'Crie a primeira liga e convide o futebol para entrar.'
            }
          >
            <button className="button button-primary" onClick={onNew}>
              <Plus size={15} />
              Criar liga
            </button>
          </Empty>
        </section>
      ) : (
        <div className="management-list">
          {families.map((f) => (
            <section className="panel management-family" key={f.id}>
              <div className="management-family-heading">
                <Crest
                  team={{
                    name: f.name,
                    short_name: 'SLS',
                    color: f.editions[0].primary_color,
                    logo: f.editions[0].logo,
                  }}
                  size={42}
                />
                <div>
                  <h2>{f.name}</h2>
                  <p>
                    {f.editions.length} {f.editions.length === 1 ? 'edição' : 'edições'} ·{' '}
                    {locationLabel(f.editions[0])}
                  </p>
                </div>
                <button
                  className="button button-ghost button-small management-delete-all"
                  onClick={() =>
                    requireLogin(() => {
                      setError('')
                      setRemoval({
                        kind: 'competition',
                        id: f.id,
                        name: f.name,
                        count: f.editions.length,
                      })
                    })
                  }
                >
                  <Trash2 size={14} />
                  Excluir campeonato
                </button>
              </div>
              <div className="management-editions">
                {f.editions.map((row) => (
                  <div className="management-edition" key={row.id}>
                    <span className="management-edition-number">
                      {row.edition}
                      <small>EDIÇÃO</small>
                    </span>
                    <div className="management-edition-copy">
                      <strong>{row.name}</strong>
                      <p>
                        {formatNames[row.format]} · {row.team_count} times ·{' '}
                        {row.status === 'finished' ? 'Encerrada' : 'Em andamento'}
                      </p>
                    </div>
                    <div className="management-edition-actions">
                      <button
                        className="button button-secondary button-small"
                        onClick={() => onSelect(row.id)}
                      >
                        <Eye size={14} />
                        Ver tabela
                      </button>
                      <button
                        className="button button-secondary button-small"
                        aria-label={`Editar ${row.edition}ª edição de ${row.name}`}
                        onClick={() => requireLogin(() => void edit(row))}
                      >
                        <Pencil size={14} />
                        Editar
                      </button>
                      <button
                        className="icon-button danger"
                        aria-label={`Excluir ${row.edition}ª edição de ${row.name}`}
                        onClick={() =>
                          requireLogin(() => {
                            setError('')
                            setRemoval({
                              kind: 'edition',
                              id: row.id,
                              name: row.name,
                              edition: row.edition,
                            })
                          })
                        }
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {editing && (
        <CompetitionForm
          teams={data.teams}
          initial={editing}
          edit
          onClose={() => setEditing(null)}
          onCreated={async () => {
            await onReload()
            setEditing(null)
            notify('Alterações do campeonato salvas.')
          }}
        />
      )}
      {removal && (
        <ConfirmDialog
          title={
            removal.kind === 'edition'
              ? `Excluir a ${removal.edition}ª edição?`
              : 'Excluir o campeonato inteiro?'
          }
          confirmLabel={removal.kind === 'edition' ? 'Excluir edição' : 'Excluir campeonato'}
          danger
          busy={busy}
          error={error}
          onClose={() => setRemoval(null)}
          onConfirm={remove}
        >
          <p>
            <strong>{removal.name}</strong>
          </p>
          <p>
            {removal.kind === 'edition'
              ? 'Os jogos, resultados, estatísticas e o título desta edição serão removidos. As outras edições continuam disponíveis.'
              : `Todas as ${removal.count} edição(ões), partidas, resultados, estatísticas e conquistas deste campeonato serão removidas.`}
          </p>
          <p>Os times e seus elencos serão preservados. Esta exclusão não pode ser desfeita.</p>
        </ConfirmDialog>
      )}
    </>
  )
}
