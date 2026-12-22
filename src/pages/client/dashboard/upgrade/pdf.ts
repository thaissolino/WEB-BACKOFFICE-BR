import { jsPDF } from "jspdf"
import { brl } from "./calculo"

/** PDF da proposta de troca, com validade, para mandar ao cliente. */
export function baixarPdfProposta(dados: {
  lojaNome: string
  clienteNome: string
  aparelho: string
  valorTroca: number
  validoAte: string
  criterios: Array<{ criterio: string; label: string }>
  desejado?: string
  diferenca?: number
  parcela?: string
}) {
  const doc = new jsPDF({ unit: "mm", format: "a4" })
  const validade = new Date(dados.validoAte).toLocaleDateString("pt-BR")
  let y = 22
  const linha = (texto: string, tamanho = 12, negrito = false) => {
    doc.setFont("helvetica", negrito ? "bold" : "normal")
    doc.setFontSize(tamanho)
    doc.text(texto, 18, y)
    y += tamanho * 0.55 + 3
  }
  linha(dados.lojaNome || "Loja", 18, true)
  linha("Proposta de troca de aparelho", 14, true)
  y += 4
  if (dados.clienteNome) linha(`Cliente: ${dados.clienteNome}`)
  linha(`Aparelho avaliado: ${dados.aparelho}`)
  linha(`Valor que a loja paga na troca: ${brl(dados.valorTroca)}`, 14, true)
  if (dados.desejado) linha(`Aparelho desejado: ${dados.desejado}`)
  if (dados.diferenca != null && dados.diferenca > 0) linha(`Diferença: ${brl(dados.diferenca)}`)
  if (dados.parcela) linha(dados.parcela)
  y += 3
  linha("Estado avaliado:", 12, true)
  for (const item of dados.criterios) linha(`- ${item.criterio}: ${item.label}`, 11)
  y += 4
  linha(`Proposta válida até ${validade}, sujeita à conferência do aparelho na loja.`, 11)
  doc.save(`proposta-troca-${dados.aparelho.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`)
}
