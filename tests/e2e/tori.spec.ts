import { expect, test } from '@playwright/test'

test('small-torus room: opens, computes live, shows the division and the registered results', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.goto('/#lab')
  await page.getByRole('button', { name: '小さなトーラスの部屋' }).click()
  await expect(page.getByTestId('tori-room')).toBeVisible()
  // the drop starts as one ball without a hole; what it becomes is computed, not asserted here
  await expect(page.getByTestId('drop-pieces')).toHaveText('1')
  await expect(page.getByTestId('drop-holes')).toHaveText('0')
  await expect
    .poll(async () => Number(await page.getByTestId('tori-time').innerText()), { timeout: 60_000 })
    .toBeGreaterThan(20)
  await page.getByRole('button', { name: '風を止める', exact: true }).click()
  await expect(page.getByRole('button', { name: '風を吹かせる', exact: true })).toBeVisible()
  await expect(page.getByTestId('drop-torus-wind')).toHaveText('8 / 8')
  const slider = page.locator('#room-tori-divide input[type=range]')
  await slider.fill('0')
  await expect(page.getByTestId('divide-count')).toHaveText('1')
  await slider.fill('9')
  await expect(page.getByTestId('divide-count')).toHaveText('2')
  await expect(page.getByTestId('alive-wind')).toHaveText('8 / 8')
  await expect(page.getByTestId('alive-straight')).toHaveText('0 / 6')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('tori-room')).toBeHidden()
})
