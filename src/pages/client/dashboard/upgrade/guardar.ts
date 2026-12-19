import { api } from "../../../../services/api"
import {
  CONFIG_PADRAO,
  PRECOS_INICIAIS,
  mesclarConfig,
  type AvaliacaoConfig,
  type ModeloPreco,
  type TipoTroca,
} from "./calculo"

/**
 * Preços, regras e laudos da calculadora de upgrade ficam no servidor,
 * um conjunto por lojista (tabela única para todas as lojas dele).
 * O navegador guarda só uma cópia de leitura para abrir rápido.
 */

const CHAVE_CACHE = "gv-upgrade-cache"

export type UpgradeServidor = {
  precos: ModeloPreco[]
  config: AvaliacaoConfig
  podeEditar: boolean
  publicToken: string
  lojaNome: string
  lojas: string[]
}

export type LaudoUpgrade = {
  id: string
  criadoEm: string
  clienteNome: string
  clienteTelefone: string
  aparelho: string
  valorTroca: number
  origem?: string
  laudo: Record<string, unknown>
}

function cacheLer(): UpgradeServidor | null {
  try {
    const bruto = localStorage.getItem(CHAVE_CACHE)
    if (!bruto) return null
    const dados = JSON.parse(bruto) as UpgradeServidor
    return { ...dados, config: mesclarConfig(dados.config) }
  } catch {
    return null
  }
}

function cacheGravar(dados: UpgradeServidor) {
  try {
    localStorage.setItem(CHAVE_CACHE, JSON.stringify(dados))
  } catch {
    /* cache é só aceleração */
  }
}

export function upgradeEmCache(): UpgradeServidor {
  return (
    cacheLer() || {
      precos: PRECOS_INICIAIS,
      config: CONFIG_PADRAO,
      podeEditar: false,
      publicToken: "",
      lojaNome: "",
      lojas: [],
    }
  )
}

export async function lerUpgrade(): Promise<UpgradeServidor> {
  const { data } = await api.get("/clients/upgrade")
  const dados: UpgradeServidor = {
    precos: Array.isArray(data?.precos) && data.precos.length ? data.precos : PRECOS_INICIAIS,
    config: mesclarConfig(data?.config),
    podeEditar: data?.podeEditar === true,
    publicToken: String(data?.publicToken || ""),
    lojaNome: String(data?.lojaNome || ""),
    lojas: Array.isArray(data?.lojas) ? data.lojas.map(String) : [],
  }
  cacheGravar(dados)
  return dados
}

export async function salvarUpgrade(precos: ModeloPreco[], config: AvaliacaoConfig): Promise<UpgradeServidor> {
  const { data } = await api.put("/clients/upgrade", { precos, config })
  const dados: UpgradeServidor = {
    precos: data.precos,
    config: mesclarConfig(data.config),
    podeEditar: data.podeEditar === true,
    publicToken: String(data.publicToken || ""),
    lojaNome: String(data.lojaNome || ""),
    lojas: Array.isArray(data.lojas) ? data.lojas.map(String) : [],
  }
  cacheGravar(dados)
  return dados
}

export function linkPublico(token: string) {
  if (!token) return ""
  // O link para enviar ao cliente passa pela API, que serve a prévia
  // (nome, foto/logo da marca) que o WhatsApp lê no HTML inicial e
  // leva o cliente para a calculadora. O endereço direto da página
  // continua sendo /troca/:token neste domínio.
  const apiBase = String(process.env.REACT_APP_API_URL || "").replace(/\/$/, "")
  return apiBase ? `${apiBase}/troca/${token}` : `${window.location.origin}/troca/${token}`
}

export type RespostasAvaliacao = {
  aparelho: string
  tipo?: TipoTroca
  precoBase?: number
  tela: number
  bateria: number
  bateriaPct?: number
  carcaca: number
  funcionamento: number
  peca: number
  comCaixa: boolean
  bloqueado?: boolean
  faceId?: boolean
  clienteNome: string
  clienteTelefone: string
  desejado?: string
  precoDesejado?: number
}

export type ResultadoAvaliacao = {
  id: string
  valorTroca: number
  bloqueado: boolean
  validoAte: string
  validadeDias: number
  taxas: { parcelas: number; taxa: number }[]
  payload: Record<string, unknown>
}

export async function salvarAvaliacao(respostas: RespostasAvaliacao): Promise<ResultadoAvaliacao> {
  const { data } = await api.post("/clients/upgrade/avaliacoes", respostas)
  return data as ResultadoAvaliacao
}

export async function listarLaudos(): Promise<LaudoUpgrade[]> {
  const { data } = await api.get("/clients/upgrade/avaliacoes")
  const lista = Array.isArray(data?.avaliacoes) ? data.avaliacoes : []
  return lista.map((item: Record<string, unknown>) => ({
    id: String(item.id || ""),
    criadoEm: String(item.createdAt || ""),
    clienteNome: String(item.clienteNome || ""),
    clienteTelefone: String(item.clienteTelefone || ""),
    aparelho: String(item.aparelho || ""),
    valorTroca: Number(item.valorTroca) || 0,
    origem: String(item.origem || "loja"),
    laudo: (item.payload as Record<string, unknown>) || {},
  }))
}
