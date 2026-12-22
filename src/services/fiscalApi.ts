import { api, parseError } from "./api"
import { lojaAberta } from "../pages/client/lojaAberta"

export type FiscalAmbiente = "1" | "2"
export type FiscalModelo = "55" | "65"

export type FiscalConfig = {
  ambiente: FiscalAmbiente
  uf: string
  cMun: string
  xMun: string
  cnpj: string
  razaoSocial: string
  nomeFantasia: string
  ie: string
  crt: "1" | "2" | "3"
  xLgr: string
  nro: string
  xCpl: string
  xBairro: string
  cep: string
  fone: string
  serieNfe: number
  proximoNumeroNfe: number
  serieNfce: number
  proximoNumeroNfce: number
  cscId: string
  hasCscToken: boolean
  ncmPadrao: string
  cfopPadrao: string
  csosnPadrao: string
  natOpPadrao: string
  certificado: {
    installed: boolean
    subject: string | null
    issuer: string | null
    cnpj: string | null
    serial: string | null
    validFrom: string | null
    validTo: string | null
    expired: boolean
  }
  sefazInfo: {
    nfeAuthorizer: string
    nfeEndpoint: string
    nfceAuthorizer: string
    nfceEndpoint: string
    supportedUfs: string[]
  }
  updatedAt: string | null
  storeId?: string
  herdada?: boolean
  prontidao?: {
    nfePodeEmitir: boolean
    nfcePodeEmitir: boolean
    producao: boolean
    pendencias: string[]
    pendenciasNfce: string[]
  }
}

export type SaveFiscalConfigPayload = {
  ambiente: FiscalAmbiente
  uf: string
  cMun: string
  xMun: string
  cnpj: string
  razaoSocial: string
  nomeFantasia?: string
  ie: string
  crt: "1" | "2" | "3"
  xLgr: string
  nro: string
  xCpl?: string
  xBairro: string
  cep: string
  fone?: string
  serieNfe?: number
  proximoNumeroNfe?: number
  serieNfce?: number
  proximoNumeroNfce?: number
  cscId?: string
  cscToken?: string
  ncmPadrao?: string
  cfopPadrao?: string
  csosnPadrao?: string
  natOpPadrao?: string
}

export type SefazStatusResult = {
  ok: boolean
  cStat: string
  xMotivo: string
  uf: string
  modelo: FiscalModelo
  ambiente: FiscalAmbiente
  authorizerName: string
  endpointUrl: string
}

export type NotaFiscalItem = {
  id: string
  storeId?: string
  saleId: string | null
  saleCode: string | null
  modelo: FiscalModelo
  ambiente: FiscalAmbiente
  uf: string
  serie: number
  numero: number
  chaveAcesso: string
  status: string
  cStat: string | null
  xMotivo: string | null
  protocolo: string | null
  destNome: string | null
  destDocumento: string | null
  valorTotal: number
  qrCodeUrl: string | null
  hasXml: boolean
  emitidaEm: string
  autorizadaEm: string | null
  canceladaEm: string | null
}

export type EmitirNotaPayload = {
  modelo: FiscalModelo
  storeId?: string
  saleId?: string
  naturezaOperacao?: string
  observacao?: string
  destinatario?: {
    documento?: string | null
    nome?: string | null
    email?: string | null
    ie?: string | null
    indIEDest?: "1" | "2" | "9"
    xLgr?: string | null
    nro?: string | null
    xBairro?: string | null
    cMun?: string | null
    xMun?: string | null
    uf?: string | null
    cep?: string | null
  }
}

export async function getFiscalConfig(storeId?: string): Promise<FiscalConfig> {
  const loja = (storeId || lojaAberta()).trim()
  const { data } = await api.get("/clients/fiscal/config", { params: loja ? { storeId: loja } : {} })
  return data.config as FiscalConfig
}

export async function saveFiscalConfig(payload: SaveFiscalConfigPayload, storeId?: string): Promise<FiscalConfig> {
  const loja = (storeId || lojaAberta()).trim()
  const { data } = await api.put("/clients/fiscal/config", loja ? { ...payload, storeId: loja } : payload)
  return data.config as FiscalConfig
}

export async function uploadFiscalCertificate(file: File, password: string, storeId?: string): Promise<FiscalConfig> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ""))
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo do certificado."))
    reader.readAsDataURL(file)
  })
  const loja = (storeId || lojaAberta()).trim()
  const { data } = await api.post("/clients/fiscal/certificado", {
    pfxBase64: base64,
    password,
    ...(loja ? { storeId: loja } : {}),
  })
  return data.config as FiscalConfig
}

export async function removeFiscalCertificate(storeId?: string): Promise<FiscalConfig> {
  const loja = (storeId || lojaAberta()).trim()
  const { data } = await api.delete("/clients/fiscal/certificado", {
    params: loja ? { storeId: loja } : {},
  })
  return data.config as FiscalConfig
}

export async function testarSefaz(modelo: FiscalModelo, storeId?: string): Promise<SefazStatusResult> {
  const loja = (storeId || lojaAberta()).trim()
  const { data } = await api.post("/clients/fiscal/testar-sefaz", { modelo, ...(loja ? { storeId: loja } : {}) })
  return data.result as SefazStatusResult
}

export async function emitirNotaFiscal(payload: EmitirNotaPayload): Promise<NotaFiscalItem> {
  const loja = (payload.storeId || lojaAberta()).trim()
  const { data } = await api.post("/clients/fiscal/emitir", loja ? { ...payload, storeId: loja } : payload)
  return data.nota as NotaFiscalItem
}

export async function listarNotasFiscais(params?: {
  modelo?: FiscalModelo
  status?: string
  search?: string
  saleId?: string
  storeId?: string
}): Promise<NotaFiscalItem[]> {
  const loja = (params?.storeId || lojaAberta()).trim()
  const { data } = await api.get("/clients/fiscal/notas", {
    params: { ...params, ...(loja ? { storeId: loja } : {}) },
  })
  return (data.notas || []) as NotaFiscalItem[]
}

export async function consultarNotaFiscal(id: string): Promise<NotaFiscalItem> {
  const { data } = await api.post(`/clients/fiscal/notas/${id}/consultar`)
  return data.nota as NotaFiscalItem
}

export async function cancelarNotaFiscal(id: string, justificativa: string): Promise<NotaFiscalItem> {
  const { data } = await api.post(`/clients/fiscal/notas/${id}/cancelar`, { justificativa })
  return data.nota as NotaFiscalItem
}

export async function baixarNotaXml(nota: NotaFiscalItem): Promise<void> {
  const res = await api.get(`/clients/fiscal/notas/${nota.id}/xml`, { responseType: "blob" })
  const blob = new Blob([res.data], { type: "application/xml;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `${nota.modelo === "65" ? "NFCe" : "NFe"}-${nota.chaveAcesso}.xml`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function abrirPaginaDaNota(html: string, imprimir: boolean) {
  const corpo = html.trim()
  if (!corpo.includes("<")) {
    throw new Error("A nota não devolveu o DANFE.")
  }
  const imprimirAoAbrir = imprimir
    ? `<script>window.addEventListener("load",function(){setTimeout(function(){window.print()},600)})</script>`
    : ""
  const pagina = corpo.includes("</body>") ? corpo.replace("</body>", `${imprimirAoAbrir}</body>`) : `${corpo}${imprimirAoAbrir}`
  const url = URL.createObjectURL(new Blob([pagina], { type: "text/html;charset=utf-8" }))
  const win = window.open(url, "_blank")
  if (!win) {
    URL.revokeObjectURL(url)
    throw new Error("O navegador bloqueou a janela da nota. Permita pop-ups para ver o DANFE.")
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 120000)
}

export async function abrirDanfe(notaId: string): Promise<void> {
  const res = await api.get(`/clients/fiscal/notas/${notaId}/danfe`, { responseType: "text" })
  abrirPaginaDaNota(String(res.data || ""), false)
}

export async function baixarDanfePdf(nota: Pick<NotaFiscalItem, "id" | "modelo" | "numero" | "chaveAcesso">): Promise<void> {
  const res = await api.get(`/clients/fiscal/notas/${nota.id}/danfe`, { responseType: "text" })
  abrirPaginaDaNota(String(res.data || ""), true)
}

export function formatFiscalError(err: unknown): string {
  const parsed = parseError(err)
  const friend = typeof parsed?.friend === "string" ? parsed.friend.trim() : ""
  const message = typeof parsed?.message === "string" ? parsed.message.trim() : ""
  const texto = friend || message
  if (!texto) return "Não foi possível emitir a nota."
  if (/not found/i.test(texto) || /cannot (post|get|put|delete)/i.test(texto)) {
    return "A emissão da nota ainda não está ligada neste servidor."
  }
  return texto
}
