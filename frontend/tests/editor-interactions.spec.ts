import { expect, test } from './fixtures'
import type { Page, Locator } from '@playwright/test'
import type { Team } from '../src/types'

async function freshTeam(page: Page) {
  const data = await (await page.request.get('/api/bootstrap')).json()
  const source: Team = data.teams[0]
  const prefix = `interaction-${Date.now()}-`
  const response = await page.request.post('/api/teams', {
    data: {
      ...source,
      name: `Interações ${Date.now()}`,
      short_name: 'INT',
      players: source.players.map((p) => ({ ...p, id: prefix + p.id })),
      lineup: source.lineup.map((id) => (id ? prefix + id : null)),
    },
  })
  expect(response.status()).toBe(201)
  const team: Team = await response.json()
  await page.goto(`/#teams/${team.id}`)
  return team
}

async function dragTo(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded()
  const start = (await source.boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2 + 10, start.y + start.height / 2 + 10, {
    steps: 3,
  })
  await target.scrollIntoViewIfNeeded()
  const end = (await target.boundingBox())!
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 15 })
  await page.mouse.up()
}

test('formulário mantém foco e rolagem durante atualizações e permite apagar números', async ({
  page,
}) => {
  await freshTeam(page)
  await page.setViewportSize({ width: 390, height: 700 })
  await page.getByRole('tab', { name: 'Elenco', exact: true }).click()
  await page.getByRole('button', { name: 'Novo jogador', exact: true }).click()
  const modal = page.getByRole('dialog')
  await expect(page.getByRole('button', { name: 'Confirmar jogador', exact: true })).toBeDisabled()
  await page.getByLabel('Nome do jogador', { exact: true }).fill('Jogador de teste')
  await expect(page.getByRole('button', { name: 'Confirmar jogador', exact: true })).toBeDisabled()
  for (const [label, value] of [
    ['Número da camisa', '98'],
    ['Idade', '22'],
    ['Habilidade (1–99)', '88'],
  ]) {
    const field = page.getByLabel(label, { exact: true })
    await field.fill('')
    await expect(field).toHaveValue('')
    await field.pressSequentially(value)
    await expect(field).toHaveValue(value)
  }
  const country = page.getByRole('combobox', { name: 'Nacionalidade', exact: true })
  await country.fill('Portugal')
  await expect(page.getByRole('listbox', { name: 'Nacionalidade' })).toBeVisible()
  await country.press('Escape')
  await expect(modal).toBeVisible()
  await expect(page.getByRole('listbox', { name: 'Nacionalidade' })).toHaveCount(0)
  await country.focus()
  const scrollBefore = await modal.evaluate((node) => node.scrollTop)
  await modal.evaluate((node) => {
    node.setAttribute('data-open-changes', '0')
    new MutationObserver((records) =>
      node.setAttribute(
        'data-open-changes',
        String(
          Number(node.getAttribute('data-open-changes')) +
            records.filter((r) => r.attributeName === 'open').length,
        ),
      ),
    ).observe(node, { attributes: true, attributeFilter: ['open'] })
  })
  await page.waitForResponse((response) => /\/api\/leagues\/\d+$/.test(response.url()), {
    timeout: 15000,
  })
  // The automatic league refresh re-renders the surrounding app.
  await expect(country).toBeFocused()
  await expect(modal).toHaveAttribute('data-open-changes', '0')
  expect(Math.abs((await modal.evaluate((node) => node.scrollTop)) - scrollBefore)).toBeLessThan(3)
  await page.getByRole('button', { name: 'Confirmar jogador', exact: true }).click()
  await expect(modal).toHaveCount(0)
  await page.getByRole('button', { name: 'Editar Jogador de teste', exact: true }).click()
  await expect(page.getByLabel('Número da camisa', { exact: true })).toHaveValue('98')
  const numberField = page.getByLabel('Número da camisa', { exact: true })
  await numberField.fill('1')
  await expect(numberField).toHaveValue('1')
  await expect(modal.getByRole('alert')).toContainText('número de camisa já está em uso')
  await expect(page.getByRole('button', { name: 'Confirmar jogador', exact: true })).toBeDisabled()
  await expect(modal).toBeVisible()
  await numberField.fill('98')
  await expect(page.getByRole('button', { name: 'Confirmar jogador', exact: true })).toBeEnabled()
})

test('geral mostra perda fora da posição, acompanha a formação e volta ao natural', async ({
  page,
}) => {
  test.setTimeout(45000)
  const team = await freshTeam(page)
  const winger = team.players.find((p) => p.id === team.lineup[8])!
  const overall = Math.round(winger.ability * 0.84)
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  const slots = page.locator('.pitch-player')
  await expect(slots.nth(8).locator('.position-rating')).toHaveAttribute('data-loss', '0')
  await dragTo(page, slots.nth(8), slots.nth(1))
  const rating = slots.nth(1).locator('.position-rating')
  await expect(rating).toHaveAttribute('data-overall', String(overall))
  await expect(rating).toHaveAttribute('data-loss', String(winger.ability - overall))
  await expect(rating.locator('.position-loss svg')).toBeVisible()
  await expect(slots.nth(1)).toContainText('PE → LE')
  await slots.nth(1).click()
  const bench = page.getByRole('table', { name: 'Jogadores para escalar' })
  const reserve = team.players.find((p) => p.position === 'ATA' && !team.lineup.includes(p.id))!
  await expect(
    bench.getByRole('row').filter({ hasText: reserve.name }).locator('.position-rating'),
  ).toHaveAttribute('data-overall', String(Math.round(reserve.ability * 0.84)))
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  await page.reload()
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  await expect(rating).toHaveAttribute('data-overall', String(overall))
  const bootstrap = await (await page.request.get('/api/bootstrap')).json()
  const saved: Team = bootstrap.teams.find((t: Team) => t.id === team.id)
  expect(saved.players.find((p) => p.id === winger.id)!.ability).toBe(winger.ability)
  await dragTo(page, slots.nth(1), slots.nth(8))
  await expect(slots.nth(8).locator('.position-rating')).toHaveAttribute('data-loss', '0')
  await page.getByRole('tab', { name: 'Táticas', exact: true }).click()
  await page.getByRole('combobox', { name: 'Formação', exact: true }).selectOption('4-4-2')
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  await expect(slots.nth(8)).toContainText('PE → PD')
  await expect(slots.nth(8).locator('.position-rating')).toHaveAttribute(
    'data-overall',
    String(Math.round(winger.ability * 0.97)),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await slots.nth(8).scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page
    .locator('.pitch')
    .screenshot({ path: test.info().outputPath('position-loss-mobile.png') })
})

test('arrasta titulares, reservas e jogadores da tabela e preserva a escalação salva', async ({
  page,
}) => {
  const team = await freshTeam(page)
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  const slots = page.locator('.pitch-player')
  const first = await slots.nth(1).getAttribute('aria-label')
  const second = await slots.nth(2).getAttribute('aria-label')
  await dragTo(page, slots.nth(1), slots.nth(2))
  await expect(slots.nth(2)).toHaveAttribute('aria-label', new RegExp(first!.split(': ')[1]))
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(second!.split(': ')[1]))
  const reserve = team.players.find((p) => !team.lineup.includes(p.id) && p.position !== 'GOL')!
  await dragTo(
    page,
    page
      .getByRole('table', { name: 'Jogadores para escalar', exact: true })
      .locator('tbody tr')
      .filter({ hasText: reserve.name })
      .locator('td')
      .nth(4),
    slots.nth(1),
  )
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(reserve.name))
  const keeper = await slots.nth(0).getAttribute('aria-label')
  await dragTo(page, slots.nth(1), slots.nth(0))
  await expect(slots.nth(0)).toHaveAttribute('aria-label', keeper!)
  await expect(page.getByRole('alert').filter({ hasText: 'Goleiros só podem' })).toBeVisible()
  await dragTo(page, slots.nth(1), page.locator('[data-lineup-bench] h2'))
  await expect(slots.nth(1)).toHaveAttribute('aria-label', /Selecionar jogador/)
  const handle = page
    .getByRole('table', { name: 'Jogadores para escalar', exact: true })
    .locator('tbody tr')
    .filter({ hasText: reserve.name })
    .locator('td')
    .nth(7)
  await dragTo(page, handle, slots.nth(1))
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(reserve.name))
  // Escape cancels an in-progress drag without changing the lineup.
  const start = (await slots.nth(1).boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + 30, start.y + 30, { steps: 3 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.lineup-drag-preview')).toHaveCount(0)
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(reserve.name))
  await expect(page.locator('.team-save-state')).toHaveText('Salvo')
  await page.reload()
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(reserve.name))
  const saved: Team = (await (await page.request.get('/api/bootstrap')).json()).teams.find(
    (t: Team) => t.id === team.id,
  )
  expect(new Set(saved.lineup).size).toBe(11)
})

test('troca posições por toque no celular', async ({ page, context }) => {
  await freshTeam(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  const slots = page.locator('.pitch-player')
  await slots.nth(1).scrollIntoViewIfNeeded()
  const from = (await slots.nth(1).boundingBox())!
  const to = (await slots.nth(2).boundingBox())!
  const name = (await slots.nth(1).getAttribute('aria-label'))!.split(': ')[1]
  const session = await context.newCDPSession(page)
  const x = from.x + from.width / 2,
    y = from.y + from.height / 2
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: x + 10, y: y + 10 }],
  })
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: to.x + to.width / 2, y: to.y + to.height / 2 }],
  })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(slots.nth(2)).toHaveAttribute('aria-label', new RegExp(name))
})

test('mostra o uniforme titular e permite escalar por qualquer coluna ou pelo teclado', async ({
  page,
}) => {
  const team = await freshTeam(page)
  const home_kit = { design: 'sash', primary: '#ef2345', secondary: '#27acef', accent: '#ffaa00' }
  const result = await page.request.put(`/api/teams/${team.id}`, {
    data: { ...team, home_kit, away_kit: { ...home_kit, primary: '#ffffff' } },
  })
  expect(result.status()).toBe(200)
  await page.reload()
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  const slots = page.locator('.pitch-player')
  await expect(slots.nth(0).locator('.shirt > svg')).toHaveCount(0)
  await expect(page.locator('.shirt-uniform')).toHaveCount(10)
  for (const shirt of await page.locator('.shirt-uniform').all()) {
    await expect(shirt.locator('svg > g > path').first()).toHaveAttribute('fill', home_kit.primary)
    await expect(shirt.locator('svg > g > g')).toHaveAttribute('fill', home_kit.secondary)
    await expect(shirt.locator('svg > g > g > path')).toHaveAttribute(
      'd',
      'M10 112 103 0H125L27 144Z',
    )
  }
  await expect(page.getByRole('button', { name: 'Escalar', exact: true })).toHaveCount(0)
  const reserve = team.players.find((p) => !team.lineup.includes(p.id) && p.position !== 'GOL')!
  const row = page
    .getByRole('table', { name: 'Jogadores para escalar', exact: true })
    .locator('tbody tr')
    .filter({ hasText: reserve.name })
  await row.locator('td').nth(6).click()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await slots.nth(1).click()
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(reserve.name))
  // Only reserves are listed. Return the athlete to the bench before selecting him again.
  await dragTo(page, slots.nth(1), page.locator('[data-lineup-bench]'))
  for (let column = 0; column < 8; column++) {
    await slots.nth(2).click()
    await row.locator('td').nth(column).click()
    await expect(slots.nth(2)).toHaveAttribute('aria-label', new RegExp(reserve.name))
    await dragTo(page, slots.nth(2), page.locator('[data-lineup-bench]'))
  }
  await row.focus()
  await row.press('Enter')
  await expect(row).toHaveAttribute('aria-selected', 'true')
  await slots.nth(1).click()
  await expect(slots.nth(1)).toHaveAttribute('aria-label', new RegExp(reserve.name))
})
