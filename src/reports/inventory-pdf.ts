import type { InventoryReport } from './inventory-report.js'
import { inventoryReportSheets } from './inventory-workbook.js'
import { pdfDocument, pdfText, pdfTextWidth } from './pdf.js'
import type { Cell, Sheet } from './xlsx.js'

const pageWidth = 792
const pageHeight = 612
const margin = 36
const tableWidth = pageWidth - margin * 2
const color = { primary: '0.094 0.231 0.306', text: '0.125 0.157 0.188', muted: '0.392 0.455 0.545', white: '1 1 1', stripe: '0.957 0.961 0.969' }
const formatDate = new Intl.DateTimeFormat('es-GT', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const formatMoney = new Intl.NumberFormat('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function cellEntry(cell: Cell) {
  return cell !== null && typeof cell === 'object' && !(cell instanceof Date) ? cell : { value: cell }
}

function display(cell: Cell) {
  const { value, style } = cellEntry(cell)
  if (value instanceof Date) return formatDate.format(value)
  if (value === null) return ''
  if (style === 'money' && typeof value === 'number') {
    const amount = `Q ${formatMoney.format(Math.abs(value))}`
    return value < 0 ? `(${amount})` : amount
  }
  return String(value)
}

function tableContent(sheet: Sheet) {
  const headerIndex = sheet.rows.findIndex(row => cellEntry(row[1] ?? null).style === 'header')
  const data = sheet.rows.slice(headerIndex + 1).filter(row => row.length > 1)
  return {
    headers: sheet.rows[headerIndex]!.slice(1).map(display),
    rows: data.filter(row => cellEntry(row[1]!).style !== 'note').map(row => row.slice(1).map(display)),
    notes: data.filter(row => cellEntry(row[1]!).style === 'note').map(row => display(row[1]!)),
  }
}

function wrap(value: string, maxWidth: number, size: number, bold: boolean): string[] {
  const lines: string[] = []
  let remaining = Array.from(value.normalize('NFC').trim().replace(/\s+/g, ' '))
  while (remaining.length) {
    let limit = 0
    let width = 0
    for (const character of remaining) {
      width += pdfTextWidth(character, size, bold)
      if (width > maxWidth && limit > 0) break
      limit += 1
    }
    const space = limit < remaining.length ? remaining.lastIndexOf(' ', limit) : -1
    const end = space > 0 ? space : limit
    lines.push(remaining.slice(0, end).join(''))
    remaining = remaining.slice(remaining[end] === ' ' ? end + 1 : end)
  }
  return lines.length ? lines : ['']
}

export function inventoryReportPdf(report: InventoryReport) {
  const { summary, detail, expenseDetail } = inventoryReportSheets(report)
  const totals = tableContent(summary)
  const motorcycles = tableContent(detail)
  const expenses = tableContent(expenseDetail)
  const title = display(summary.rows[1]?.[1] ?? null)
  const dates = `Del ${formatDate.format(report.period.start)} al ${formatDate.format(report.period.end)}`
  const pages: string[][] = []
  let commands: string[] = []
  let y = 0

  function startPage() {
    commands = [
      `${color.primary} rg ${margin} 576 36 4 re f`,
      pdfText('MARRO IMPORT', margin + 47, 575, 10, 'F2', color.primary),
      pdfText(title, margin, 544, 22, 'F2', color.primary),
      pdfText(dates, margin, 524, 10, 'F1', color.muted),
    ]
    pages.push(commands)
    y = 499
  }

  function table(name: string, headers: string[], rows: string[][], widths: number[], numericColumns: number[], emptyMessage: string) {
    function layout(values: string[], header = false) {
      return widths.map((width, index) => {
        const value = values[index] ?? ''
        const rightAligned = numericColumns.includes(index)
        const contentWidth = width - 12
        const preferredWidth = pdfTextWidth(value, 9, header)
        const size = rightAligned && !header && preferredWidth > contentWidth
          ? Math.max(7, 9 * contentWidth / preferredWidth) : 9
        return { size, rightAligned, lines: wrap(value, contentWidth, size, header) }
      })
    }

    function rowHeight(cells: ReturnType<typeof layout>) {
      return Math.max(...cells.map(cell => cell.lines.length)) * 12 + 9
    }

    function drawRow(cells: ReturnType<typeof layout>, header: boolean, shade = false) {
      const height = rowHeight(cells)
      if (header || shade) commands.push(`${header ? color.primary : color.stripe} rg ${margin} ${y - height} ${tableWidth} ${height} re f`)
      let left = margin
      for (const [index, cell] of cells.entries()) {
        const width = widths[index]!
        for (const [lineIndex, line] of cell.lines.entries()) {
          const x = cell.rightAligned ? left + width - 6 - pdfTextWidth(line, cell.size, header) : left + 6
          commands.push(pdfText(line, x, y - 13 - lineIndex * 12, cell.size, header ? 'F2' : 'F1', header ? color.white : color.text))
        }
        left += width
      }
      y -= height
    }

    const headings = layout(headers, true)
    function beginSection() {
      commands.push(pdfText(name, margin, y, 15, 'F2', color.primary))
      y -= 14
      drawRow(headings, true)
    }

    const firstRowHeight = rows[0] ? rowHeight(layout(rows[0])) : 22
    if (y - 14 - rowHeight(headings) - firstRowHeight < 48) startPage()
    beginSection()
    for (const [index, row] of rows.entries()) {
      const cells = layout(row)
      if (y - rowHeight(cells) < 48) {
        startPage()
        beginSection()
      }
      drawRow(cells, false, index % 2 === 0)
    }
    if (!rows.length) {
      commands.push(pdfText(emptyMessage, margin + 6, y - 16, 10, 'F1', color.muted))
      y -= 23
    }
    y -= 29
  }

  startPage()
  table('Resumen', totals.headers, totals.rows, [500, 220], [1], '')
  for (const note of totals.notes) {
    commands.push(pdfText(note, margin, y + 9, 9, 'F1', color.muted))
    y -= 15
  }
  y -= 15

  const saleDateColumn = 9
  table('Compras e inversión por moto', motorcycles.headers.slice(0, saleDateColumn),
    motorcycles.rows.map(row => row.slice(0, saleDateColumn)), [106, 83, 100, 33, 83, 66, 83, 81, 85],
    [3, 6, 7, 8], 'Sin movimientos de motocicletas en el período.')
  table('Ventas por moto', [motorcycles.headers[0]!, ...motorcycles.headers.slice(saleDateColumn)],
    motorcycles.rows.filter(row => row[saleDateColumn]).map(row => [row[0]!, ...row.slice(saleDateColumn)]),
    [106, 70, 88, 92, 88, 96, 88, 92], [2, 3, 4, 5, 6, 7], 'Sin ventas completadas en el período.')
  table('Gastos', expenses.headers, expenses.rows, [66, 106, 80, 82, 72, 152, 82, 80], [7],
    'Sin gastos registrados en el período.')

  for (const [index, page] of pages.entries()) {
    page.push('0.867 0.886 0.906 RG 0.5 w 36 36 m 756 36 l S')
    page.push(pdfText(`Página ${index + 1} de ${pages.length}`, 670, 22, 9, 'F1', color.muted))
  }
  return pdfDocument(pages, pageWidth, pageHeight)
}
