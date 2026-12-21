import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  Trophy,
  Users,
  Volleyball,
} from 'lucide-react'
import { post } from './api'
import { useAuth, type User } from './AuthContext'

export default function LoginPage() {
  const { user, setUser } = useAuth()
  const [register, setRegister] = useState(false)
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState('')
  const [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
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
      <section className="panel login-connected">
        <ShieldCheck size={35} />
        <h1>Você já está em campo, {user.name.split(' ')[0]}.</h1>
        <p>Sua conta pode gerenciar todos os campeonatos do espaço.</p>
        <button className="button button-primary" onClick={back}>
          Voltar ao campeonato
          <ArrowRight size={16} />
        </button>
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
