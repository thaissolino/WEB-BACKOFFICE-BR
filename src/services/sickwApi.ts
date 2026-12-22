import { api } from "./api"
import { parseError } from "./api"
import { juntarConsultaCompleta } from "./sickwTexto"

const CONSULTA_APPLE = 61
const CONSULTA_BLACKLIST = 6

export type SickwServico = { id: number; nome: string; preco: string }

export type SickwConsulta = {
  status: string
  imei: string
  saldo?: string
  preco?: string
  pedidoId?: string
  servico?: string
  texto: string
}

export async function listarServicosSickw() {
  const { data } = await api.get<{ servicos: SickwServico[] }>("/clients/sickw/servicos")
  return data.servicos || []
}

export async function saldoSickw() {
  const { data } = await api.get<{ saldo: string }>("/clients/sickw/saldo")
  return data.saldo
}

export async function consultarImeiSickw(imei: string, serviceId: number) {
  try {
    const { data } = await api.post<SickwConsulta>("/clients/sickw/consultar", { imei, serviceId })
    return data
  } catch (err) {
    throw parseError(err).friend || "Não foi possível consultar o IMEI."
  }
}

export async function consultarImeiCompleto(imei: string) {
  const [apple, mundial] = await Promise.allSettled([
    consultarImeiSickw(imei, CONSULTA_APPLE),
    consultarImeiSickw(imei, CONSULTA_BLACKLIST),
  ])
  const textoApple = apple.status === "fulfilled" ? apple.value.texto : ""
  const textoMundial = mundial.status === "fulfilled" ? mundial.value.texto : ""
  if (!textoApple && !textoMundial) {
    const falha = apple.status === "rejected" ? apple.reason : mundial.status === "rejected" ? mundial.reason : ""
    throw typeof falha === "string" && falha ? falha : "Não foi possível consultar o IMEI."
  }
  const base = apple.status === "fulfilled" ? apple.value : (mundial as PromiseFulfilledResult<SickwConsulta>).value
  return { ...base, texto: juntarConsultaCompleta(textoApple, textoMundial) }
}