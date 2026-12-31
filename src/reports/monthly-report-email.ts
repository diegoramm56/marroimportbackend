import { inventoryReportPdf } from './inventory-pdf.js'
import { inventoryReportTotals, lastClosedReportPeriod, loadInventoryReport } from './inventory-report.js'
import { inventoryReportXlsx } from './inventory-workbook.js'

const formatDate = new Intl.DateTimeFormat('es-GT', { timeZone: 'UTC', dateStyle: 'short' })
const currency = new Intl.NumberFormat('es-GT', { style: 'currency', currency: 'GTQ' })

export async function prepareMonthlyReportEmail(period: ReturnType<typeof lastClosedReportPeriod>) {
  const report = await loadInventoryReport(period)
  const totals = inventoryReportTotals(report)
  const filename = `marro-import-reporte-mensual-${period.month}`
  const subject = `Marro Import | Resumen mensual de ${period.monthLabel}`
  const periodLabel = `Del ${formatDate.format(period.start)} al ${formatDate.format(period.end)}`
  const summary = [
    `Motos compradas · ${totals.countPurchases}`,
    `Compras · ${currency.format(totals.purchases.toNumber())}`,
    `Gastos registrados · ${currency.format(totals.expenses.toNumber())}`,
    `Inversión del mes · ${currency.format(totals.purchases.plus(totals.expenses).toNumber())}`,
    `Motos vendidas · ${totals.countSales}`,
    `Monto real de ventas · ${currency.format(totals.sales.toNumber())}`,
    `Inversión de motos vendidas · ${currency.format(totals.costSold.toNumber())}`,
    totals.countSales ? `Ganancia o pérdida realizada · ${currency.format(totals.profit.toNumber())}` : 'El mes cerró sin ventas completadas.',
  ].join('\n')

  const attachments = [
    { filename: `${filename}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: inventoryReportXlsx(report) },
    { filename: `${filename}.pdf`, contentType: 'application/pdf', content: inventoryReportPdf(report) },
  ]
  return {
    subject,
    attachments,
    messageFor(names: string) {
      const firstName = names.trim().split(/\s+/)[0]
      const greeting = firstName ? `Hola, ${firstName}.` : 'Hola.'
      return `${greeting}\n\nTe compartimos el cierre mensual de Marro Import.\n${periodLabel}\n\n${summary}\n\nAdjuntamos el informe en Excel y PDF con el detalle por motocicleta.\n\nSaludos,\nEquipo de Marro Import`
    },
  }
}
