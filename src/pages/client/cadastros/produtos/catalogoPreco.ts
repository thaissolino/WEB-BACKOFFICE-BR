import { lojaProductName, precoDaVenda, type PdvProduct } from "./types"

export type CatalogoModo =
  | "com-preco"
  | "com-preco-estoque"
  | "por-grade"
  | "sem-preco"
  | "sem-preco-estoque"
  | "simplificado"

const TITULOS: Record<CatalogoModo, string> = {
  "com-preco": "Catálogo de preços",
  "com-preco-estoque": "Catálogo de preços e estoque",
  "por-grade": "Catálogo por grade",
  "sem-preco": "Catálogo",
  "sem-preco-estoque": "Catálogo com estoque",
  "simplificado": "Catálogo simplificado",
}

function mostraPreco(modo: CatalogoModo) {
  return modo === "com-preco" || modo === "com-preco-estoque" || modo === "por-grade" || modo === "simplificado"
}

function mostraEstoque(modo: CatalogoModo) {
  return modo === "com-preco-estoque" || modo === "sem-preco-estoque"
}

function dinheiro(valor: number) {
  const n = Number(valor) || 0
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function grupoDe(item: PdvProduct, modo: CatalogoModo) {
  if (modo === "simplificado") return ""
  if (modo === "por-grade") return String(item.model || item.category || "Sem grade").trim() || "Sem grade"
  return String(item.category || "Sem categoria").trim() || "Sem categoria"
}

export async function imprimirCatalogoPreco(produtos: PdvProduct[], modo: CatalogoModo, loja: string) {
  const linhas = produtos
    .filter((item) => item && (item.name || item.code))
    .map((item) => ({
      grupo: grupoDe(item, modo),
      codigo: String(item.code || "").trim(),
      nome: lojaProductName(item).trim() || "Produto",
      estoque: Math.max(0, Math.round(Number(item.lojaStock) || 0)),
      preco: precoDaVenda(item),
    }))
    .sort((a, b) => a.grupo.localeCompare(b.grupo, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"))
  if (!linhas.length) return

  const comPreco = mostraPreco(modo)
  const comEstoque = mostraEstoque(modo)
  const { jsPDF } = await import("jspdf")
  const { autoTable } = await import("jspdf-autotable")
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const titulo = TITULOS[modo]
  const quando = new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

  doc.setTextColor(26, 21, 17)
  doc.setFont("helvetica", "bold")
  doc.setFontSize(16)
  doc.text(loja.trim() || "Catálogo", 14, 16)
  doc.setFontSize(11)
  doc.text(titulo, 14, 23)
  doc.setFont("helvetica", "normal")
  doc.setFontSize(9)
  doc.setTextColor(111, 100, 88)
  doc.text(`${linhas.length} produto${linhas.length === 1 ? "" : "s"} · ${quando}`, 14, 29)

  const head = ["Cód.", "Produto"]
  if (comEstoque) head.push("Estoque")
  if (comPreco) head.push("Preço")

  const body: string[][] = []
  let grupoAtual = ""
  for (const linha of linhas) {
    if (linha.grupo && linha.grupo !== grupoAtual) {
      grupoAtual = linha.grupo
      const faixa = [grupoAtual, ""]
      if (comEstoque) faixa.push("")
      if (comPreco) faixa.push("")
      body.push(faixa)
    }
    const row = [linha.codigo, linha.nome]
    if (comEstoque) row.push(String(linha.estoque))
    if (comPreco) row.push(linha.preco > 0 ? `R$ ${dinheiro(linha.preco)}` : "")
    body.push(row)
  }

  autoTable(doc, {
    head: [head],
    body,
    startY: 34,
    theme: "plain",
    styles: {
      font: "helvetica",
      fontSize: 9,
      textColor: [26, 21, 17],
      cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
      overflow: "linebreak",
    },
    headStyles: {
      fontStyle: "bold",
      fillColor: [244, 241, 234],
      textColor: [26, 21, 17],
    },
    columnStyles: {
      0: { cellWidth: 18 },
      ...(comEstoque && comPreco
        ? { 2: { halign: "right" as const, cellWidth: 22 }, 3: { halign: "right" as const, cellWidth: 28 } }
        : comEstoque || comPreco
          ? { 2: { halign: "right" as const, cellWidth: comPreco ? 28 : 22 } }
          : {}),
    },
    didParseCell: (data) => {
      if (data.section !== "body") return
      const bruto = data.row.raw
      const celulas = Array.isArray(bruto) ? bruto : []
      const ehGrupo = Boolean(celulas[0]) && celulas.slice(1).every((item) => !item)
      if (!ehGrupo) return
      data.cell.styles.fontStyle = "bold"
      data.cell.styles.fillColor = [255, 253, 248]
      if (data.column.index === 0) data.cell.colSpan = head.length
    },
    margin: { left: 14, right: 14, bottom: 16 },
  })

  const url = URL.createObjectURL(doc.output("blob"))
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;"
  frame.onload = () => {
    window.setTimeout(() => {
      try {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
      } catch {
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
