import { expect, test } from './fixtures'
import type { League, Team } from '../src/types'

test('nationality selection and national call-ups share athletes with their clubs and preserve roles', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const teams: Team[] = (await (await page.request.get('/api/bootstrap')).json()).teams
  const club = teams.find((t) => t.id === 1)!
  const athlete = club.players[9]
  await page.goto('/#teams/1')
  await page.getByRole('tab', { name: 'Elenco', exact: true }).click()
  await page.getByRole('button', { name: `Editar ${athlete.name}`, exact: true }).click()
  await page.getByLabel('Nacionalidade', { exact: true }).fill('Portugal')
  await page.getByRole('button', { name: 'Confirmar jogador', exact: true }).click()
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  await page.goto('/#teams/new')
  await page.getByLabel('Tipo de equipe', { exact: true }).selectOption('national')
  await page.getByLabel('País da seleção', { exact: true }).fill('Portugal')
  await expect(page.getByLabel('Nome completo', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Seleção de Portugal', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Nome curto', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Cidade', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Sigla padrão:')).toContainText('POR')
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  await page.getByRole('tab', { name: 'Elenco', exact: true }).click()
  await page.getByRole('button', { name: 'Convocar jogadores', exact: true }).click()
  await page.getByLabel('Pesquisar atleta para convocar').fill(athlete.name)
  await expect(page.locator('.callup-option')).toHaveCount(1)
  await expect(page.locator('.callup-option')).toContainText(athlete.name)
  await expect(page.locator('.callup-option')).toContainText(club.name)
  await page.getByLabel(`Convocar ${athlete.name}`, { exact: true }).check()
  await page.screenshot({ path: info.outputPath('callups-desktop.png'), fullPage: true })
  await page.getByRole('button', { name: 'Convocar 1 atleta(s)', exact: true }).click()
  await page.getByRole('button', { name: `Editar ${athlete.name}`, exact: true }).click()
  await expect(page.getByLabel('Nome do jogador', { exact: true })).toBeDisabled()
  await expect(page.getByLabel('Nacionalidade', { exact: true })).toBeDisabled()
  await page.getByLabel('Número da camisa', { exact: true }).fill('99')
  await page.getByRole('button', { name: 'Confirmar jogador', exact: true }).click()
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  await page
    .getByRole('table', { name: 'Jogadores para escalar', exact: true })
    .getByText(athlete.name, { exact: true })
    .click()
  await page.locator('.pitch-player').nth(9).click()
  await page.getByRole('tab', { name: 'Táticas', exact: true }).click()
  await page.getByRole('button', { name: 'Capitão', exact: true }).click()
  await page.getByRole('option', { name: `99 · ${athlete.name}`, exact: true }).click()
  await page.getByRole('button', { name: 'Pênaltis', exact: true }).click()
  await page.getByRole('option', { name: `99 · ${athlete.name}`, exact: true }).click()
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  const saved: Team[] = (await (await page.request.get('/api/bootstrap')).json()).teams
  const national = saved.find((t) => t.name === 'Seleção de Portugal')!
  await expect(page).toHaveURL(new RegExp(`#teams/${national.id}$`))
  expect(national.kind).toBe('national')
  expect(national.players[0]).toMatchObject({
    id: athlete.id,
    source_team_id: 1,
    number: 99,
    captain: true,
    penalty_order: 1,
    nationality: 'Portugal',
  })
  const original = saved.find((t) => t.id === 1)!.players.find((p) => p.id === athlete.id)!
  expect(original.number).toBe(athlete.number)
  expect(original.captain).toBe(athlete.captain)
  await page.reload()
  await page.getByRole('tab', { name: 'Elenco', exact: true }).click()
  await expect(page.locator('.roster-table tbody tr')).toHaveCount(1)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Convocar jogadores', exact: true }).click()
  await page.getByLabel('Pesquisar atleta para convocar').fill(athlete.name)
  await expect(page.getByLabel(`Convocar ${athlete.name}`, { exact: true })).toBeChecked()
  await expect(page.getByLabel(`Convocar ${athlete.name}`, { exact: true })).toBeDisabled()
  expect((await page.locator('.callup-option').boundingBox())!.height).toBeLessThan(110)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await page.screenshot({ path: info.outputPath('callups-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#teams/new')
  await page.getByLabel('Tipo de equipe', { exact: true }).selectOption('national')
  await page.getByLabel('País da seleção', { exact: true }).fill('Portugal')
  await expect(page.getByRole('alert')).toContainText('Cada país tem apenas uma seleção.')
  await expect(page.getByRole('link', { name: 'Abrir seleção existente' })).toBeVisible()
  await page.waitForTimeout(700)
  const afterDuplicate: Team[] = (await (await page.request.get('/api/bootstrap')).json()).teams
  expect(afterDuplicate.filter((t) => t.kind === 'national')).toHaveLength(1)
  await page.goto('/#teams')
  await page.getByLabel('Filtrar equipes por tipo').selectOption('national')
  await expect(page.locator('.team-card')).toHaveCount(1)
  expect(errors).toEqual([])
})

test('deleting a club or a national team always asks for confirmation', async ({ page }) => {
  const club = await (
    await page.request.post('/api/teams', {
      data: { name: 'Clube Temporário', short_name: 'TMP', country: 'Brasil' },
    })
  ).json()
  const national = await (
    await page.request.post('/api/teams', {
      data: { name: 'Seleção de Uruguai', short_name: 'URU', kind: 'national', country: 'Uruguai' },
    })
  ).json()

  await page.goto('/#teams')
  await page.getByRole('button', { name: `Excluir ${club.name}`, exact: true }).click()
  const clubDialog = page.getByRole('dialog', { name: 'Excluir este time?' })
  await expect(clubDialog).toBeVisible()
  await clubDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(clubDialog).toHaveCount(0)
  let teams: Team[] = (await (await page.request.get('/api/bootstrap')).json()).teams
  expect(teams.some((t) => t.id === club.id)).toBeTruthy()

  await page.getByRole('button', { name: `Excluir ${club.name}`, exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Excluir este time?' })
    .getByRole('button', { name: 'Excluir time', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: club.name, exact: true })).toHaveCount(0)
  teams = (await (await page.request.get('/api/bootstrap')).json()).teams
  expect(teams.some((t) => t.id === club.id)).toBeFalsy()

  await page.goto(`/#teams/${national.id}`)
  await page.getByRole('button', { name: 'Excluir seleção', exact: true }).click()
  const nationalDialog = page.getByRole('dialog', { name: 'Excluir esta seleção?' })
  await expect(nationalDialog).toBeVisible()
  await nationalDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(nationalDialog).toHaveCount(0)
  teams = (await (await page.request.get('/api/bootstrap')).json()).teams
  expect(teams.some((t) => t.id === national.id)).toBeTruthy()

  await page.getByRole('button', { name: 'Excluir seleção', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Excluir esta seleção?' })
    .getByRole('button', { name: 'Excluir seleção', exact: true })
    .click()
  await expect(page).toHaveURL(/#teams$/)
  teams = (await (await page.request.get('/api/bootstrap')).json()).teams
  expect(teams.some((t) => t.id === national.id)).toBeFalsy()
})

test('continental preset creates home-and-away ties, shows aggregates and reaches a neutral final', async ({
  page,
}, info) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/#dashboard')
  await page.getByRole('button', { name: 'Criar liga', exact: true }).click()
  await page.getByLabel('Nome da liga').fill('Copa das Duas Partidas')
  await page.getByRole('tab', { name: 'Formato e regras', exact: true }).click()
  await page.getByRole('button', { name: /Copa continental/ }).click()
  await expect(page.getByLabel('Formato do campeonato')).toHaveValue('knockout')
  await expect(page.getByLabel('Jogos por confronto eliminatório')).toHaveValue('2')
  await expect(page.getByLabel('Formato da final')).toHaveValue('1')
  await page.getByLabel('Disputar terceiro lugar').check()
  await page.screenshot({ path: info.outputPath('tournament-presets.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Participantes', exact: true }).click()
  await page.getByLabel('Filtrar participantes por tipo').selectOption('club')
  await page.getByRole('button', { name: 'Criar campeonato', exact: true }).click()
  await expect(page.locator('.competition-banner h2')).toHaveText('Copa das Duas Partidas')
  const id = +(await page.getByLabel('Filtrar por edição').inputValue())
  let league: League = await (await page.request.get(`/api/leagues/${id}`)).json()
  expect(league.total_matches).toBe(6)
  const first = league.matches[0]
  expect((await page.request.post(`/api/matches/${first.id}/start`)).ok()).toBeTruthy()
  const firstResult = await (
    await page.request.post(`/api/matches/${first.id}/control`, { data: { action: 'finish' } })
  ).json()
  expect(firstResult.winner_id).toBeNull()
  const secondFirstLeg = league.matches.find((m) => m.leg === 1 && m.id !== first.id)!
  await page.request.post(`/api/matches/${secondFirstLeg.id}/start`)
  await page.request.post(`/api/matches/${secondFirstLeg.id}/control`, {
    data: { action: 'finish' },
  })
  const returning = league.matches.find((m) => m.first_leg_id === first.id)!
  await page.goto(`/#match/${returning.id}`)
  await expect(page.locator('.aggregate-banner')).toBeVisible()
  await expect(page.locator('.match-heading p')).toContainText('Volta')
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await page.getByRole('button', { name: 'Ir ao resultado', exact: true }).click()
  await expect(page.locator('.result-message')).toContainText('avança de fase')
  await page.screenshot({ path: info.outputPath('aggregate-match.png'), fullPage: true })
  league = await (await page.request.get(`/api/leagues/${id}`)).json()
  while (league.next_match_id) {
    await page.request.post(`/api/matches/${league.next_match_id}/start`)
    await page.request.post(`/api/matches/${league.next_match_id}/control`, {
      data: { action: 'finish' },
    })
    league = await (await page.request.get(`/api/leagues/${id}`)).json()
  }
  expect(league.finished_matches).toBe(6)
  expect(league.honors?.third_place).toBeTruthy()
  const final = league.matches.find((m) => m.stage === 'knockout' && m.tie_size === 2)!
  expect(final.neutral).toBe(1)
  await page.goto('/#dashboard')
  await page.reload()
  await expect(page.locator('.bracket-column')).toHaveCount(3)
  await expect(page.locator('.tie-aggregate')).toHaveCount(2)
  await page.screenshot({ path: info.outputPath('home-away-bracket.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  expect(errors).toEqual([])
})
