import conecta from "./logos/conecta-store.png"
import big from "./logos/big-store.png"
import vila from "./logos/vila-store.png"
import boy from "./logos/boy-iphones.png"
import pai from "./logos/pai-do-cell.png"

function semAcento(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

export type MarcaLoja = "conecta" | "big" | "vila" | "boy" | "pai"

const ARQUIVO: Record<MarcaLoja, string> = {
  conecta,
  big,
  vila,
  boy,
  pai,
}

export function chaveDaMarca(nome: string, _codigo = "") {
  const texto = semAcento(nome).replace(/[^a-z0-9]/g, "")
  if (!texto) return ""
  if (texto.includes("conecta")) return "conecta"
  if (texto.includes("bigstore") || texto.startsWith("big")) return "big"
  if (texto.includes("vilastore") || texto.startsWith("vila")) return "vila"
  if (texto.includes("boyiphone") || texto.startsWith("boy")) return "boy"
  if (texto.includes("paidocell") || texto.includes("paidoce")) return "pai"
  return ""
}

export function arquivoDaMarca(chave: string) {
  if (chave === "conecta" || chave === "big" || chave === "vila" || chave === "boy" || chave === "pai") return ARQUIVO[chave]
  return ""
}

export function logoDaMarca(nome: string, codigo = "") {
  return arquivoDaMarca(chaveDaMarca(nome, codigo))
}
