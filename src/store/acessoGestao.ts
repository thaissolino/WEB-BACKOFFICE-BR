type PermissaoInvoice = Record<string, unknown> | null | undefined

const ABERTOS_NO_ACESSO_ANTIGO = new Set([
  "MELHORES_PRECOS",
  "LISTAS_COMPRAS",
  "PERDIDOS",
  "BUSCAR_IMEI",
  "TABELA_PRECO",
  "PLANO_CONTAS",
  "DESPESAS",
  "RELATORIO_DRE",
  "RELATORIO_DESPESA",
  "RELATORIO_ITENS",
  "RELATORIO_AUDITORIA",
  "RELATORIO_ESTOQUE",
  "RELATORIO_ETIQUETAS",
  "RELATORIO_IMEI",
  "ETIQUETAS",
])

export function acessoGestaoNovo(perms: PermissaoInvoice) {
  return typeof perms?.MELHORES_PRECOS === "boolean"
}

export function podeGestao(perms: PermissaoInvoice, chave: string) {
  if (!perms) return false
  const valor = perms[chave]
  if (chave === "RELATORIO_ETIQUETAS" && valor == null) return podeGestao(perms, "RELATORIO_ESTOQUE")
  if (chave === "RELATORIO_DESPESA" && valor == null) {
    return perms.DESPESAS === true || perms.RELATORIO_DRE === true || (!acessoGestaoNovo(perms) && perms.enabled === true)
  }
  if (valor === true) return true
  if (valor === false) return false
  if (acessoGestaoNovo(perms)) return false
  return perms.enabled === true && ABERTOS_NO_ACESSO_ANTIGO.has(chave)
}

export function podeVendas(perms: { VENDAS_CONCLUIDAS?: { enabled?: boolean }; GERENCIAR_INVOICES?: PermissaoInvoice } | null | undefined) {
  if (perms?.VENDAS_CONCLUIDAS?.enabled) return true
  const invoices = perms?.GERENCIAR_INVOICES
  if (acessoGestaoNovo(invoices)) return false
  return invoices?.enabled === true
}

const LEGADO_CAIXA: Record<string, string> = {
  CAIXAS_PERMITIDOS: "CAIXAS",
  CAIXAS_BR_PERMITIDOS: "CAIXAS_BR",
  CAIXAS_LOJAS_PERMITIDOS: "CAIXAS_LOJAS",
}

export function normalizarNomeCaixa(nome: unknown) {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*[-–]\s*/g, " — ")
    .trim()
    .toLocaleUpperCase("pt-BR")
}

export function listaCaixasLiberadas(
  perms: PermissaoInvoice,
  chave: "CAIXAS_PERMITIDOS" | "CAIXAS_BR_PERMITIDOS" | "CAIXAS_LOJAS_PERMITIDOS",
): string[] {
  const nova = perms?.[chave]
  const legada = perms?.[LEGADO_CAIXA[chave]]
  const lista = Array.isArray(nova) && nova.length ? nova : legada
  return Array.isArray(lista) ? lista.map(String).filter(Boolean) : []
}

export function podeCaixa(perms: PermissaoInvoice, chave: "CAIXAS_PERMITIDOS" | "CAIXAS_BR_PERMITIDOS" | "CAIXAS_LOJAS_PERMITIDOS") {
  return listaCaixasLiberadas(perms, chave).length > 0
}

/** Caixa liberado casa sem caixa/acento; nome solto antigo casa com
 * "LOJA — CAIXA". JAIR BOLSONARO nunca entra. */
export function caixaLiberado(
  perms: PermissaoInvoice,
  chave: "CAIXAS_PERMITIDOS" | "CAIXAS_BR_PERMITIDOS" | "CAIXAS_LOJAS_PERMITIDOS",
  nomes: Array<string | null | undefined>,
) {
  const liberados = listaCaixasLiberadas(perms, chave).map(normalizarNomeCaixa).filter((nome) => nome && nome !== "JAIR BOLSONARO")
  if (!liberados.length) return false
  return nomes.filter(Boolean).some((nome) => {
    const atual = normalizarNomeCaixa(nome)
    return liberados.some((liberado) => liberado === atual || atual.endsWith(` — ${liberado}`) || liberado.endsWith(` — ${atual}`))
  })
}

export const CHAVE_DO_MENU: Record<string, string> = {
  "cadastro-lojistas": "LOJISTAS",
  "cadastro-lojas": "LOJISTAS",
  "cadastro-fornecedores": "FORNECEDORES",
  "cadastro-produtos": "PRODUTOS",
  "cadastro-freteiros": "FRETEIROS",
  "cadastro-outros": "OUTROS",
  "cadastro-tabela-preco": "TABELA_PRECO",
  "compras-invoices": "INVOICES",
  "compras-dolar": "MEDIA_DOLAR",
  "compras-relatorios": "RELATORIOS",
  "compras-precos": "MELHORES_PRECOS",
  "compras-listas": "LISTAS_COMPRAS",
  "compras-perdidos": "PERDIDOS",
  "compras-imei": "BUSCAR_IMEI",
  "compras-etiquetas": "ETIQUETAS",
  "mov-fin-plano": "PLANO_CONTAS",
  "mov-fin-despesas": "DESPESAS",
  "mov-transferencias": "TRANSFERENCIAS",
  "relatorio-dre": "RELATORIO_DRE",
  "relatorio-despesa": "RELATORIO_DESPESA",
  "relatorio-itens-vendas": "RELATORIO_ITENS",
  "relatorio-auditoria-estoque": "RELATORIO_AUDITORIA",
  "relatorio-estoque": "RELATORIO_ESTOQUE",
  "relatorio-etiquetas": "RELATORIO_ETIQUETAS",
  "relatorio-imei": "RELATORIO_IMEI",
}

export const ABA_GESTAO: Record<string, string> = {
  "melhores-precos": "MELHORES_PRECOS",
  "shopping-lists": "LISTAS_COMPRAS",
  "lost-products": "PERDIDOS",
  "imei-search": "BUSCAR_IMEI",
}
