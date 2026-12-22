import { api } from "../../../services/api"

export type FaixaTransferencia = "abertas" | "concluidas" | "estornadas"

type Pedido = { id?: string; received?: boolean }

export type PacoteTransferencias = {
  grupos: Record<FaixaTransferencia, Pedido[]>
  enviadasAbertas: Pedido[]
  enviadasConcluidas: Pedido[]
}

const CHAVE = "br-transferencias-loja"
const memoria = new Map<string, PacoteTransferencias>()
const memoriaEm = new Map<string, number>()
const voos = new Map<string, Promise<PacoteTransferencias | null>>()
const recebidasLocais = new Map<string, Map<string, Pedido>>()
const VALIDADE_MS = 15_000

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

function comRecebidasLocais(storeId: string, pacote: PacoteTransferencias): PacoteTransferencias {
  const locais = recebidasLocais.get(storeId)
  if (!locais?.size) return pacote
  const aindaAbertas = new Set(pacote.grupos.abertas.map((pedido) => pedido.id).filter(Boolean))
  for (const id of [...locais.keys()]) {
    const jaConcluida = pacote.grupos.concluidas.some((pedido) => pedido.id === id)
    if (!aindaAbertas.has(id) && jaConcluida) locais.delete(id)
  }
  if (!locais.size) {
    recebidasLocais.delete(storeId)
    return pacote
  }
  const semLocal = (lista: Pedido[]) => lista.filter((pedido) => !pedido.id || !locais.has(pedido.id))
  const extras = [...locais.values()].filter((pedido) => pedido.id && !pacote.grupos.concluidas.some((item) => item.id === pedido.id))
  return {
    ...pacote,
    grupos: {
      abertas: semLocal(pacote.grupos.abertas),
      concluidas: [...extras, ...semLocal(pacote.grupos.concluidas)],
      estornadas: pacote.grupos.estornadas,
    },
  }
}

export function marcarRecebidaLocal(storeId: string, order: Pedido) {
  if (!storeId || !order.id) return
  const locais = recebidasLocais.get(storeId) || new Map<string, Pedido>()
  locais.set(order.id, { ...order, received: true } as Pedido)
  recebidasLocais.set(storeId, locais)
  const atual = memoria.get(storeId)
  if (!atual) return
  memoria.set(storeId, comRecebidasLocais(storeId, atual))
  gravarDisco()
}

export function desfazerRecebidaLocal(storeId: string, order: Pedido) {
  if (!storeId || !order.id) return
  recebidasLocais.get(storeId)?.delete(order.id)
  const atual = memoria.get(storeId)
  if (!atual) return
  const semEsta = (lista: Pedido[]) => lista.filter((pedido) => pedido.id !== order.id)
  memoria.set(storeId, {
    ...atual,
    grupos: {
      abertas: atual.grupos.abertas.some((pedido) => pedido.id === order.id) ? atual.grupos.abertas : [order, ...atual.grupos.abertas],
      concluidas: semEsta(atual.grupos.concluidas),
      estornadas: atual.grupos.estornadas,
    },
  })
  gravarDisco()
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
    const protegido = comRecebidasLocais(storeId, pacote)
    memoria.set(storeId, protegido)
    memoriaEm.set(storeId, Date.now())
    gravarDisco()
    return protegido
  })
}

export function aquecerTransferencias(storeId?: string, forcar = false) {
  if (!storeId) return Promise.resolve(null)
  // Recem-baixado nao baixa as 7 listas de novo a cada clique/aba.
  const pronto = memoria.get(storeId)
  if (!forcar && pronto && Date.now() - (memoriaEm.get(storeId) || 0) < VALIDADE_MS) return Promise.resolve(comRecebidasLocais(storeId, pronto))
  const voo = voos.get(storeId)
  if (voo && !forcar) return voo
  if (voo && forcar) {
    return voo.then(() => aquecerTransferencias(storeId, true))
  }
  const novo = baixar(storeId)
    .catch(() => memoria.get(storeId) || vazio())
    .finally(() => {
      voos.delete(storeId)
    })
  voos.set(storeId, novo)
  return novo
}
