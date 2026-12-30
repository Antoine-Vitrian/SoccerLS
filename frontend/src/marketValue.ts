import type { Player } from './types'

const POSITION_FACTOR: Record<string, number> = {
  GOL: 0.72,
  ZAG: 0.88,
  LE: 0.92,
  LD: 0.92,
  VOL: 0.96,
  MC: 1,
  MEI: 1.08,
  PE: 1.14,
  PD: 1.14,
  ATA: 1.22,
}

function ageFactor(age: number) {
  if (age <= 18) return 0.42 + (age - 15) * 0.09
  if (age <= 21) return 0.69 + (age - 18) * 0.085
  if (age <= 24) return 0.94 + (age - 21) * 0.02
  if (age <= 28) return 1
  if (age <= 31) return 1 - (age - 28) * 0.11
  if (age <= 34) return 0.67 - (age - 31) * 0.14
  return Math.max(0.1, 0.25 - (age - 34) * 0.04)
}

/** Valor estimado em milhões de euros (mercado europeu), inspirado em idade, posição e nota geral. */
export function marketValueMillions(player: Pick<Player, 'ability' | 'age' | 'position'>) {
  const skill = player.ability / 100
  const talent = skill ** 3.35 * 168
  const position = POSITION_FACTOR[player.position] ?? 1
  const raw = talent * position * ageFactor(player.age)
  const clamped = Math.min(220, Math.max(0.1, raw))
  return Math.round(clamped * 10) / 10
}

export function formatMarketValue(player: Pick<Player, 'ability' | 'age' | 'position'>) {
  const value = marketValueMillions(player)
  return (
    value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'
  )
}