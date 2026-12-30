import { Prisma } from '../generated/prisma/client.js'
import type { InventoryReport } from './inventory-report.js'
import { workbookXlsx, type Cell, type Sheet } from './xlsx.js'

const zero = new Prisma.Decimal(0)

function money(value: Prisma.Decimal | null, formula?: string): Cell {
  const cell = { value: value?.toNumber() ?? null, style: 'money' as const }
  return formula ? { ...cell, formula } : cell
}

function header(labels: string[]): Cell[] {
  return [null, ...labels.map(value => ({ value, style: 'header' as const }))]
}

function title(text: string): Cell[] {
  return [null, { value: text, style: 'title' }]
}

function stateLabel(state: string) {
  const labels: Record<string, string> = {
    ingresada: 'Ingresada', disponible: 'Disponible', en_reparacion: 'En reparación',
    reservada: 'Reservada', vendida: 'Vendida',
  }
  return labels[state] ?? state.replaceAll('_', ' ')
}

export function inventoryReportSheets(report: InventoryReport) {
  const { period, expenses, motorcycles } = report
  const monthLabel = period.monthLabel
  const scope = monthLabel ? 'del mes' : 'del intervalo'
  const expenseEnd = Math.max(6, expenses.length + 5)
  const motorcycleEnd = Math.max(6, motorcycles.length + 5)

  const totals = {
    purchases: zero, countPurchases: 0, expenses: zero, sales: zero, costSold: zero, profit: zero, countSales: 0,
  }
  const byMotorcycle: Cell[][] = motorcycles.map((item, index) => {
    const { motorcycle, purchase, sale } = item
    const row = index + 6
    const costSold = sale?.purchaseCost.plus(sale.repairCost) ?? null
    const profit = sale && costSold ? sale.price.minus(costSold) : null
    if (purchase) {
      totals.countPurchases += 1
      totals.purchases = totals.purchases.plus(purchase.cost)
    }
    totals.expenses = totals.expenses.plus(item.expenses)
    if (sale && costSold && profit) {
      totals.countSales += 1
      totals.sales = totals.sales.plus(sale.price)
      totals.costSold = totals.costSold.plus(costSold)
      totals.profit = totals.profit.plus(profit)
    }
    return [
      null, motorcycle.vin, motorcycle.lineas.modelos.marcas.nombre, motorcycle.lineas.nombre, motorcycle.anio,
      stateLabel(motorcycle.estado), purchase?.date ?? null, money(purchase?.cost ?? null),
      money(item.expenses, `ROUND(SUMIFS(Gastos!$I$6:$I$${expenseEnd},Gastos!$C$6:$C$${expenseEnd},B${row}),2)`),
      money(item.expenses.plus(purchase?.cost ?? zero), `ROUND(SUM(H${row}:I${row}),2)`),
      sale?.date ?? null, money(sale ? motorcycle.precio_publicado : null), money(sale?.price ?? null),
      money(sale?.purchaseCost ?? null), money(sale?.repairCost ?? null),
      money(costSold, `IF(K${row}="","",ROUND(SUM(N${row}:O${row}),2))`),
      money(profit, `IF(K${row}="","",ROUND(M${row}-P${row},2))`),
    ]
  })

  const detail: Sheet = {
    name: 'Por moto',
    widths: [2, 23, 17, 24, 9, 16, 15, 17, 17, 18, 15, 17, 17, 17, 17, 18, 18],
    filter: { firstRow: 5, firstColumn: 2 },
    freezeColumns: 2,
    tallRows: { 2: 25, 5: 34 },
    rows: [
      [], title('Compras, gastos y ventas por moto'), [null, 'Por moto'], [],
      header([
        'VIN', 'Marca', 'Línea', 'Año', 'Estado actual', `Compra ${scope}`, `Costo de compra ${scope}`, `Gastos ${scope}`,
        `Inversión ${scope}`, `Venta ${scope}`, 'Precio anunciado', 'Monto real de venta', 'Compra al vender',
        'Reparaciones al vender', 'Inversión al vender', 'Ganancia o pérdida',
      ]),
      ...(byMotorcycle.length ? byMotorcycle : [[]]),
    ],
  }
  const expenseDetail: Sheet = {
    name: 'Gastos',
    widths: [2, 15, 23, 17, 24, 18, 46, 20, 17],
    filter: { firstRow: 5, firstColumn: 2 },
    tallRows: { 2: 25, 5: 25 },
    rows: [
      [], title(monthLabel ? 'Gastos registrados en el mes' : 'Gastos registrados en el intervalo'), [null, 'Gastos'], [],
      header(['Fecha', 'VIN', 'Marca', 'Línea', 'Tipo', 'Trabajo o material', 'Fecha utilizada', 'Monto']),
      ...(expenses.length ? expenses.map(item => [
        null, item.date, item.motorcycle.vin, item.motorcycle.lineas.modelos.marcas.nombre, item.motorcycle.lineas.nombre,
        item.category, item.description, item.dateBasis, money(item.amount),
      ]) : [[]]),
    ],
  }

  function detailRange(column: string) { return `'Por moto'!${column}6:${column}${motorcycleEnd}` }
  const summary: Sheet = {
    name: 'Resumen',
    widths: [2, 52, 24],
    tallRows: { 2: 25, 8: 23, 18: 29, 19: 29, 20: 29 },
    rows: [
      [], title(monthLabel ? 'Reporte mensual de Marro Import' : 'Reporte por intervalo de fechas'), [null, 'Resumen'], [],
      monthLabel ? [null, 'Mes', monthLabel] : [null, 'Desde', period.start],
      [null, monthLabel ? 'Corte en Guatemala' : 'Hasta', period.end], [],
      header(['Indicador', 'Resultado']),
      [null, 'Motos compradas', { value: totals.countPurchases, formula: `COUNT(${detailRange('G')})` }],
      [null, `Compras ${scope}`, money(totals.purchases, `ROUND(SUM(${detailRange('H')}),2)`)],
      [null, `Gastos registrados ${scope}`, money(totals.expenses, `ROUND(SUM(${detailRange('I')}),2)`)],
      [null, `Inversión ${scope}`, money(totals.purchases.plus(totals.expenses), 'ROUND(SUM(C10:C11),2)')],
      [null, 'Motos vendidas', { value: totals.countSales, formula: `COUNT(${detailRange('K')})` }],
      [null, 'Monto real de ventas', money(totals.sales, `ROUND(SUM(${detailRange('M')}),2)`)],
      [null, 'Inversión de motos vendidas', money(totals.costSold, `ROUND(SUM(${detailRange('P')}),2)`)],
      [null, 'Ganancia o pérdida realizada', money(totals.countSales ? totals.profit : null, 'IF(C13=0,"",ROUND(C14-C15,2))')],
      [],
      [null, { value: `La inversión ${scope} suma las compras y los gastos registrados en el período.`, style: 'note' }],
      [null, { value: 'El resultado de cada venta usa todo su costo al venderse, incluso el de fechas anteriores al período.', style: 'note' }],
      [null, { value: 'La mano de obra usa la fecha de pago si existe. En su ausencia usa el inicio del trabajo.', style: 'note' }],
    ],
  }

  return { summary, detail, expenseDetail }
}

export function inventoryReportXlsx(report: InventoryReport) {
  const { summary, detail, expenseDetail } = inventoryReportSheets(report)
  return workbookXlsx([summary, detail, expenseDetail])
}
