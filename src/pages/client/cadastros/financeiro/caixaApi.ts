import { api } from "../../../../services/api"

export type LojaCaixa = {
  code: number
  name: string
  active: boolean
  payload: Record<string, unknown>
  createdAt: string
}

const memoria = new Map<string, LojaCaixa[]>()
const voos = new Map<string, Promise<LojaCaixa[]>>()
const CAIXAS_DISCO = "gv-caixas"
const CAIXAS_LOCAL = "gv-caixas-local"

function clienteDaSessao() {
  try {
    const user = JSON.parse(localStorage.getItem("@client:user") || "{}") as { id?: string }
    return String(user.id || "")
  } catch {
    return ""
  }
}

function chaveCaixas(ativo?: boolean, storeId?: string) {
  return `${clienteDaSessao()}:${ativo === undefined ? "*" : ativo ? "1" : "0"}:${storeId || ""}`
}

function lerCaixasGuardados(onde: Storage, chaveDisco: string) {
  try {
    const raw = onde.getItem(chaveDisco)
    if (!raw) return {} as Record<string, LojaCaixa[]>
    const data = JSON.parse(raw) as Record<string, LojaCaixa[]>
    return data && typeof data === "object" ? data : {}
  } catch {
    return {} as Record<string, LojaCaixa[]>
  }
}

function lerCaixasDisco() {
  return lerCaixasGuardados(sessionStorage, CAIXAS_DISCO)
}

function gravarCaixas(chave: string, items: LojaCaixa[]) {
  memoria.set(chave, items)
  try {
    const disco = lerCaixasDisco()
    disco[chave] = items
    sessionStorage.setItem(CAIXAS_DISCO, JSON.stringify(disco))
  } catch {
    /* a tela segue com o que está na memória */
  }
  try {
    const local = lerCaixasGuardados(localStorage, CAIXAS_LOCAL)
    local[chave] = items
    localStorage.setItem(CAIXAS_LOCAL, JSON.stringify(local))
  } catch {
    /* a próxima entrada ainda busca a lista */
  }
}

export function limparCaixasGuardados() {
  memoria.clear()
  voos.clear()
  try {
    sessionStorage.removeItem(CAIXAS_DISCO)
    localStorage.removeItem(CAIXAS_LOCAL)
  } catch {
    /* sem sessão */
  }
}

function caixasDaLoja(items: LojaCaixa[], storeId: string) {
  return items.filter((item) => {
    const marcado = String(item.payload?.storeId || "").trim()
    return !marcado || marcado === storeId
  })
}

export function caixasGuardados(ativo?: boolean, storeId?: string) {
  if (!storeId || !clienteDaSessao()) return null
  const chave = chaveCaixas(ativo, storeId)
  const atual = memoria.get(chave)
  if (atual) return caixasDaLoja(atual, storeId)
  const disco = lerCaixasDisco()[chave]
  const guardado = Array.isArray(disco) ? disco : lerCaixasGuardados(localStorage, CAIXAS_LOCAL)[chave]
  if (!Array.isArray(guardado)) return null
  const daLoja = caixasDaLoja(guardado, storeId)
  memoria.set(chave, daLoja)
  return daLoja
}

export async function listLojaCaixas(ativo?: boolean, storeId?: string) {
  const { data } = await api.get("/clients/caixas", {
    params: {
      ...(ativo === undefined ? {} : { ativo: ativo ? "1" : "0" }),
      ...(storeId ? { storeId } : {}),
      _: Date.now(),
    },
  })
  const recebidos = (data.items as LojaCaixa[]) ?? []
  const items = storeId ? caixasDaLoja(recebidos, storeId) : recebidos
  if (storeId) gravarCaixas(chaveCaixas(ativo, storeId), items)
  return items
}

export function aquecerCaixas(ativo?: boolean, storeId?: string) {
  if (!storeId) return Promise.resolve([] as LojaCaixa[])
  const chave = chaveCaixas(ativo, storeId)
  const voo = voos.get(chave)
  if (voo) return voo
  const novo = listLojaCaixas(ativo, storeId).finally(() => voos.delete(chave))
  voos.set(chave, novo)
  return novo
}

export async function createLojaCaixa(name: string, storeId: string, payload?: Record<string, unknown>) {
  const { data } = await api.post("/clients/caixas", { name, storeId, ...(payload ? { payload } : {}) })
  limparCaixasGuardados()
  return data.item as LojaCaixa
}

export async function updateLojaCaixa(
  code: number,
  body: { name?: string; active?: boolean; payload?: Record<string, unknown>; storeId: string },
) {
  const { data } = await api.put(`/clients/caixas/${code}`, body)
  limparCaixasGuardados()
  return data.item as LojaCaixa
}

export async function deleteLojaCaixas(codes: number[], storeId: string) {
  await api.post("/clients/caixas/delete", { codes, storeId })
  limparCaixasGuardados()
}
