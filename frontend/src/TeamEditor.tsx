import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  Check,
  Plus,
  Trash2,
  Pencil,
  Upload,
  Users,
  Shield,
  LayoutGrid,
  Star,
  AlertCircle,
  ArrowRight,
  GripVertical,
} from 'lucide-react'
import { api } from './api'
import { useAuth } from './AuthContext'
import { BarChart3 } from 'lucide-react'
import TeamStats from './TeamStats'
import { attackStrategies, defenseStrategies, normalize } from './competitionUtils'
import { Crest, Modal, Pitch, Empty } from './components'
import type { Bootstrap, Player, Team } from './types'
import CountrySelect, { countryCode, nationalCountryKey } from './CountrySelect'
import { teamSigla } from './teamLabels'

const normalizeSigla = (value: string) => value.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4)
const validSigla = (value: string) => /^[A-Z]{2,4}$/.test(normalizeSigla(value))
/** Mínimo para gravar na API — sigla é opcional até o usuário cadastrar. */
const clubIdentityReady = (team: Team) =>
  team.name.trim().length >= 2 && team.country.trim().length >= 2
const nationalIdentityReady = (team: Team) => team.country.trim().length >= 2
const teamIdentityReady = (team: Team) =>
  team.kind === 'national' ? nationalIdentityReady(team) : clubIdentityReady(team)
import CallupPicker, { NATIONAL_SQUAD_LIMIT } from './CallupPicker'
import PlayerTable from './PlayerTable'
import TeamKits, { teamKit } from './TeamKits'
import { PlayerNumberKit } from './PlayerNumberKit'
import useLineupDrag from './useLineupDrag'
import { positionRating } from './positionFit'
import TacticGuide from './TacticGuide'
import LineupRoles from './LineupRoles'
import './roles.css'
import StaffCards from './StaffCards'
import DeleteTeamDialog from './DeleteTeamDialog'
import { formatMarketValue } from './marketValue'

const nationalName = (country: string) => `Seleção de ${country.trim()}`

const withStaffFields = (team: Team): Team => ({
  ...team,
  coach: team.coach ?? '',
  coach_country: team.coach_country ?? '',
  assistant_coach: team.assistant_coach ?? '',
  assistant_coach_country: team.assistant_coach_country ?? '',
})

const withTeamFields = (team: Team): Team => {
  const isClub = team.kind !== 'national'
  let sigla = normalizeSigla(team.sigla ?? '')
  if (isClub && sigla.length < 2) {
    const legacy = (team.short_name ?? '').trim()
    if (/^[A-Za-z]{2,4}$/.test(legacy)) sigla = legacy.toUpperCase()
  }
  const short = (team.short_name ?? '').trim()
  return {
    ...withStaffFields(team),
    sigla,
    short_name: isClub ? sigla || short : short,
  }
}

const hydrateTeam = (source?: Team): Team =>
  withNationalIdentity(withTeamFields(structuredClone(source || blankTeam())))

const withNationalIdentity = (team: Team): Team => {
  const base = withStaffFields(team)
  if (base.kind !== 'national') return base
  const country = base.country.trim()
  if (!country) return { ...base, name: '', sigla: '', city: '' }
  return {
    ...base,
    name: nationalName(country),
    sigla: countryCode(country),
    city: '',
  }
}

const blankTeam = (): Team => ({
  kind: 'club',
  id: 0,
  name: '',
  sigla: '',
  short_name: '',
  city: '',
  country: '',
  stadium: '',
  coach: '',
  coach_country: '',
  assistant_coach: '',
  assistant_coach_country: '',
  color: '#b9ee69',
  logo: null,
  formation: '4-3-3',
  mentality: 'Equilibrada',
  attack_strategy: 'Equilibrado',
  defense_strategy: 'Equilibrada',
  players: [],
  lineup: Array(11).fill(null),
  rating: 0,
  ready_error: null,
})
const blankPlayer = (players: Player[]): Player => ({
  id: crypto.randomUUID(),
  name: '',
  number:
    Array.from({ length: 99 }, (_, i) => i + 1).find((n) => !players.some((p) => p.number === n)) ||
    1,
  age: 24,
  position: 'MC',
  ability: 70,
  captain: false,
  penalty_order: 0,
  free_kick_taker: false,
  corner_taker: false,
  foot: 'Direito',
  nationality: '',
})

export default function TeamEditor({
  initial,
  data,
  onSaved,
  onBack,
  notify,
}: {
  initial?: Team
  data: Bootstrap
  onSaved: (team: Team) => void | Promise<void>
  onBack: () => void
  notify: (text: string, error?: boolean) => void
}) {
  const { user, requireLogin } = useAuth()
  const [team, setTeam] = useState<Team>(() => hydrateTeam(initial))
  const [tab, setTab] = useState('club')
  const [editing, setEditing] = useState<Player | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [pickedPlayer, setPickedPlayer] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [deletePlayer, setDeletePlayer] = useState<Player | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const deleted = useRef(false)
  const [error, setError] = useState('')
  const [callups, setCallups] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'pending'>('idle')
  const latestTeam = useRef(team)
  const savedPayload = useRef<string | null>(null)
  const saveQueue = useRef(Promise.resolve())
  latestTeam.current = team
  const payloadOf = (value: Team) => {
    const normalized = withTeamFields(value)
    const { rating: _r, ready_error: _e, ...rest } = normalized
    return JSON.stringify({
      ...rest,
      home_kit: teamKit(value),
      away_kit: teamKit(value, true),
    })
  }
  const teamBody = (current: Team) => {
    const fields = withTeamFields(current)
    let sigla = fields.sigla || ''
    if (sigla && !validSigla(sigla)) sigla = ''
    return {
      ...fields,
      id: undefined,
      rating: undefined,
      ready_error: undefined,
      sigla,
      short_name: current.kind === 'club' ? sigla || fields.short_name : fields.short_name,
      home_kit: teamKit(current),
      away_kit: teamKit(current, true),
    }
  }
  if (savedPayload.current === null) savedPayload.current = initial ? payloadOf(hydrateTeam(initial)) : ''
  const nationalFor = (country: string, currentId?: number) =>
    data.teams.find(
      (other) =>
        other.kind === 'national' &&
        other.id !== currentId &&
        nationalCountryKey(other.country) === nationalCountryKey(country),
    )
  const update = (values: Partial<Team>) =>
    setTeam((t) => {
      const next = withNationalIdentity({ ...t, ...values })
      latestTeam.current = next
      return next
    })
  const duplicateNational =
    team.kind === 'national' ? nationalFor(team.country, team.id) : undefined
  const starters = team.lineup.filter(Boolean).length
  const captain = team.players.find((p) => p.captain)
  const ineligible =
    team.kind === 'national'
      ? team.players.filter(
          (p) => normalize(p.nationality.trim()) !== normalize(team.country.trim()),
        )
      : []
  const rosterLimit = team.kind === 'national' ? NATIONAL_SQUAD_LIMIT : 50
  const rosterFull = team.players.length >= rosterLimit

  async function save(_target: Team = latestTeam.current, successMessage?: string) {
    if (!user) {
      requireLogin(() => {})
      return
    }
    let failed = false
    const run = async () => {
      if (deleted.current) return
      const current = latestTeam.current.id
        ? latestTeam.current
        : { ...latestTeam.current, id: 0 }
      if (!teamIdentityReady(current)) {
        setSaveState(current.id ? 'pending' : 'idle')
        return
      }
      if (current.kind === 'national' && nationalFor(current.country, current.id)) {
        setSaveState(current.id ? 'pending' : 'idle')
        return
      }
      if (payloadOf(current) === savedPayload.current) {
        setSaveState('saved')
        return
      }
      setBusy(true)
      setSaveState('saving')
      setError('')
      try {
        const body = teamBody(current)
        const saved = await api<Team>(current.id ? `/teams/${current.id}` : '/teams', {
          method: current.id ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        })
        latestTeam.current = { ...latestTeam.current, id: saved.id }
        if (!current.id) setTeam((t) => ({ ...t, id: saved.id }))
        savedPayload.current = payloadOf(latestTeam.current)
        setSaveState('saved')
        await onSaved({ ...saved, id: saved.id })
        if (successMessage) notify(successMessage)
      } catch (e) {
        failed = true
        setError((e as Error).message)
        setSaveState('pending')
      } finally {
        setBusy(false)
      }
    }
    saveQueue.current = saveQueue.current.then(run, run)
    await saveQueue.current
    if (
      !failed &&
      !(
        latestTeam.current.kind === 'national' &&
        nationalFor(latestTeam.current.country, latestTeam.current.id)
      ) &&
      teamIdentityReady(latestTeam.current) &&
      payloadOf(latestTeam.current) !== savedPayload.current
    ) {
      await save()
    }
  }
  useEffect(() => {
    if (!user || deleted.current) return
    if (!teamIdentityReady(team)) {
      setSaveState(team.id ? 'pending' : 'idle')
      return
    }
    if (team.kind === 'national' && nationalFor(team.country, team.id)) {
      setSaveState(team.id ? 'pending' : 'idle')
      return
    }
    if (payloadOf(team) === savedPayload.current) {
      setSaveState('saved')
      return
    }
    setSaveState('pending')
    const timer = window.setTimeout(() => {
      void save(latestTeam.current)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [team, user])
  async function leave() {
    if (user && !deleted.current) await save(latestTeam.current)
    onBack()
  }

  async function prepareDelete() {
    deleted.current = true
    await saveQueue.current
  }

  async function upload(file?: File) {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2_000_000) {
      notify('Escolha uma imagem PNG, JPG ou WebP de até 2 MB.', true)
      return
    }
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 300 / Math.max(bitmap.width, bitmap.height))
      canvas.width = bitmap.width * scale
      canvas.height = bitmap.height * scale
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      update({ logo: canvas.toDataURL('image/png') })
      bitmap.close()
    } catch {
      notify('Não foi possível ler essa imagem.', true)
    }
  }

  function savePlayer(player: Player) {
    if (team.players.some((p) => p.id !== player.id && p.number === player.number)) {
      notify('Esse número de camisa já está em uso.', true)
      return
    }
    const previous = team.players.find((p) => p.id === player.id)
    const savedPlayer = {
      ...player,
      captain: previous?.captain ?? false,
      penalty_order: previous?.penalty_order ?? 0,
      free_kick_taker: previous?.free_kick_taker ?? false,
      corner_taker: previous?.corner_taker ?? false,
    }
    const existing = !!previous
    const roster = existing
      ? team.players.map((p) => (p.id === savedPlayer.id ? savedPlayer : p))
      : [...team.players, savedPlayer]
    const nextTeam: Team = {
      ...team,
      players: roster,
      lineup: team.lineup.map((id, i) =>
        id === savedPlayer.id && (i === 0) !== (savedPlayer.position === 'GOL') ? null : id,
      ),
    }
    latestTeam.current = nextTeam
    setTeam(nextTeam)
    setEditing(null)
    if (user && clubIdentityReady(nextTeam)) {
      void save(nextTeam, existing ? 'Jogador atualizado e salvo.' : 'Jogador cadastrado e salvo.')
    }
  }

  function assignAt(id: string | null, slot: number) {
    const player = team.players.find((p) => p.id === id)
    if (id && (!player || (slot === 0) !== (player.position === 'GOL'))) {
      notify(
        'Goleiros só podem ocupar o gol. Escolha um jogador de linha para as outras posições.',
        true,
      )
      return
    }
    const lineup = [...team.lineup]
    const previous = lineup[slot]
    const otherSlot = id ? lineup.indexOf(id) : -1
    if (otherSlot >= 0) lineup[otherSlot] = previous
    lineup[slot] = id
    update({ lineup })
    setSelected(null)
    setPickedPlayer(null)
  }

  function assign(id: string | null) {
    if (selected !== null) assignAt(id, selected)
  }

  const drag = useLineupDrag(team.players, (id, target) => {
    if (target === 'bench') {
      const slot = team.lineup.indexOf(id)
      if (slot >= 0) assignAt(null, slot)
    } else assignAt(id, target)
  })

  function autoLineup() {
    const lineup: (string | null)[] = []
    for (const slot of data.formations[team.formation]) {
      const candidates = team.players.filter(
        (p) => !lineup.includes(p.id) && (slot.position === 'GOL') === (p.position === 'GOL'),
      )
      candidates.sort(
        (a, b) =>
          positionRating(b, slot.position).overall - positionRating(a, slot.position).overall,
      )
      lineup.push(candidates[0]?.id || null)
    }
    update({ lineup })
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <button className="text-button back" onClick={() => void leave()}>
            <ArrowLeft size={15} /> Todos os times
          </button>
          <h1>{team.id ? 'O seu time. Do seu jeito.' : 'Um novo escudo na história.'}</h1>
          <p>Cuide dos detalhes. O futebol acontece dentro de campo.</p>
        </div>
        {user ? (
          <div className="team-heading-actions">
            <span className="team-save-state" role="status">
              {!teamIdentityReady(team)
                ? 'Preencha nome e país para salvar'
                : saveState === 'saving' || busy
                  ? 'Salvando…'
                  : saveState === 'saved'
                    ? 'Salvo'
                    : saveState === 'pending'
                      ? 'Salvando ao terminar'
                      : 'As alterações salvam sozinhas'}
            </span>
            {team.id ? (
              <button
                type="button"
                className="button button-secondary team-delete"
                onClick={() => requireLogin(() => setConfirmDelete(true))}
              >
                <Trash2 size={15} />
                {team.kind === 'national' ? 'Excluir seleção' : 'Excluir time'}
              </button>
            ) : null}
          </div>
        ) : (
          <button className="button button-primary" onClick={() => requireLogin(() => {})}>
            Entrar para editar
          </button>
        )}
      </div>
      {error && (
        <div className="error-banner" role="alert">
          <AlertCircle size={17} />
          {error}
        </div>
      )}
      <div className="editor-header panel">
        <Crest team={team} size={66} />
        <div>
          <h2>{team.name || 'Seu novo clube'}</h2>
          <p>
            {team.kind === 'national'
              ? `${team.country.trim() || 'País'} · ${teamSigla(team)}`
              : [teamSigla(team), team.city].filter(Boolean).join(' · ') || 'Cidade do clube'}{' '}
            <span className="dot-sep">·</span> {team.formation}{' '}
            <span className="dot-sep">·</span> {team.mentality}
          </p>
        </div>
        <div className="editor-summary">
          <span>
            <b>
              {team.players.length}
              <small>/{rosterLimit}</small>
            </b>{' '}
            jogadores
          </span>
          <span>
            <b>
              {starters}
              <small>/11</small>
            </b>{' '}
            titulares
          </span>
          <span>
            <b>{captain ? <Check size={23} /> : '—'}</b> capitão
          </span>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {[
          { id: 'club', name: team.kind === 'national' ? 'Seleção' : 'Clube', icon: Shield },
          { id: 'roster', name: 'Elenco', icon: Users },
          { id: 'lineup', name: 'Escalação', icon: LayoutGrid },
          { id: 'tactics', name: 'Táticas', icon: Star },
          { id: 'stats', name: 'Estatísticas', icon: BarChart3 },
        ].map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            <t.icon size={16} />
            {t.name}
          </button>
        ))}
      </div>
      {tab === 'club' && (
        <div className="club-grid">
          <section className="panel form-panel">
            <div className="section-heading">
              <div>
                <h2>
                  {team.kind === 'national' ? 'Identidade da seleção' : 'Identidade do clube'}
                </h2>
                <p>
                  {team.kind === 'national'
                    ? 'A seleção leva o nome do país.'
                    : 'Nome completo oficial e sigla (até 4 letras) nos placares e escudo.'}
                </p>
              </div>
            </div>
            <div className="form-grid">
              <label className="span-2">
                Tipo de equipe
                <select
                  aria-label="Tipo de equipe"
                  value={team.kind || 'club'}
                  onChange={(e) => update({ kind: e.target.value as Team['kind'] })}
                >
                  <option value="club">Clube</option>
                  <option value="national">Seleção nacional</option>
                </select>
              </label>
              {team.kind === 'national' && (
                <p className="help-text span-2">
                  Cada país tem uma única seleção. A sigla é a padrão desse país e, além dele, só
                  o estádio precisa ser cadastrado. Na aba Elenco, convoque atletas já cadastrados
                  dessa nacionalidade. Eles continuam vinculados aos clubes.
                </p>
              )}
              {team.kind === 'national' && (
                <label className="span-2">
                  País da seleção
                  <CountrySelect
                    label="País da seleção"
                    placeholder="Selecione o país"
                    value={team.country}
                    onChange={(country) => update({ country })}
                  />
                  <small className="help-text">
                    Sigla padrão:{' '}
                    <b>{teamSigla(team) || (team.country.trim() ? countryCode(team.country) : '—')}</b>
                  </small>
                </label>
              )}
              {duplicateNational && (
                <p className="number-taken span-2" role="alert">
                  Já existe uma seleção de {duplicateNational.country}. Cada país tem apenas uma
                  seleção.{' '}
                  <a href={`#teams/${duplicateNational.id}`}>Abrir seleção existente</a>
                </p>
              )}
              {team.kind !== 'national' && (
                <label className="span-2">
                  Nome completo
                  <input
                    aria-label="Nome completo"
                    value={team.name}
                    maxLength={60}
                    placeholder="Ex.: Sociedade Esportiva Palmeiras"
                    onChange={(e) => update({ name: e.target.value })}
                  />
                  <small className="help-text">
                    Nome oficial do clube, usado em cadastros e telas com mais espaço.
                  </small>
                </label>
              )}
              {team.kind !== 'national' && (
                <>
                  <label>
                    Sigla
                    <input
                      aria-label="Sigla do clube"
                      className="input-sigla"
                      value={team.sigla || ''}
                      maxLength={4}
                      placeholder="Ex.: PAL"
                      onChange={(e) => update({ sigla: normalizeSigla(e.target.value) })}
                    />
                    <small className="help-text">
                      De 2 a 4 letras maiúsculas. Aparece no placar e no escudo.
                    </small>
                  </label>
                  <label>
                    Cidade
                    <input
                      value={team.city}
                      maxLength={80}
                      placeholder="Cidade do clube"
                      onChange={(e) => update({ city: e.target.value })}
                    />
                  </label>
                </>
              )}
              <label className={team.kind === 'national' ? 'span-2' : undefined}>
                Estádio
                <input
                  value={team.stadium}
                  maxLength={80}
                  placeholder="Nome da sua casa"
                  onChange={(e) => update({ stadium: e.target.value })}
                />
              </label>
              {team.kind !== 'national' && (
                <label>
                  País do clube
                  <CountrySelect
                    label="País do clube"
                    placeholder="Selecione o país"
                    value={team.country}
                    onChange={(country) => update({ country })}
                  />
                </label>
              )}
            </div>
            <div className="form-footer">
              <span>Próximo passo: formar o elenco.</span>
              <button className="button button-secondary" onClick={() => setTab('roster')}>
                Montar elenco
                <ArrowRight size={15} />
              </button>
            </div>
          </section>
          <section className="panel logo-panel">
            <h2>O peso de um escudo</h2>
            <p>Adicione a identidade do seu time.</p>
            <div className="logo-preview">
              <Crest team={team} size={120} />
            </div>
            <label className="button button-secondary upload-label">
              <Upload size={16} /> Carregar escudo
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </label>
            <small>PNG, JPG ou WebP · Até 2 MB</small>
            {team.logo && (
              <button className="text-button" onClick={() => update({ logo: null })}>
                Remover imagem
              </button>
            )}
          </section>
          <TeamKits team={team} onChange={update} />
        </div>
      )}
      {tab === 'roster' && (
        <section className="panel">
          {ineligible.length > 0 && (
            <div className="eligibility-note">
              <p>
                {ineligible.length} atleta(s) têm nacionalidade diferente de {team.country}.
                Remova-os antes de salvar a seleção.
              </p>
              <button
                className="button button-secondary button-small"
                onClick={() => {
                  const ids = new Set(ineligible.map((p) => p.id))
                  update({
                    players: team.players.filter((p) => !ids.has(p.id)),
                    lineup: team.lineup.map((id) => (id && ids.has(id) ? null : id)),
                  })
                }}
              >
                Remover atletas inelegíveis
              </button>
            </div>
          )}
          <div className="section-heading">
            <div>
              <h2>
                Elenco profissional <span className="count-badge">{team.players.length}</span>
              </h2>
              <p>
                {team.kind === 'national'
                  ? `Lista definitiva de até ${NATIONAL_SQUAD_LIMIT} convocados. Cadastre atletas nos clubes e traga-os para cá.`
                  : 'Até 50 atletas. Capitão e cobradores ficam na aba Táticas.'}
              </p>
            </div>
            <div className="roster-heading-actions">
              {team.kind === 'national' ? (
                <button
                  className="button button-primary button-small"
                  disabled={rosterFull}
                  onClick={() => requireLogin(() => setCallups(true))}
                >
                  <Users size={15} />
                  Central de convocação
                </button>
              ) : (
                <button
                  className="button button-primary button-small"
                  disabled={rosterFull}
                  onClick={() => setEditing(blankPlayer(team.players))}
                >
                  <Plus size={15} />
                  Novo jogador
                </button>
              )}
            </div>
          </div>
          <StaffCards
            team={team}
            disabled={!user}
            onChange={update}
            onPersist={() => void save()}
          />
          {team.players.length ? (
            <PlayerTable
              team={team}
              players={team.players}
              lineup={team.lineup}
              actions={(p) => (
                <div className="row-actions">
                  <button
                    className="icon-button"
                    aria-label={`Editar ${p.name}`}
                    onClick={() => setEditing({ ...p })}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    className="icon-button danger"
                    aria-label={`Remover ${p.name}`}
                    onClick={() => setDeletePlayer(p)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )}
            />
          ) : (
            <Empty
              title={team.kind === 'national' ? 'Monte a convocação' : 'Todo craque começa por aqui'}
              text={
                team.kind === 'national'
                  ? 'Não é possível criar jogadores na seleção. Convocar atletas já cadastrados nos clubes desta nacionalidade.'
                  : 'Cadastre seus jogadores para montar a primeira escalação.'
              }
            >
              {team.kind === 'national' ? (
                <button
                  className="button button-primary"
                  onClick={() => requireLogin(() => setCallups(true))}
                >
                  <Users size={16} />
                  Abrir central de convocação
                </button>
              ) : (
                <button
                  className="button button-secondary"
                  onClick={() => setEditing(blankPlayer(team.players))}
                >
                  <Plus size={16} />
                  Adicionar primeiro atleta
                </button>
              )}
            </Empty>
          )}
        </section>
      )}
      {tab === 'lineup' && (
        <div className="lineup-layout">
          <section className="panel pitch-panel">
            <div className="section-heading">
              <div>
                <h2>A prancheta é sua</h2>
                <p>
                  Arraste do banco para o campo ou de uma posição para outra. Você também pode
                  clicar para escolher.
                </p>
              </div>
              <span className="tag">{starters}/11 escalados</span>
            </div>
            <Pitch
              team={team}
              slots={data.formations[team.formation]}
              interactive
              selected={selected}
              onSlot={(slot) => {
                if (pickedPlayer) assignAt(pickedPlayer, slot)
                else setSelected(slot)
              }}
              onPlayerPointerDown={drag.start}
              draggedId={drag.draggedId}
              dropSlot={drag.dropSlot}
            />
          </section>
          <section
            className={`panel lineup-player-list ${drag.overBench ? 'lineup-drop-target' : ''}`}
            data-lineup-bench
          >
            <div className="section-heading">
              <div>
                <h2>
                  {selected === null
                    ? 'Jogadores para escalar'
                    : `Escolher ${data.formations[team.formation][selected].position}`}
                </h2>
                <p>
                  {selected === null
                    ? 'Clique na linha e depois na posição do campo, ou arraste o atleta de qualquer parte da linha.'
                    : 'Clique em qualquer parte da linha para escalar ou arraste até o campo.'}
                </p>
              </div>
            </div>
            <PlayerTable
              team={team}
              label="Jogadores para escalar"
              visibleColumns={['number', 'name', 'position', 'ability']}
              targetPosition={
                selected === null ? undefined : data.formations[team.formation][selected].position
              }
              onPlayerPointerDown={drag.start}
              draggedId={drag.draggedId}
              selectedPlayerId={pickedPlayer}
              onPlayerSelect={(id) => {
                if (selected !== null) assignAt(id, selected)
                else {
                  setPickedPlayer(id)
                }
              }}
              initialSort="ability"
              players={team.players.filter(
                (p) =>
                  !team.lineup.includes(p.id) &&
                  (selected === null || (selected === 0) === (p.position === 'GOL')),
              )}
              lineup={team.lineup}
            />
            {selected !== null && (
              <button className="text-button picker-clear" onClick={() => assign(null)}>
                Deixar posição vazia
              </button>
            )}
          </section>
        </div>
      )}
      {tab === 'tactics' && (
        <div className="lineup-tactics">
            <LineupRoles
              team={team}
              slots={data.formations[team.formation]}
              disabled={!user}
              onPlayers={(players) => update({ players })}
            />
            <section className="panel form-panel lineup-tactics-panel">
              <div className="section-heading">
                <h2>Plano de jogo</h2>
                <button className="button button-secondary" onClick={autoLineup}>
                  <Star size={15} />
                  Escalar automaticamente
                </button>
              </div>
              <div className="form-grid">
                <label>
                  Formação
                  <select
                    value={team.formation}
                    onChange={(e) => {
                      update({ formation: e.target.value })
                      setSelected(null)
                      setPickedPlayer(null)
                    }}
                  >
                    {Object.keys(data.formations).map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Postura tática
                  <select
                    value={team.mentality}
                    onChange={(e) => update({ mentality: e.target.value })}
                  >
                    {['Equilibrada', 'Ofensiva', 'Defensiva'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Estratégia de ataque
                  <select
                    aria-label="Estratégia de ataque"
                    value={team.attack_strategy}
                    onChange={(e) => update({ attack_strategy: e.target.value })}
                  >
                    {Object.keys(attackStrategies).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <small className="strategy-description">
                    {attackStrategies[team.attack_strategy]}
                  </small>
                </label>
                <label>
                  Estratégia de defesa
                  <select
                    aria-label="Estratégia de defesa"
                    value={team.defense_strategy}
                    onChange={(e) => update({ defense_strategy: e.target.value })}
                  >
                    {Object.keys(defenseStrategies).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <small className="strategy-description">
                    {defenseStrategies[team.defense_strategy]}
                  </small>
                </label>
              </div>
              <TacticGuide team={team} />
              <p className="help-text">
                As trocas automáticas consideram cansaço, placar, GER na posição e estratégia.
                Reservas com melhor encaixe têm mais chance de entrar, mas atletas de GER menor
                também podem ser escolhidos.
              </p>
              <p className="help-text">
                O GER no campo considera a posição escalada. A seta mostra os pontos perdidos. Ao
                selecionar uma posição, a lista mostra o GER dos reservas para aquela função. Um
                time ofensivo cria mais chances e também cede mais espaços.
              </p>
            </section>
            <section className="tip">
              <Shield size={20} />
              <p>
                <strong>Liderança em campo</strong>
                {captain
                  ? `${captain.name} é o capitão. Sua presença dá um pequeno bônus ao time.`
                  : 'Escolha o capitão entre os titulares, nesta aba.'}
              </p>
            </section>
        </div>
      )}
      {tab === 'stats' && <TeamStats team={team} />}
      {editing && (
        <PlayerForm
          key={editing.id}
          team={team}
          initial={editing}
          positions={data.positions}
          players={team.players}
          onClose={() => setEditing(null)}
          onSave={savePlayer}
        />
      )}
      {callups && (
        <CallupPicker
          country={team.country}
          roster={team.players}
          teamId={team.id}
          onClose={() => setCallups(false)}
          onSelect={(players) => {
            update({ players: [...team.players, ...players] })
            setCallups(false)
          }}
        />
      )}
      {confirmDelete && team.id ? (
        <DeleteTeamDialog
          team={team}
          beforeDelete={prepareDelete}
          onFailed={() => {
            deleted.current = false
          }}
          onClose={() => setConfirmDelete(false)}
          onDeleted={async () => {
            const current = latestTeam.current
            setConfirmDelete(false)
            notify(current.kind === 'national' ? 'Seleção excluída.' : 'Time excluído.')
            await onSaved(current)
            onBack()
          }}
        />
      ) : null}
      {deletePlayer && (
        <Modal
          title="Remover jogador?"
          subtitle={`${deletePlayer.name} sairá do elenco e da escalação.`}
          onClose={() => setDeletePlayer(null)}
        >
          <div className="modal-actions">
            <button className="button button-secondary" onClick={() => setDeletePlayer(null)}>
              Cancelar
            </button>
            <button
              className="button button-danger"
              onClick={() => {
                update({
                  players: team.players.filter((p) => p.id !== deletePlayer.id),
                  lineup: team.lineup.map((id) => (id === deletePlayer.id ? null : id)),
                })
                setDeletePlayer(null)
              }}
            >
              Remover jogador
            </button>
          </div>
        </Modal>
      )}
      {drag.overlay}
    </>
  )
}

function PlayerForm({
  team,
  initial,
  positions,
  onClose,
  onSave,
  players,
}: {
  team: Team
  initial: Player
  positions: string[]
  onClose: () => void
  onSave: (player: Player) => void
  players: Player[]
}) {
  const [player, setPlayer] = useState(initial)
  const [numbers, setNumbers] = useState({
    number: String(initial.number),
    age: String(initial.age),
    ability: String(initial.ability),
  })
  const [error, setError] = useState('')
  const linked = !!player.source_team_id
  const update = (values: Partial<Player>) => setPlayer((p) => ({ ...p, ...values }))
  const numberOwner = numbers.number
    ? players.find((p) => p.id !== player.id && p.number === Number(numbers.number))
    : undefined
  const numberTaken = numberOwner
    ? `Esse número de camisa já está em uso por ${numberOwner.name}. Escolha outro número.`
    : ''
  function changeNumber(raw: string) {
    setNumbers((n) => ({ ...n, number: raw }))
  }
  const filledNumber = (value: string, min: number, max: number) => {
    if (!value.trim()) return false
    const parsed = Number(value)
    return Number.isInteger(parsed) && parsed >= min && parsed <= max
  }
  const complete =
    player.name.trim().length >= 2 &&
    filledNumber(numbers.number, 1, 99) &&
    filledNumber(numbers.age, 15, 50) &&
    filledNumber(numbers.ability, 1, 99) &&
    !!player.position.trim() &&
    !!player.foot.trim() &&
    player.nationality.trim().length >= 2
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!complete) {
      setError('Preencha todos os campos do jogador.')
      return
    }
    if (player.name.trim().length < 2) {
      setError('Informe um nome com pelo menos dois caracteres.')
      return
    }
    if (players.some((p) => p.id !== player.id && p.number === Number(numbers.number))) {
      setError('Esse número de camisa já está em uso. Escolha outro número.')
      return
    }
    if (
      team.kind === 'national' &&
      normalize(player.nationality.trim()) !== normalize(team.country.trim())
    ) {
      setError(`Escolha a nacionalidade de ${team.country}.`)
      return
    }
    setError('')
    onSave({
      ...player,
      name: player.name.trim(),
      number: Number(numbers.number),
      age: Number(numbers.age),
      ability: Number(numbers.ability),
    })
  }
  return (
    <Modal
      title={initial.name ? 'Ficha do jogador' : 'Um novo nome no elenco'}
      subtitle="Cada detalhe faz diferença quando a bola rola."
      onClose={onClose}
      wide
    >
      <form onSubmit={submit}>
        {linked && (
          <p className="guide-note">
            Atleta convocado: nome, nacionalidade e atributos acompanham o cadastro de origem. Aqui
            você define a camisa. Capitão e bolas paradas ficam na aba Táticas da seleção.
          </p>
        )}
        <div className="player-form-top">
          <PlayerNumberKit
            team={team}
            player={{
              ...player,
              number: Number(numbers.number) || player.number,
              ability: Number(numbers.ability) || player.ability,
            }}
          />
          <div>
            <span className="eyebrow">HABILIDADE GERAL</span>
            <div className="ability-display">
              {numbers.ability || '—'}
              <small>/ 99</small>
            </div>
          </div>
          <div>
            <span className="eyebrow">VALOR DE MERCADO</span>
            <div className="ability-display market-value-display">
              {filledNumber(numbers.ability, 1, 99) && filledNumber(numbers.age, 15, 50) ? (
                formatMarketValue({
                  ability: Number(numbers.ability),
                  age: Number(numbers.age),
                  position: player.position,
                })
              ) : (
                '—'
              )}
            </div>
          </div>
          <input
            aria-label="Ajustar habilidade"
            disabled={linked}
            type="range"
            min="1"
            max="99"
            value={numbers.ability || 1}
            onChange={(e) => setNumbers((n) => ({ ...n, ability: e.target.value }))}
          />
        </div>
        <div className="form-grid">
          <label className="span-2">
            Nome do jogador
            <input
              required
              minLength={2}
              maxLength={70}
              autoFocus={!linked}
              value={player.name}
              onChange={(e) => update({ name: e.target.value })}
              placeholder="Nome e sobrenome"
              disabled={linked}
            />
          </label>
          <label>
            Número da camisa
            <input
              type="number"
              required
              min={1}
              max={99}
              value={numbers.number}
              aria-label="Número da camisa"
              aria-invalid={!!numberTaken}
              onChange={(e) => changeNumber(e.target.value)}
            />
            {numberTaken && (
              <small className="number-taken" role="alert">
                {numberTaken}
              </small>
            )}
          </label>
          <label>
            Idade
            <input
              type="number"
              required
              min={15}
              max={50}
              value={numbers.age}
              disabled={linked}
              onChange={(e) => setNumbers((n) => ({ ...n, age: e.target.value }))}
            />
          </label>
          <label>
            Posição
            <select
              disabled={linked}
              value={player.position}
              onChange={(e) => update({ position: e.target.value })}
            >
              {positions.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Habilidade (1–99)
            <input
              type="number"
              required
              min={1}
              max={99}
              value={numbers.ability}
              disabled={linked}
              onChange={(e) => setNumbers((n) => ({ ...n, ability: e.target.value }))}
            />
          </label>
          <label>
            Pé dominante
            <select
              disabled={linked}
              value={player.foot}
              onChange={(e) => update({ foot: e.target.value })}
            >
              {['Direito', 'Esquerdo', 'Ambos'].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label>
            Nacionalidade
            <CountrySelect
              label="Nacionalidade"
              disabled={linked}
              placeholder="Selecione um país"
              value={player.nationality}
              onChange={(nationality) => update({ nationality })}
            />
          </label>
        </div>
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="button button-primary"
            type="submit"
            disabled={!!numberOwner || !complete}
          >
            <Check size={16} />
            Confirmar jogador
          </button>
        </div>
      </form>
    </Modal>
  )
}
