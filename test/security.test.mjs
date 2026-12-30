import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.js'
import * as cps from '../server/cps.js'
import { SESSION_TTL_MS, createLimiter, openSession, sealSession } from '../server/security.js'

const calls = []
let server
let base

const record = (name) => async (input) => {
  calls.push({ name, input })
  return { ok: true, operators: [] }
}

before(async () => {
  process.env.CPS_SHORT_CODE = '999999'
  const app = createApp({
    root: '.',
    isProd: true,
    services: {
      listOrganizationOperators: record('list'),
      sendOperatorOtp: record('otp'),
      createOrgOperator: record('create'),
      changeOrgOperatorStatus: record('status'),
      queryStaffMenus: record('menus'),
      updateStaffMenus: record('saveMenus'),
      resolveConnectedOrganization: async ({ accessToken }) => {
        if (accessToken !== 'valid') throw Object.assign(new Error('détail interne'), { code: 'error.huawei', status: 422 })
        return { shortCode: '100200', identityId: 'id1' }
      },
    },
  })
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})
after(() => server.close())

function call(path, { body, cookie } = {}) {
  const headers = {}
  if (cookie) headers.cookie = cookie
  if (body) headers['content-type'] = 'application/json'
  return fetch(base + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) })
}

async function login() {
  const res = await call('/api/session', { body: { token: 'valid', appId: 'app' } })
  assert.equal(res.status, 200)
  return res.headers.get('set-cookie').split(';')[0]
}

const routes = [
  ['/api/operators'],
  ['/api/operators/otp', { msisdn: '46000000' }],
  ['/api/operators', { msisdn: '46000000' }],
  ['/api/operators/status', { msisdn: '46000000', status: '03' }],
  ['/api/operators/46000000/menus'],
  ['/api/operators/menus', { msisdn: '46000000' }],
]

test('toutes les routes refusent un appel sans session ou avec un ancien cookie', async () => {
  const legacy = `h5_sid=${Buffer.from(JSON.stringify({ token: 'x', shortCode: '100200' })).toString('base64url')}`
  for (const [path, body] of routes) {
    assert.equal((await call(path, { body })).status, 401, path)
    assert.equal((await call(path, { body, cookie: legacy })).status, 401, path)
  }
  assert.equal(calls.length, 0)
})

test('une session modifiée ou expirée est refusée', () => {
  const sealed = sealSession({ shortCode: '100200' }, 1000)
  assert.equal(openSession(sealed, 2000).shortCode, '100200')
  assert.equal(openSession(sealed, 1000 + SESSION_TTL_MS), null)
  const raw = Buffer.from(sealed, 'base64url')
  raw[raw.length - 1] ^= 1
  assert.equal(openSession(raw.toString('base64url'), 2000), null)
})

test('le service CPS ne se rabat plus sur une organisation par défaut', async () => {
  await assert.rejects(cps.listOrganizationOperators(''), { status: 401 })
  await assert.rejects(cps.changeOrgOperatorStatus({ msisdn: '46000000', status: '03' }), { status: 401 })
})

test('l’organisation vient uniquement de la session', async () => {
  const cookie = await login()
  assert.equal((await call('/api/operators/status', { cookie, body: { msisdn: '46000000', status: '03', shortCode: '555' } })).status, 200)
  assert.equal(calls.at(-1).input.shortCode, '100200')
})

test('les SMS sont limités', async () => {
  const cookie = await login()
  assert.equal((await call('/api/operators/otp', { cookie, body: { msisdn: '33612345678' } })).status, 400)
  assert.equal((await call('/api/operators/otp', { cookie, body: { msisdn: '46000001' } })).status, 200)
  assert.equal((await call('/api/operators/otp', { cookie, body: { msisdn: '46000001' } })).status, 429)
})

test('le limiteur se réinitialise après la fenêtre', () => {
  let time = 0
  const consume = createLimiter(() => time)
  assert.equal(consume([['k', 1, 1000]]), 0)
  assert.ok(consume([['k', 1, 1000]]) > 0)
  time = 1000
  assert.equal(consume([['k', 1, 1000]]), 0)
})

test('un refus Huawei ne divulgue aucun détail', async () => {
  const res = await call('/api/session', { body: { token: 'bad', appId: 'app' } })
  assert.equal(res.status, 401)
  assert.ok(!(await res.text()).includes('interne'))
})
