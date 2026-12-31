import { app } from './app.js'
import { env, monthlyEmailConfig } from './config/env.js'
import { closeDatabase } from './database/prisma.js'
import { cloudflareReportSender } from './reports/cloudflare-email.js'
import { startMonthlyReportScheduler } from './reports/monthly-report-scheduler.js'

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`API disponible en http://localhost:${env.PORT}/api`)
})

const stopMonthlyReports = monthlyEmailConfig && startMonthlyReportScheduler(
  monthlyEmailConfig.MONTHLY_REPORT_EMAIL_STATE_FILE,
  cloudflareReportSender(monthlyEmailConfig.CLOUDFLARE_EMAIL_ACCOUNT_ID, monthlyEmailConfig.CLOUDFLARE_EMAIL_API_TOKEN),
)

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  console.log(`\n${signal} recibido; cerrando el servidor...`)
  const reportsStopped = stopMonthlyReports?.()

  server.close(async (error) => {
    if (error) {
      console.error('No se pudo cerrar el servidor:', error)
      process.exitCode = 1
    }

    await reportsStopped
    await closeDatabase()
    process.exit()
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
