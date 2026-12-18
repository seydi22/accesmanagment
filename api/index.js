import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from '../server/env.js'
import { createApp } from '../server/app.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
loadEnv(path.join(root, '.env'))

const app = createApp({ root, isProd: true })

export default app
