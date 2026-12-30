import { countryCode } from './CountrySelect'
import type { Team } from './types'

type TeamLike = Partial<Pick<Team, 'sigla' | 'short_name' | 'kind' | 'country' | 'name'>>

/** Sigla de 2–4 letras (placar, escudo, telas compactas). */
export function teamSigla(team: TeamLike) {
  const sigla = (team.sigla || '').trim().toUpperCase()
  if (sigla.length >= 2) return sigla.slice(0, 4)
  if (team.kind === 'national') return countryCode(team.country || '')
  const legacy = (team.short_name || '').trim()
  if (/^[A-Za-z]{2,4}$/.test(legacy) && legacy === legacy.toUpperCase()) return legacy
  const fromName = (team.name || '').replace(/[^a-zA-ZÀ-ÿ]/g, '').slice(0, 3).toUpperCase()
  return fromName.length >= 2 ? fromName : 'TM'
}

/** Nome curto para listas e contextos com mais espaço. */
export function teamShortLabel(team: TeamLike) {
  const short = (team.short_name || '').trim()
  if (short) return short
  if (team.kind === 'national') return teamSigla(team)
  return (team.name || '').trim() || 'Sem nome'
}