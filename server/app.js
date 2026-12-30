import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import * as cps from './cps.js'
import * as menus from './menus.js'
import * as sso from './sso.js'
import { SESSION_TTL_MS, assertSessionKey, createLimiter, logSafe, openSession, sealSession } from './security.js'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

const TOKEN_KEYS = [
  'token',
  'Token',
  'access_token',
  'accessToken',
  'ssoToken',
  'sso_token',
  'sessionToken',
  'authToken',
]

function normalizeLanguage(value) {
  const code = String(value || '').trim().toLowerCase().replace('_', '-').slice(0, 2)
  return code === 'en' ? 'en' : 'fr'
}

function bodyOf(req) {
  return req.body && typeof req.body === 'object' ? req.body : {}
}

function pickToken(bag) {
  if (!bag) return null
  if (typeof bag === 'string') {
    const value = bag.trim()
    return value || null
  }
  if (typeof bag !== 'object') return null
  for (const key of TOKEN_KEYS) {
    const value = bag[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

function readCookie(req) {
  const raw = req.headers.cookie || ''
  for (const part of raw.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === 'h5_sid') return rest.join('=')
  }
  return ''
}

function readSession(req) {
  return openSession(readCookie(req))
}

function writeSession(res, req, session) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https'
  const cookie = [
    `h5_sid=${session ? sealSession(session) : ''}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${session ? SESSION_TTL_MS / 1000 : 0}`,
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
  res.setHeader('Set-Cookie', cookie)
}

function sessionResponse(session) {
  return {
    authenticated: true,
    validatedWithHuawei: true,
    shortCode: session.shortCode,
    identityType: session.identityType || '',
    nickName: session.nickName || '',
    receivedAt: session.createdAt,
    language: session.language || 'fr',
  }
}

function allowedAppIds() {
  return String(process.env.SSO_ALLOWED_APP_IDS || '').split(',').map((id) => id.trim()).filter(Boolean)
}

export function createApp({ root, isProd, vite = null, services = {} }) {
  const { changeOrgOperatorStatus, createOrgOperator, listOrganizationOperators, sendOperatorOtp } = { ...cps, ...services }
  const { queryStaffMenus, updateStaffMenus } = { ...menus, ...services }
  const resolveConnectedOrganization = services.resolveConnectedOrganization || sso.resolveConnectedOrganization
  const consume = createLimiter()
  assertSessionKey()

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use((_req, res, next) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    next()
  })
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'POST' && !req.is('application/json')) {
      res.status(415).json({ ok: false, message: 'Requête invalide.' })
      return
    }
    next()
  })
  app.use(express.json({ limit: '32kb' }))
  app.use(express.urlencoded({ extended: false, limit: '32kb' }))

  function limited(res, rules) {
    const retryAfter = consume(rules)
    if (!retryAfter) return false
    res.setHeader('Retry-After', String(retryAfter))
    res.status(429).json({ ok: false, error: 'error.tooMany', message: 'Trop de demandes. Réessayez plus tard.' })
    return true
  }

  async function cpsRoute(res, action) {
    try {
      const result = await action()
      const { status, raw, ...body } = result
      void raw
      res.status(status || (result.ok ? 200 : 422)).json(body)
    } catch (error) {
      console.error('[CPS]', error.message)
      const known = error.status && error.code && error.code !== 'error.ssoConfig'
      res.status(known ? error.status : 500).json({
        ok: false,
        error: known ? error.code : '',
        message: known ? error.message : 'Le service Moov Money est indisponible.',
      })
    }
  }

  app.use('/api/operators', (req, res, next) => {
    const session = readSession(req)
    if (!session) {
      res.status(401).json({ ok: false, error: 'error.sessionRequired', message: 'Ouvrez le mini-programme depuis l’application.' })
      return
    }
    if (limited(res, [[`api:${session.shortCode}`, 120, MINUTE]])) return
    req.session = session
    next()
  })

  function audit(req, action, target) {
    console.log(`[AUDIT] ${new Date().toISOString()} org=${logSafe(req.session.shortCode)} operateur=${logSafe(req.session.walletOrgOperatorIdentityId) || '-'} action=${action} cible=${logSafe(target)}`)
  }

  app.get('/api/operators', (req, res) => {
    cpsRoute(res, () => listOrganizationOperators(req.session.shortCode))
  })

  app.post('/api/operators/otp', (req, res) => {
    const msisdn = cps.toLocalMsisdn(bodyOf(req).msisdn)
    if (!msisdn) {
      res.status(400).json({ ok: false, error: 'error.msisdnServer', message: 'Le MSISDN doit contenir 8 chiffres.' })
      return
    }
    const org = req.session.shortCode
    if (limited(res, [
      [`otp-wait:${msisdn}`, 1, 30 * 1000],
      [`otp-num:${msisdn}`, 5, HOUR],
      [`otp-org:${org}`, 10, HOUR],
      ['otp-all', 200, HOUR],
    ])) return
    audit(req, 'otp', msisdn)
    cpsRoute(res, () => sendOperatorOtp({ msisdn }))
  })

  app.post('/api/operators', (req, res) => {
    const { msisdn, firstName, nni, otp } = bodyOf(req)
    const org = req.session.shortCode
    const target = cps.toLocalMsisdn(msisdn) || 'invalide'
    if (limited(res, [[`create-num:${target}`, 5, 15 * MINUTE], [`create-org:${org}`, 15, HOUR]])) return
    audit(req, 'create', target)
    cpsRoute(res, () => createOrgOperator({ msisdn, firstName, nni, otp, shortCode: org }))
  })

  app.post('/api/operators/status', (req, res) => {
    const { msisdn, status } = bodyOf(req)
    audit(req, `status:${logSafe(status, 4)}`, msisdn)
    cpsRoute(res, () => changeOrgOperatorStatus({ msisdn, status, shortCode: req.session.shortCode }))
  })

  app.get('/api/operators/:msisdn/menus', (req, res) => {
    const language = normalizeLanguage(req.query?.language)
    cpsRoute(res, () => queryStaffMenus(req.session, req.params.msisdn, language))
  })

  app.post('/api/operators/menus', (req, res) => {
    const body = bodyOf(req)
    audit(req, 'menus', body.msisdn)
    cpsRoute(res, () => updateStaffMenus(req.session, body.msisdn, normalizeLanguage(body.language), body.menus))
  })

  app.post('/api/session', async (req, res) => {
    const body = bodyOf(req)
    const token = pickToken(body)
    const appId = typeof body.appId === 'string' ? body.appId.trim() : ''
    console.log(`[SSO] Ouverture appId=${logSafe(appId) || 'absent'}`)
    if (!token || token.length > 2048 || appId.length > 128) {
      res.status(400).json({ authenticated: false, error: 'error.session', message: 'Jeton manquant ou invalide.' })
      return
    }
    const allowed = allowedAppIds()
    if (allowed.length && !allowed.includes(appId)) {
      res.status(403).json({ authenticated: false, error: 'error.session', message: 'Application non autorisée.' })
      return
    }
    if (limited(res, [['session-all', 120, MINUTE]])) return
    try {
      const identity = await resolveConnectedOrganization({ accessToken: token, appId })
      const session = {
        language: normalizeLanguage(body.language),
        createdAt: Date.now(),
        merchantAppId: appId,
        ...identity,
      }
      writeSession(res, req, session)
      console.log(`[SSO] Organisation connectée ${logSafe(identity.shortCode)} appId=${logSafe(appId)} (${logSafe(identity.identityType) || 'type inconnu'}) identityId=${identity.identityId ? 'présent' : 'absent'} initiator=${identity.walletOrgOperatorIdentityId || identity.identifier ? 'présent' : 'absent'}.`)
      res.json(sessionResponse(session))
    } catch (error) {
      console.error('[SSO]', error.message)
      writeSession(res, req, null)
      const unreachable = error.code === 'error.unreachable'
      const missing = error.code === 'error.missingAppId'
      res.status(unreachable ? 502 : missing ? 400 : error.code === 'error.huawei' ? 401 : 500).json({
        authenticated: false,
        error: unreachable ? 'error.unreachable' : 'error.session',
        message: unreachable ? error.message : 'La session partner app n’a pas pu être vérifiée.',
      })
    }
  })

  app.get('/api/session', (req, res) => {
    const session = readSession(req)
    res.json(session ? sessionResponse(session) : { authenticated: false })
  })

  async function sendApp(_req, res, next) {
    try {
      if (!isProd) {
        const template = fs.readFileSync(path.join(root, 'index.html'), 'utf-8')
        const html = await vite.transformIndexHtml('/', template)
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html)
        return
      }
      res.set('Cache-Control', 'no-store')
      res.sendFile(path.join(root, 'dist', 'index.html'))
    } catch (error) {
      if (vite) vite.ssrFixStacktrace(error)
      next(error)
    }
  }

  // Le partner app ouvre le H5 avec le jeton dans l’URL.
  // Le navigateur l’envoie à /api/session, qui interroge Huawei puis pose le cookie.
  app.post('/', sendApp)
  app.get('/', sendApp)

  if (!isProd) {
    app.use(vite.middlewares)
  } else {
    app.use(express.static(path.join(root, 'dist'), { index: false }))
  }

  app.use((error, _req, res, _next) => {
    const status = error.status || error.statusCode || 500
    if (status >= 400 && status < 500) {
      res.status(status).json({ ok: false, message: 'Requête invalide.' })
      return
    }
    console.error(error)
    res.status(500).type('text/plain; charset=utf-8').send('Impossible de servir le mini-programme.')
  })

  return app
}
