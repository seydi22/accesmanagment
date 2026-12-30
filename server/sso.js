import crypto from 'node:crypto'
import https from 'node:https'

let fabricToken = null

function ssoConfig() {
  const required = ['SSO_TOKEN_URL', 'SSO_AUTH_URL', 'SSO_APP_KEY', 'SSO_APP_SECRET', 'SSO_PRIVATE_KEY_BASE64']
  const missing = required.filter((key) => !process.env[key])
  if (missing.length) {
    const error = new Error(`Configuration SSO incomplète : ${missing.join(', ')}`)
    error.status = 500
    error.code = 'error.ssoConfig'
    throw error
  }
  return {
    tokenUrl: process.env.SSO_TOKEN_URL,
    authUrl: process.env.SSO_AUTH_URL,
    appKey: process.env.SSO_APP_KEY,
    appSecret: process.env.SSO_APP_SECRET,
    privateKey: process.env.SSO_PRIVATE_KEY_BASE64,
    ca: process.env.SSO_TLS_CA_BASE64 ? Buffer.from(process.env.SSO_TLS_CA_BASE64, 'base64') : undefined,
  }
}

function postJson(url, headers, body) {
  const cfg = ssoConfig()
  const payload = JSON.stringify(body)
  const target = new URL(url)
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port,
        path: `${target.pathname}${target.search}`,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
        rejectUnauthorized: true,
        ca: cfg.ca,
        timeout: 20000,
      },
      (response) => {
        let data = ''
        response.on('data', (chunk) => {
          data += chunk
        })
        response.on('end', () => {
          let parsed = null
          try {
            parsed = JSON.parse(data)
          } catch {
            parsed = null
          }
          resolve({ status: response.statusCode || 502, parsed, text: data })
        })
      },
    )
    request.on('timeout', () => {
      request.destroy()
      const error = new Error('Le service d’identification Moov Money est injoignable.')
      error.status = 502
      error.code = 'error.unreachable'
      reject(error)
    })
    request.on('error', (cause) => {
      console.error('[SSO] Connexion impossible :', cause.code || cause.message)
      const error = new Error('Le service d’identification Moov Money est injoignable.')
      error.status = 502
      error.code = 'error.unreachable'
      error.cause = cause
      reject(error)
    })
    request.write(payload)
    request.end()
  })
}

function huaweiText(response) {
  const raw = String(response?.text || '').trim()
  const parsed = response?.parsed && typeof response.parsed === 'object' ? response.parsed : null
  if (!parsed) return raw.slice(0, 4000)
  const copy = JSON.parse(JSON.stringify(parsed))
  const hide = (record) => {
    if (!record || typeof record !== 'object') return
    for (const key of ['token', 'appSecret', 'access_token', 'sign']) {
      if (record[key]) record[key] = '[masqué]'
    }
    hide(record.biz_content)
  }
  hide(copy)
  return JSON.stringify(copy, null, 2).slice(0, 4000)
}

function rejectHuawei(response, url, appId) {
  const body = huaweiText(response) || '(corps vide)'
  console.error(`[SSO] appId=${appId || 'absent'}\n${url}\nHTTP ${response.status}\n${body}`)
  const error = new Error('Moov Money a refusé la demande.')
  error.status = 422
  error.code = 'error.huawei'
  throw error
}

function parseHuaweiDate(value) {
  const match = String(value || '').match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/)
  if (!match) return 0
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6]))
}

function nonce() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = crypto.randomBytes(32)
  return [...bytes].map((value) => alphabet[value % alphabet.length]).join('')
}

function signRequest(fields, privateKeyBase64) {
  const cfg = ssoConfig()
  const raw = Object.keys(fields)
    .filter((key) => fields[key] !== undefined && fields[key] !== null && String(fields[key]) !== '')
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('&')
  const key = crypto.createPrivateKey({
    key: Buffer.from(privateKeyBase64 || cfg.privateKey, 'base64'),
    format: 'der',
    type: 'pkcs8',
  })
  return crypto
    .sign('sha256', Buffer.from(raw), {
      key,
      padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
      saltLength: crypto.constants.RSA_PSS_SALTLEN_DIGEST,
    })
    .toString('base64')
}

async function fabricAuthorization() {
  const now = Date.now()
  if (fabricToken && fabricToken.expiresAt - 60_000 > now) return fabricToken.value
  const cfg = ssoConfig()
  const response = await postJson(cfg.tokenUrl, { 'X-APP-Key': cfg.appKey }, { appSecret: cfg.appSecret })
  const token = response.parsed?.token
  if (response.status !== 200 || !token) rejectHuawei(response, cfg.tokenUrl, '')
  const expiresAt = parseHuaweiDate(response.parsed.expirationDate) || now + 50 * 60 * 1000
  fabricToken = { value: token, expiresAt }
  return token
}

export async function resolveConnectedOrganization({ accessToken, appId }) {
  const token = String(accessToken || '').trim()
  const applicationId = String(appId || '').trim()
  if (!token) {
    const error = new Error('Jeton manquant.')
    error.status = 400
    error.code = 'error.missingToken'
    throw error
  }
  if (!applicationId) {
    const error = new Error('L’identifiant d’application est absent de l’adresse.')
    error.status = 400
    error.code = 'error.missingAppId'
    throw error
  }

  const cfg = ssoConfig()
  const authorization = await fabricAuthorization()
  const fields = {
    access_token: token,
    appid: applicationId,
    method: 'payment.authtoken',
    nonce_str: nonce(),
    resource_type: 'OpenId',
    timestamp: String(Math.floor(Date.now() / 1000)),
    trade_type: 'InApp',
    version: '1.0',
  }
  const response = await postJson(
    cfg.authUrl,
    { 'X-APP-Key': cfg.appKey, Authorization: authorization },
    {
      timestamp: fields.timestamp,
      method: fields.method,
      nonce_str: fields.nonce_str,
      sign_type: 'SHA256WithRSA',
      sign: signRequest(fields),
      version: fields.version,
      biz_content: {
        access_token: fields.access_token,
        trade_type: fields.trade_type,
        appid: fields.appid,
        resource_type: fields.resource_type,
      },
    },
  )
  const body = response.parsed || {}
  const identity = body.biz_content && typeof body.biz_content === 'object' ? body.biz_content : {}
  const presentKeys = Object.keys(identity).filter((key) => String(identity[key] ?? '').trim())
  console.log(`[SSO] Champs identité : ${presentKeys.join(', ') || 'aucun'}`)
  const shortCode = String(identity.shortCode || '').trim()
  if (String(body.code) !== '0' || !shortCode) rejectHuawei(response, cfg.authUrl, applicationId)
  return {
    shortCode,
    identityId: String(identity.identityId || '').trim(),
    identityType: identity.identityType || '',
    nickName: identity.nickName || '',
    walletIdentityId: String(identity.walletIdentityId || '').trim(),
    identifier: String(identity.identifier || '').trim(),
    walletOrgOperatorIdentityId: String(identity.walletOrgOperatorIdentityId || '').trim(),
  }
}

function paymentRoot() {
  const authUrl = process.env.SSO_AUTH_URL || ''
  const marker = '/auth/authToken'
  const index = authUrl.indexOf(marker)
  return index >= 0 ? authUrl.slice(0, index) : authUrl.replace(/\/[^/]*$/, '')
}

function signedValue(value) {
  if (Array.isArray(value) || (value && typeof value === 'object')) return undefined
  return String(value).trim()
}

export async function callSignedApi({ path, method, biz }) {
  const cfg = ssoConfig()
  const authorization = await fabricAuthorization()
  const flat = {}
  for (const [key, value] of Object.entries(biz || {})) {
    const signed = signedValue(value)
    if (signed === undefined || signed === '') continue
    flat[key] = signed
  }
  const fields = {
    ...flat,
    method,
    nonce_str: nonce(),
    timestamp: String(Math.floor(Date.now() / 1000)),
    version: '1.0',
  }
  const url = `${paymentRoot()}${path}`
  const response = await postJson(
    url,
    { 'X-APP-Key': cfg.appKey, Authorization: authorization },
    {
      timestamp: fields.timestamp,
      method,
      nonce_str: fields.nonce_str,
      sign_type: 'SHA256withRSA',
      sign: signRequest(fields, process.env.SSO_MENU_PRIVATE_KEY_BASE64),
      version: fields.version,
      biz_content: biz,
    },
  )
  const body = response.parsed || {}
  if (response.status !== 200 || String(body.code) !== '0') rejectHuawei(response, url, biz?.appid || '')
  return body
}
