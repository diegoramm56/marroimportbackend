import { Prisma } from '../generated/prisma/client.js'
import { prisma } from '../database/prisma.js'

const timeZone = 'America/Guatemala'
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short' })
const monthName = new Intl.DateTimeFormat('es-GT', { timeZone: 'UTC', month: 'long', year: 'numeric' })

export type ReportPeriod = { start: Date; end: Date; monthLabel?: string }

export function currentReportPeriod(now = new Date()) {
  const date = localDate.format(now)
  const month = date.slice(0, 7)
  const start = new Date(`${month}-01T00:00:00.000Z`)
  const end = new Date(`${date}T00:00:00.000Z`)
  return { start, end, month, monthLabel: monthName.format(start) }
}

export function closedReportMonth(month: string) {
  const start = new Date(`${month}-01T00:00:00.000Z`)
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  return { start, end, month, monthLabel: monthName.format(start) }
}

export function lastClosedReportPeriod(now = new Date()) {
  const previousMonth = currentReportPeriod(now).start
  previousMonth.setUTCDate(0)
  return closedReportMonth(previousMonth.toISOString().slice(0, 7))
}

const motorcycleSelect = {
  vin: true,
  anio: true,
  estado: true,
  precio_publicado: true,
  lineas: { select: { nombre: true, modelos: { select: { marcas: { select: { nombre: true } } } } } },
} as const

type Motorcycle = Prisma.motocicletasGetPayload<{ select: typeof motorcycleSelect }>
type Purchase = { date: Date; cost: Prisma.Decimal }
type Sale = { date: Date; price: Prisma.Decimal; purchaseCost: Prisma.Decimal; repairCost: Prisma.Decimal }
type Expense = {
  motorcycle: Motorcycle
  date: Date
  category: string
  description: string
  dateBasis: string
  amount: Prisma.Decimal
}
type MotorcycleRow = { motorcycle: Motorcycle; purchase?: Purchase; sale?: Sale; expenses: Prisma.Decimal }

export async function loadInventoryReport(period: ReportPeriod) {
  const dateRange = { gte: period.start, lte: period.end }
  const [purchases, labor, materials, sales] = await prisma.$transaction([
    prisma.motocicletas.findMany({
      where: { fecha_compra: dateRange },
      select: { ...motorcycleSelect, fecha_compra: true, costo_compra: true },
    }),
    prisma.reparaciones.findMany({
      where: {
        costo_mano_obra: { gt: 0 },
        OR: [
          { fecha_pago_mano_obra: dateRange },
          { fecha_pago_mano_obra: null, fecha_inicio: dateRange },
        ],
      },
      select: {
        titulo: true, fecha_pago_mano_obra: true, fecha_inicio: true, costo_mano_obra: true,
        motocicletas: { select: motorcycleSelect },
      },
    }),
    prisma.detalle_reparacion.findMany({
      where: { fecha_compra: dateRange },
      select: {
        fecha_compra: true, cantidad: true, subtotal: true, precio_unitario: true,
        repuestos: { select: { nombre: true, tipo: true } },
        reparaciones: { select: { titulo: true, motocicletas: { select: motorcycleSelect } } },
      },
    }),
    prisma.ventas.findMany({
      where: { estado: 'completada', fecha_venta: dateRange },
      select: {
        fecha_venta: true, precio_venta: true, costo_compra: true, costo_reparaciones: true,
        motocicletas: { select: motorcycleSelect },
      },
    }),
  ], { isolationLevel: 'RepeatableRead' })

  const expenses: Expense[] = [
    ...labor.map(item => ({
      motorcycle: item.motocicletas,
      date: item.fecha_pago_mano_obra ?? item.fecha_inicio,
      category: 'Mano de obra',
      description: item.titulo,
      dateBasis: item.fecha_pago_mano_obra ? 'Fecha de pago' : 'Inicio del trabajo',
      amount: item.costo_mano_obra,
    })),
    ...materials.map(item => ({
      motorcycle: item.reparaciones.motocicletas,
      date: item.fecha_compra,
      category: item.repuestos.tipo === 'accesorio' ? 'Accesorio' : 'Repuesto',
      description: `${item.repuestos.nombre} × ${item.cantidad} (${item.reparaciones.titulo})`,
      dateBasis: 'Fecha de compra',
      amount: item.subtotal ?? item.precio_unitario.mul(item.cantidad),
    })),
  ].sort((left, right) => left.date.getTime() - right.date.getTime() ||
    left.motorcycle.vin.localeCompare(right.motorcycle.vin) ||
    left.description.localeCompare(right.description))

  const byVin = new Map<string, MotorcycleRow>()
  function rowFor(motorcycle: Motorcycle): MotorcycleRow {
    const existing = byVin.get(motorcycle.vin)
    if (existing) return existing
    const row = { motorcycle, expenses: new Prisma.Decimal(0) }
    byVin.set(motorcycle.vin, row)
    return row
  }
  for (const item of purchases) rowFor(item).purchase = { date: item.fecha_compra, cost: item.costo_compra }
  for (const item of expenses) {
    const row = rowFor(item.motorcycle)
    row.expenses = row.expenses.plus(item.amount)
  }
  for (const item of sales) rowFor(item.motocicletas).sale = {
    date: item.fecha_venta,
    price: item.precio_venta,
    purchaseCost: item.costo_compra,
    repairCost: item.costo_reparaciones,
  }

  return { period, expenses, motorcycles: [...byVin.values()].sort((a, b) => a.motorcycle.vin.localeCompare(b.motorcycle.vin)) }
}

export type InventoryReport = Awaited<ReturnType<typeof loadInventoryReport>>

export function inventoryReportTotals(report: InventoryReport) {
  const zero = new Prisma.Decimal(0)
  const totals = {
    purchases: zero, countPurchases: 0, expenses: zero, sales: zero, costSold: zero, profit: zero, countSales: 0,
  }
  for (const { purchase, sale, expenses } of report.motorcycles) {
    if (purchase) {
      totals.countPurchases += 1
      totals.purchases = totals.purchases.plus(purchase.cost)
    }
    totals.expenses = totals.expenses.plus(expenses)
    if (sale) {
      const cost = sale.purchaseCost.plus(sale.repairCost)
      totals.countSales += 1
      totals.sales = totals.sales.plus(sale.price)
      totals.costSold = totals.costSold.plus(cost)
      totals.profit = totals.profit.plus(sale.price.minus(cost))
    }
  }
  return totals
}
