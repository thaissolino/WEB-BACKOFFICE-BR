import { barcodeFromProductCode } from "./productBarcode"

export type EtiquetaPadrao = { code: string; name: string; quantity: number }

const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
]

type LabelPdf = {
  setFillColor: (r: number, g: number, b: number) => void
  setDrawColor: (r: number, g: number, b: number) => void
  setTextColor: (r: number, g: number, b: number) => void
  setLineWidth: (w: number) => void
  setFont: (name: string, style: string) => void
  setFontSize: (size: number) => void
  getTextWidth: (text: string) => number
  text: (text: string, x: number, y: number, options?: { align?: "left" | "center" | "right" }) => void
  rect: (x: number, y: number, w: number, h: number, style?: string) => void
  roundedRect: (x: number, y: number, w: number, h: number, rx: number, ry: number, style?: string) => void
  addPage: (format: number[], orientation: string) => void
  output: (type: "blob") => Blob
}

const PAGE_W = 100
const PAGE_H = 30
const LABEL_W = 42
const COLS = [
  { x: 4, w: LABEL_W },
  { x: 54, w: LABEL_W },
]

function code128Symbols(value: string) {
  const digits = value.replace(/\D/g, "")
  const payload = digits.length % 2 === 0 ? digits : `0${digits}`
  const codes = [105]
  for (let index = 0; index < payload.length; index += 2) codes.push(Number(payload.slice(index, index + 2)))
  let checksum = codes[0]
  for (let index = 1; index < codes.length; index += 1) checksum += codes[index] * index
  codes.push(checksum % 103, 106)
  return codes
}

function drawCode128(doc: LabelPdf, value: string, x: number, y: number, barHeight: number, moduleWidth: number) {
  let cursor = x
  doc.setFillColor(0, 0, 0)
  code128Symbols(value).forEach((code) => {
    const pattern = CODE128_PATTERNS[code]
    let bar = true
    for (const width of pattern) {
      const span = Number(width) * moduleWidth
      if (bar) doc.rect(cursor, y, span, barHeight, "F")
      cursor += span
      bar = !bar
    }
  })
}

function barcodeModules(value: string) {
  return code128Symbols(value).reduce((total, code) => {
    return total + CODE128_PATTERNS[code].split("").reduce((sum, part) => sum + Number(part), 0)
  }, 0)
}

function quebrarNome(doc: LabelPdf, text: string, maxWidth: number) {
  const linhas: string[] = []
  let atual = ""
  const guardar = (pedaco: string) => {
    if (!pedaco) return
    if (doc.getTextWidth(pedaco) <= maxWidth) {
      if (!atual) atual = pedaco
      else if (doc.getTextWidth(`${atual} ${pedaco}`) <= maxWidth) atual = `${atual} ${pedaco}`
      else {
        linhas.push(atual)
        atual = pedaco
      }
      return
    }
    if (atual) {
      linhas.push(atual)
      atual = ""
    }
    let resto = pedaco
    while (resto) {
      let corte = resto.length
      while (corte > 1 && doc.getTextWidth(resto.slice(0, corte)) > maxWidth) corte -= 1
      linhas.push(resto.slice(0, corte))
      resto = resto.slice(corte)
    }
  }
  text.split(/\s+/).forEach(guardar)
  if (atual) linhas.push(atual)
  return linhas.length ? linhas : [text]
}

function linhasDoNome(doc: LabelPdf, product: string, maxWidth: number) {
  doc.setFont("helvetica", "bold")
  let size = 8
  while (size >= 5.2) {
    doc.setFontSize(size)
    const lines = quebrarNome(doc, product, maxWidth)
    if (lines.length <= 2 && lines.every((line) => doc.getTextWidth(line) <= maxWidth + 0.2)) return { size, lines }
    size -= 0.4
  }
  doc.setFontSize(5)
  return { size: 5, lines: quebrarNome(doc, product, maxWidth).slice(0, 3) }
}

function drawEntryLabel(doc: LabelPdf, data: { code: string; name: string }, x: number, y: number, width: number) {
  const barcode = barcodeFromProductCode(data.code)
  const product = (data.name || "Produto").toUpperCase()
  const maxBar = width - 6
  const moduleWidth = Math.min(0.33, maxBar / Math.max(1, barcodeModules(barcode)))
  const symbolWidth = barcodeModules(barcode) * moduleWidth
  const nomeLargura = width - 5
  const nome = linhasDoNome(doc, product, nomeLargura)
  const passo = nome.size * 0.4
  const nomeTopo = y + (nome.lines.length > 1 ? 3.6 : 5.6)

  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.3)
  doc.roundedRect(x + 0.6, y + 0.6, width - 1.2, 25, 1.2, 1.2, "S")

  doc.setTextColor(0, 0, 0)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(nome.size)
  nome.lines.forEach((line, index) => {
    doc.text(line, x + width / 2, nomeTopo + index * passo, { align: "center" })
  })

  const nomeFim = nomeTopo + (nome.lines.length - 1) * passo
  const barY = Math.max(y + 8, nomeFim + 1.2)
  const barHeight = Math.max(7, Math.min(11, y + 20.4 - barY))
  drawCode128(doc, barcode, x + (width - symbolWidth) / 2, barY, barHeight, moduleWidth)

  doc.setFont("courier", "bold")
  doc.setFontSize(9)
  doc.text(barcode, x + width / 2, y + 23.6, { align: "center" })
}

export async function imprimirEtiquetasPadrao(items: EtiquetaPadrao[]) {
  const etiquetas = items.filter((item) => item && (item.name || item.code))
  if (!etiquetas.length) return
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "mm", format: [PAGE_W, PAGE_H], orientation: "landscape" }) as unknown as LabelPdf
  let slot = 0
  for (const item of etiquetas) {
    const copies = Math.max(1, Math.round(Number(item.quantity) || 0))
    for (let copy = 0; copy < copies; copy += 1) {
      if (slot > 0 && slot % 2 === 0) doc.addPage([PAGE_W, PAGE_H], "landscape")
      const column = COLS[slot % 2]
      drawEntryLabel(doc, { code: item.code || "0", name: item.name || "Produto" }, column.x, 2, column.w)
      slot += 1
    }
  }
  const url = URL.createObjectURL(doc.output("blob"))
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;"
  frame.onload = () => {
    window.setTimeout(() => {
      try {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
      } catch (error) {
        console.error("Erro ao imprimir etiquetas:", error)
        window.open(url, "_blank")
      }
    }, 300)
  }
  frame.src = url
  document.body.appendChild(frame)
  window.setTimeout(() => {
    frame.remove()
    URL.revokeObjectURL(url)
  }, 10 * 60 * 1000)
}
