import { expect, test } from './fixtures'

test('filtra e ordena todas as colunas do elenco e escala jogadores pela tabela', async ({
  page,
}) => {
  await page.goto('/#teams/1')
  await page.getByRole('tab', { name: 'Elenco', exact: true }).click()
  const table = page.getByRole('table', { name: 'Elenco', exact: true })
  for (const label of [
    'Nº',
    'Jogador',
    'Posição',
    'Idade',
    'GER',
    'Valor',
    'Nacionalidade',
    'Pé',
    'Função',
  ]) {
    const header = table
      .getByRole('columnheader')
      .filter({ has: page.getByRole('button', { name: label, exact: true }) })
    await header.getByRole('button').click()
    const first = await header.getAttribute('aria-sort')
    await header.getByRole('button').click()
    await expect(header).toHaveAttribute(
      'aria-sort',
      first === 'ascending' ? 'descending' : 'ascending',
    )
  }
  await page.getByLabel('Buscar jogador', { exact: true }).fill('GOL')
  const rows = table.locator('tbody tr')
  expect(await rows.count()).toBeGreaterThan(0)
  for (const row of await rows.all()) await expect(row.locator('td').nth(2)).toHaveText('GOL')
  await page.getByRole('button', { name: 'Limpar busca', exact: true }).click()
  await table.getByRole('button', { name: 'Idade', exact: true }).click()
  const ages = await table.locator('tbody tr td:nth-child(6)').allTextContents()
  expect(ages.map(Number)).toEqual(ages.map(Number).sort((a, b) => a - b))
  await page.getByRole('button', { name: 'Novo jogador', exact: true }).click()
  await expect(page.getByLabel('Resistência física (1–99)', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Fechar', exact: true }).click()
  await page.getByRole('tab', { name: 'Escalação', exact: true }).click()
  await page.locator('.pitch-player').nth(1).click()
  const picker = page.getByRole('table', { name: 'Jogadores para escalar', exact: true })
  await expect(picker.getByRole('columnheader', { name: 'Posição' })).toBeVisible()
  await expect(picker.getByRole('columnheader', { name: 'GER' })).toBeVisible()
  expect(
    await page
      .locator('.lineup-player-list .table-scroll')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBeTruthy()
  await picker.getByRole('button', { name: 'GER', exact: true }).click()
  await page.getByLabel('Buscar jogador para escalar', { exact: true }).fill('Reserva')
  const choice = picker.locator('tbody tr').first()
  const name = await choice.locator('td').nth(1).innerText()
  await choice.locator('td').nth(4).click()
  await expect(page.locator('.pitch-player').nth(1)).toHaveAttribute('aria-label', new RegExp(name))
  await page.setViewportSize({ width: 390, height: 844 })
  await picker.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})
