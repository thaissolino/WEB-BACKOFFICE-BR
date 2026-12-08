const CHAVE = "br-gestao-estoque"
export const ESTOQUE_DOIS = "estoque-2"

export function estoqueAtual() {
  return sessionStorage.getItem(CHAVE) || ""
}

export function gravarEstoqueAtual(id: string) {
  sessionStorage.setItem(CHAVE, id)
  window.dispatchEvent(new Event("br-estoque"))
}
