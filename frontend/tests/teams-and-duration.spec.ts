import { expect, test } from './fixtures'
import type { League } from '../src/types'

test('alternates team cards and sortable table, preserving filters and preference', async ({
  page,
}) => {
  await page.goto('/#teams')
  const cards = page.locator('.team-card')
  await expect(cards.first()).toBeVisible()
  const count = await cards.count()
  expect(count).toBeGreaterThan(1)
  const name = (await cards.first().locator('h2').textContent())!
  await page.getByRole('button', { name: 'Lista / tabela', exact: true }).click()
  const rows = page.locator('.teams-table tbody tr')
  await expect(rows).toHaveCount(count)
  await page.screenshot({ path: test.info().outputPath('teams-table-desktop.png'), fullPage: true })
  await page.getByRole('columnheader', { name: 'GER', exact: true }).getByRole('button').click()
  await expect(page.getByRole('columnheader', { name: 'GER', exact: true })).toHaveAttribute(
    'aria-sort',
    'descending',
  )
  const ratings = await rows.locator('.team-row-rating').allTextContents()
  expect(ratings.map(Number)).toEqual(ratings.map(Number).sort((a, b) => b - a))
  await page.getByLabel('Buscar time', { exact: true }).fill(name)
  await expect(rows).toHaveCount(1)
  await page.getByRole('button', { name: 'Cards', exact: true }).click()
  await expect(cards).toHaveCount(1)
  await page.getByRole('button', { name: 'Lista / tabela', exact: true }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Lista / tabela', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('teams-table-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: `Editar ${name}`, exact: true }).click()
  await expect(page.getByLabel('Nome completo', { exact: true })).toHaveValue(name)
})

test('uses one standard pace without duration or speed selectors', async ({ page }) => {
  const bootstrap = await (await page.request.get('/api/bootstrap')).json()
  const response = await page.request.post('/api/leagues', {
    data: {
      name: `Ritmo ${Date.now()}`,
      team_ids: bootstrap.teams.slice(0, 2).map((team: { id: number }) => team.id),
      double_round: false,
    },
  })
  expect(response.ok()).toBeTruthy()
  const league: League = await response.json()
  await page.addInitScript((id) => localStorage.setItem('soccerls-league', String(id)), league.id)
  await page.goto(`/#match/${league.next_match_id}`)
  await expect(page.getByLabel('Duração da partida', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Pausar', exact: true }).click()
  await page.reload()
  await expect(page.getByLabel('Duração da partida', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Velocidade da simulação', { exact: true })).toHaveCount(0)
  const view = await (await page.request.get(`/api/matches/${league.next_match_id}`)).json()
  expect(view.speed).toBe(1)
  expect(view.paused).toBe(1)
  expect(view.step_seconds).toBeGreaterThanOrEqual(0.7)
})
