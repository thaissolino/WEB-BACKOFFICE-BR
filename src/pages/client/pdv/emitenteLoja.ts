export type EmitenteLoja = {
  name: string
  document: string
  phone: string
  address: string
  city: string
}

function texto(value: unknown) {
  return typeof value === "string" ? value.trim() : ""
}

function cidadeLinha(cidade: string, uf: string) {
  if (!uf) return cidade
  if (!cidade) return uf
  if (cidade.localeCompare(uf, "pt-BR", { sensitivity: "base" }) === 0) return cidade
  return `${cidade} - ${uf}`
}

type LojaStore = {
  name?: string | null
  document?: string | null
  phone?: string | null
  address?: string | null
  city?: string | null
  dados?: unknown
}

function geralDaLoja(store: LojaStore) {
  const dados = (store.dados || {}) as { geral?: Record<string, unknown> }
  return dados.geral || {}
}

function flagsRecibo(geral: Record<string, unknown>) {
  const bruto = geral.ocultarRecibo
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {} as Record<string, boolean>
  return bruto as Record<string, boolean>
}

function parte(geral: Record<string, unknown>, chave: string, ocultar: boolean) {
  const valor = texto(geral[chave])
  if (!valor) return ""
  return ocultar ? "*****" : valor
}

export function emitenteDaLoja(store: LojaStore, recibo = false): EmitenteLoja {
  const geral = geralDaLoja(store)
  const flags = recibo ? flagsRecibo(geral) : {}
  const oculto = (chave: string) => Boolean(flags[chave])
  const razao = parte(geral, "razao", oculto("razao"))
  const fantasia = parte(geral, "fantasia", oculto("fantasia"))
  const rua = parte(geral, "endereco", oculto("endereco"))
  const numero = parte(geral, "numero", oculto("numero"))
  const bairro = parte(geral, "bairro", oculto("bairro"))
  const endereco = [rua, numero].filter(Boolean).join(", ")
  const address = [endereco, bairro].filter(Boolean).join(" - ") || (oculto("endereco") ? "" : texto(store.address))
  const cidade = parte(geral, "cidade", oculto("cidade"))
  const uf = parte(geral, "uf", oculto("uf"))
  const cnpj = parte(geral, "cnpj", oculto("cnpj"))
  const telefone = parte(geral, "telefone", oculto("telefone"))
  const celular = parte(geral, "celular", oculto("celular"))
  const nomeLoja = razao || fantasia || texto(store.name)
  const fone = telefone || celular || (oculto("telefone") || oculto("celular") ? "" : texto(store.phone))
  return {
    name: nomeLoja,
    document: cnpj || (oculto("cnpj") ? "" : texto(store.document)),
    phone: fone,
    address,
    city: cidadeLinha(cidade, uf) || (oculto("cidade") || oculto("uf") ? "" : texto(store.city)),
  }
}

export function emitenteDoRecibo(store: LojaStore) {
  return emitenteDaLoja(store, true)
}
