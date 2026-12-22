import { expect, test } from './fixtures'
import type { League, Team } from '../src/types'

test('standard theme, logo, countries, groups, knockout, ratings, availability, editions and champions', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const initial = await (await page.request.get('/api/bootstrap')).json()
  const teams: Team[] = initial.teams.filter((t: Team) => !t.ready_error).slice(0, 4)
  await page.request.put(`/api/teams/${teams[3].id}`, {
    data: { ...teams[3], country: 'Argentina' },
  })
  await page.goto('/#dashboard')
  await page.getByRole('button', { name: 'Criar liga', exact: true }).click()
  await page.getByLabel('Nome da liga').fill('Copa Atlântica')
  await page.getByLabel('Abrangência', { exact: true }).selectOption('Continental')
  await page.getByLabel('Continente', { exact: true }).selectOption('Europa')
  await expect(page.getByLabel('Cor principal', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Cor secundária', { exact: true })).toHaveCount(0)
  const logo = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 120
    c.height = 120
    const x = c.getContext('2d')!
    x.fillStyle = '#74b9ff'
    x.fillRect(0, 0, 120, 120)
    x.fillStyle = '#39234e'
    x.font = 'bold 42px sans-serif'
    x.fillText('CA', 24, 76)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page
    .getByLabel('Logo da liga', { exact: true })
    .setInputFiles({ name: 'copa.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64') })
  await expect(page.locator('.league-create-preview img')).toBeVisible()
  await page.getByRole('tab', { name: 'Formato e regras', exact: true }).click()
  await page.getByLabel('Formato do campeonato', { exact: true }).selectOption('groups_knockout')
  await page.getByLabel('Jogos da fase classificatória', { exact: true }).selectOption('single')
  await page.getByLabel('Amarelos para suspensão', { exact: true }).fill('2')
  await page.getByLabel('Jogos de suspensão por vermelho', { exact: true }).fill('2')
  await page.getByLabel('Lesão: mínimo de rodadas', { exact: true }).fill('2')
  await page.getByLabel('Lesão: máximo de rodadas', { exact: true }).fill('4')
  await page.getByRole('tab', { name: 'Participantes', exact: true }).click()
  await page.getByLabel('Número de times').fill('4')
  await page.getByLabel('Filtrar participantes por país').selectOption('Argentina')
  await page.locator('.league-team-option').filter({ hasText: teams[3].name }).click()
  await page.getByLabel('Filtrar participantes por país').selectOption('')
  await page.getByLabel('Pesquisar participantes', { exact: true }).fill('Ferroviaria')
  await expect(page.locator('.league-team-option')).toHaveCount(1)
  await page.getByLabel('Filtrar participantes por país').selectOption('Argentina')
  await expect(page.locator('.league-team-option')).toHaveCount(1)
  await page.getByLabel('Pesquisar participantes', { exact: true }).fill('')
  await page.getByLabel('Filtrar participantes por país').selectOption('Brasil')
  await expect(page.locator('.league-team-option:not(.disabled)')).toHaveCount(3)
  await expect(page.locator('.selection-count strong')).toHaveText('4/4')
  await page.getByRole('button', { name: 'Criar campeonato', exact: true }).click()
  await expect(page.locator('.competition-banner h2')).toHaveText('Copa Atlântica')
  const id = +(await page.getByLabel('Filtrar por edição').inputValue())
  let league: League = await (await page.request.get(`/api/leagues/${id}`)).json()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent')))
    .toBe('#638cff')
  await expect(page.locator('.league-mini-logo')).toBeVisible()
  await expect(page.locator('.group-panel')).toHaveCount(2)
  await expect(page.locator('.competition-rules')).toContainText('2 amarelo(s)')
  await page.screenshot({ path: testInfo.outputPath('groups-desktop.png'), fullPage: true })
  await page.getByRole('link', { name: 'Times e elencos', exact: true }).click()
  await page.getByLabel('Filtrar times por país').selectOption('Argentina')
  await expect(page.locator('.team-card')).toHaveCount(1)
  await page.getByRole('button', { name: 'Gerenciar', exact: true }).click()
  const availability = await (
    await page.request.get(`/api/teams/${teams[3].id}/availability?league_id=${id}`)
  ).json()
  expect(availability[0].players).toHaveLength(23)
  await page.getByRole('tab', { name: 'Estatísticas', exact: true }).click()
  await expect(
    page.getByRole('table', { name: 'Estatísticas gerais do elenco' }).locator('tbody tr'),
  ).toHaveCount(23)
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  await page.getByLabel('Estratégia de ataque', { exact: true }).selectOption('Contra-ataque')
  await page.getByLabel('Estratégia de defesa', { exact: true }).selectOption('Pressão alta')
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  await page.getByRole('link', { name: 'Visão geral', exact: true }).click()
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await expect(page.locator('.match-radar')).toBeVisible()
  await page.getByRole('tab', { name: 'Notas da partida', exact: true }).click()
  await expect(page.locator('.player-ratings-panel')).toBeVisible()
  await page.getByRole('button', { name: 'Ir ao resultado', exact: true }).click()
  await expect(page.locator('.man-of-match')).toBeVisible()
  await expect(page.locator('.match-rating').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('ratings-desktop.png'), fullPage: true })
  league = await (await page.request.get(`/api/leagues/${id}`)).json()
  while (league.next_match_id) {
    expect(
      (await page.request.post(`/api/matches/${league.next_match_id}/start`)).ok(),
    ).toBeTruthy()
    expect(
      (
        await page.request.post(`/api/matches/${league.next_match_id}/control`, {
          data: { action: 'finish' },
        })
      ).ok(),
    ).toBeTruthy()
    league = await (await page.request.get(`/api/leagues/${id}`)).json()
  }
  expect(league.honors?.champion).toBeTruthy()
  await page.goto('/#hall')
  await page
    .getByLabel('Filtrar campeões por campeonato')
    .selectOption(String(league.competition_id))
  await expect(page.locator('.honor-card')).toHaveCount(1)
  await expect(page.locator('.honor-winner h2')).toHaveText(league.honors!.champion.name)
  await page.screenshot({ path: testInfo.outputPath('hall-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: 'Rever esta edição', exact: true }).click()
  await page.getByRole('button', { name: 'Nova edição', exact: true }).click()
  await expect(page.getByRole('heading', { name: '2ª edição. Uma nova disputa.' })).toBeVisible()
  await page.getByRole('tab', { name: 'Formato e regras', exact: true }).click()
  await page.getByLabel('Formato do campeonato', { exact: true }).selectOption('knockout')
  await page.getByRole('button', { name: 'Criar nova edição', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('2ª edição criada')
  const secondId = +(await page.getByLabel('Filtrar por edição').inputValue())
  expect(secondId).not.toBe(id)
  await expect(page.locator('.bracket-column')).toHaveCount(2)
  await page.getByLabel('Filtrar por edição').selectOption(String(id))
  await expect(page.locator('.banner-champion')).toBeVisible()
  await page.getByLabel('Filtrar por edição').selectOption(String(secondId))
  await expect(page.locator('.banner-next')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Personalizar', exact: true })).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--accent')))
    .toBe('#638cff')
  await page.goto('/#stats')
  await page.getByRole('tab', { name: 'Notas médias', exact: true }).click()
  await expect(page.locator('.statistics-panel .empty')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#dashboard')
  await expect(page.locator('.bracket-panel')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await page.screenshot({ path: testInfo.outputPath('knockout-mobile.png'), fullPage: true })
  await page.goto('/#hall')
  await expect(page.locator('.honor-card').first()).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await page.screenshot({ path: testInfo.outputPath('hall-mobile.png'), fullPage: true })
  console.log('Novas telas:', testInfo.outputDir)
  expect(errors).toEqual([])
})
