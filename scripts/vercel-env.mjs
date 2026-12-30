import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { loadEnv } from '../server/env.js'

const root = process.cwd()
loadEnv(path.join(root, '.env'))
const require = createRequire(import.meta.url)
const cli = require.resolve('vercel/dist/vc.js')
const secrets = new Set([
  'CPS_PASSWORD',
  'CPS_INITIATOR_SECURITY_CREDENTIAL',
  'SESSION_SECRET',
  'SSO_APP_SECRET',
  'SSO_PRIVATE_KEY_BASE64',
  'SSO_MENU_PRIVATE_KEY_BASE64',
])

const keys = []
for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) continue
  const eq = trimmed.indexOf('=')
  if (eq <= 0) continue
  const key = trimmed.slice(0, eq).trim()
  if (process.env[key]) keys.push(key)
}

for (const key of keys) {
  const args = [
    cli,
    'env',
    'add',
    key,
    'production,preview,development',
    '--project',
    'moov-access-management-h5',
    '--yes',
    '--force',
    secrets.has(key) ? '--sensitive' : '--no-sensitive',
  ]
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: root, windowsHide: true })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    child.stdin.end(process.env[key])
    child.on('exit', (status) => {
      const safe = output.replace(/[A-Za-z0-9+/]{40,}={0,2}/g, '[redacted]')
      process.stdout.write(`${key} ${status}\n${safe}\n`)
      resolve(status ?? 1)
    })
  })
  if (code !== 0) process.exit(code)
}
