import { api } from "../../../services/api"
import type { TamanhoEtiqueta, ValorEtiqueta } from "../../gestao-invoices/components/utils/etiquetaPadrao"

const CHAVE = "gv-etiqueta-padrao-cliente"

export type PadraoEtiqueta = {
  barras: boolean
  codigo: boolean
  valor: ValorEtiqueta
  bateria: boolean
  tamanho: TamanhoEtiqueta
}

function normalizar(data: unknown): PadraoEtiqueta | null {
  if (!data || typeof data !== "object") return null
  const item = data as Record<string, unknown>
  const tamanho = item.tamanho === "29x90" || item.tamanho === "90x29" || item.tamanho === "42x25" ? item.tamanho : null
  if (!tamanho) return null
  return {
    barras: item.barras !== false,
    codigo: item.codigo === true,
    valor: item.valor === "venda" || item.valor === "custo" ? item.valor : "nenhum",
    bateria: item.bateria === true,
    tamanho,
  }
}

export function lerPadraoEtiquetaLocal() {
  try {
    return normalizar(JSON.parse(localStorage.getItem(CHAVE) || "null"))
  } catch {
    return null
  }
}

export function gravarPadraoEtiquetaLocal(padrao: PadraoEtiqueta) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(padrao))
  } catch {
    /* o navegador bloqueou o armazenamento */
  }
}

export function mesmoPadrao(a: PadraoEtiqueta, b: PadraoEtiqueta) {
  return a.barras === b.barras && a.codigo === b.codigo && a.valor === b.valor && a.bateria === b.bateria && a.tamanho === b.tamanho
}

let voo: Promise<PadraoEtiqueta | null> | null = null

export function buscarPadraoEtiqueta() {
  if (!voo) {
    voo = api.get("/clients/etiquetas-padrao")
      .then(({ data }) => {
        const padrao = normalizar(data)
        if (padrao) gravarPadraoEtiquetaLocal(padrao)
        return padrao
      })
      .catch(() => lerPadraoEtiquetaLocal())
      .finally(() => { voo = null })
  }
  return voo
}

export function aquecerPadraoEtiqueta() {
  void buscarPadraoEtiqueta()
}
