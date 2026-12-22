import { useState } from 'react'
import { ChevronRight, Plus, Search, Trash2, Users } from 'lucide-react'
import { api } from './api'
import { useAuth } from './AuthContext'
import { Crest, Empty } from './components'
import ConfirmDialog from './ConfirmDialog'
import { formatNames, locationLabel, normalize } from './competitionUtils'
import type { Bootstrap, LeagueMeta } from './types'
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
  function askDelete(familyName: string, competitionId: number, editions: LeagueMeta[], row: LeagueMeta) {
    requireLogin(() => {
      setError('')
      if (editions.length === 1) {
        setRemoval({
          kind: 'competition',
          id: competitionId,
          name: familyName,
          count: 1,
        })
        return
      }
      setRemoval({
        kind: 'edition',
        id: row.id,
        name: row.name,
        edition: row.edition,
      })
    })
  }
  return (
    <>
      <div className="management-toolbar">
        <p>
          <Users size={16} />
          {user
            ? 'Espaço compartilhado: todos os usuários conectados podem gerenciar estas ligas.'
            : 'Modo visitante: consulte todos os campeonatos. Entre para excluir.'}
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
          {families.map((f) => {
            const only = f.editions.length === 1 ? f.editions[0] : null
            return (
              <section
                className="panel management-family"
                key={f.id}
                style={{ ['--league-color' as string]: f.editions[0].primary_color }}
              >
                {only ? (
                  <article className="management-card">
                    <button
                      type="button"
                      className="management-card-open"
                      onClick={() => onSelect(only.id)}
                    >
                      <Crest
                        team={{
                          name: f.name,
                          short_name: 'SLS',
                          color: only.primary_color,
                          logo: only.logo,
                        }}
                        size={46}
                      />
                      <span className="management-card-copy">
                        <strong>{f.name}</strong>
                        <small>
                          {only.edition}ª edição · {formatNames[only.format]} · {only.team_count}{' '}
                          times · {locationLabel(only)}
                        </small>
                      </span>
                      <span
                        className={`management-status ${only.status === 'finished' ? 'done' : ''}`}
                      >
                        {only.status === 'finished' ? 'Encerrada' : 'Em andamento'}
                      </span>
                      <ChevronRight size={18} />
                    </button>
                    <div className="management-edition-actions">
                      <button
                        className="icon-button danger"
                        aria-label={`Excluir ${f.name}`}
                        onClick={() => askDelete(f.name, f.id, f.editions, only)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </article>
                ) : (
                  <>
                    <header className="management-family-heading">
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
                          {f.editions.length} edições · {locationLabel(f.editions[0])}
                        </p>
                      </div>
                    </header>
                    <div className="management-editions">
                      {f.editions.map((row) => (
                        <article className="management-edition" key={row.id}>
                          <button
                            type="button"
                            className="management-edition-open"
                            onClick={() => onSelect(row.id)}
                          >
                            <span className="management-edition-number">
                              {row.edition}
                              <small>EDIÇÃO</small>
                            </span>
                            <span className="management-edition-copy">
                              <strong>
                                {row.name === f.name ? `${row.edition}ª edição` : row.name}
                              </strong>
                              <small>
                                {formatNames[row.format]} · {row.team_count} times ·{' '}
                                {row.status === 'finished' ? 'Encerrada' : 'Em andamento'}
                              </small>
                            </span>
                            <ChevronRight size={16} />
                          </button>
                          <div className="management-edition-actions">
                            <button
                              className="icon-button danger"
                              aria-label={`Excluir ${row.edition}ª edição de ${row.name}`}
                              onClick={() => askDelete(f.name, f.id, f.editions, row)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )
          })}
        </div>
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
