import { api } from "../../../services/api"

export type FaixaTransferencia = "abertas" | "concluidas" | "estornadas"

type Pedido = { id?: string }

export type PacoteTransferencias = {
  grupos: Record<FaixaTransferencia, Pedido[]>
  enviadasAbertas: Pedido[]
  enviadasConcluidas: Pedido[]
}

const CHAVE = "br-transferencias-loja"
const memoria = new Map<string, PacoteTransferencias>()
const voos = new Map<string, Promise<PacoteTransferencias | null>>()

function vazio(): PacoteTransferencias {
  return {
    grupos: { abertas: [], concluidas: [], estornadas: [] },
    enviadasAbertas: [],
    enviadasConcluidas: [],
  }
}

function lerDisco() {
  try {
    const salvo = sessionStorage.getItem(CHAVE)
    if (!salvo) return
    const dados = JSON.parse(salvo) as Record<string, PacoteTransferencias>
    for (const [id, pacote] of Object.entries(dados)) {
      if (!pacote?.grupos) continue
      memoria.set(id, pacote)
    }
  } catch {
    sessionStorage.removeItem(CHAVE)
  }
}

function gravarDisco() {
  try {
    sessionStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(memoria)))
  } catch {
    /* a tela segue com o que está na memória */
  }
}

lerDisco()

export function pacoteDaLoja(storeId: string) {
  if (!storeId) return null
  return memoria.get(storeId) || null
}

function pedidosDe(data: { orders?: Pedido[] } | undefined) {
  return Array.isArray(data?.orders) ? data.orders : []
}

function baixar(storeId: string) {
  const loja = (papel: "enviadas" | "recebidas", faixa: "abertas" | "concluidas") =>
    api.get("/clients/loja-transferencias", { params: { storeId, papel, faixa } })
      .then(({ data }) => pedidosDe(data))
      .catch(() => [] as Pedido[])
  const compra = (kind: FaixaTransferencia) =>
    api.get("/clients/transferencias", { params: { kind, storeId } })
      .then(({ data }) => pedidosDe(data))
      .catch(() => [] as Pedido[])
  return Promise.all([
    loja("recebidas", "abertas"),
    loja("recebidas", "concluidas"),
    compra("abertas"),
    compra("recebidas"),
    compra("estornadas"),
    loja("enviadas", "abertas"),
    loja("enviadas", "concluidas"),
  ]).then(([lojaAbertas, lojaConcluidas, comprasAbertas, comprasConcluidas, comprasEstornadas, enviadasAbertas, enviadasConcluidas]) => {
    const pacote: PacoteTransferencias = {
      grupos: {
        abertas: [...comprasAbertas, ...lojaAbertas],
        concluidas: [...comprasConcluidas, ...lojaConcluidas],
        estornadas: comprasEstornadas,
      },
      enviadasAbertas,
      enviadasConcluidas,
    }
    memoria.set(storeId, pacote)
    gravarDisco()
    return pacote
  })
}

export function aquecerTransferencias(storeId?: string) {
  if (!storeId) return Promise.resolve(null)
  const voo = voos.get(storeId)
  if (voo) return voo
  const novo = baixar(storeId)
    .catch(() => memoria.get(storeId) || vazio())
    .finally(() => {
      voos.delete(storeId)
    })
  voos.set(storeId, novo)
  return novo
}
