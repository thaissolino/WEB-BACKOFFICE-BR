import { api } from "../../../../services/api"
import {
  CONFIG_PADRAO,
  PRECOS_INICIAIS,
  completarModelosBaseCustos,
  completarTabelaSeminovos,
  mesclarConfig,
  type AvaliacaoConfig,
  type ModeloPreco,
  type TipoTroca,
} from "./calculo"

/**
 * Preços, regras e laudos da calculadora de upgrade ficam no servidor,
 * um conjunto por lojista. A configuração de um lojista não vale para outro.
 * O navegador guarda só uma cópia de leitura da conta aberta, para abrir rápido.
 */

const CHAVE_CACHE = "gv-upgrade-cache"
const CHAVE_CONTA = "@client:user"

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
  fotos: string[]
  laudo: Record<string, unknown>
}

function idDaConta() {
  try {
    const cru = JSON.parse(localStorage.getItem(CHAVE_CONTA) || "") as { id?: string }
    return String(cru?.id || "").trim()
  } catch {
    return ""
  }
}

function chaveCache(conta = idDaConta()) {
  return conta ? `${CHAVE_CACHE}:${conta}` : ""
}

function apagarCacheAntigo() {
  try {
    localStorage.removeItem(CHAVE_CACHE)
  } catch {
    /* a cópia antiga não pode vazar para outra conta */
  }
}

function cacheLer(): UpgradeServidor | null {
  apagarCacheAntigo()
  const chave = chaveCache()
  if (!chave) return null
  try {
    const bruto = localStorage.getItem(chave)
    if (!bruto) return null
    const dados = JSON.parse(bruto) as UpgradeServidor
    const config = mesclarConfig(dados.config)
    // Cópia antiga sem a marca pode estar zerada/sem os iPhones da
    // tabela: completa na leitura, sem tocar em preço editado.
    const precos = config.custosPecasV1 ? (config.tabelaSeminovosV1 ? dados.precos : completarTabelaSeminovos(dados.precos)) : completarModelosBaseCustos(config.tabelaSeminovosV1 ? dados.precos : completarTabelaSeminovos(dados.precos))
    return { ...dados, precos, config }
  } catch {
    return null
  }
}

function cacheGravar(dados: UpgradeServidor, conta = idDaConta()) {
  const chave = chaveCache(conta)
  if (!chave || idDaConta() !== conta) return
  try {
    localStorage.setItem(chave, JSON.stringify(dados))
  } catch {
    /* cache é só aceleração */
  }
}

export function temUpgradeDaConta() {
  return cacheLer() !== null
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
  const conta = idDaConta()
  const { data } = await api.get("/clients/upgrade")
  const config = mesclarConfig(data?.config)
  const precosBrutos = Array.isArray(data?.precos) ? data.precos : PRECOS_INICIAIS
  const dados: UpgradeServidor = {
    precos: config.custosPecasV1 ? (config.tabelaSeminovosV1 ? precosBrutos : completarTabelaSeminovos(precosBrutos)) : completarModelosBaseCustos(config.tabelaSeminovosV1 ? precosBrutos : completarTabelaSeminovos(precosBrutos)),
    config,
    podeEditar: data?.podeEditar === true,
    publicToken: String(data?.publicToken || ""),
    lojaNome: String(data?.lojaNome || ""),
    lojas: Array.isArray(data?.lojas) ? data.lojas.map(String) : [],
  }
  cacheGravar(dados, conta)
  return dados
}

export async function salvarUpgrade(precos: ModeloPreco[], config: AvaliacaoConfig): Promise<UpgradeServidor> {
  const conta = idDaConta()
  const { data } = await api.put("/clients/upgrade", { precos, config })
  const configSalva = mesclarConfig(data.config)
  const dados: UpgradeServidor = {
    precos: configSalva.custosPecasV1 ? (configSalva.tabelaSeminovosV1 ? data.precos : completarTabelaSeminovos(data.precos)) : completarModelosBaseCustos(configSalva.tabelaSeminovosV1 ? data.precos : completarTabelaSeminovos(data.precos)),
    config: configSalva,
    podeEditar: data.podeEditar === true,
    publicToken: String(data.publicToken || ""),
    lojaNome: String(data.lojaNome || ""),
    lojas: Array.isArray(data.lojas) ? data.lojas.map(String) : [],
  }
  cacheGravar(dados, conta)
  return dados
}

export function linkPublico(token: string) {
  if (!token) return ""
  // O link para enviar ao cliente passa pela API, que serve a prévia
  // (nome, foto/logo da marca) que o WhatsApp lê no HTML inicial e
  // leva o cliente para a calculadora. O endereço direto da página
  // continua sendo /troca/:token neste domínio.
  const apiBase = String(process.env.REACT_APP_API_URL || "").replace(/\/$/, "")
  return apiBase ? `${apiBase}/t/${token}` : `${window.location.origin}/troca/${token}`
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
  imei?: string
  faceId?: boolean
  camera?: boolean
  dockAudio?: boolean
  botaoVolume?: boolean
  lenteCamera?: boolean
  cameraFrontal?: boolean
  cameraTraseira?: boolean
  auricular?: boolean
  flash?: boolean
  inducao?: boolean
  power?: boolean
  setorCarga?: boolean
  tampaTraseira?: boolean
  clienteNome: string
  clienteTelefone: string
  desejado?: string
  precoDesejado?: number
  fotos?: string[]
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
    fotos: Array.isArray(item.fotos) ? item.fotos.filter((foto): foto is string => typeof foto === "string").slice(0, 4) : [],
    laudo: (item.payload as Record<string, unknown>) || {},
  }))
}
