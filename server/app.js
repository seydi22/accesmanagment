import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { changeOrgOperatorStatus, createOrgOperator, listOrganizationOperators, sendOperatorOtp } from './cps.js'
import { queryStaffMenus, updateStaffMenus } from './menus.js'
import { resolveConnectedOrganization } from './sso.js'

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

function extractToken(req) {
  const authorization = req.get('authorization') || ''
  const bearer = authorization.replace(/^Bearer\s+/i, '')
  return pickToken(req.body) || pickToken(req.query) || pickToken(req.get('x-sso-token')) || pickToken(bearer)
}

function readCookie(req) {
  const raw = req.headers.cookie || ''
  for (const part of raw.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === 'h5_sid') return decodeURIComponent(rest.join('='))
  }
  return ''
}

function readSession(req) {
  const raw = readCookie(req)
  if (!raw) return null
  try {
    const data = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
    if (!data || typeof data.token !== 'string' || !data.token.trim()) return null
    return data
  } catch {
    return null
  }
}

function readLanguage(req) {
  const body = req.body && typeof req.body === 'object' ? req.body : {}
  return normalizeLanguage(body.language || body.Language || req.query?.language || req.query?.Language)
}

function writeSession(res, req, session) {
  const payload = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url')
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https'
  const cookie = [
    `h5_sid=${payload}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=1800',
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')
  res.setHeader('Set-Cookie', cookie)
}

function sessionResponse(session) {
  const { token, createdAt, via, language } = session
  return {
    authenticated: true,
    validatedWithHuawei: Boolean(session.validatedWithHuawei && session.shortCode),
    shortCode: session.shortCode || '',
    identityType: session.identityType || '',
    nickName: session.nickName || '',
    receivedAt: createdAt,
    via,
    language: language || 'fr',
    tokenHint: token.length <= 6 ? '····' : `${token.slice(0, 3)}···${token.slice(-2)}`,
  }
}

function organizationOf(req) {
  return readSession(req)?.shortCode || ''
}

export function createApp({ root, isProd, vite = null }) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })
  app.use(express.json({ limit: '32kb' }))
  app.use(express.urlencoded({ extended: false, limit: '32kb' }))
  app.use(express.text({ type: 'text/plain', limit: '8kb' }))

  async function cpsRoute(res, action) {
    try {
      const result = await action()
      const { status, raw, ...body } = result
      void raw
      res.status(status || (result.ok ? 200 : 422)).json(body)
    } catch (error) {
      console.error('[CPS]', error.message)
      res.status(error.status || 500).json({
        ok: false,
        error: error.code,
        message: error.message || 'Le service Moov Money est indisponible.',
      })
    }
  }

  app.get('/api/operators', (req, res) => {
    cpsRoute(res, () => listOrganizationOperators(organizationOf(req)))
  })

  app.post('/api/operators/otp', (req, res) => {
    const { shortCode, ...body } = req.body || {}
    void shortCode
    cpsRoute(res, () => sendOperatorOtp(body))
  })

  app.post('/api/operators', (req, res) => {
    const { shortCode, ...body } = req.body || {}
    void shortCode
    cpsRoute(res, () => createOrgOperator({ ...body, shortCode: organizationOf(req) }))
  })

  app.post('/api/operators/status', (req, res) => {
    const { shortCode, ...body } = req.body || {}
    void shortCode
    cpsRoute(res, () => changeOrgOperatorStatus({ ...body, shortCode: organizationOf(req) }))
  })

  app.get('/api/operators/:msisdn/menus', (req, res) => {
    const session = readSession(req)
    const language = normalizeLanguage(req.query?.language)
    cpsRoute(res, () => queryStaffMenus(session, req.params.msisdn, language))
  })

  app.post('/api/operators/menus', (req, res) => {
    const session = readSession(req)
    const body = req.body || {}
    const language = normalizeLanguage(body.language)
    cpsRoute(res, () => updateStaffMenus(session, body.msisdn, language, body.menus))
  })

  function logLaunchQuery(query) {
    const source = query && typeof query === 'object' ? query : {}
    const parts = Object.keys(source).sort().map((key) => {
      const value = String(source[key] ?? '')
      if (key.toLowerCase() === 'token') {
        const kind = value.startsWith('InApp:') ? 'InApp' : 'présent'
        return `token=${kind}, ${value.length} caractères`
      }
      return `${key}=${value.slice(0, 200)}`
    })
    console.log(`[SSO] Paramètres du lien : ${parts.join(' | ') || 'aucun'}`)
  }

  app.post('/api/session', async (req, res) => {
    const token = pickToken(req.body) || pickToken(req.query)
    const appId = String((req.body && req.body.appId) || req.query?.appId || req.query?.appid || '').trim()
    logLaunchQuery(req.body && req.body.query)
    console.log(`[SSO] Ouverture appId=${appId || 'absent'}`)
    if (!token) {
      res.status(400).json({ authenticated: false, message: 'Jeton manquant.' })
      return
    }
    try {
      const identity = await resolveConnectedOrganization({ accessToken: token, appId })
      const session = {
        token,
        language: readLanguage(req),
        via: 'URL',
        createdAt: Date.now(),
        validatedWithHuawei: true,
        merchantAppId: appId,
        ...identity,
      }
      writeSession(res, req, session)
      console.log(`[SSO] Organisation connectée ${identity.shortCode} appId=${appId} (${identity.identityType || 'type inconnu'}) identityId=${identity.identityId ? 'présent' : 'absent'} initiator=${identity.walletOrgOperatorIdentityId || identity.identifier ? 'présent' : 'absent'}.`)
      res.json(sessionResponse(session))
    } catch (error) {
      console.error('[SSO]', error.message)
      res.status(error.status || 502).json({
        authenticated: false,
        error: error.code,
        message: error.message || 'La session partner app n’a pas pu être vérifiée.',
      })
    }
  })

  app.get('/api/session', (req, res) => {
    const session = readSession(req)
    if (!session) {
      res.json({ authenticated: false })
      return
    }
    res.json(sessionResponse(session))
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

  function captureAndServe(req, res, next) {
    const token = extractToken(req)
    console.log(token ? `[SSO] ${req.method} / reçu avec un jeton. La page HTML est servie.` : `[SSO] ${req.method} / reçu sans jeton. La page HTML est servie.`)
    sendApp(req, res, next)
  }

  // Le partner app ouvre le H5 avec le jeton dans l’URL.
  // Le navigateur l’envoie à /api/session, qui interroge Huawei puis pose le cookie.
  app.post('/', captureAndServe)
  app.get('/', captureAndServe)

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
