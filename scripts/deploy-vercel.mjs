import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { loadEnv } from '../server/env.js'

const root = process.cwd()
loadEnv(path.join(root, '.env'))

const keys = []
for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) continue
  const eq = trimmed.indexOf('=')
  if (eq <= 0) continue
  const key = trimmed.slice(0, eq).trim()
  if (process.env[key]) keys.push(key)
}

const require = createRequire(import.meta.url)
const cli = require.resolve('vercel/dist/vc.js')
const args = [
  cli,
  'deploy',
  '--yes',
  '--logs',
  '--regions',
  'cdg1',
  '--project',
  'moov-access-management-h5',
  '--prod',
]
for (const key of keys) args.push('--env', `${key}=${process.env[key]}`)

const child = spawn(process.execPath, args, { cwd: root, windowsHide: true })
const redact = (chunk) => String(chunk).replace(/[A-Za-z0-9+/]{40,}={0,2}/g, '[redacted]')
child.stdout.on('data', (chunk) => process.stdout.write(redact(chunk)))
child.stderr.on('data', (chunk) => process.stderr.write(redact(chunk)))
child.on('exit', (code) => process.exit(code ?? 1))
