import { app } from './app.js'
import { env } from './config/env.js'
import { closeDatabase } from './database/prisma.js'

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`API disponible en http://localhost:${env.PORT}/api`)
})

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  console.log(`\n${signal} recibido; cerrando el servidor...`)

  server.close(async (error) => {
    if (error) {
      console.error('No se pudo cerrar el servidor:', error)
      process.exitCode = 1
    }

    await closeDatabase()
    process.exit()
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
