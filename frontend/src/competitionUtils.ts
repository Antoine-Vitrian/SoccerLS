import type { CompetitionSettings, LeagueMeta } from './types'
import tactics from '../../shared/tactics.json'

export const formatNames: Record<string, string> = {
  league: 'Pontos corridos',
  knockout: 'Mata-mata',
  groups_knockout: 'Grupos + mata-mata',
  league_playoffs: 'Liga + playoffs',
}
export const attackStrategies: Record<string, string> = Object.fromEntries(
  Object.entries(tactics.attack).map(([name, profile]) => [name, profile.summary]),
)
export const defenseStrategies: Record<string, string> = Object.fromEntries(
  Object.entries(tactics.defense).map(([name, profile]) => [name, profile.summary]),
)
export const defaultCompetition: CompetitionSettings = {
  knockout_legs: 1,
  final_legs: 1,
  playoff_teams: 4,
  third_place: false,
  neutral_venue: false,
  final_neutral: false,
  name: '',
  scope: 'Nacional',
  country: '',
  continent: 'América do Sul',
  primary_color: '#638cff',
  secondary_color: '#101d53',
  logo: null,
  format: 'league',
  double_round: true,
  group_count: 2,
  advance_per_group: 1,
  yellow_limit: 3,
  red_suspension: 1,
  injuries_enabled: true,
  injury_min_rounds: 1,
  injury_max_rounds: 3,
}
export const locationLabel = (league: Pick<LeagueMeta, 'scope' | 'country' | 'continent'>) =>
  league.scope === 'Internacional'
    ? 'Internacional'
    : league.scope === 'Continental'
      ? league.continent
      : league.country
export const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
export function applyTheme() {
  const primary = defaultCompetition.primary_color
  const secondary = defaultCompetition.secondary_color
  document.documentElement.style.setProperty('--accent', primary)
  document.documentElement.style.setProperty('--secondary', secondary)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', secondary)
  document.documentElement.style.setProperty('--accent-ink', '#ffffff')
}
export async function readLogo(file?: File): Promise<string | null> {
  if (!file) return null
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2_000_000)
    throw new Error('Use PNG, JPG ou WebP de até 2 MB.')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 300 / Math.max(bitmap.width, bitmap.height))
  canvas.width = bitmap.width * ratio
  canvas.height = bitmap.height * ratio
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/png')
}

export const positionLabel: Record<string, string> = {
  GOL: 'Goleiro',
  ZAG: 'Zagueiro',
  LE: 'Lateral esq.',
  LD: 'Lateral dir.',
  VOL: 'Volante',
  MC: 'Meia central',
  MEI: 'Meia',
  PE: 'Ponta esq.',
  PD: 'Ponta dir.',
  ATA: 'Atacante',
}
