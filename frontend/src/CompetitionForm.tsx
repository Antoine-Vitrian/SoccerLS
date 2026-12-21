import { useState, type FormEvent } from 'react'
import { Trophy, Check, Search, Upload, Settings2, Shield, ArrowRight } from 'lucide-react'
import { api, post } from './api'
import ConfirmDialog from './ConfirmDialog'
import { Crest, Modal } from './components'
import { defaultCompetition, formatNames, normalize, readLogo } from './competitionUtils'
import type { CompetitionSettings, League, Team } from './types'

export default function CompetitionForm({
  teams,
  initial,
  edit = false,
  onClose,
  onCreated,
}: {
  teams: Team[]
  initial?: League
  edit?: boolean
  onClose: () => void
  onCreated: (league: League) => void | Promise<void>
}) {
  const [config, setConfig] = useState<CompetitionSettings>(
    () =>
      Object.fromEntries(
        (Object.keys(defaultCompetition) as (keyof CompetitionSettings)[]).map((key) => [
          key,
          initial ? (initial[key] ?? defaultCompetition[key]) : defaultCompetition[key],
        ]),
      ) as CompetitionSettings,
  )
  const [selected, setSelected] = useState(
    initial?.team_ids ||
      teams
        .filter((t) => !t.ready_error)
        .slice(0, 4)
        .map((t) => t.id),
  )
  const [count, setCount] = useState(
    initial?.team_ids.length ||
      Math.max(2, Math.min(4, teams.filter((t) => !t.ready_error).length)),
  )
  const [tab, setTab] = useState('identity')
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('')
  const [kind, setKind] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmEdit, setConfirmEdit] = useState(false)
  const locked = !!(
    edit &&
    initial &&
    (initial.finished_matches > 0 || initial.matches.some((m) => m.status === 'live'))
  )
  const update = (value: Partial<CompetitionSettings>) => setConfig((c) => ({ ...c, ...value }))
  const countries = [...new Set(teams.map((t) => t.country || 'Brasil'))].sort()
  const visible = teams.filter(
    (t) =>
      normalize(t.name).includes(normalize(query)) &&
      (!kind || (t.kind || 'club') === kind) &&
      (!country || (t.country || 'Brasil') === country),
  )
  const qualifiers = config.group_count * config.advance_per_group
  const invalid =
    config.format === 'knockout'
      ? ![2, 4, 8, 16, 32].includes(count)
        ? 'Mata-mata: escolha 2, 4, 8, 16 ou 32 times.'
        : ''
      : config.format === 'groups_knockout'
        ? count % config.group_count !== 0 || count / config.group_count < 2
          ? 'Os grupos precisam ter o mesmo número de times e ao menos dois clubes.'
          : config.advance_per_group >= count / config.group_count
            ? 'Ao menos um time precisa ser eliminado em cada grupo.'
            : ![2, 4, 8, 16, 32].includes(qualifiers)
              ? 'O total de classificados deve ser 2, 4, 8, 16 ou 32.'
              : ''
        : config.format === 'league_playoffs' && config.playoff_teams > count
          ? 'Os classificados aos playoffs não podem superar o número de participantes.'
          : ''
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (config.name.trim().length < 3) {
      setTab('identity')
      setError('Dê um nome ao campeonato com pelo menos três caracteres.')
      return
    }
    if (invalid || selected.length !== count) {
      setError(invalid || `Selecione exatamente ${count} times.`)
      setTab('teams')
      return
    }
    if (edit) {
      setConfirmEdit(true)
      return
    }
    await persist()
  }
  async function persist() {
    setBusy(true)
    setError('')
    try {
      const payload = {
        ...config,
        team_ids: selected,
        competition_id: initial?.competition_id || null,
      }
      const league =
        edit && initial
          ? await api<League>(`/leagues/${initial.id}`, {
              method: 'PUT',
              body: JSON.stringify(payload),
            })
          : await post<League>('/leagues', payload)
      await onCreated(league)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  async function upload(file?: File) {
    try {
      const logo = await readLogo(file)
      if (logo) update({ logo })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal
      title={
        edit
          ? 'Editar campeonato'
          : initial
            ? `${initial.edition + 1}ª edição. Uma nova disputa.`
            : 'Toda liga começa com uma ideia.'
      }
      subtitle={
        edit
          ? locked
            ? 'A edição já começou. Nome, logo e região podem ser alterados.'
            : 'Edite os dados, as regras e os participantes antes do primeiro jogo.'
          : initial
            ? 'Histórico preservado. Regras e participantes podem mudar na nova edição.'
            : 'Cadastre a competição, defina as regras e escolha os clubes.'
      }
      onClose={onClose}
      wide
    >
      <div className="tabs form-tabs">
        {[
          ['identity', 'Identidade', Trophy],
          ['rules', 'Formato e regras', Settings2],
          ['teams', 'Participantes', Shield],
        ].map(([id, label, Icon]) => (
          <button
            key={id as string}
            type="button"
            className={tab === id ? 'active' : ''}
            onClick={() => setTab(id as string)}
          >
            {typeof Icon !== 'string' && <Icon size={14} />} {label as string}
          </button>
        ))}
      </div>
      <form onSubmit={submit} noValidate>
        <div hidden={tab !== 'identity'}>
          <div
            className="competition-identity-preview"
            style={{ background: `linear-gradient(120deg,${config.secondary_color},#141814)` }}
          >
            <Crest
              team={{
                name: config.name || 'Campeonato',
                short_name: 'SLS',
                color: config.primary_color,
                logo: config.logo,
              }}
              size={62}
            />
            <div>
              <span className="eyebrow">
                {initial ? `${initial.edition + (edit ? 0 : 1)}ª EDIÇÃO` : '1ª EDIÇÃO'}
              </span>
              <h3 style={{ color: config.primary_color }}>{config.name || 'Seu campeonato'}</h3>
              <small>{formatNames[config.format]}</small>
            </div>
          </div>
          <div className="form-grid">
            <label className="span-2">
              Nome da liga
              <input
                required
                minLength={3}
                maxLength={70}
                value={config.name}
                onChange={(e) => update({ name: e.target.value })}
                placeholder="Ex.: Copa Continental"
              />
            </label>
            <label>
              Abrangência
              <select
                aria-label="Abrangência"
                value={config.scope}
                onChange={(e) => update({ scope: e.target.value })}
              >
                {['Nacional', 'Continental', 'Internacional'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {config.scope === 'Continental' ? (
              <label>
                Continente
                <select
                  aria-label="Continente"
                  value={config.continent}
                  onChange={(e) => update({ continent: e.target.value })}
                >
                  {[
                    'América do Sul',
                    'América do Norte e Central',
                    'Europa',
                    'África',
                    'Ásia',
                    'Oceania',
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ) : config.scope === 'Internacional' ? (
              <label>
                Região
                <input value="Todos os países" disabled />
              </label>
            ) : (
              <label>
                País de referência
                <input
                  required
                  maxLength={60}
                  minLength={2}
                  value={config.country}
                  onChange={(e) => update({ country: e.target.value })}
                />
              </label>
            )}
            <div className="span-2 logo-upload-row">
              <label className="button button-secondary upload-label">
                <Upload size={15} />
                Carregar logo da liga
                <input
                  aria-label="Logo da liga"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => upload(e.target.files?.[0])}
                />
              </label>
              {config.logo && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => update({ logo: null })}
                >
                  Remover logo
                </button>
              )}
              <small>PNG, JPG ou WebP · até 2 MB</small>
            </div>
          </div>
        </div>
        <div hidden={tab !== 'rules'}>
          <div className="tournament-presets">
            <span className="eyebrow">COMECE COM UM MODELO E AJUSTE AS REGRAS</span>
            <div>
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  update({
                    format: 'knockout',
                    knockout_legs: 2,
                    final_legs: 1,
                    third_place: false,
                    neutral_venue: false,
                    final_neutral: true,
                  })
                }
              >
                <Trophy size={17} />
                <strong>Copa continental</strong>
                <small>Ida e volta · final única neutra</small>
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  update({
                    format: 'groups_knockout',
                    double_round: false,
                    group_count: 2,
                    advance_per_group: count >= 8 ? 2 : 1,
                    knockout_legs: 1,
                    final_legs: 1,
                    third_place: true,
                    neutral_venue: true,
                    final_neutral: true,
                  })
                }
              >
                <Shield size={17} />
                <strong>Copa de seleções</strong>
                <small>Grupos · jogo único · campo neutro</small>
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  update({
                    format: 'league_playoffs',
                    playoff_teams: count >= 4 ? 4 : 2,
                    double_round: false,
                    knockout_legs: 1,
                    final_legs: 1,
                    third_place: false,
                    neutral_venue: false,
                    final_neutral: false,
                  })
                }
              >
                <Settings2 size={17} />
                <strong>Liga com playoffs</strong>
                <small>Classificação · disputa pelo título</small>
              </button>
            </div>
          </div>
          <div className="form-grid">
            <label className="span-2">
              Formato do campeonato
              <select
                aria-label="Formato do campeonato"
                disabled={locked}

                value={config.format}
                onChange={(e) => update({ format: e.target.value })}
              >
                {Object.entries(formatNames).map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {config.format !== 'knockout' && (
              <label className="span-2">
                Jogos da fase classificatória
                <select
                  aria-label="Jogos da fase classificatória"
                  disabled={locked}

                  value={config.double_round ? 'double' : 'single'}
                  onChange={(e) => update({ double_round: e.target.value === 'double' })}
                >
                  <option value="double">Turno e returno</option>
                  <option value="single">Turno único</option>
                </select>
              </label>
            )}
            {config.format === 'groups_knockout' && (
              <>
                <label>
                  Número de grupos
                  <input
                    type="number"
                    aria-label="Número de grupos"
                    disabled={locked}
                    min={2}
                    max={8}

                    value={config.group_count}
                    onChange={(e) => update({ group_count: +e.target.value })}
                  />
                </label>
                <label>
                  Classificados por grupo
                  <input
                    type="number"
                    aria-label="Classificados por grupo"
                    disabled={locked}
                    min={1}
                    max={4}

                    value={config.advance_per_group}
                    onChange={(e) => update({ advance_per_group: +e.target.value })}
                  />
                </label>
              </>
            )}
            {config.format === 'league_playoffs' && (
              <label className="span-2">
                Classificados aos playoffs
                <select
                  aria-label="Classificados aos playoffs"
                  disabled={locked}
                  value={config.playoff_teams}
                  onChange={(e) => update({ playoff_teams: +e.target.value })}
                >
                  {[2, 4, 8, 16, 32].map((n) => (
                    <option value={n} key={n}>
                      {n} equipes · 1º × último classificado
                    </option>
                  ))}
                </select>
              </label>
            )}
            {config.format !== 'league' && (
              <>
                <label>
                  Jogos por confronto eliminatório
                  <select
                    aria-label="Jogos por confronto eliminatório"
                    disabled={locked}
                    value={config.knockout_legs}
                    onChange={(e) => update({ knockout_legs: +e.target.value })}
                  >
                    <option value={1}>Jogo único</option>
                    <option value={2}>Ida e volta · placar agregado</option>
                  </select>
                </label>
                <label>
                  Formato da final
                  <select
                    aria-label="Formato da final"
                    disabled={locked}
                    value={config.final_legs}
                    onChange={(e) => update({ final_legs: +e.target.value })}
                  >
                    <option value={1}>Final em jogo único</option>
                    <option value={2}>Final em ida e volta</option>
                  </select>
                </label>
                <label className="checkbox-label span-2">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={config.final_neutral}
                    onChange={(e) => update({ final_neutral: e.target.checked })}
                  />
                  <span>
                    Final única em campo neutro
                    <small>Retira a vantagem de mando quando a final tem um único jogo.</small>
                  </span>
                </label>
                <label className="checkbox-label span-2">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={config.third_place}
                    onChange={(e) => update({ third_place: e.target.checked })}
                  />
                  <span>
                    Disputar terceiro lugar
                    <small>Jogo único entre os derrotados das semifinais, quando houver.</small>
                  </span>
                </label>
              </>
            )}
            <label className="checkbox-label span-2">
              <input
                type="checkbox"
                disabled={locked}
                checked={config.neutral_venue}
                onChange={(e) => update({ neutral_venue: e.target.checked })}
              />
              <span>
                Todas as partidas em campo neutro
                <small>
                  As duas equipes jogam sem bônus de mandante, inclusive na fase classificatória.
                </small>
              </span>
            </label>
            <label>
              Amarelos para suspensão
              <input
                type="number"
                aria-label="Amarelos para suspensão"
                disabled={locked}
                min={1}
                max={10}

                value={config.yellow_limit}
                onChange={(e) => update({ yellow_limit: +e.target.value })}
              />
            </label>
            <label>
              Jogos de suspensão por vermelho
              <input
                type="number"
                aria-label="Jogos de suspensão por vermelho"
                disabled={locked}
                min={1}
                max={5}

                value={config.red_suspension}
                onChange={(e) => update({ red_suspension: +e.target.value })}
              />
            </label>
            <label className="checkbox-label span-2">
              <input
                type="checkbox"

                checked={config.injuries_enabled}
                disabled={locked}
                onChange={(e) => update({ injuries_enabled: e.target.checked })}
              />
              <span>
                Permitir lesões
                <small>Lesões afastam o atleta das próximas rodadas desta edição.</small>
              </span>
            </label>
            {config.injuries_enabled && (
              <>
                <label>
                  Lesão: mínimo de rodadas
                  <input
                    type="number"
                    aria-label="Lesão: mínimo de rodadas"
                    disabled={locked}
                    min={1}
                    max={12}

                    value={config.injury_min_rounds}
                    onChange={(e) => update({ injury_min_rounds: +e.target.value })}
                  />
                </label>
                <label>
                  Lesão: máximo de rodadas
                  <input
                    type="number"
                    aria-label="Lesão: máximo de rodadas"
                    disabled={locked}
                    min={1}
                    max={12}

                    value={config.injury_max_rounds}
                    onChange={(e) => update({ injury_max_rounds: +e.target.value })}
                  />
                </label>
              </>
            )}
          </div>
          <div className="guide-note">
            <Trophy size={17} />
            <p>
              {config.format === 'league'
                ? 'Vitória vale 3 pontos. Desempate por vitórias, saldo de gols e gols marcados.'
                : `${config.knockout_legs === 2 ? 'Eliminatórias em ida e volta; vence o placar agregado.' : 'Eliminatórias em jogo único.'} Final ${config.final_legs === 2 ? 'em ida e volta' : 'em jogo único'}. Empate na decisão vai direto aos pênaltis, sem gol qualificado ou prorrogação.`}{' '}
              As regras podem ser ajustadas até o início da primeira partida desta edição.
            </p>
          </div>
        </div>
        {
          <div hidden={tab !== 'teams'}>
            <div className="form-grid">
              <label>
                Número de times
                <input
                  type="number"
                  aria-label="Número de times"
                  disabled={locked}
                  required
                  min={2}
                  max={40}
                  value={count}
                  onChange={(e) => setCount(+e.target.value)}
                />
              </label>
              <div className="selection-count">
                <strong>
                  {selected.length}/{count}
                </strong>
                <span>equipes selecionadas</span>
              </div>
            </div>
            <div className="team-selection-filters">
              <div className="search-input">
                <Search size={15} />
                <input
                  aria-label="Pesquisar participantes"
                  placeholder="Pesquisar time por nome…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <select
                aria-label="Filtrar participantes por país"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                <option value="">Todos os países</option>
                {countries.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select
                aria-label="Filtrar participantes por tipo"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="">Clubes e seleções</option>
                <option value="club">Somente clubes</option>
                <option value="national">Somente seleções</option>
              </select>
            </div>
            <div className="selection-heading">
              <h3>Quem entra em campo?</h3>
              <button
                type="button"
                className="text-button"
                disabled={locked}
                onClick={() => setSelected([])}
              >
                Limpar seleção
              </button>
            </div>
            <div className="league-team-picker">
              {visible.map((t) => (
                <label
                  className={`league-team-option ${selected.includes(t.id) ? 'checked' : ''} ${t.ready_error ? 'disabled' : ''}`}
                  key={t.id}
                >
                  <input
                    type="checkbox"
                    aria-label={`Selecionar ${t.name}`}
                    disabled={locked || !!t.ready_error}
                    checked={selected.includes(t.id)}
                    onChange={(e) =>
                      setSelected((ids) =>
                        e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id),
                      )
                    }
                  />
                  <Crest team={t} size={33} />
                  <span>
                    <strong>{t.name}</strong>
                    <small>
                      {t.ready_error
                        ? 'Complete elenco e escalação'
                        : `${t.kind === 'national' ? 'Seleção' : 'Clube'} · ${t.country || 'Brasil'} · GER ${t.rating}`}
                    </small>
                  </span>
                  {selected.includes(t.id) && <Check size={15} />}
                </label>
              ))}
            </div>
            {!visible.length && <p className="help-text">Nenhum clube corresponde à pesquisa.</p>}
            {invalid && <p className="warning-text">{invalid}</p>}
            <p className="help-text">
              Filtros não removem os times selecionados. Clubes de qualquer país podem participar.
            </p>
          </div>
        }
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancelar
          </button>
          {tab !== 'teams' && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setTab(tab === 'identity' ? 'rules' : 'teams')}
            >
              Próximo
              <ArrowRight size={14} />
            </button>
          )}
          <button
            type="submit"
            className="button button-primary"
            disabled={busy || !!invalid || selected.length !== count}
          >
            <Trophy size={15} />
            {busy
              ? 'Salvando…'
              : edit
                ? 'Salvar alterações'
                : initial
                  ? 'Criar nova edição'
                  : 'Criar campeonato'}
          </button>
        </div>
      </form>
      {confirmEdit && (
        <ConfirmDialog
          title="Confirmar alterações?"
          confirmLabel="Confirmar alterações"
          busy={busy}
          error={error}
          onClose={() => setConfirmEdit(false)}
          onConfirm={persist}
        >
          <p>
            Salvar as alterações de <strong>{config.name}</strong>, {initial?.edition}ª edição?
          </p>
          <p>
            {locked
              ? 'Os jogos e resultados já disputados serão preservados.'
              : 'Se participantes, formato ou regras mudarem, o calendário ainda não iniciado será reorganizado.'}
          </p>
        </ConfirmDialog>
      )}
    </Modal>
  )
}
