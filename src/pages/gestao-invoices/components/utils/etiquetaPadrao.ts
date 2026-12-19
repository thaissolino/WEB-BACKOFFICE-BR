import { barcodeFromProductCode } from "./productBarcode"

export type EtiquetaPadrao = {
  code: string
  name: string
  quantity: number
  venda?: number
  custo?: number
  baterias?: Array<number | null>
}

export type ValorEtiqueta = "nenhum" | "venda" | "custo"

export type TamanhoEtiqueta = "42x25" | "29x90" | "90x29"

export type MedidaEtiqueta = {
  id: TamanhoEtiqueta
  rotulo: string
  pageW: number
  pageH: number
  labelW: number
  labelH: number
  porFolha: number
  margemX: number
  margemY: number
  vao: number
}

export const TAMANHOS_ETIQUETA: MedidaEtiqueta[] = [
  { id: "42x25", rotulo: "42 × 25 mm", pageW: 100, pageH: 30, labelW: 42, labelH: 25, porFolha: 2, margemX: 4, margemY: 2, vao: 8 },
  { id: "29x90", rotulo: "29 × 90 mm", pageW: 29, pageH: 90, labelW: 29, labelH: 90, porFolha: 1, margemX: 0, margemY: 0, vao: 0 },
  { id: "90x29", rotulo: "90 × 29 mm", pageW: 90, pageH: 29, labelW: 90, labelH: 29, porFolha: 1, margemX: 0, margemY: 0, vao: 0 },
]

export function medidaEtiqueta(id?: TamanhoEtiqueta) {
  return TAMANHOS_ETIQUETA.find((item) => item.id === id) || TAMANHOS_ETIQUETA[0]
}

export type EtiquetaOpcoes = {
  barras: boolean
  codigo: boolean
  valor: ValorEtiqueta
  bateria?: boolean
  tamanho?: TamanhoEtiqueta
}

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
  text: (text: string, x: number, y: number, options?: { align?: "left" | "center" | "right"; angle?: number }) => void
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

export function faixasCode128(value: string) {
  const faixas: Array<{ ligado: boolean; modulos: number }> = []
  code128Symbols(value).forEach((code) => {
    const pattern = CODE128_PATTERNS[code] || ""
    let bar = true
    for (const width of pattern) {
      faixas.push({ ligado: bar, modulos: Number(width) || 0 })
      bar = !bar
    }
  })
  return faixas
}

const CORES_ETIQUETA = new Set([
  "PRETO", "AZUL", "BRANCO", "LARANJA", "ROXO", "DOURADO", "NATURAL", "PRATA", "SILVER",
  "VERDE", "ROSA", "STARLIGHT", "DESERT", "DESERTO", "GRAY", "MIDNIGHT", "VERMELHO",
  "TEAL", "ULTRAMARINE", "JETBLACK", "CINZA", "BLUSH", "AMARELO", "GOLD", "BLACK",
  "WHITE", "BLUE", "GREEN", "PINK", "PURPLE", "TITANIO", "TITANIUM", "GRAFITE",
  "BORDO", "VINHO", "BORDO/VINHO", "BEGE", "PRETO5",
])

function chaveCor(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
}

export function partirCor(nome: string) {
  const texto = nome.trim()
  const partes = texto.split(/\s+/).filter(Boolean)
  if (partes.length < 2) return { titulo: texto, cor: "" }
  const ultimo = partes[partes.length - 1]
  if (!CORES_ETIQUETA.has(chaveCor(ultimo))) return { titulo: texto, cor: "" }
  return { titulo: partes.slice(0, -1).join(" "), cor: ultimo }
}

export function tituloDaFaixa(name: string, bateria?: number | null, mostrarBateria?: boolean) {
  const partido = partirCor((name || "Produto").toUpperCase())
  const saude = mostrarBateria && bateria != null && Number.isFinite(Number(bateria))
    ? `Saúde Bateria: ${Math.round(Number(bateria))}%`
    : ""
  const nome = [partido.titulo || "Produto", partido.cor].filter(Boolean).join(" - ")
  return { nome, saude }
}

function reaisEtiqueta(valor: number) {
  const n = Number(valor) || 0
  return `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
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

function linhasDoNome(doc: LabelPdf, product: string, maxWidth: number, escala = 1) {
  doc.setFont("helvetica", "bold")
  let size = 8 * escala
  const minimo = 5.2 * escala
  while (size >= minimo) {
    doc.setFontSize(size)
    const lines = quebrarNome(doc, product, maxWidth)
    if (lines.length <= 2 && lines.every((line) => doc.getTextWidth(line) <= maxWidth + 0.2)) return { size, lines }
    size -= 0.4 * escala
  }
  doc.setFontSize(5 * escala)
  return { size: 5 * escala, lines: quebrarNome(doc, product, maxWidth).slice(0, 3) }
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

function drawEtiquetaEscolhida(
  doc: LabelPdf,
  data: { code: string; name: string; venda?: number; custo?: number; bateria?: number | null },
  x: number,
  y: number,
  width: number,
  altura: number,
  opcoes: EtiquetaOpcoes,
) {
  const escala = altura / 25
  const em = (mm: number) => y + mm * escala
  const partido = partirCor((data.name || "Produto").toUpperCase())
  const codigo = (data.code || "0").trim() || "0"
  const preco = opcoes.valor === "venda"
    ? reaisEtiqueta(data.venda || 0)
    : opcoes.valor === "custo"
      ? reaisEtiqueta(data.custo || 0)
      : ""
  const soNumero = Boolean(opcoes.codigo) && !opcoes.barras
  const pct = opcoes.bateria && data.bateria != null && Number.isFinite(Number(data.bateria))
    ? `${Math.round(Number(data.bateria))}%`
    : ""
  const extra = [partido.cor.toUpperCase(), pct].filter(Boolean).join("   ")

  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.3)
  doc.roundedRect(x + 0.6, em(0.6), width - 1.2, 25 * escala, 1.2, 1.2, "S")
  doc.setTextColor(0, 0, 0)

  const nome = linhasDoNome(doc, partido.titulo || partido.cor || "Produto", width - 5, escala)
  const passo = nome.size * 0.4
  const nomeTopo = em(extra ? 3.4 : nome.lines.length > 1 ? 3.6 : 5.2)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(nome.size)
  nome.lines.forEach((line, index) => {
    doc.text(line, x + width / 2, nomeTopo + index * passo, { align: "center" })
  })
  const nomeFim = nomeTopo + (nome.lines.length - 1) * passo
  let abaixo = nomeFim
  if (extra) {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(7.4 * escala)
    abaixo = nomeFim + 3.15 * escala
    doc.text(extra, x + width / 2, abaixo, { align: "center" })
  }

  const barcode = barcodeFromProductCode(codigo)
  if (soNumero) {
    doc.setFont("courier", "bold")
    doc.setFontSize((preco ? 14 : 16) * escala)
    doc.text(barcode, x + width / 2, em(preco ? 15.2 : 16.2), { align: "center" })
    if (preco) {
      doc.setFont("helvetica", "bold")
      doc.setFontSize(8 * escala)
      doc.text(preco, x + width / 2, em(22.2), { align: "center" })
    }
    return
  }

  if (opcoes.barras) {
    const maxBar = width - 8
    const moduleWidth = Math.min(0.33 * Math.max(escala, 1), maxBar / Math.max(1, barcodeModules(barcode)))
    const symbolWidth = barcodeModules(barcode) * moduleWidth
    const barY = Math.max(em(extra ? 9.2 : 8), abaixo + 1.1 * escala)
    const limite = em(preco ? 19.2 : 21.2)
    const barHeight = Math.max(5.4 * escala, Math.min((extra ? 8 : 10) * escala, limite - barY))
    drawCode128(doc, barcode, x + (width - symbolWidth) / 2, barY, barHeight, moduleWidth)
    if (preco) {
      doc.setFont("helvetica", "bold")
      doc.setFontSize(7 * escala)
      doc.text(preco, x + width / 2, em(20.8), { align: "center" })
    }
    doc.setFont("courier", "bold")
    doc.setFontSize(9 * escala)
    doc.text(barcode, x + width / 2, em(23.6), { align: "center" })
    return
  }

  if (preco) {
    doc.setFont("helvetica", "bold")
    doc.setFontSize(8 * escala)
    doc.text(preco, x + width / 2, em(23.4), { align: "center" })
  }
}

function mmDaFonte(pontos: number) {
  return pontos * 25.4 / 72
}

function drawEtiquetaDeitada(
  doc: LabelPdf,
  data: { code: string; name: string; venda?: number; custo?: number; bateria?: number | null },
  x: number,
  y: number,
  width: number,
  altura: number,
  opcoes: EtiquetaOpcoes,
) {
  const faixa = tituloDaFaixa(data.name, data.bateria, opcoes.bateria)
  const numero = barcodeFromProductCode((data.code || "0").trim() || "0")
  const preco = opcoes.valor === "venda"
    ? reaisEtiqueta(data.venda || 0)
    : opcoes.valor === "custo"
      ? reaisEtiqueta(data.custo || 0)
      : ""
  const linhas = [numero, faixa.nome]
  if (faixa.saude) linhas.push(faixa.saude)
  if (preco) linhas.push(preco)

  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(1.1)
  doc.roundedRect(x + 1.6, y + 1.6, width - 3.2, altura - 3.2, 1.2, 1.2, "S")

  const margem = 2.8
  const barra = opcoes.barras ? Math.min(16, Math.max(6, altura * 0.28)) : 0
  const folga = barra ? 1.3 : 0
  const textoLargura = Math.max(20, width - margem * 2)
  const textoAltura = Math.max(8, altura - margem * 2 - barra - folga)

  doc.setTextColor(0, 0, 0)
  doc.setFont("helvetica", "bold")
  const cabe = (size: number) => {
    doc.setFontSize(size)
    const alto = mmDaFonte(size)
    const maior = linhas.reduce((max, texto) => Math.max(max, doc.getTextWidth(texto)), 0)
    return linhas.length * alto * 1.25 <= textoAltura && maior <= textoLargura
  }
  let pontos = 7.2
  while (pontos > 3.8 && !cabe(pontos)) pontos -= 0.2

  if (opcoes.barras) {
    const modules = Math.max(1, barcodeModules(numero))
    const moduleWidth = Math.min(0.38, textoLargura / modules)
    const symbolWidth = modules * moduleWidth
    drawCode128(doc, numero, x + (width - symbolWidth) / 2, y + margem, barra, moduleWidth)
  }

  const alto = mmDaFonte(pontos)
  const passo = alto * 1.25
  let cursor = y + margem + barra + folga + alto * 0.85
  doc.setFont("helvetica", "bold")
  doc.setFontSize(pontos)
  for (const texto of linhas) {
    doc.text(texto, x + width / 2, cursor, { align: "center" })
    cursor += passo
  }
}

function drawCode128Girado(
  doc: LabelPdf,
  value: string,
  origemX: number,
  origemY: number,
  barHeight: number,
  moduleWidth: number,
  marcar?: (x: number, y: number, w: number, h: number) => void,
) {
  let cursor = 0
  doc.setFillColor(0, 0, 0)
  code128Symbols(value).forEach((code) => {
    const pattern = CODE128_PATTERNS[code]
    let bar = true
    for (const width of pattern) {
      const span = Number(width) * moduleWidth
      if (bar) {
        doc.rect(origemX, origemY + cursor, barHeight, span, "F")
        marcar?.(origemX, origemY + cursor, barHeight, span)
      }
      cursor += span
      bar = !bar
    }
  })
}

function xmlEtiqueta(texto: string) {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function numEtiqueta(valor: number) {
  return Number(valor.toFixed(3))
}

function drawEtiquetaDeitadaGirada(
  doc: LabelPdf,
  data: { code: string; name: string; venda?: number; custo?: number; bateria?: number | null },
  x: number,
  y: number,
  larguraDeitada: number,
  alturaDeitada: number,
  opcoes: EtiquetaOpcoes,
) {
  const faixa = tituloDaFaixa(data.name, data.bateria, opcoes.bateria)
  const numero = barcodeFromProductCode((data.code || "0").trim() || "0")
  const preco = opcoes.valor === "venda"
    ? reaisEtiqueta(data.venda || 0)
    : opcoes.valor === "custo"
      ? reaisEtiqueta(data.custo || 0)
      : ""
  const linhas = [numero, faixa.nome]
  if (faixa.saude) linhas.push(faixa.saude)
  if (preco) linhas.push(preco)
  const partes: string[] = []
  const traço = (rx: number, ry: number, rw: number, rh: number) => {
    partes.push(`<rect x="${numEtiqueta(rx)}" y="${numEtiqueta(ry)}" width="${numEtiqueta(rw)}" height="${numEtiqueta(rh)}" fill="#000"/>`)
  }
  const caixa = (rx: number, ry: number, rw: number, rh: number) => {
    doc.rect(rx, ry, rw, rh, "F")
    traço(rx, ry, rw, rh)
  }

  const margem = 2.8
  const barra = opcoes.barras ? Math.min(16, Math.max(6, alturaDeitada * 0.28)) : 0
  const folga = barra ? 1.3 : 0
  const textoLargura = Math.max(20, larguraDeitada - margem * 2)
  const textoAltura = Math.max(8, alturaDeitada - margem * 2 - barra - folga)

  doc.setTextColor(0, 0, 0)
  doc.setFont("helvetica", "bold")
  const cabe = (size: number) => {
    doc.setFontSize(size)
    const alto = mmDaFonte(size)
    const maior = linhas.reduce((max, texto) => Math.max(max, doc.getTextWidth(texto)), 0)
    return linhas.length * alto * 1.25 <= textoAltura && maior <= textoLargura
  }
  let pontos = 7.2
  while (pontos > 3.8 && !cabe(pontos)) pontos -= 0.2

  if (opcoes.barras) {
    const modules = Math.max(1, barcodeModules(numero))
    const moduleWidth = Math.min(0.38, textoLargura / modules)
    const symbolWidth = modules * moduleWidth
    const lx = (larguraDeitada - symbolWidth) / 2
    drawCode128Girado(doc, numero, x + margem, y + lx, barra, moduleWidth, traço)
  }

  const alto = mmDaFonte(pontos)
  const passo = alto * 1.25
  let cursor = margem + barra + folga + alto * 0.85
  doc.setFont("helvetica", "bold")
  doc.setFontSize(pontos)
  for (const texto of linhas) {
    const largura = doc.getTextWidth(texto)
    const tx = x + cursor
    const ty = y + (larguraDeitada + largura) / 2
    doc.text(texto, tx, ty, { angle: 90 })
    partes.push(`<text x="${numEtiqueta(tx)}" y="${numEtiqueta(ty)}" fill="#000" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${numEtiqueta(alto)}" transform="rotate(-90 ${numEtiqueta(tx)} ${numEtiqueta(ty)})">${xmlEtiqueta(texto)}</text>`)
    cursor += passo
  }

  const esp = 1.3
  const lado = 1
  const ponta = 3.2
  doc.setFillColor(0, 0, 0)
  const x0 = x + lado
  const y0 = y + ponta
  const bw = alturaDeitada - lado * 2
  const bh = larguraDeitada - ponta * 2
  caixa(x0, y0, esp, bh)
  caixa(x0 + bw - esp, y0, esp, bh)
  caixa(x0, y0, bw, esp)
  caixa(x0, y0 + bh - esp, bw, esp)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${numEtiqueta(alturaDeitada)} ${numEtiqueta(larguraDeitada)}" width="${numEtiqueta(alturaDeitada)}mm" height="${numEtiqueta(larguraDeitada)}mm">${partes.join("")}</svg>`
}

function drawEtiquetaFaixa(
  doc: LabelPdf,
  data: { code: string; name: string; venda?: number; custo?: number; bateria?: number | null },
  x: number,
  y: number,
  width: number,
  altura: number,
  opcoes: EtiquetaOpcoes,
) {
  const faixa = tituloDaFaixa(data.name, data.bateria, opcoes.bateria)
  const numero = barcodeFromProductCode((data.code || "0").trim() || "0")
  const preco = opcoes.valor === "venda"
    ? reaisEtiqueta(data.venda || 0)
    : opcoes.valor === "custo"
      ? reaisEtiqueta(data.custo || 0)
      : ""
  const linhas = [faixa.nome]
  if (faixa.saude) linhas.push(faixa.saude)
  linhas.push(`Código: ${numero}`)
  if (preco) linhas.push(preco)

  const margem = 2.4
  const esquerda = x + margem
  const topo = y + margem
  const largura = Math.max(8, width - margem * 2)
  const comprimento = Math.max(20, altura - margem * 2)
  const barra = opcoes.barras ? 13 : opcoes.codigo ? 6 : 0
  const folga = barra > 0 ? 3 : 0
  const textoComprimento = Math.max(12, comprimento - barra - folga)

  doc.setTextColor(0, 0, 0)
  doc.setFont("helvetica", "bold")
  const maiorTexto = (pontos: number) => {
    doc.setFontSize(pontos)
    return linhas.reduce((max, texto) => Math.max(max, doc.getTextWidth(texto)), 0)
  }
  let pontos = 7.2
  while (pontos > 4.6 && maiorTexto(pontos) > textoComprimento - 1) pontos -= 0.2

  if (opcoes.barras) {
    const modules = Math.max(1, barcodeModules(numero))
    const moduleWidth = Math.min(0.24, largura / modules)
    const symbolWidth = modules * moduleWidth
    drawCode128(doc, numero, esquerda + (largura - symbolWidth) / 2, topo, barra, moduleWidth)
  } else if (opcoes.codigo) {
    doc.setFont("courier", "bold")
    doc.setFontSize(8)
    doc.text(numero, esquerda + largura / 2, topo + 4.2, { align: "center" })
  }

  const alto = mmDaFonte(pontos)
  const passo = largura / linhas.length
  const textoTopo = topo + barra + folga + 0.6
  doc.setFont("helvetica", "bold")
  doc.setFontSize(pontos)
  linhas.forEach((texto, index) => {
    const eixo = esquerda + passo * index + Math.max(alto, (passo - alto) / 2)
    doc.text(texto, eixo, textoTopo, { angle: -90 })
  })
}

function imprimirFolhaMm(folhas: string[], largura: number, altura: number) {
  const corpo = folhas.map((svg) => `<div class="folha">${svg}</div>`).join("")
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiqueta</title><style>
    @page { size: ${largura}mm ${altura}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .folha { width: ${largura}mm; height: ${altura}mm; overflow: hidden; page-break-after: always; break-after: page; }
    .folha:last-child { page-break-after: auto; break-after: auto; }
    svg { display: block; width: ${largura}mm; height: ${altura}mm; }
  </style></head><body>${corpo}</body></html>`
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = `position:fixed;left:-12000px;top:0;width:${largura}mm;height:${altura}mm;border:0;`
  document.body.appendChild(frame)
  const filho = frame.contentDocument
  const janela = frame.contentWindow
  if (!filho || !janela) {
    frame.remove()
    return
  }
  filho.open()
  filho.write(html)
  filho.close()
  window.setTimeout(() => {
    try {
      janela.focus()
      janela.print()
    } catch (error) {
      console.error("Erro ao imprimir etiquetas:", error)
    }
  }, 300)
  window.setTimeout(() => frame.remove(), 10 * 60 * 1000)
}

export async function imprimirEtiquetasPadrao(items: EtiquetaPadrao[], opcoes?: EtiquetaOpcoes) {
  const etiquetas = items.filter((item) => item && (item.name || item.code))
  if (!etiquetas.length) return
  const medida = opcoes ? medidaEtiqueta(opcoes.tamanho) : null
  if (opcoes && medida?.id === "29x90") {
    const { jsPDF } = await import("jspdf")
    const doc = new jsPDF({ unit: "mm", format: [medida.pageW, medida.pageH], orientation: "portrait" }) as unknown as LabelPdf
    const folhas: string[] = []
    let slot = 0
    for (const item of etiquetas) {
      const copies = Math.max(1, Math.round(Number(item.quantity) || 0))
      for (let copy = 0; copy < copies; copy += 1) {
        if (slot > 0) doc.addPage([medida.pageW, medida.pageH], "portrait")
        const dados = {
          code: item.code || "0",
          name: item.name || "Produto",
          venda: item.venda,
          custo: item.custo,
          bateria: item.baterias?.[copy] ?? null,
        }
        folhas.push(drawEtiquetaDeitadaGirada(doc, dados, 0, 0, medida.labelH, medida.labelW, opcoes))
        slot += 1
      }
    }
    imprimirFolhaMm(folhas, medida.pageW, medida.pageH)
    return
  }
  const pageW = medida?.pageW || PAGE_W
  const pageH = medida?.pageH || PAGE_H
  const porFolha = medida?.porFolha || 2
  const colunas = medida
    ? Array.from({ length: medida.porFolha }, (_, index) => ({
      x: medida.margemX + index * (medida.labelW + medida.vao),
      w: medida.labelW,
    }))
    : COLS
  const orientacao = pageW >= pageH ? "landscape" : "portrait"
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ unit: "mm", format: [pageW, pageH], orientation: orientacao }) as unknown as LabelPdf
  let slot = 0
  for (const item of etiquetas) {
    const copies = Math.max(1, Math.round(Number(item.quantity) || 0))
    for (let copy = 0; copy < copies; copy += 1) {
      if (slot > 0 && slot % porFolha === 0) doc.addPage([pageW, pageH], orientacao)
      const column = colunas[slot % porFolha]
      if (opcoes && medida) {
        const dados = {
          code: item.code || "0",
          name: item.name || "Produto",
          venda: item.venda,
          custo: item.custo,
          bateria: item.baterias?.[copy] ?? null,
        }
        drawEtiquetaDeitada(doc, dados, column.x, medida.margemY, column.w, medida.labelH, opcoes)
      } else {
        drawEntryLabel(doc, { code: item.code || "0", name: item.name || "Produto" }, column.x, 2, column.w)
      }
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
