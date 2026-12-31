import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import { prisma } from '../database/prisma.js'
import type { SendMonthlyReport } from './cloudflare-email.js'
import { closedReportMonth, lastClosedReportPeriod } from './inventory-report.js'
import { prepareMonthlyReportEmail } from './monthly-report-email.js'

const checkInterval = 60_000
const retryInterval = 15 * checkInterval
const deliveryLogSchema = z.object({
  completedThrough: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/),
  deliveries: z.record(z.guid(), z.enum(['accepted', 'rejected', 'unknown'])),
})
type DeliveryLog = z.infer<typeof deliveryLogSchema>

async function saveDeliveryLog(path: string, log: DeliveryLog) {
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify(log), { mode: 0o600, flag: 'wx' })
    await rename(temporary, path)
  } finally {
    await unlink(temporary).catch(() => undefined)
  }
}

async function loadDeliveryLog(path: string, closedMonth: string): Promise<DeliveryLog> {
  try {
    return deliveryLogSchema.parse(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const log: DeliveryLog = { completedThrough: closedMonth, deliveries: {} }
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    // La primera activación espera el próximo cierre mensual.
    await writeFile(path, JSON.stringify(log), { mode: 0o600, flag: 'wx' })
    return log
  }
}

export async function sendClosedMonthlyReports(path: string, send: SendMonthlyReport, now = new Date(), isStopping = () => false) {
  const latestClosedMonth = lastClosedReportPeriod(now).month
  const log = await loadDeliveryLog(path, latestClosedMonth)
  while (!isStopping() && log.completedThrough < latestClosedMonth) {
    const nextMonth = closedReportMonth(log.completedThrough).end
    nextMonth.setUTCDate(nextMonth.getUTCDate() + 1)
    const month = nextMonth.toISOString().slice(0, 7)

    const recipients = await prisma.usuarios.findMany({
      where: { activo: true },
      select: { id: true, email: true, nombres: true },
      orderBy: { id: 'asc' },
    })
    const pending = recipients.filter(recipient => !log.deliveries[recipient.id])
    if (pending.length) {
      const message = await prepareMonthlyReportEmail(closedReportMonth(month))
      for (const recipient of pending) {
        if (isStopping()) return
        // Si se interrumpe la respuesta de Cloudflare, un reinicio no reenvía ese correo.
        log.deliveries[recipient.id] = 'unknown'
        await saveDeliveryLog(path, log)
        try {
          log.deliveries[recipient.id] = await send({
            to: recipient.email,
            subject: message.subject,
            text: message.messageFor(recipient.nombres),
            attachments: message.attachments,
          })
        } catch (error) {
          delete log.deliveries[recipient.id]
          await saveDeliveryLog(path, log)
          throw error
        }
        await saveDeliveryLog(path, log)
      }
    }
    const outcomes = Object.values(log.deliveries)
    console.info(`[reportes] ${month}: ${outcomes.filter(value => value === 'accepted').length} aceptados por Cloudflare, ${outcomes.filter(value => value === 'rejected').length} rechazados, ${outcomes.filter(value => value === 'unknown').length} sin confirmación.`)
    log.completedThrough = month
    log.deliveries = {}
    await saveDeliveryLog(path, log)
  }
}

export function startMonthlyReportScheduler(path: string, send: SendMonthlyReport) {
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  let running = check()

  async function check() {
    let delay = checkInterval
    try {
      await sendClosedMonthlyReports(path, send, new Date(), () => stopped)
    } catch (error) {
      delay = retryInterval
      const message = error instanceof Error && error.message.startsWith('Cloudflare Email Sending')
        ? error.message : 'No se pudo consultar o guardar el cierre mensual.'
      console.error(`[reportes] ${message} Se reintentará en 15 minutos.`)
    } finally {
      if (!stopped) timer = setTimeout(() => { running = check() }, delay).unref()
    }
  }

  return async () => {
    stopped = true
    clearTimeout(timer)
    await running
  }
}
