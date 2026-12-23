import { expect, test } from '@playwright/test'

const channels = {
  WhatsApp: 'https://whatsapp.com/channel/0029VbCaG0RAYlUKBhmbmV0O',
  Telegram: 'https://t.me/football2b',
}

test('public shell exposes community channels, footer credit and readable recent wins on mobile', async ({ page }) => {
  const runtimeErrors = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path.endsWith('/auth/csrf/')) return json({ detail: 'CSRF cookie set.' })
    if (path.endsWith('/auth/me/')) return json({ detail: 'Not authenticated.' }, 401)
    if (path.endsWith('/recent-wins/')) return json([{
      id: 1,
      caption: 'Weekend accumulator https://www.betpawa.ug/share-betslip?id=BK-WIN-01',
      settled_at: '2026-10-25T09:00:00+03:00',
      image_url: '',
    }])
    if (path.endsWith('/packages/') || path.endsWith('/predictions/') || path.endsWith('/testimonials/')) return json([])
    return json([])
  })

  await page.goto('/')
  expect(runtimeErrors).toEqual([])
  await expect(page.getByRole('heading', { name: 'BK Football Predictions', exact: true })).toBeVisible()
  const firstWordmarkLetter = page.locator('.morph-letter').first()
  const initialWordmarkPath = await firstWordmarkLetter.getAttribute('d')
  await expect.poll(() => firstWordmarkLetter.getAttribute('d'), {
    message: 'The BK Football Predictions wordmark should morph on mobile',
    timeout: 5000,
  }).not.toBe(initialWordmarkPath)
  const community = page.getByRole('navigation', { name: 'Join our community' })
  const footer = page.getByRole('navigation', { name: 'Community channels in footer' })
  for (const [name, url] of Object.entries(channels)) {
    for (const link of [community.getByRole('link', { name: `Join BK on ${name}` }), footer.getByRole('link', { name: `${name} channel` })]) {
      await expect(link).toHaveAttribute('href', url)
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
  }
  await expect(page.getByText('Powered by')).toBeVisible()
  await expect(page.getByText('Dape Technologies')).toBeVisible()
  await page.locator('#results').scrollIntoViewIfNeeded()
  await expect(page.getByRole('heading', { name: 'Recent wins, clearly documented.' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Weekend accumulator' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'View shared ticket' })).toHaveAttribute('href', 'https://www.betpawa.ug/share-betslip?id=BK-WIN-01')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await page.screenshot({ path: 'test-results/public-mobile-recent-wins.png', fullPage: true })

  await page.goto('/?offer=weekly#packages')
  await expect(page).toHaveURL(/#weekly-access$/)
  await expect(page.getByRole('heading', { name: 'Weekly Access', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'One-off Slips', exact: true })).toBeVisible()
  expect(runtimeErrors).toEqual([])
})

test('community channels stay accessible across screen sizes and app dialogs', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/auth/me/')) return route.fulfill({ status: 401, json: { detail: 'Not authenticated.' } })
    return route.fulfill({ json: [] })
  })
  await page.goto('/')
  const community = page.getByRole('navigation', { name: 'Join our community' })
  const trigger = page.getByRole('button', { name: 'Channels', exact: true })
  const menu = page.getByRole('navigation', { name: 'Choose a community channel' })
  const appNav = page.getByRole('navigation', { name: 'App navigation' })

  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800]]) {
    await page.setViewportSize({ width, height })
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    const whatsapp = await community.getByRole('link', { name: 'Join BK on WhatsApp' }).boundingBox()
    const telegram = await community.getByRole('link', { name: 'Join BK on Telegram' }).boundingBox()
    expect(whatsapp.y).toBe(telegram.y)
    expect(whatsapp.height).toBeGreaterThanOrEqual(48)
    expect(telegram.x + telegram.width).toBeLessThanOrEqual(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    if (width < 768) {
      const button = await trigger.boundingBox()
      const navigation = await appNav.boundingBox()
      expect(button.y + button.height).toBeLessThan(navigation.y)
    }

    await trigger.click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    for (const [name, url] of Object.entries(channels)) {
      const link = menu.getByRole('link', { name: `Open ${name} channel` })
      await expect(link).toBeVisible()
      await expect(link).toHaveAttribute('href', url)
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    if (width === 390 || width === 1280) {
      await page.screenshot({ path: `test-results/community-${width}.png` })
    }
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await expect(trigger).toBeFocused()
    await trigger.click()
    await page.getByText('Betting intelligence built for return', { exact: true }).click()
    await expect(menu).toBeHidden()
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await appNav.getByRole('button', { name: 'Sign in' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sign in' })
  await expect(dialog).toBeVisible()
  await expect(trigger).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(trigger).toBeVisible()

  for (const [name, url] of Object.entries(channels)) {
    await page.context().route(url, (route) => route.fulfill({ body: name }))
    await trigger.click()
    const [popup] = await Promise.all([
      page.waitForEvent('popup'),
      menu.getByRole('link', { name: `Open ${name} channel` }).click(),
    ])
    await expect(popup).toHaveURL(url)
    await popup.close()
    await expect(menu).toBeHidden()
  }
})
