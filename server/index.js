import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from './env.js'
import { createApp } from './app.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
loadEnv(path.join(root, '.env'))
const isProd = process.argv.includes('--prod') || process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT) || 3000

let vite = null
if (!isProd) {
  const { createServer } = await import('vite')
  vite = await createServer({
    root,
    configFile: path.join(root, 'vite.config.js'),
    appType: 'custom',
    server: { middlewareMode: true },
  })
  vite.watcher.on('error', (error) => {
    console.warn(`[vite] surveillance ignorée : ${error.message}`)
  })
}

const app = createApp({ root, isProd, vite })

if (!process.env.VERCEL) {
  app.listen(port, '0.0.0.0', () => {
    console.log(`Mini-programme H5 : http://localhost:${port}`)
    console.log(isProd ? 'Mode production' : 'Mode développement')
  })
}
