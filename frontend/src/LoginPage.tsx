import { useMemo, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  LockKeyhole,
  ShieldCheck,
  Trophy,
  Users,
  Volleyball,
} from 'lucide-react'
import { api, post } from './api'
import { useAuth, type User } from './AuthContext'
import {
  buildLeaguePlayerRows,
  downloadLeaguePlayersSpreadsheet,
  leaguePlayerExportSummary,
  leaguePlayersExportFilename,
} from './exportLeaguePlayers'
import type { League, LeagueMeta, Team } from './types'

type LoginTab = 'account' | 'export'

export default function LoginPage({
  leagues = [],
  teams = [],
}: {
  leagues?: LeagueMeta[]
  teams?: Team[]
}) {
  const { user, setUser } = useAuth()
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState('')
  const [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [tab, setTab] = useState<LoginTab>('account')
  const [exportLeagueId, setExportLeagueId] = useState<number | ''>('')
  const [exportBusy, setExportBusy] = useState(false)
  const [exportError, setExportError] = useState('')

  const leagueOptions = useMemo(
  () =>
      [...leagues].sort(
        (a, b) =>
          a.name.localeCompare(b.name, 'pt-BR') || b.edition - a.edition,
      ),
    [leagues],
  )

  const exportPreview = useMemo(() => {
    if (exportLeagueId === '') return null
    const meta = leagues.find((l) => l.id === exportLeagueId)
    if (!meta) return null
    return leaguePlayerExportSummary(meta, teams)
  }, [exportLeagueId, leagues, teams])

  async function exportPlayers() {
    if (exportLeagueId === '') {
      setExportError('Escolha um torneio.')
      return
    }
    setExportBusy(true)
    setExportError('')
    try {
      const league = await api<League>(`/leagues/${exportLeagueId}`)
      const rows = buildLeaguePlayerRows(league, teams)
      if (rows.length <= 1) {
        setExportError('Nenhum jogador encontrado neste torneio.')
        return
      }
      downloadLeaguePlayersSpreadsheet(leaguePlayersExportFilename(league), rows)
    } catch (e) {
      setExportError((e as Error).message)
    } finally {
      setExportBusy(false)
    }
  }
  function back() {
    const target = sessionStorage.getItem('soccerls-return') || 'dashboard'
    sessionStorage.removeItem('soccerls-return')
    location.hash = target === 'login' ? 'dashboard' : target
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await post<{ user: User }>(register ? '/auth/register' : '/auth/login', {
        email,
        password,
        ...(register ? { name } : {}),
      })
      setUser(response.user)
      back()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (user)
    return (
      <section
        className={`panel login-connected${tab === 'export' ? ' login-connected-wide' : ''}`}
      >
        <div className="segmented login-account-tabs" role="tablist" aria-label="Área da conta">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'account'}
            className={tab === 'account' ? 'active' : ''}
            onClick={() => setTab('account')}
          >
            Minha conta
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            className={tab === 'export' ? 'active' : ''}
            onClick={() => setTab('export')}
          >
            <FileSpreadsheet size={15} aria-hidden />
            Exportar dados
          </button>
        </div>
        {tab === 'account' ? (
          <>
            <ShieldCheck size={35} />
            <h1>Você já está em campo, {user.name.split(' ')[0]}.</h1>
            <p>Sua conta pode gerenciar todos os campeonatos do espaço.</p>
            <button className="button button-primary" type="button" onClick={back}>
              Voltar ao campeonato
              <ArrowRight size={16} />
            </button>
          </>
        ) : (
          <>
            <FileSpreadsheet size={35} />
            <h1>Jogadores por torneio</h1>
            <p>
              Gere uma planilha com todos os atletas inscritos no campeonato — cadastro, situação
              e estatísticas desta edição.
            </p>
            <div className="login-export-form">
              <label>
                Torneio
                <select
                  value={exportLeagueId === '' ? '' : String(exportLeagueId)}
                  onChange={(e) => {
                    setExportLeagueId(e.target.value === '' ? '' : Number(e.target.value))
                    setExportError('')
                  }}
                >
                  <option value="">Selecione um torneio…</option>
                  {leagueOptions.map((league) => (
                    <option key={league.id} value={league.id}>
                      {league.name} · {league.edition}ª ed. (
                      {league.status === 'finished' ? 'encerrado' : 'em andamento'})
                    </option>
                  ))}
                </select>
              </label>
              {exportPreview && (
                <p className="login-export-summary">
                  <Users size={16} aria-hidden />
                  {exportPreview.players} jogadores em {exportPreview.teams} times
                </p>
              )}
              {exportError && (
                <div className="error-banner" role="alert">
                  {exportError}
                </div>
              )}
              <button
                className="button button-primary full-width"
                type="button"
                disabled={exportBusy || exportLeagueId === '' || !leagueOptions.length}
                onClick={() => void exportPlayers()}
              >
                <Download size={16} />
                {exportBusy ? 'Gerando planilha…' : 'Baixar para Excel'}
              </button>
              <p className="login-export-hint">
                Arquivo CSV (separador ;) que abre direto no Excel. Esta é a primeira versão —
                depois dá para incluir mais abas e formatos.
              </p>
            </div>
            <button className="button button-ghost" type="button" onClick={back}>
              Voltar ao campeonato
            </button>
          </>
        )}
      </section>
    )
  return (
    <section className="login-layout">
      <div className="login-story">
        <span className="login-brand">
          <Volleyball size={26} /> SOCCERLS
        </span>
        <span className="eyebrow">O FUTEBOL É MELHOR QUANDO É COMPARTILHADO.</span>
        <h1>
          Entre para <br />
          fazer o jogo <br />
          <em>acontecer.</em>
        </h1>
        <p>Um espaço para criar campeonatos, escalar os times e acompanhar cada minuto juntos.</p>
        <div className="login-perks">
          <span>
            <Trophy size={19} /> Crie e gerencie campeonatos
          </span>
          <span>
            <Users size={19} /> Todos colaboram nas mesmas ligas
          </span>
          <span>
            <Eye size={19} /> Consulte tudo mesmo sem entrar
          </span>
        </div>
        <div className="login-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="panel login-card">
        <span className="login-lock">
          <LockKeyhole size={23} />
        </span>
        <h2>{register ? 'Seu lugar no campeonato.' : 'Bom ter você de volta.'}</h2>
        <p>
          {register
            ? 'Crie sua conta para participar da gestão.'
            : 'Entre para criar, editar e simular partidas.'}
        </p>
        <div className="segmented login-mode">
          <button
            className={!register ? 'active' : ''}
            onClick={() => {
              setRegister(false)
              setError('')
            }}
          >
            Entrar
          </button>
          <button
            className={register ? 'active' : ''}
            onClick={() => {
              setRegister(true)
              setError('')
            }}
          >
            Criar conta
          </button>
        </div>
        <form onSubmit={submit}>
          {register && (
            <label>
              Seu nome
              <input
                autoComplete="name"
                required
                minLength={2}
                maxLength={70}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Como você quer ser chamado?"
              />
            </label>
          )}
          <label>
            E-mail
            <input
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
            />
          </label>
          <label>
            Senha
            <div className="password-input">
              <input
                type={show ? 'text' : 'password'}
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Pelo menos 8 caracteres"
              />
              <button
                className="icon-button"
                type="button"
                aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
                onClick={() => setShow((s) => !s)}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>
          {error && (
            <div className="error-banner" role="alert">
              {error}
            </div>
          )}
          <button className="button button-primary full-width" disabled={busy} type="submit">
            {busy ? 'Aguarde…' : register ? 'Criar minha conta' : 'Entrar na minha conta'}
            <ArrowRight size={16} />
          </button>
        </form>
        <button className="button button-ghost full-width guest-access" onClick={back}>
          <Eye size={15} />
          Continuar como visitante
        </button>
        <p className="login-shared-note">
          <ShieldCheck size={15} />O acesso é compartilhado: qualquer usuário conectado pode
          gerenciar todos os campeonatos.
        </p>
      </div>
    </section>
  )
}
