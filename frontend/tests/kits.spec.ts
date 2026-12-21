import { expect, test } from './fixtures'

test('personaliza e salva dois uniformes independentes no computador e celular', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Times e elencos' }).click()
  await page.getByRole('button', { name: 'Novo time', exact: true }).click()
  await page.getByLabel('Nome do time', { exact: true }).fill('Clube dos Uniformes')
  await page.getByLabel('Sigla', { exact: true }).fill('UNI')
  const models = page.getByRole('group', { name: 'Modelos do uniforme 1', exact: true })
  await expect(models.getByRole('button')).toHaveCount(10)
  for (const button of await models.getByRole('button').all()) {
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  await models.getByRole('button', { name: 'Faixa diagonal', exact: true }).click()
  await page.getByLabel('Cor principal do uniforme 1', { exact: true }).fill('#e52939')
  await page.getByLabel('Cor secundária do uniforme 1', { exact: true }).fill('#182342')
  await page.getByLabel('Gola e detalhes do uniforme 1', { exact: true }).fill('#ffcc00')
  await page.getByRole('button', { name: 'Uniforme 2 Reserva' }).click()
  await expect(
    page.getByRole('group', { name: 'Modelos do uniforme 2' }).getByRole('button'),
  ).toHaveCount(10)
  await page.getByRole('button', { name: 'Listras verticais', exact: true }).click()
  await page.getByLabel('Cor principal do uniforme 2', { exact: true }).fill('#ffffff')
  await page.getByLabel('Cor secundária do uniforme 2', { exact: true }).fill('#1255cc')
  await page.getByRole('button', { name: 'Uniforme 1 Titular' }).click()
  await expect(page.getByLabel('Cor principal do uniforme 1', { exact: true })).toHaveValue(
    '#e52939',
  )
  await expect(page.getByRole('button', { name: 'Faixa diagonal', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Salvar time', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Time salvo')
  await page.reload()
  await page.getByRole('link', { name: 'Times e elencos' }).click()
  await page
    .locator('.team-card')
    .filter({ hasText: 'Clube dos Uniformes' })
    .getByRole('button', { name: 'Gerenciar' })
    .click()
  await expect(page.getByLabel('Cor principal do uniforme 1', { exact: true })).toHaveValue(
    '#e52939',
  )
  await expect(page.getByLabel('Gola e detalhes do uniforme 1', { exact: true })).toHaveValue(
    '#ffcc00',
  )
  await page.getByRole('button', { name: 'Uniforme 2 Reserva' }).click()
  await expect(page.getByLabel('Cor secundária do uniforme 2', { exact: true })).toHaveValue(
    '#1255cc',
  )
  await expect(
    page.getByRole('button', { name: 'Listras verticais', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.team-kits').scrollIntoViewIfNeeded()
  await expect(page.locator('.kit-preview')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})
