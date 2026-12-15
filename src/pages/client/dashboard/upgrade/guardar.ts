import { CONFIG_PADRAO, PRECOS_INICIAIS, mesclarConfig, type AvaliacaoConfig, type ModeloPreco } from "./calculo"

const CHAVE_PRECOS = "gv-upgrade-precos"
const CHAVE_CONFIG = "gv-upgrade-config"
const CHAVE_LAUDOS = "gv-upgrade-laudos"
const DIAS = 30

export type LaudoUpgrade = {
  id: string
  criadoEm: string
  clienteNome: string
  clienteTelefone: string
  aparelho: string
  valorTroca: number
  laudo: Record<string, unknown>
}

function ler<T>(chave: string, vazio: T): T {
  try {
    const bruto = localStorage.getItem(chave)
    if (!bruto) return vazio
    return JSON.parse(bruto) as T
  } catch {
    return vazio
  }
}

export function lerPrecos(): ModeloPreco[] {
  const lista = ler<ModeloPreco[]>(CHAVE_PRECOS, [])
  return lista.length ? lista : PRECOS_INICIAIS
}

export function salvarPrecos(lista: ModeloPreco[]) {
  localStorage.setItem(CHAVE_PRECOS, JSON.stringify(lista))
}

export function lerConfig(): AvaliacaoConfig {
  return mesclarConfig(ler<Partial<AvaliacaoConfig> | null>(CHAVE_CONFIG, null))
}

export function salvarConfig(config: AvaliacaoConfig) {
  localStorage.setItem(CHAVE_CONFIG, JSON.stringify(config))
}

export function restaurarConfig() {
  localStorage.removeItem(CHAVE_CONFIG)
  return CONFIG_PADRAO
}

export function listarLaudos(): LaudoUpgrade[] {
  const limite = Date.now() - DIAS * 86400000
  const lista = ler<LaudoUpgrade[]>(CHAVE_LAUDOS, []).filter((item) => new Date(item.criadoEm).getTime() >= limite)
  localStorage.setItem(CHAVE_LAUDOS, JSON.stringify(lista))
  return lista.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
}

export function salvarLaudo(laudo: Omit<LaudoUpgrade, "id" | "criadoEm"> & { id?: string }) {
  const lista = listarLaudos()
  const id = laudo.id || `${Date.now().toString(36)}`
  const atual: LaudoUpgrade = {
    id,
    criadoEm: lista.find((item) => item.id === id)?.criadoEm || new Date().toISOString(),
    clienteNome: laudo.clienteNome,
    clienteTelefone: laudo.clienteTelefone,
    aparelho: laudo.aparelho,
    valorTroca: laudo.valorTroca,
    laudo: laudo.laudo,
  }
  const proxima = [atual, ...lista.filter((item) => item.id !== id)]
  localStorage.setItem(CHAVE_LAUDOS, JSON.stringify(proxima))
  return atual
}
