import { expect, test } from './fixtures'

test('dedicated table fits native desktop sizes and management confirms every change and deletion', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const name = `Liga de gestão ${Date.now()}`
  const created = await page.request.post('/api/leagues', {
    data: { name, team_ids: [1, 2, 3, 4] },
  })
  expect(created.status()).toBe(201)
  const league = await created.json()
  await page.addInitScript((id) => localStorage.setItem('soccerls-league', String(id)), league.id)
  await page.goto('/#table')
  await expect(page.locator('.full-standings tbody tr')).toHaveCount(4)
  await expect(page.locator('.hero')).toHaveCount(0)
  await expect(page.locator('.next-match')).toHaveCount(0)
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBeTruthy()
    const box = await page.locator('.full-standings').boundingBox()
    expect(box!.y + box!.height).toBeLessThan(height)
    expect(
      await page
        .locator('.full-standings .table-scroll')
        .evaluate((e) => e.scrollWidth <= e.clientWidth),
    ).toBeTruthy()
  }
  await page.screenshot({ path: info.outputPath('table-1280-native.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await expect(page.locator('.full-standings thead th')).toHaveCount(11)
  await page.screenshot({ path: info.outputPath('table-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/#manage')
  await page.getByLabel('Buscar campeonato para gerenciar').fill(name)
  await page.getByRole('button', { name: `Editar 1ª edição de ${name}`, exact: true }).click()
  await page.getByLabel('Nome da liga', { exact: true }).fill(`${name} editada`)
  await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Confirmar alterações?', exact: true }),
  ).toBeVisible()
  expect((await (await page.request.get(`/api/leagues/${league.id}`)).json()).name).toBe(name)
  await page.locator('dialog').last().getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByLabel('Nome da liga', { exact: true })).toHaveValue(`${name} editada`)
  await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar alterações', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Alterações do campeonato salvas')
  await expect(page.locator('.management-edition-copy strong')).toHaveText(`${name} editada`)
  const second = await (
    await page.request.post('/api/leagues', {
      data: {
        name: `${name} editada`,
        competition_id: league.competition_id,
        team_ids: [1, 2, 3, 4],
      },
    })
  ).json()
  await page.reload()
  await page.getByLabel('Buscar campeonato para gerenciar').fill(name)
  await expect(page.locator('.management-edition')).toHaveCount(2)
  await page
    .getByRole('button', { name: `Excluir 1ª edição de ${name} editada`, exact: true })
    .click()
  await expect(page.getByRole('heading', { name: 'Excluir a 1ª edição?' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  expect((await page.request.get(`/api/leagues/${league.id}`)).status()).toBe(200)
  await page
    .getByRole('button', { name: `Excluir 1ª edição de ${name} editada`, exact: true })
    .click()
  await page.getByRole('button', { name: 'Excluir edição', exact: true }).click()
  await expect(page.locator('.management-edition')).toHaveCount(1)
  expect((await page.request.get(`/api/leagues/${second.id}`)).status()).toBe(200)
  await page.getByRole('button', { name: 'Excluir campeonato', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Excluir o campeonato inteiro?' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('delete-confirmation.png'), fullPage: true })
  await page
    .locator('dialog')
    .last()
    .getByRole('button', { name: 'Excluir campeonato', exact: true })
    .click()
  await expect(page.locator('.management-family')).toHaveCount(0)
  expect((await page.request.get(`/api/leagues/${second.id}`)).status()).toBe(404)
  const teams = (await (await page.request.get('/api/bootstrap')).json()).teams
  expect(teams.length).toBeGreaterThanOrEqual(4)
  expect(errors).toEqual([])
})
