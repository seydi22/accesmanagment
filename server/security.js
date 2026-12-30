import crypto from 'node:crypto'

export const SESSION_TTL_MS = 30 * 60 * 1000
const AAD = Buffer.from('moov-access-session-v1')

let cachedKey = null

function sessionKey() {
  if (cachedKey) return cachedKey
  const secret = String(process.env.SESSION_SECRET || '')
  if (secret.length >= 32) {
    cachedKey = crypto.createHash('sha256').update(secret).digest()
    return cachedKey
  }
  if (secret) throw new Error('SESSION_SECRET doit contenir au moins 32 caractères.')
  if (process.env.VERCEL) throw new Error('SESSION_SECRET est obligatoire sur Vercel.')
  // Clé propre au processus : les sessions tombent au redémarrage du conteneur.
  cachedKey = crypto.randomBytes(32)
  return cachedKey
}

export function assertSessionKey() {
  sessionKey()
}

export function sealSession(session, now = Date.now()) {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', sessionKey(), iv)
  cipher.setAAD(AAD)
  const body = JSON.stringify({ ...session, expiresAt: now + SESSION_TTL_MS })
  const data = Buffer.concat([cipher.update(body, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url')
}

export function openSession(value, now = Date.now()) {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    const raw = Buffer.from(value, 'base64url')
    if (raw.length <= 28) return null
    const decipher = crypto.createDecipheriv('aes-256-gcm', sessionKey(), raw.subarray(0, 12))
    decipher.setAAD(AAD)
    decipher.setAuthTag(raw.subarray(12, 28))
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
    const session = JSON.parse(text)
    if (!session || typeof session.shortCode !== 'string' || !session.shortCode.trim()) return null
    if (!(Number(session.expiresAt) > now)) return null
    return session
  } catch {
    return null
  }
}

// Compteurs en mémoire. Les visiteurs partagent l'adresse de la passerelle,
// donc les limites portent sur l'organisation et le numéro visé.
export function createLimiter(now = Date.now) {
  const buckets = new Map()
  let lastSweep = now()

  function current(key, windowMs, time) {
    const bucket = buckets.get(key)
    if (bucket && time - bucket.start < bucket.windowMs) return bucket
    const fresh = { start: time, windowMs, count: 0 }
    buckets.set(key, fresh)
    return fresh
  }

  // rules: [[key, max, windowMs], ...]. Tout ou rien.
  return function consume(rules) {
    const time = now()
    if (time - lastSweep > 60000) {
      lastSweep = time
      for (const [key, bucket] of buckets) {
        if (time - bucket.start >= bucket.windowMs) buckets.delete(key)
      }
    }
    const entries = rules.map(([key, max, windowMs]) => ({ bucket: current(key, windowMs, time), max }))
    const blocked = entries.find(({ bucket, max }) => bucket.count >= max)
    if (blocked) return Math.max(1, Math.ceil((blocked.bucket.start + blocked.bucket.windowMs - time) / 1000))
    for (const { bucket } of entries) bucket.count += 1
    return 0
  }
}

export function logSafe(value, max = 80) {
  return String(value ?? '').replace(/[^\w.:@-]/g, '_').slice(0, max)
}
