import http from 'http'
import { createApp } from './app.js'
import { connectDB, disconnectDB } from './config/db.js'
import { config } from './config/index.js'
import { ensureTeams } from './config/defaultTeams.js'
import { initSocket } from './sockets/index.js'
import { startHeartbeat } from './sockets/events.js'

async function main() {
  await connectDB()
  console.log('[DB] connected to MongoDB')

  const { created, existing } = await ensureTeams()
  console.log(`[DB] teams ensured (${created} created, ${existing} already present)`)

  const app = createApp()
  const server = http.createServer(app)
  initSocket(server)
  startHeartbeat()

  server.listen(config.port, () => {
    console.log(`[API] backend running on http://localhost:${config.port}`)
    console.log(`[API] client origin: ${config.clientUrl}`)
  })

  const shutdown = async () => {
    console.log('\n[API] shutting down...')
    server.close(async () => {
      await disconnectDB()
      process.exit(0)
    })
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error('[API] fatal startup error:', err)
  process.exit(1)
})
