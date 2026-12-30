import { deflateSync } from 'node:zlib'

const winAnsiDecoder = new TextDecoder('windows-1252')
const winAnsi = new Map(
  Array.from({ length: 224 }, (_, index) => {
    const byte = index + 32
    return [winAnsiDecoder.decode(Uint8Array.of(byte)), byte] as const
  }),
)

// Anchos de los caracteres WinAnsi de Helvetica y Helvetica-Bold, en milésimas de em.
const helvetica = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 350,
  556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
  350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667,
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
]

const helveticaBold = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 350,
  556, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
  350, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667,
  278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
  611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
]

export function pdfTextWidth(value: string, size: number, bold: boolean) {
  const widths = bold ? helveticaBold : helvetica
  let total = 0
  for (const character of value.normalize('NFC')) total += widths[(winAnsi.get(character) ?? 63) - 32]!
  return total * size / 1000
}

export function pdfText(value: string, x: number, y: number, size: number, font: string, color: string) {
  const normalized = value.normalize('NFC')
  const characters = Array.from(normalized, character => winAnsi.get(character))
  const visible = Buffer.from(characters.map(byte => byte ?? 63)).toString('hex')
  const line = `BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm <${visible}> Tj ET`
  if (characters.every(byte => byte !== undefined)) return line

  const unicode = Buffer.from(normalized, 'utf16le').swap16().toString('hex')
  return `/Span << /ActualText <FEFF${unicode}> >> BDC\n${line}\nEMC`
}

const fonts = ['Helvetica', 'Helvetica-Bold']

export function pdfDocument(pages: string[][], width: number, height: number) {
  const fontResources = fonts.map((_, index) => `/F${index + 1} ${index + 3} 0 R`).join(' ')
  const firstPage = fonts.length + 3
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R /Lang (es-GT) >>'),
    Buffer.from(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${firstPage + index * 2} 0 R`).join(' ')}] >>`),
    ...fonts.map(name => Buffer.from(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`)),
  ]
  for (const [index, commands] of pages.entries()) {
    const stream = deflateSync(commands.join('\n'))
    objects.push(
      Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << ${fontResources} >> >> /Contents ${firstPage + index * 2 + 1} 0 R >>`),
      Buffer.concat([Buffer.from(`<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`), stream, Buffer.from('\nendstream')]),
    )
  }

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')]
  const entries = ['0000000000 65535 f \n']
  let offset = chunks[0]!.length
  for (const [index, object] of objects.entries()) {
    entries.push(`${String(offset).padStart(10, '0')} 00000 n \n`)
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from('\nendobj\n')])
    chunks.push(chunk)
    offset += chunk.length
  }
  chunks.push(Buffer.from(`xref\n0 ${entries.length}\n${entries.join('')}trailer\n<< /Size ${entries.length} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`))
  return Buffer.concat(chunks)
}
