import { test, expect } from '@playwright/test'
import { winner, type DuelKick } from '../src/penaltyDuelRules'

test('ends an unreachable series early and gives both sides a turn in sudden death', () => {
  const scored: DuelKick = { side: 'user', player: 'A', shot: 0, dive: 1 }
  const saved: DuelKick = { side: 'cpu', player: 'B', shot: 1, dive: 1 }
  const series = [scored, saved, scored, saved, scored]
  expect(winner(series)).toBeNull()
  expect(winner([...series, saved])).toBe('user')
  const tied = Array.from({ length: 10 }, (_, i): DuelKick => ({
    ...scored,
    side: i % 2 ? 'cpu' : 'user',
  }))
  expect(winner(tied)).toBeNull()
  expect(winner([...tied, scored])).toBeNull()
  expect(winner([...tied, { ...scored, dive: 0 }, { ...saved, shot: 2 }])).toBe('cpu')
})

test('plays a duel with the selected roster, alternate kicks and a rematch on mobile', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0.5
  })
  await page.goto('/')
  await page.getByRole('link', { name: 'Duelo de pênaltis' }).click()
  const computer = page.getByLabel('Computador', { exact: true })
  const rivalId = await computer.inputValue()
  await page.getByLabel('Seu time', { exact: true }).selectOption(rivalId)
  await expect(computer).not.toHaveValue(rivalId)
  await page.getByRole('button', { name: 'Escolher batedores' }).click()
  const first = page.getByLabel('Batedor 1', { exact: true })
  const second = page.getByLabel('Batedor 2', { exact: true })
  const original = await first.inputValue()
  const newFirst = await second.locator('option:checked').textContent()
  await first.selectOption(await second.inputValue())
  await expect(second).toHaveValue(original)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Iniciar disputa' }).click()
  await expect(page.locator('.duel-pair')).toContainText(newFirst!)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  for (let round = 1; round <= 6; round++) {
    if (round === 6) await expect(page.locator('.duel-round')).toContainText('Alternadas')
    await page.getByRole('button', { name: 'Chutar · Direita' }).click()
    await expect(page.locator('.duel-scoreline')).toHaveText(round + '×' + (round - 1))
    await page.getByRole('button', { name: 'Ir para a defesa' }).click()
    await page
      .getByRole('button', { name: round === 6 ? 'Defender · Centro' : 'Defender · Esquerda' })
      .click()
    if (round < 6) await page.getByRole('button', { name: 'Ir para a cobrança' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Você venceu!' })).toBeVisible()
  await expect(page.locator('.duel-scoreline')).toHaveText('6×5')
  await page.getByRole('button', { name: 'Revanche' }).click()
  await expect(page.locator('.duel-scoreline')).toHaveText('0×0')
  await expect(page.locator('.duel-pair')).toContainText(newFirst!)
})
