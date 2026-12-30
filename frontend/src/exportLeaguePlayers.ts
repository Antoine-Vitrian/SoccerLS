import { formatMarketValue } from './marketValue'
import { teamSigla } from './teamLabels'
import type { League, LeagueMeta, Team } from './types'

const HEADERS = [
  'Torneio',
  'Edição',
  'Time',
  'Sigla',
  'País do time',
  'Jogador',
  'Nº',
  'Posição',
  'Idade',
  'Nacionalidade',
  'Habilidade',
  'Pé',
  'Capitão',
  'Valor mercado',
  'Situação',
  'Jogos',
  'Minutos',
  'Gols',
  'Assistências',
  'Amarelos',
  'Vermelhos',
  'Nota média',
] as const

function playerSituation(disc: League['discipline'][number] | undefined) {
  const injuryRounds = disc?.injury_rounds ?? 0
  const suspensionGames = disc?.games ?? 0
  if (injuryRounds > 0) return `Lesionado (${injuryRounds} rod.)`
  if (suspensionGames > 0) {
    return `Suspenso (${suspensionGames} jogo${suspensionGames > 1 ? 's' : ''})`
  }
  return 'Disponível'
}

function decimalPt(value: number) {
  return value.toFixed(1).replace('.', ',')
}

export function buildLeaguePlayerRows(league: League, teams: Team[]) {
  const teamById = new Map(teams.map((t) => [t.id, t]))
  const statsMap = new Map(league.players.map((p) => [`${p.team_id}:${p.id}`, p]))
  const discMap = new Map(league.discipline.map((d) => [`${d.team_id}:${d.player_id}`, d]))

  const body: string[][] = []
  for (const teamId of league.team_ids) {
    const team = teamById.get(teamId)
    if (!team) continue
    for (const player of team.players) {
      const key = `${teamId}:${player.id}`
      const st = statsMap.get(key)
      const disc = discMap.get(key)
      const appearances = st?.appearances ?? 0
      const average = st?.average_rating ?? 0
      body.push([
        league.name,
        String(league.edition),
        team.name,
        teamSigla(team),
        team.country,
        player.name,
        String(player.number),
        player.position,
        String(player.age),
        player.nationality,
        String(player.ability),
        player.foot,
        player.captain ? 'Sim' : 'Não',
        formatMarketValue(player),
        playerSituation(disc),
        String(appearances),
        String(st?.minutes ?? 0),
        String(st?.goals ?? 0),
        String(st?.assists ?? 0),
        String(st?.yellow ?? 0),
        String(st?.red ?? 0),
        appearances > 0 ? decimalPt(average) : '',
      ])
    }
  }
  body.sort(
    (a, b) =>
      a[2].localeCompare(b[2], 'pt-BR') || a[5].localeCompare(b[5], 'pt-BR'),
  )
  return [HEADERS.slice(), ...body]
}

export function leaguePlayersExportFilename(league: Pick<League, 'name' | 'edition'>) {
  const slug =
    league.name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'torneio'
  return `${slug}-ed${league.edition}-jogadores.csv`
}

/** CSV com BOM e separador ; — abre direto no Excel (pt-BR). */
export function downloadLeaguePlayersSpreadsheet(filename: string, rows: string[][]) {
  const sep = ';'
  const esc = (value: string) => {
    const text = String(value ?? '')
    return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const csv = `\uFEFF${rows.map((row) => row.map(esc).join(sep)).join('\r\n')}`
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function leaguePlayerExportSummary(meta: Pick<LeagueMeta, 'team_ids'>, teams: Team[]) {
  const ids = new Set(meta.team_ids)
  const leagueTeams = teams.filter((t) => ids.has(t.id))
  const players = leagueTeams.reduce((n, t) => n + t.players.length, 0)
  return { teams: leagueTeams.length, players }
}