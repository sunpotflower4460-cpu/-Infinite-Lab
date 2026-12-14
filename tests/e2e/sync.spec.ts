import { expect, test, type Page } from '@playwright/test'

async function go(page: Page, n: number) {
  await page.getByLabel('Go to step').fill(String(n))
  await page.getByLabel('Go to step').press('Enter')
  await expect(page.getByTestId('current-step')).toHaveText(n.toLocaleString('en-US'))
}

test('Sync: a template locks onto 7/2, the K lever recomputes to the same step', async ({ page }) => {
  await page.goto('/#lab')
  await expect(page.getByTestId('digit-stream')).toContainText('3.14159')
  await page
    .getByRole('group', { name: 'Two-Arm view' })
    .getByRole('button', { name: 'Sync', exact: true })
    .click()
  await expect(page.getByTestId('sync-panel')).toContainText('結合 K = 0')

  await page.getByLabel('Sync テンプレ').selectOption('sync-7-2')
  await expect(page.getByTestId('sync-panel')).toContainText('結合 K = 0.7')
  await go(page, 20_000)
  await expect(page.getByTestId('sync-reading')).toContainText('= 7/2')
  await expect(page.getByTestId('sync-reading')).toContainText('揃った：2 周ごとに同じ道に戻る')
  await expect(page.getByTestId('strobe-chart').locator('circle')).toHaveCount(159)

  // lever to 0: the same step is recomputed without coupling, and the path no longer closes
  const lever = page.getByLabel('結合 K', { exact: true })
  await lever.focus()
  await lever.press('Home')
  await expect(lever).toHaveValue('0')
  await expect(page.getByTestId('current-step')).toHaveText('20,000')
  await expect(page.getByTestId('sync-reading')).toContainText('揃っていない')
})
