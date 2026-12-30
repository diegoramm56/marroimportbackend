import { Router, type Response } from 'express'
import { z } from 'zod'
import { requireSession } from '../middleware/require-session.js'
import { inventoryReportPdf } from '../reports/inventory-pdf.js'
import { currentReportPeriod, loadInventoryReport, type ReportPeriod } from '../reports/inventory-report.js'
import { inventoryReportXlsx } from '../reports/inventory-workbook.js'

export const reportsRouter = Router()

const reportDate = z.iso.date().refine(date => !date.startsWith('0000-'))
const reportFormatQuery = z.object({ formato: z.enum(['xlsx', 'pdf']).default('xlsx') })
const dateRangeQuery = reportFormatQuery.extend({ desde: reportDate, hasta: reportDate })
type ReportFormat = z.infer<typeof reportFormatQuery>['formato']

async function sendInventoryReport(response: Response, period: ReportPeriod, filename: string, format: ReportFormat) {
  const report = await loadInventoryReport(period)
  const file = format === 'pdf' ? inventoryReportPdf(report) : inventoryReportXlsx(report)
  const mime = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  response.set('Cache-Control', 'no-store')
  response.set('Access-Control-Expose-Headers', 'Content-Disposition')
  response.attachment(`${filename}.${format}`).type(mime).send(file)
}

reportsRouter.get('/mensual', requireSession, async (request, response) => {
  const query = reportFormatQuery.safeParse(request.query)
  if (!query.success) {
    response.status(400).json({ message: 'Selecciona Excel o PDF para descargar el reporte.' })
    return
  }
  const period = currentReportPeriod()
  await sendInventoryReport(response, period, `marro-import-reporte-mensual-${period.month}`, query.data.formato)
})

reportsRouter.get('/intervalo', requireSession, async (request, response) => {
  const query = dateRangeQuery.safeParse(request.query)
  if (!query.success) {
    response.status(400).json({ message: 'Selecciona fechas válidas para Desde y Hasta y un formato de descarga.' })
    return
  }

  const { desde, hasta, formato } = query.data
  if (desde > hasta) {
    response.status(400).json({ message: 'La fecha Hasta debe ser igual o posterior a la fecha Desde.' })
    return
  }

  const period = { start: new Date(`${desde}T00:00:00.000Z`), end: new Date(`${hasta}T00:00:00.000Z`) }
  await sendInventoryReport(response, period, `marro-import-reporte-intervalo-${desde}-a-${hasta}`, formato)
})
