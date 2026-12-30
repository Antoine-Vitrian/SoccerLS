import { expect, test } from './fixtures'
import type { Team } from '../src/types'

test('selects countries, leagues and teams with wrapping arrows on each side', async ({ page }) => {
  const bootstrap = await (await page.request.get('/api/bootstrap')).json()
  const ids: number[] = []
  for (let index = 0; index < 2; index++) {
    const source: Team = bootstrap.teams[index]
    const stamp = `${Date.now()}-${index}`
    const players = source.players.map((player) => ({
      ...player,
      id: `${stamp}-${player.id}`.slice(0, 64),
    }))
    const response = await page.request.post('/api/teams', {
      data: {
        ...source,
        name: `Amistoso Portugal ${stamp}`,
        country: 'Portugal',
        players,
        lineup: source.lineup.map((id) =>
          id ? players[source.players.findIndex((player) => player.id === id)].id : null,
        ),
      },
    })
    expect(response.status()).toBe(201)
    ids.push((await response.json()).id)
  }
  const league = await page.request.post('/api/leagues', {
    data: {
      name: `Série Portugal ${Date.now()}`,
      country: 'Portugal',
      team_ids: ids,
      double_round: false,
    },
  })
  expect(league.status()).toBe(201)
  const competition = await league.json()
  await page.goto('/#dashboard')
  await page.getByRole('link', { name: 'Amistosos', exact: true }).click()
  const home = page.getByRole('region', { name: 'Time 1', exact: true })
  const away = page.getByRole('region', { name: 'Time 2', exact: true })
  const awayTeam = await away.getByLabel('Equipe', { exact: true }).inputValue()
  await home.getByLabel('País', { exact: true }).selectOption('Brasil')
  await home.getByRole('button', { name: 'País próximo', exact: true }).click()
  await expect(home.getByLabel('País', { exact: true })).toHaveValue('Portugal')
  await home.getByRole('button', { name: 'Campeonato / série próximo', exact: true }).click()
  await expect(home.getByLabel('Campeonato / série', { exact: true })).toHaveValue(
    String(competition.competition_id),
  )
  const firstTeam = await home.getByLabel('Equipe', { exact: true }).inputValue()
  await home.getByRole('button', { name: 'Equipe anterior', exact: true }).click()
  await expect(home.getByLabel('Equipe', { exact: true })).not.toHaveValue(firstTeam)
  await home.getByLabel('Equipe', { exact: true }).press('ArrowRight')
  await expect(home.getByLabel('Equipe', { exact: true })).toHaveValue(firstTeam)
  await expect(away.getByLabel('Equipe', { exact: true })).toHaveValue(awayTeam)
  await page.getByRole('button', { name: 'Inverter mandante e visitante' }).click()
  await expect(home.getByLabel('Equipe', { exact: true })).toHaveValue(awayTeam)
  await expect(away.getByLabel('Equipe', { exact: true })).toHaveValue(firstTeam)
  await expect(page.locator('.league-toolbar')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('friendlies-desktop.png'), fullPage: true })
  await home.getByLabel('País', { exact: true }).selectOption('Portugal')
  await home.getByLabel('Equipe', { exact: true }).selectOption(firstTeam)
  await expect(page.getByText('Escolha duas equipes diferentes para jogar.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ajustar escalações', exact: true })).toBeDisabled()
})

test('requires both lineups, applies match-only changes and opens a standalone match', async ({
  page,
}) => {
  const before = await (await page.request.get('/api/bootstrap')).json()
  const teams: Team[] = before.teams.slice(0, 2)
  await page.goto('/#friendlies')
  for (let index = 0; index < 2; index++) {
    const selector = page.getByRole('region', { name: `Time ${index + 1}`, exact: true })
    await selector.getByLabel('País', { exact: true }).selectOption(teams[index].country)
    await selector.getByLabel('Equipe', { exact: true }).selectOption(String(teams[index].id))
  }
  await page.getByRole('button', { name: 'Ajustar escalações', exact: true }).click()
  const start = page.getByRole('button', { name: 'Iniciar amistoso', exact: true })
  await expect(start).toBeDisabled()
  await page.getByLabel('Formação', { exact: true }).selectOption('4-4-2')
  await page.locator('[data-lineup-slot="1"]').click()
  const reserve = page.locator('.friendly-squad-list button').filter({ hasText: 'Reserva' }).first()
  const reserveName = await reserve.locator('strong').textContent()
  await reserve.click()
  await expect(page.locator('[data-lineup-slot="1"]')).toHaveAccessibleName(
    new RegExp(reserveName!),
  )
  await page.screenshot({ path: test.info().outputPath('friendlies-lineup.png'), fullPage: true })
  await page.getByRole('button', { name: 'Confirmar escalação', exact: true }).click()
  await expect(page.getByRole('tab', { selected: true })).toContainText(teams[1].name)
  await expect(start).toBeDisabled()
  await page.getByRole('button', { name: 'Confirmar escalação', exact: true }).click()
  await expect(start).toBeEnabled()
  await page.getByRole('tab', { name: new RegExp(teams[0].name) }).click()
  await page.getByLabel('Postura', { exact: true }).selectOption('Defensiva')
  await expect(start).toBeDisabled()
  await page.getByRole('button', { name: 'Confirmar escalação', exact: true }).click()
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/friendlies') && response.request().method() === 'POST',
  )
  await start.click()
  const response = await created
  expect(response.status()).toBe(201)
  const match = await response.json()
  await expect(page).toHaveURL(new RegExp(`#match/${match.id}$`))
  await expect(page.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Voltar aos amistosos', exact: true }),
  ).toBeVisible()
  expect(match.home.formation).toBe('4-4-2')
  expect(match.home.mentality).toBe('Defensiva')
  expect(
    match.home.players.find((player: { id: string }) => player.id === match.home.lineup[1]).name,
  ).toBe(reserveName)
  const after = await (await page.request.get('/api/bootstrap')).json()
  expect(after.teams).toEqual(before.teams)
  expect(after.leagues).toEqual(before.leagues)
  expect(
    (
      await page.request.post(`/api/matches/${match.id}/control`, { data: { action: 'finish' } })
    ).ok(),
  ).toBeTruthy()
  await page.getByRole('button', { name: 'Voltar aos amistosos', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Últimos amistosos' })).toBeVisible()
  await expect(page.locator('.friendly-history .fixture').first()).toContainText('Encerrado')
})

test('supports mobile selection and lineup editing without horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#friendlies')
  await expect(page.getByRole('region', { name: 'Time 2', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('friendlies-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Ajustar escalações', exact: true }).click()
  await expect(page.locator('.friendly-lineup-grid .pitch')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({
    path: test.info().outputPath('friendlies-lineup-mobile.png'),
    fullPage: true,
  })
})

test('shows an empty state when fewer than two teams exist and asks guests to sign in', async ({
  page,
}) => {
  const bootstrap = await (await page.request.get('/api/bootstrap')).json()
  await page.route('**/api/bootstrap', (route) =>
    route.fulfill({ json: { ...bootstrap, teams: bootstrap.teams.slice(0, 1), leagues: [] } }),
  )
  await page.goto('/#friendlies')
  await expect(page.getByRole('heading', { name: 'Dois times, um amistoso.' })).toBeVisible()
  await page.unroute('**/api/bootstrap')
  await page.request.post('/api/auth/logout')
  await page.reload()
  await page.getByRole('button', { name: 'Ajustar escalações', exact: true }).click()
  await expect(page).toHaveURL(/#login$/)
})
