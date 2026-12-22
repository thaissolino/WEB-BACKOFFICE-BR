import { sessaoGet } from "../../../../services/sessaoAba";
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
const CATALOGO_VALIDADE_MS = 12 * 60 * 60 * 1000
let legadoMigrado = false

function chaveCatalogo(kind: CatalogKind, ativo?: boolean) {
  return `${clientIdDoLojista()}:${kind}:${ativo === undefined ? "*" : ativo ? "1" : "0"}`
}

/** Uma chave por tipo no disco: gravar um tipo nao le nem reescreve o catalogo inteiro. */
function chaveDisco(chave: string) {
  return chave ? `${CATALOGO_DISCO}:${chave}` : ""
}

/** Foto grande fica so na memoria e na chave propria dela; no disco do catalogo ela pesava ~1 MB. */
function semFotoPesada(items: CatalogItem[]) {
  return items.map((item) => {
    const foto = item.payload?.foto
    if (typeof foto !== "string" || foto.length <= 2048) return item
    return { ...item, payload: { ...item.payload, foto: "" } }
  })
}

function gravarDisco(chave: string, items: CatalogItem[]) {
  if (!chave || chave.startsWith(":")) return
  try {
    localStorage.setItem(chaveDisco(chave), JSON.stringify({ em: Date.now(), items: semFotoPesada(items) }))
  } catch {
    /* sem espaco; a lista segue na memoria */
  }
}

/** O formato antigo guardava todos os tipos num bloco so. Migra uma vez e apaga o bloco. */
function migrarLegado() {
  if (legadoMigrado) return
  legadoMigrado = true
  try {
    const id = clientIdDoLojista()
    if (!id) return
    const raw = localStorage.getItem(`${CATALOGO_DISCO}:${id}`)
    if (!raw) return
    const data = JSON.parse(raw) as Record<string, CatalogItem[]>
    if (data && typeof data === "object") {
      for (const [chave, items] of Object.entries(data)) {
        if (Array.isArray(items) && !localStorage.getItem(chaveDisco(chave))) gravarDisco(chave, items)
      }
    }
    localStorage.removeItem(`${CATALOGO_DISCO}:${id}`)
  } catch {
    /* formato antigo ilegivel: a busca nova repovoa */
  }
}

function lerDisco(chave: string) {
  if (!chave || chave.startsWith(":")) return null
  try {
    migrarLegado()
    const raw = localStorage.getItem(chaveDisco(chave))
    if (!raw) return null
    const data = JSON.parse(raw) as { em?: number; items?: CatalogItem[] }
    if (!Array.isArray(data?.items)) return null
    if (typeof data.em === "number" && Date.now() - data.em > CATALOGO_VALIDADE_MS) return null
    return data.items
  } catch {
    return null
  }
}

function gravarCatalogo(chave: string, items: CatalogItem[]) {
  catalogoMemoria.set(chave, items)
  gravarDisco(chave, items)
}

/** Depois de criar/editar/excluir, o guardado daquele tipo sai e volta fresco em segundo plano. */
function esquecerCatalogo(kind: CatalogKind) {
  const prefixo = `${clientIdDoLojista()}:${kind}:`
  const variantes: Array<boolean | undefined> = []
  for (const chave of Array.from(catalogoMemoria.keys())) {
    if (!chave.startsWith(prefixo)) continue
    catalogoMemoria.delete(chave)
    try { localStorage.removeItem(chaveDisco(chave)) } catch { /* segue */ }
    const sufixo = chave.slice(prefixo.length)
    variantes.push(sufixo === "*" ? undefined : sufixo === "1")
  }
  for (const sufixo of ["*", "1", "0"]) {
    try { localStorage.removeItem(chaveDisco(`${prefixo}${sufixo}`)) } catch { /* segue */ }
  }
  for (const ativo of variantes) void listCatalog(kind, ativo).catch(() => undefined)
}

export function catalogoPronto(kind: CatalogKind, ativo?: boolean) {
  const chave = chaveCatalogo(kind, ativo)
  const memoria = catalogoMemoria.get(chave)
  if (memoria) return memoria
  const disco = lerDisco(chave)
  if (!disco) return null
  catalogoMemoria.set(chave, disco)
  return disco
}

export function aquecerCatalogo(kind: CatalogKind, ativo?: boolean) {
  return listCatalog(kind, ativo)
}

/** Chamadas iguais ao mesmo tempo dividem a mesma busca, em vez de repetir na rede. */
export function listCatalog(kind: CatalogKind, ativo?: boolean) {
  const chave = chaveCatalogo(kind, ativo)
  const voo = catalogoVoos.get(chave)
  if (voo) return voo
  const novo = api.get(`/clients/catalog/${kind}`, {
    params: ativo === undefined ? undefined : { ativo: ativo ? "1" : "0" },
  }).then(({ data }) => {
    const items = (data.items as CatalogItem[]) ?? []
    gravarCatalogo(chave, items)
    return items
  }).finally(() => {
    if (catalogoVoos.get(chave) === novo) catalogoVoos.delete(chave)
  })
  catalogoVoos.set(chave, novo)
  return novo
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
  esquecerCatalogo(kind)
  return data.item as CatalogItem
}

export async function deleteCatalog(kind: CatalogKind, codes: number[]) {
  await api.post(`/clients/catalog/${kind}/delete`, { codes })
  esquecerCatalogo(kind)
}

export async function updateCatalog(
  kind: CatalogKind,
  code: number,
  body: { name?: string; active?: boolean; payload?: Record<string, unknown> },
) {
  const { data } = await api.put(`/clients/catalog/${kind}/${code}`, body)
  esquecerCatalogo(kind)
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
    const raw = sessaoGet("@client:user")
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
