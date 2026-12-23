import { expect, test } from '@playwright/test'

const member = {
  id: 10,
  phone: '0702000001',
  first_name: 'Member',
  surname: 'One',
  full_name: 'Member One',
  is_owner: false,
  is_blocked: false,
}

const plan = {
  id: 1,
  name: 'Daily Edge',
  slug: 'daily-edge',
  package_type: 'Accumulator',
  price: '10000',
  currency: 'UGX',
  win_probability: 78,
  closes_at: '2030-09-23T18:00:00+03:00',
  image_url: '',
  is_open: true,
}

function purchase(paid = false) {
  return {
    id: 21,
    user: member,
    package: plan,
    price_snapshot: '10000',
    currency_snapshot: 'UGX',
    initiated_at: '2026-09-23T10:00:00+03:00',
    paid_at: paid ? '2026-09-23T10:01:00+03:00' : null,
    is_paid: paid,
    status: paid ? 'paid' : 'pending',
    code: paid ? 'BK-DAY-78' : '',
    betslip_link: paid ? 'https://example.com/slips/daily-edge' : '',
    paid_image_url: paid ? 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="800" height="1100"%3E%3Crect width="800" height="1100" fill="%23101713"/%3E%3C/svg%3E' : '',
    latest_payment: {
      id: 31,
      reference: 'BKP-TEST123456',
      status: paid ? 'paid' : 'pending',
      checkout_expires_at: new Date(Date.now() + 120_000).toISOString(),
      provider_message: paid ? 'Payment completed successfully.' : 'Request payment in progress.',
    },
  }
}

test('guest authentication resumes checkout and verified payment reveals the package', async ({ page }) => {
  let loggedIn = false

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = (body, status = 200, headers = {}) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/v1/auth/csrf/') return json({ detail: 'CSRF cookie set.' }, 200, { 'Set-Cookie': 'csrftoken=test; Path=/' })
    if (path === '/api/v1/auth/me/') return loggedIn ? json(member) : json({ detail: 'Authentication credentials were not provided.' }, 401)
    if (path === '/api/v1/auth/login/' && request.method() === 'POST') {
      loggedIn = true
      return json(member)
    }
    if (path === '/api/v1/packages/') return json([plan])
    if (path === '/api/v1/predictions/' || path === '/api/v1/recent-wins/' || path === '/api/v1/testimonials/') return json([])
    if (path === '/api/v1/me/purchases/' && request.method() === 'POST') return json({ ...purchase(false), latest_payment: null }, 201)
    if (path === '/api/v1/me/purchases/21/payment-attempts/' && request.method() === 'POST') return json(purchase(false).latest_payment, 202)
    if (path === '/api/v1/me/payments/31/refresh/' && request.method() === 'POST') return json(purchase(true).latest_payment)
    if (path === '/api/v1/me/purchases/21/' && request.method() === 'GET') return json(purchase(true))
    if (path === '/api/v1/me/purchases/21/access/' && request.method() === 'POST') return json({ url: 'https://example.com/slips/daily-edge' })
    return json({ detail: `Unhandled test route: ${path}` }, 404)
  })

  await page.goto('/')
  await expect(page.getByRole('article', { name: 'One-off Slips' })).toContainText('1 slip available')
  await page.getByRole('button', { name: 'Buy slip' }).click()

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await page.getByLabel('Phone number').fill('0702000001')
  await page.getByLabel('Password').fill('member-pass-27')
  await page.getByRole('dialog', { name: 'Sign in' }).getByRole('button', { name: 'Continue securely', exact: true }).click()

  await page.getByRole('button', { name: 'Buy slip' }).click()
  await expect(page.getByRole('heading', { name: 'Pay UGX 10,000' })).toBeVisible()
  await page.getByRole('button', { name: 'Pay with mobile money' }).click()

  await expect(page.getByText('Approve the prompt on your phone')).toBeVisible()
  await expect(page.getByText('Payment confirmed')).toBeVisible({ timeout: 7000 })
  await expect(page.getByText('BK-DAY-78')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Daily Edge paid package image' })).toBeVisible()
  await page.context().route('https://example.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Purchased betslip</h1>' }))
  const accessRequest = page.waitForRequest('**/api/v1/me/purchases/21/access/')
  const popupPromise = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Open betslip' }).click()
  await accessRequest
  const popup = await popupPromise
  await expect(popup).toHaveURL('https://example.com/slips/daily-edge')
})

test('timed-out checkout keeps checking and returns to the payment form after confirmed expiry', async ({ page }) => {
  const start = Date.UTC(2026, 10, 28, 12)
  await page.clock.install({ time: start })
  await page.clock.pauseAt(start + 1000)
  const oldPayment = {
    ...purchase().latest_payment,
    status: 'pending',
    payer_msisdn: '+256700000002',
    checkout_expires_at: new Date(start + 121_000).toISOString(),
    can_retry: false,
  }
  let submissions = 0
  let checks = 0
  let result = 'pending'
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const json = (body, status = 200, headers = {}) => route.fulfill({ status, headers, json: body })
    if (path === '/api/v1/auth/csrf/') return json({}, 200, { 'Set-Cookie': 'csrftoken=test; Path=/' })
    if (path === '/api/v1/auth/me/') return json(member)
    if (path === '/api/v1/packages/') return json([plan])
    if (path === '/api/v1/me/purchases/') return json(
      request.method() === 'POST' ? { ...purchase(), latest_payment: oldPayment } : [{ ...purchase(), latest_payment: oldPayment }],
    )
    if (path === '/api/v1/me/payments/31/refresh/') {
      checks += 1
      if (result === 'error') return json({ detail: 'Temporarily unavailable' }, 503)
      return json({ ...oldPayment, status: result, can_retry: result === 'failed',
        customer_message: result === 'failed' ? 'Transaction expired. You can try again.' : '' })
    }
    if (path === '/api/v1/me/purchases/21/payment-attempts/') {
      submissions += 1
      return json({ ...oldPayment, id: 32, status: 'submitted', reference: 'BKP-FRESH123456', can_retry: false,
        checkout_expires_at: new Date(start + 600_000).toISOString() }, 202)
    }
    return json([])
  })

  await page.goto('/')
  const buy = page.getByRole('button', { name: 'Buy slip' })
  const checkout = page.getByRole('dialog', { name: 'Mobile money checkout' })
  await buy.click()
  const timer = checkout.getByRole('timer')
  await expect(timer).toContainText('2:00')
  await page.clock.fastForward(30_000)
  await expect(timer).toContainText('1:30')
  await expect.poll(() => checks).toBe(1)
  await page.clock.fastForward(90_000)
  const status = checkout.getByRole('heading', { name: 'Payment still being checked' })
  const checkPayment = checkout.getByRole('button', { name: 'Check payment', exact: true })
  await expect(status).toBeVisible()
  await expect(timer).toHaveCount(0)
  await expect.poll(() => checks).toBeGreaterThan(1)
  await expect(checkPayment).toBeEnabled()
  const checksAtTimeout = checks
  await page.clock.fastForward(15_000)
  expect(checks).toBe(checksAtTimeout)
  await expect(checkout.getByText(oldPayment.reference, { exact: false })).toBeVisible()
  await expect(checkout.getByRole('button', { name: 'Try again' })).toHaveCount(0)

  result = 'error'
  await page.clock.fastForward(15_000)
  await expect(checkout.getByText('Temporarily unavailable')).toBeVisible()
  await expect(checkPayment).toBeEnabled()
  await expect(checkout.getByRole('button', { name: 'Try again' })).toHaveCount(0)

  result = 'needs_review'
  await page.clock.fastForward(30_000)
  await expect(checkout.getByText('Temporarily unavailable')).toHaveCount(0)
  await expect(checkPayment).toBeEnabled()
  await expect(checkout.getByText(oldPayment.reference, { exact: false })).toBeVisible()
  await expect(checkout.getByRole('button', { name: 'Try again' })).toHaveCount(0)

  result = 'unknown'
  const checksBeforeUnknown = checks
  await page.clock.fastForward(30_000)
  await expect.poll(() => checks).toBe(checksBeforeUnknown + 1)
  await expect(checkPayment).toBeEnabled()
  await expect(checkout.getByText(oldPayment.reference, { exact: false })).toBeVisible()
  await expect(checkout.getByRole('button', { name: 'Try again' })).toHaveCount(0)

  await checkout.getByRole('button', { name: 'Close', exact: true }).last().click()
  const checksBeforeClose = checks
  await page.clock.fastForward(60_000)
  expect(checks).toBe(checksBeforeClose)
  await buy.click()
  await expect(status).toBeVisible()
  await expect.poll(() => checks).toBe(checksBeforeClose + 1)
  await expect(checkPayment).toBeEnabled()
  result = 'failed'
  await page.clock.fastForward(30_000)
  await expect(checkout.getByText('Transaction expired. You can try again.')).toBeVisible()
  await expect(checkout.getByLabel('Mobile-money number')).toHaveValue(oldPayment.payer_msisdn)
  expect(submissions).toBe(0)
  await checkout.getByRole('button', { name: 'Try again' }).click()
  await expect(checkout.getByText('BKP-FRESH123456', { exact: false })).toBeVisible()
  await expect(timer).toBeVisible()
  expect(submissions).toBe(1)
})
