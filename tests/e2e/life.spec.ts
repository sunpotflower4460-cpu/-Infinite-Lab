import { expect, test } from '@playwright/test'

test('DNA room: 210 bp closes, 211 bp does not, and closing costs twist energy', async ({ page }) => {
  await page.goto('/#lab')
  await page.getByRole('button', { name: 'DNA と心臓の部屋' }).click()
  await expect(page.getByTestId('life-room')).toBeVisible()
  await expect(page).toHaveURL(/#life$/)
  const bp = page.getByLabel('塩基数')
  await bp.fill('210')
  await expect(page.getByTestId('dna-seam')).toHaveText('0°（ぴったり閉じる）')
  await bp.fill('211')
  await expect(page.getByTestId('dna-seam')).toContainText('閉じない')
  await expect(page.getByTestId('dna-energy')).not.toContainText('0.00 kT')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('life-room')).toBeHidden()
})

test('supercoiling: removing 4 of 60 turns coils the ring and moves most of them into writhe', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.goto('/#life')
  await page.locator('#room-supercoil').scrollIntoViewIfNeeded()
  await expect(page.getByTestId('supercoil-status')).toContainText('停止', { timeout: 150_000 })
  const wr = Number(
    (await page.getByTestId('supercoil-wr').innerText()).match(/[−+-]?[\d.]+/)![0].replace('−', '-'),
  )
  expect(wr).toBeLessThan(-2.4)
  expect(wr).toBeGreaterThan(-3.4)
  const flat = parseFloat(await page.getByTestId('supercoil-flat').innerText())
  const now = parseFloat((await page.getByTestId('supercoil-energy').innerText()).split('=')[1]!)
  expect(now).toBeLessThan(flat / 2)

  // within the Zajac threshold the ring stays flat
  const lever = page.getByLabel('ΔLk', { exact: true })
  await lever.focus()
  for (let k = 0; k < 5; k++) await lever.press('ArrowRight')
  await expect(lever).toHaveValue('1')
  await expect(page.getByTestId('supercoil-status')).toContainText('停止', { timeout: 150_000 })
  await expect(page.getByTestId('supercoil-wr')).toContainText('0.00 回')
})

test('heart: the E-wave rolls up into a ring that holds most of the shed circulation', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('/#life')
  await page.locator('#room-heart').scrollIntoViewIfNeeded()
  await expect(page.getByTestId('heart-status')).toContainText('停止', { timeout: 150_000 })
  const share = parseInt(await page.getByTestId('heart-share').innerText())
  expect(share).toBeGreaterThanOrEqual(90)
  const ratio = Number((await page.getByTestId('heart-ring').innerText()).match(/（([\d.]+) 倍）/)![1])
  expect(ratio).toBeGreaterThan(1.2)
  expect(ratio).toBeLessThan(1.6)
  expect(parseInt(await page.getByTestId('heart-loops').innerText())).toBeGreaterThan(0)
  await expect(page.getByTestId('heart-cut').locator('polyline')).toHaveCount(2)
})

test('two rings: the same way they leapfrog, opposite ways they spread into a larger circle', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.goto('/#life')
  const sec = page.locator('#room-rings')
  await sec.scrollIntoViewIfNeeded()
  await expect(page.getByTestId('rings-status')).toContainText('停止', { timeout: 200_000 })
  expect(parseInt(await page.getByTestId('rings-passes').innerText())).toBeGreaterThanOrEqual(3)
  await sec.getByRole('button', { name: '逆向き（向かい合う）' }).click()
  await expect(page.getByTestId('rings-status')).toContainText('停止', { timeout: 200_000 })
  expect(parseFloat(await page.getByTestId('rings-growth').innerText())).toBeGreaterThan(4)
  await expect(page.getByTestId('rings-top').locator('circle')).not.toHaveCount(0)
})

test('swirling rings: the mirror pair winds opposite ways, the counter-swirling pair the same way', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.goto('/#life')
  const sec = page.locator('#room-swirl')
  await sec.scrollIntoViewIfNeeded()
  const twist = async () =>
    (await page.getByTestId('swirl-twist').innerText()).split('/').map((x) => parseFloat(x))
  await expect(page.getByTestId('swirl-status')).toContainText('停止', { timeout: 200_000 })
  const [a, b] = await twist()
  expect(a).toBeGreaterThan(0)
  expect(b).toBeCloseTo(-a!, 0)
  expect(parseFloat(await page.getByTestId('swirl-radius').innerText())).toBeGreaterThan(1.5)
  await sec.getByRole('button', { name: '逆旋回（巻きが同じ）' }).click()
  await expect(page.getByTestId('swirl-status')).toContainText('停止', { timeout: 200_000 })
  const [c, d] = await twist()
  expect(c).toBeGreaterThan(0)
  expect(d).toBeCloseTo(c!, 0)
  const dye = (await page.getByTestId('swirl-dye').innerText()).split('/').map((x) => parseFloat(x))
  expect(Math.sign(dye[0]!)).toBe(-Math.sign(dye[1]!))
  await expect(page.getByTestId('swirl-top').locator('polyline')).not.toHaveCount(0)
  // in the cut, every core of the counter-swirling pair turns and crosses in the same combination
  const senses = (await page.getByTestId('swirl-cut-senses').innerText()).split(' / ')
  expect(senses).toHaveLength(4)
  expect(new Set(senses.map((x) => (x === '↻⊗' || x === '↺⊙' ? 'R' : 'L'))).size).toBe(1)
  await expect(page.getByTestId('swirl-flowcut')).toBeVisible()
})

test('torus plane: two pairs that meet exchange partners, and the total rotation stays zero', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.goto('/#life')
  const sec = page.locator('#room-plane')
  await sec.scrollIntoViewIfNeeded()
  await sec.getByRole('button', { name: '二組が出会う' }).click()
  await expect
    .poll(async () => parseInt(await page.getByTestId('plane-exchanges').innerText()), {
      timeout: 200_000,
    })
    .toBeGreaterThanOrEqual(2)
  await expect(page.getByTestId('plane-total')).toContainText('0')
  await expect(page.getByTestId('plane-count')).toContainText('2 / 2')
  await expect(page.getByTestId('plane-flat')).toBeVisible()
})

test('3D torus: columns run in a worker, the total turning stays zero, the view shows surfaces', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.goto('/#life')
  const sec = page.locator('#room-box')
  await sec.scrollIntoViewIfNeeded()
  await expect
    .poll(async () => parseFloat(await page.getByTestId('box-status').innerText()), {
      timeout: 200_000,
    })
    .toBeGreaterThan(3)
  await expect(page.getByTestId('box-total')).toContainText('0')
  // the columns start with almost nothing varying up and down
  expect(parseFloat(await page.getByTestId('box-3d').innerText())).toBeLessThan(5)
  await expect(page.getByTestId('box-slice')).toBeVisible()
  await expect(page.getByTestId('box-hand').locator('polyline')).toHaveCount(1)
  await sec.getByRole('button', { name: '3 次元のランダム' }).click()
  await expect
    .poll(async () => parseFloat(await page.getByTestId('box-3d').innerText()), {
      timeout: 60_000,
    })
    .toBeGreaterThan(50)
})

test('torus yin-yang: the balance holds, the ☯ has its dots, and a small slip makes it beat', async ({
  page,
}) => {
  await page.goto('/#life')
  await page.locator('#room-balance').scrollIntoViewIfNeeded()
  await expect(page.getByTestId('yy-outer')).toHaveText('+4.0000π')
  await expect(page.getByTestId('yy-inner')).toHaveText('−4.0000π')
  const [centres, saddles] = (await page.getByTestId('yy-count').innerText())
    .split('/')
    .map((x) => parseInt(x))
  expect(centres).toBeGreaterThan(0)
  expect(centres).toBe(saddles)
  await page.locator('#room-taiji').scrollIntoViewIfNeeded()
  await expect(page.getByTestId('yy-grid').locator('.yy-hit')).toHaveCount(2)
  await expect(page.getByTestId('taiji-seeds')).toHaveText('1 / 1・1 / 1')
  await expect(page.getByTestId('taiji-state')).toHaveText('ずれる（鼓動）')
  await expect
    .poll(async () => parseFloat(await page.getByTestId('taiji-period').innerText()), { timeout: 30_000 })
    .toBeCloseTo((2 * Math.PI) / Math.sqrt(1.08 ** 2 - 1), 1)
  await page.locator('#room-taiji input[type="range"]').fill('0.6')
  await expect(page.getByTestId('taiji-state')).toHaveText('ロック（コヒーレント）')
})

test('breathing torus: two rings breathe in turn, the mean of R² stays put, a wider gap gathers the breath at its end', async ({
  page,
}) => {
  test.setTimeout(240_000)
  await page.goto('/#life')
  const sec = page.locator('#room-breath')
  await sec.scrollIntoViewIfNeeded()
  await expect(page.getByTestId('breath-status')).toContainText('停止', { timeout: 120_000 })
  await expect(page.getByTestId('breath-passes')).toContainText('4 回')
  await expect(page.getByTestId('breath-rms')).toHaveText(/^(0\.99[6-9]|1\.00[0-4])$/)
  await expect(page.getByTestId('breath-half')).toContainText('48 %')
  await sec.getByRole('button', { name: '間隔 2' }).click()
  await expect(page.getByTestId('breath-half')).toContainText('66 %', { timeout: 120_000 })
  await expect(page.getByTestId('breath-shape').locator('circle')).toHaveCount(2)
})

test('heart and breath torus: real records give the research numbers, and a CSV can be read in', async ({
  page,
}) => {
  await page.goto('/#life')
  const sec = page.locator('#room-heartbreath')
  await sec.scrollIntoViewIfNeeded()
  await expect(page.getByTestId('hb-nu')).toHaveText('3.71')
  await expect(page.getByTestId('hb-k')).toContainText('K/d = 2.17')
  await expect(page.getByTestId('hb-frac')).toHaveText('29.0 %')
  await expect(page.getByTestId('hb-whole')).toContainText('揃った窓 12.3 %')
  await expect(page.getByTestId('hb-map').locator('circle')).toHaveCount(40)
  await sec.getByRole('button', { name: /23 歳/ }).click()
  await expect(page.getByTestId('hb-frac')).toHaveText('1.0 %')
  // a steady heart, 4.2 beats per breath: the heart's arm moves on by a fifth each breath
  const lines = ['kind,time']
  for (let k = 0; k < 420; k++) lines.push(`beat,${(0.8 * k).toFixed(3)}`)
  for (let j = 0; j < 100; j++) lines.push(`breath,${(3.36 * j + 0.3).toFixed(3)}`)
  await page.getByTestId('hb-file').setInputFiles({
    name: 'mine.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(lines.join('\n')),
  })
  await expect(page.getByTestId('hb-source')).toContainText('読み込んだ記録（mine.csv）')
  await expect(page.getByTestId('hb-nu')).toHaveText('4.20')
  await expect(page.getByTestId('hb-frac')).toHaveText('0.0 %')
  await expect(page.getByTestId('hb-own-dot')).toBeVisible()
  await page.getByTestId('hb-file').setInputFiles({
    name: 'short.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('beat,1\nbreath,2'),
  })
  await expect(page.getByTestId('hb-error')).toContainText('拍が 1 個しかありません')
})
