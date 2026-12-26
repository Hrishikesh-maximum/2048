import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'

const API_ROUTE_MAP: Record<string, string> = {
  '/api/health': '/api/health.ts',
  '/api/auth/login': '/api/auth/login.ts',
  '/api/auth/google': '/api/auth/google.ts',
  '/api/auth/google/callback': '/api/auth/google/callback.ts',
  '/api/auth/me': '/api/auth/me.ts',
  '/api/auth/logout': '/api/auth/logout.ts',
  '/api/scores': '/api/scores.ts',
  '/api/stats': '/api/stats.ts',
  '/api/profile': '/api/profile.ts',
}

function localApiPlugin(): Plugin {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      // Load all .env variables into process.env for local MySQL API routes
      const env = loadEnv('development', process.cwd(), '')
      for (const [key, value] of Object.entries(env)) {
        if (process.env[key] === undefined) {
          process.env[key] = value
        }
      }

      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0]
        if (!Object.hasOwn(API_ROUTE_MAP, pathname)) {
          next()
          return
        }
        const target = API_ROUTE_MAP[pathname]

        try {
          const mod = await server.ssrLoadModule(path.posix.normalize(target))
          if (typeof mod.default === 'function') {
            await mod.default(req, res)
            return
          }
          res.statusCode = 500
          res.end(JSON.stringify({ ok: false, error: 'Invalid API handler' }))
        } catch (err) {
          console.error('Local API error:', err)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: 'Internal server error' }))
          }
        }
      })
    },
  }
}

function stampServiceWorkerPlugin(): Plugin {
  return {
    name: 'stamp-service-worker-version',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist')
      const swPath = path.join(distDir, 'sw.js')
      if (!fs.existsSync(swPath)) return

      const assetsDir = path.join(distDir, 'assets')
      const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).sort() : []
      const indexHtml = fs.existsSync(path.join(distDir, 'index.html'))
        ? fs.readFileSync(path.join(distDir, 'index.html'), 'utf8')
        : ''
      const versionHash = crypto
        .createHash('sha256')
        .update(indexHtml)
        .update(assetFiles.join(','))
        .digest('hex')
        .slice(0, 10)

      const rawSw = fs.readFileSync(swPath, 'utf8')
      fs.writeFileSync(swPath, rawSw.replace('__SW_CACHE_VERSION__', versionHash), 'utf8')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    localApiPlugin(),
    stampServiceWorkerPlugin(),
  ],
})
