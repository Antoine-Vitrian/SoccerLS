import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, post } from './api'

export type User = { id: number; name: string; email: string }
type Auth = {
  user: User | null
  loading: boolean
  refresh: () => Promise<void>
  setUser: (user: User | null) => void
  logout: () => Promise<void>
  requireLogin: (action: () => void) => void
}
const Context = createContext<Auth | null>(null)
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  async function refresh() {
    try {
      setUser((await api<{ user: User | null }>('/auth/me')).user)
    } finally {
      setLoading(false)
    }
  }
  function openLogin() {
    const path = location.hash.slice(1) || 'dashboard'
    if (path !== 'login') sessionStorage.setItem('soccerls-return', path)
    location.hash = 'login'
  }
  useEffect(() => {
    refresh().catch(() => setLoading(false))
    const expired = () => {
      setUser(null)
      openLogin()
    }
    window.addEventListener('soccerls-auth-required', expired)
    return () => window.removeEventListener('soccerls-auth-required', expired)
  }, [])
  async function logout() {
    await post('/auth/logout')
    setUser(null)
  }
  const requireLogin = (action: () => void) => {
    if (user) action()
    else openLogin()
  }
  return (
    <Context.Provider value={{ user, loading, refresh, setUser, logout, requireLogin }}>
      {children}
    </Context.Provider>
  )
}
export function useAuth() {
  const value = useContext(Context)
  if (!value) throw new Error('AuthProvider não encontrado.')
  return value
}
