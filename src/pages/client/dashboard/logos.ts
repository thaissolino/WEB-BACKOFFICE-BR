import conecta from "./logos/conecta-store.png"
import big from "./logos/big-store.png"
import vila from "./logos/vila-store.png"

function semAcento(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

export type MarcaLoja = "conecta" | "big" | "vila"

const ARQUIVO: Record<MarcaLoja, string> = {
  conecta,
  big,
  vila,
}

export function chaveDaMarca(nome: string, codigo = "") {
  const texto = semAcento(`${nome} ${codigo}`).replace(/[^a-z0-9]/g, "")
  if (!texto) return ""
  if (texto.includes("conecta") || texto.includes("001001")) return "conecta"
  if (texto.includes("big") || texto.includes("001002")) return "big"
  if (texto.includes("vila") || texto.includes("001005")) return "vila"
  return ""
}

export function arquivoDaMarca(chave: string) {
  if (chave === "conecta" || chave === "big" || chave === "vila") return ARQUIVO[chave]
  return ""
}

export function logoDaMarca(nome: string, codigo = "") {
  return arquivoDaMarca(chaveDaMarca(nome, codigo))
}
