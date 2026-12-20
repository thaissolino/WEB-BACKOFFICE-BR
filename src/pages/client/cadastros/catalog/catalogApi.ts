import { api } from "../../../../services/api"

export type CatalogKind =
  | "user"
  | "group"
  | "representative"
  | "identifier"
  | "payment"
  | "account_plan"
  | "cash_register"
  | "promotion"
  | "price_table"
  | "sector"
  | "location"
  | "expense"
  | "commission"
  | "activity_type"
  | "letter"
  | "store_group"
  | "carrier"
  | "sigep_package"
  | "shared_stock"
  | "product_category"
  | "brand"
  | "collection"

export type CatalogItem = {
  code: number
  kind: CatalogKind
  name: string
  active: boolean
  payload: Record<string, unknown>
  createdAt: string
}

const catalogoMemoria = new Map<string, CatalogItem[]>()
const catalogoVoos = new Map<string, Promise<CatalogItem[]>>()
const CATALOGO_DISCO = "gv-catalogo"

function chaveCatalogo(kind: CatalogKind, ativo?: boolean) {
  return `${clientIdDoLojista()}:${kind}:${ativo === undefined ? "*" : ativo ? "1" : "0"}`
}

function chaveCatalogoDisco() {
  const id = clientIdDoLojista()
  return id ? `${CATALOGO_DISCO}:${id}` : ""
}

function lerCatalogoDisco() {
  try {
    const chave = chaveCatalogoDisco()
    if (!chave) return {} as Record<string, CatalogItem[]>
    const raw = localStorage.getItem(chave)
    if (!raw) return {} as Record<string, CatalogItem[]>
    const data = JSON.parse(raw) as Record<string, CatalogItem[]>
    return data && typeof data === "object" ? data : {}
  } catch {
    return {} as Record<string, CatalogItem[]>
  }
}

function gravarCatalogo(chave: string, items: CatalogItem[]) {
  catalogoMemoria.set(chave, items)
  try {
    const discoChave = chaveCatalogoDisco()
    if (!discoChave) return
    const disco = lerCatalogoDisco()
    disco[chave] = items
    localStorage.setItem(discoChave, JSON.stringify(disco))
  } catch {
    /* sem espaço; a lista segue na memória */
  }
}

export function catalogoPronto(kind: CatalogKind, ativo?: boolean) {
  const chave = chaveCatalogo(kind, ativo)
  const memoria = catalogoMemoria.get(chave)
  if (memoria) return memoria
  const disco = lerCatalogoDisco()[chave]
  if (!Array.isArray(disco)) return null
  catalogoMemoria.set(chave, disco)
  return disco
}

export function aquecerCatalogo(kind: CatalogKind, ativo?: boolean) {
  const chave = chaveCatalogo(kind, ativo)
  const voo = catalogoVoos.get(chave)
  if (voo) return voo
  const novo = listCatalog(kind, ativo).finally(() => catalogoVoos.delete(chave))
  catalogoVoos.set(chave, novo)
  return novo
}

export async function listCatalog(kind: CatalogKind, ativo?: boolean) {
  const { data } = await api.get(`/clients/catalog/${kind}`, {
    params: ativo === undefined ? undefined : { ativo: ativo ? "1" : "0" },
  })
  const items = (data.items as CatalogItem[]) ?? []
  gravarCatalogo(chaveCatalogo(kind, ativo), items)
  return items
}

export async function getCatalog(kind: CatalogKind, code: number) {
  const { data } = await api.get(`/clients/catalog/${kind}/${code}`)
  return data.item as CatalogItem
}

export async function createCatalog(
  kind: CatalogKind,
  body: { name: string; active?: boolean; payload?: Record<string, unknown> },
) {
  const { data } = await api.post(`/clients/catalog/${kind}`, body)
  return data.item as CatalogItem
}

export async function deleteCatalog(kind: CatalogKind, codes: number[]) {
  await api.post(`/clients/catalog/${kind}/delete`, { codes })
}

export async function updateCatalog(
  kind: CatalogKind,
  code: number,
  body: { name?: string; active?: boolean; payload?: Record<string, unknown> },
) {
  const { data } = await api.put(`/clients/catalog/${kind}/${code}`, body)
  return data.item as CatalogItem
}

export function payloadStr(item: CatalogItem, key: string) {
  const value = item.payload[key]
  if (value === true) return "Sim"
  if (value === false) return "Não"
  if (value == null) return ""
  return String(value)
}

export function clientIdDoLojista() {
  try {
    const raw = localStorage.getItem("@client:user")
    return raw ? String(JSON.parse(raw).id || "") : ""
  } catch {
    return ""
  }
}

/** Gasto do painel. Não entra na loja. */
export function lancamentoDoPainel(item: CatalogItem) {
  const origem = String(item.payload.origem || "")
  const loja = String(item.payload.storeId || "")
  return origem === "backoffice" || loja === "geral"
}

/** Despesa ou receita desta loja. O lançamento do painel fica só no backoffice. */
export function lancamentoDaLoja(item: CatalogItem, clientId = clientIdDoLojista(), storeId = "") {
  if (lancamentoDoPainel(item)) return false
  const dono = String(item.payload.clientId || "")
  const loja = String(item.payload.storeId || "")
  if (clientId && dono && dono !== clientId) return false
  if (storeId && loja && loja !== storeId) return false
  return true
}

function nomeLojaLimpo(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
}

export function lojaPrincipalDaConta(stores: Array<{ id: string; name: string; code?: string }>) {
  return [...stores].sort((left, right) => String(left.code || "zzzzzz").localeCompare(String(right.code || "zzzzzz")))[0]
}

/** Cadastro do usuário fica na loja em que foi registrado. Sem loja gravada, vale a loja principal. */
export function usuarioDaLojaDeCadastro(
  item: CatalogItem,
  storeId: string,
  storeName: string,
  principal?: { id: string; name: string },
) {
  if (item.kind !== "user") return true
  const cadastroId = String(item.payload.storeId || "").trim()
  if (cadastroId) return Boolean(storeId) && cadastroId === storeId
  const loja = String(item.payload.loja || "").trim()
  if (loja && !loja.includes(",")) {
    const atual = nomeLojaLimpo(storeName)
    return Boolean(atual) && nomeLojaLimpo(loja) === atual
  }
  if (!principal) return true
  return storeId === principal.id
}

export function formatCadDate(iso: string) {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("pt-BR")
}
