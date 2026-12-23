import { expect, test } from '@playwright/test'

const member = {
  id: 10,
  phone: '0702000001',
  first_name: 'Member',
  surname: 'One',
  full_name: 'Member One',
  is_owner: false,
  is_developer: false,
  is_blocked: false,
}

const plan = {
  id: 4,
  key: 'weekly',
  name: 'Weekly Plan',
  description: 'Every weekly package for seven days.',
  price: '12000',
  payment_total: '12360',
  payment_fee: '360',
  currency: 'UGX',
  duration_days: 7,
  is_active: true,
}

const pendingOrder = {
  id: 44,
  plan,
  price_snapshot: '12000',
  currency_snapshot: 'UGX',
  duration_days_snapshot: 7,
  initiated_at: '2026-11-21T10:00:00+03:00',
  paid_at: null,
  access_starts_at: null,
  access_ends_at: null,
  is_paid: false,
  is_active: false,
  status: 'unpaid',
  latest_payment: null,
}

const paidOrder = {
  ...pendingOrder,
  paid_at: '2026-11-21T10:01:00+03:00',
  access_starts_at: '2026-11-21T10:01:00+03:00',
  access_ends_at: '2030-11-28T10:01:00+03:00',
  is_paid: true,
  is_active: true,
  status: 'active',
}

const payment = (paid = false) => ({
  id: 55,
  reference: 'BKP-WEEKLY1234',
  product_name: 'Weekly Plan',
  checkout_type: 'subscription',
  status: paid ? 'paid' : 'pending',
  checkout_expires_at: new Date(Date.now() + 120_000).toISOString(),
  payer_msisdn: '+256702000001',
  receipt_url: paid ? '/api/v1/me/payments/55/receipt/' : '',
})

const oneOffPlan = {
  id: 12,
  name: 'Daily Edge',
  slug: 'daily-edge',
  package_type: 'Accumulator',
  price: '10000',
  currency: 'UGX',
  win_probability: 78,
  closes_at: '2030-11-23T18:00:00+03:00',
  image_url: '',
  is_open: true,
}

const oneOffPurchase = {
  id: 72,
  user: member,
  package: oneOffPlan,
  price_snapshot: '10000',
  currency_snapshot: 'UGX',
  initiated_at: '2026-11-22T10:00:00+03:00',
  paid_at: null,
  is_paid: false,
  status: 'pending',
  latest_payment: null,
}

test('weekly checkout unlocks the subscriber feed', async ({ page }) => {
  let subscriptionActive = false
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = (body, status = 200, headers = {}) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/v1/auth/me/') return json(member)
    if (path === '/api/v1/auth/csrf/') return json({ detail: 'CSRF cookie set.' }, 200, { 'Set-Cookie': 'csrftoken=test; Path=/' })
    if (path === '/api/v1/packages/') return json([])
    if (path === '/api/v1/weekly-plan/') return json(plan)
    if (path === '/api/v1/me/subscriptions/' && request.method() === 'POST') return json(pendingOrder, 201)
    if (path === '/api/v1/me/subscriptions/' && request.method() === 'GET') return json(subscriptionActive ? [paidOrder] : [])
    if (path === '/api/v1/me/subscriptions/44/payment-attempts/') return json(payment(false), 202)
    if (path === '/api/v1/me/payments/55/refresh/') {
      subscriptionActive = true
      return json(payment(true))
    }
    if (path === '/api/v1/me/subscriptions/44/') return json(paidOrder)
    if (path === '/api/v1/me/purchases/') return json([])
    if (path === '/api/v1/me/preferences/') return json({ preferences: {}, notices: [] })
    if (path === '/api/v1/me/weekly-content/') return json([{
      id: 91,
      name: 'Saturday Accumulator',
      package_type: 'Accumulator',
      closes_at: '2030-11-22T18:00:00+03:00',
      is_open: true,
      code: 'BK-WEEK-91',
      paid_image_url: '',
    }])
    if (path === '/api/v1/predictions/' || path === '/api/v1/recent-wins/' || path === '/api/v1/testimonials/') return json([])
    return json({ detail: `Unhandled test route: ${path}` }, 404)
  })

  await page.goto('/packages')
  await page.getByRole('button', { name: 'Get 7-day access' }).click()
  await expect(page.getByRole('heading', { name: 'Pay UGX 12,360' })).toBeVisible()
  await page.getByRole('button', { name: 'Pay with mobile money' }).click()
  await expect(page.getByText('Approve the prompt on your phone')).toBeVisible()
  await expect(page.getByText('Payment confirmed')).toBeVisible({ timeout: 7000 })
  await page.getByRole('button', { name: 'View weekly packages' }).click()

  await expect(page.getByRole('dialog', { name: 'Member access' }).getByText('Weekly Plan active', { exact: true })).toBeVisible()
  await expect(page.getByText('Saturday Accumulator')).toBeVisible()
  await expect(page.getByText('BK-WEEK-91')).toBeVisible()
  await expect(page.getByText('Renewal opens after expiry.')).toBeVisible()
})

test('reopening a timed-out weekly checkout detects late success automatically', async ({ page }) => {
  const start = Date.UTC(2026, 10, 28, 12)
  await page.clock.install({ time: start })
  await page.clock.pauseAt(start + 1000)
  const oldPayment = { ...payment(), checkout_expires_at: new Date(start - 60_000).toISOString(), can_retry: false }
  let checks = 0
  let submissions = 0
  let paid = false

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = (body, status = 200) => route.fulfill({ status, json: body })
    if (path === '/api/v1/auth/me/') return json(member)
    if (path === '/api/v1/auth/csrf/') return route.fulfill({ json: {}, headers: { 'Set-Cookie': 'csrftoken=test; Path=/' } })
    if (path === '/api/v1/weekly-plan/') return json(plan)
    if (path === '/api/v1/me/subscriptions/') {
      const order = { ...pendingOrder, latest_payment: oldPayment }
      return json(request.method() === 'POST' ? order : [order])
    }
    if (path === '/api/v1/me/subscriptions/44/payment-attempts/') {
      submissions += 1
      return json(oldPayment, 202)
    }
    if (path === '/api/v1/me/payments/55/refresh/') {
      checks += 1
      return json(paid ? { ...oldPayment, status: 'paid' } : oldPayment)
    }
    if (path === '/api/v1/me/subscriptions/44/') return json(paidOrder)
    return json([])
  })

  await page.goto('/packages')
  const checkout = page.getByRole('dialog', { name: 'Mobile money checkout' })
  await page.getByRole('button', { name: 'Get 7-day access' }).click()
  await expect(checkout.getByRole('heading', { name: 'Payment still being checked' })).toBeVisible()
  await expect.poll(() => checks).toBe(1)
  await expect(checkout.getByRole('button', { name: 'Check payment', exact: true })).toBeEnabled()
  await expect(checkout.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await checkout.getByRole('button', { name: 'Close', exact: true }).last().click()

  await page.getByRole('button', { name: 'Get 7-day access' }).click()
  await expect(checkout.getByRole('heading', { name: 'Payment still being checked' })).toBeVisible()
  await expect.poll(() => checks).toBe(2)
  await expect(checkout.getByRole('button', { name: 'Check payment', exact: true })).toBeEnabled()
  paid = true
  await page.clock.fastForward(30_000)
  await expect(checkout.getByRole('heading', { name: 'Payment confirmed' })).toBeVisible()
  await expect(checkout.getByText('Your Weekly Plan is active until', { exact: false })).toBeVisible()
  expect(checks).toBe(3)
  expect(submissions).toBe(0)
})

test('mobile Weekly link shows both offers and returns a guest to Weekly after sign-in', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const events = []
  let orders = 0
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/auth/me/')) return route.fulfill({ status: 401, json: {} })
    if (path.endsWith('/auth/csrf/')) return route.fulfill({ json: {}, headers: { 'Set-Cookie': 'csrftoken=test; Path=/' } })
    if (path.endsWith('/auth/login/')) return route.fulfill({ json: member })
    if (path.endsWith('/weekly-plan/')) return route.fulfill({ json: plan })
    if (path.endsWith('/telemetry/')) {
      events.push(request.postDataJSON().kind)
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/me/subscriptions/') && request.method() === 'POST') {
      orders++
      return route.fulfill({ status: 409, json: { detail: 'Your Weekly Plan is still active. You can renew after it expires.' } })
    }
    if (path.endsWith('/me/subscriptions/')) return route.fulfill({ json: [paidOrder] })
    return route.fulfill({ json: [] })
  })

  await page.goto('/weekly')
  await expect(page).toHaveURL(/\/#weekly-access$/)
  const weekly = page.getByRole('article', { name: 'Weekly Access' })
  const oneOff = page.getByRole('article', { name: 'One-off Slips' })
  await expect(weekly.getByText('UGX 12,000 for 7 days')).toBeInViewport()
  await expect(weekly).not.toContainText(/12,360|mobile-money fee/)
  await expect(weekly.getByText(/no automatic renewal/)).toBeVisible()
  await expect(weekly.getByText(/Access starts when your mobile-money payment is confirmed/)).toBeVisible()
  await expect(oneOff).not.toContainText('Access starts when')
  await expect(oneOff.getByRole('heading')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect.poll(() => events.filter((kind) => kind === 'weekly_offer_view').length).toBe(1)

  await weekly.getByRole('button', { name: 'Get 7-day access' }).click()
  const login = page.getByRole('dialog')
  await expect(login.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  expect(orders).toBe(0)
  await login.getByLabel('Phone number').fill(member.phone)
  await login.getByLabel('Password', { exact: true }).fill('test-pass')
  await login.getByRole('button', { name: 'Continue securely' }).click()
  await expect(login).toHaveCount(0)
  await expect(weekly.getByRole('button', { name: 'Get 7-day access' })).toBeInViewport()
  await expect.poll(() => events.filter((kind) => kind === 'weekly_offer_cta').length).toBe(1)
  await weekly.getByRole('button', { name: 'Get 7-day access' }).click()
  await expect(page.getByText('Weekly Plan active')).toBeVisible()
  expect(orders).toBe(1)
})

for (const [status, message] of [
  [404, 'Weekly access is currently closed.'],
  [503, 'Weekly access could not be loaded. Try again shortly.'],
]) {
  test(`Weekly availability handles ${status} independently of the slip catalogue`, async ({ page }) => {
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/weekly-plan/')) return route.fulfill({ status, json: {} })
      if (path.endsWith('/auth/me/')) return route.fulfill({ status: 401, json: {} })
      return route.fulfill({ json: [] })
    })
    await page.goto('/packages')
    await expect(page.getByText(message, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Get 7-day access' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Check them out below' })).toBeVisible()
    await page.getByRole('link', { name: 'See recent results', exact: true }).click()
    await expect(page.locator('#results')).toBeFocused()
  })
}

test('a closed slip is included in the listing count without enabling purchase', async ({ page }) => {
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/packages/')) {
      return route.fulfill({ json: [{ ...oneOffPlan, is_open: false, closes_at: '2020-01-01T00:00:00Z' }] })
    }
    if (path.endsWith('/weekly-plan/')) return route.fulfill({ json: plan })
    if (path.endsWith('/auth/me/')) return route.fulfill({ status: 401, json: {} })
    return route.fulfill({ json: [] })
  })

  await page.goto('/packages')
  const card = page.getByRole('article', { name: 'One-off Slips' })
  await expect(card).toContainText('1 slip listed')
  await expect(card).toContainText('None open for purchase')
  const slipsLink = card.getByRole('link', { name: 'Check them out below' })
  await expect(slipsLink.locator('.slips-down-icon')).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)')
  await slipsLink.click()
  const catalogue = page.getByRole('region', { name: 'Today’s slips' })
  await expect(catalogue).toBeFocused()
  await expect(catalogue.getByRole('heading', { name: oneOffPlan.name })).toBeVisible()
  await expect(catalogue.getByRole('button', { name: 'Unavailable' })).toBeDisabled()
})
