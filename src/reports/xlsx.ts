import { crc32, deflateRawSync } from 'node:zlib'

type Value = string | number | Date | null
type Style = 'title' | 'header' | 'money' | 'date' | 'note'
export type Cell = Value | { value: Value; style?: Style; formula?: string }

export type Sheet = {
  name: string
  widths: number[]
  rows: Cell[][]
  filter?: { firstRow: number; firstColumn: number }
  freezeColumns?: number
  tallRows?: Record<number, number>
}

const styles: Record<Style, number> = { title: 1, header: 2, money: 3, date: 4, note: 5 }
const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const documentRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageRel = 'http://schemas.openxmlformats.org/package/2006/relationships'

function xml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;')
}

function column(index: number) {
  let result = ''
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) {
    result = String.fromCharCode(65 + (n - 1) % 26) + result
  }
  return result
}

function cellXml(cell: Cell, address: string) {
  const entry = cell !== null && typeof cell === 'object' && !(cell instanceof Date) ? cell : { value: cell }
  const { value, formula } = entry
  const style = entry.style ?? (value instanceof Date ? 'date' : undefined)
  const attrs = `r="${address}"${style ? ` s="${styles[style]}"` : ''}`
  if (formula) {
    const text = typeof value === 'string' || value === null
    return `<c ${attrs}${text ? ' t="str"' : ''}><f>${xml(formula)}</f><v>${xml(String(value ?? ''))}</v></c>`
  }
  if (value === null) return ''
  if (typeof value === 'string') return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`
  const number = value instanceof Date ? (value.getTime() - Date.UTC(1899, 11, 30)) / 86400000 : value
  return `<c ${attrs}><v>${number}</v></c>`
}

function sheetXml(sheet: Sheet) {
  const data = sheet.rows.map((row, index) => {
    const rowNumber = index + 1
    const cells = row.map((cell, i) => cellXml(cell, `${column(i + 1)}${rowNumber}`)).join('')
    const height = sheet.tallRows?.[rowNumber]
    return cells ? `<row r="${rowNumber}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells}</row>` : ''
  }).join('')
  const width = sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  const last = column(sheet.widths.length)
  const filter = sheet.filter
  const frozenColumns = sheet.freezeColumns ?? 0
  const pane = filter
    ? `<pane${frozenColumns ? ` xSplit="${frozenColumns}"` : ''} ySplit="${filter.firstRow}" topLeftCell="${column(frozenColumns + 1)}${filter.firstRow + 1}" activePane="${frozenColumns ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>`
    : ''
  return `${xmlHeader}<worksheet xmlns="${spreadsheet}">
    <dimension ref="A1:${last}${sheet.rows.length}"/>
    <sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews>
    <sheetFormatPr defaultRowHeight="15"/><cols>${width}</cols><sheetData>${data}</sheetData>
    ${filter ? `<autoFilter ref="${column(filter.firstColumn)}${filter.firstRow}:${last}${Math.max(filter.firstRow + 1, sheet.rows.length)}"/>` : ''}
    </worksheet>`
}

const styleXml = `${xmlHeader}<styleSheet xmlns="${spreadsheet}">
  <numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;Q &quot;#,##0.00;(&quot;Q &quot;#,##0.00);&quot;Q &quot;0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
  <fonts count="4">
    <font><sz val="10"/><color rgb="FF202830"/><name val="Helvetica Neue"/></font>
    <font><b/><sz val="18"/><color rgb="FF183B4E"/><name val="Helvetica Neue"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Helvetica Neue"/></font>
    <font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Helvetica Neue"/></font>
  </fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF183B4E"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

export function workbookXlsx(sheets: Sheet[]): Buffer {
  const relationships = (body: string) => `${xmlHeader}<Relationships xmlns="${packageRel}">${body}</Relationships>`
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
  const files: Record<string, string> = {
    '[Content_Types].xml': `${xmlHeader}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${types}sheet.main+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${types}styles+xml"/>
      ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${types}worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': relationships(`<Relationship Id="rId1" Type="${documentRel}/officeDocument" Target="xl/workbook.xml"/>`),
    'xl/workbook.xml': `${xmlHeader}<workbook xmlns="${spreadsheet}" xmlns:r="${documentRel}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>
      ${sheets.map((sheet, i) => `<sheet name="${xml(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}
      </sheets><calcPr calcMode="auto" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': relationships(
      sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${documentRel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${sheets.length + 1}" Type="${documentRel}/styles" Target="styles.xml"/>`,
    ),
    'xl/styles.xml': styleXml,
  }
  for (const [index, sheet] of sheets.entries()) {
    files[`xl/worksheets/sheet${index + 1}.xml`] = sheetXml(sheet)
  }
  return zip(files)
}

// XLSX usa un contenedor ZIP. Solo se escriben las partes XML del libro.
function zip(files: Record<string, string>) {
  const chunks: Buffer[] = []
  const index: Buffer[] = []
  let offset = 0
  let indexLength = 0
  for (const [path, contents] of Object.entries(files)) {
    const name = Buffer.from(path)
    const raw = Buffer.from(contents)
    const encoded = deflateRawSync(raw)
    const checksum = crc32(raw)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(33, 12) // 1980-01-01
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(encoded.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    local.copy(central, 6, 4, 30)
    central.writeUInt32LE(offset, 42)
    chunks.push(local, name, encoded)
    index.push(central, name)
    offset += local.length + name.length + encoded.length
    indexLength += central.length + name.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(index.length / 2, 8)
  end.writeUInt16LE(index.length / 2, 10)
  end.writeUInt32LE(indexLength, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, ...index, end])
}
