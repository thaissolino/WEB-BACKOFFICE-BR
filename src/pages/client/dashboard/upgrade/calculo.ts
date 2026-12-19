export const OPCOES_TELA = [
  { label: "Perfeita, sem riscos", desconto: 0, valor: 0 },
  { label: "Micro-riscos (só com luz)", desconto: 0.05, valor: 80 },
  { label: "Riscada (visível a olho nu)", desconto: 0.12, valor: 200 },
  { label: "Trincada ou quebrada", desconto: 0.3, valor: 600 },
]

export const OPCOES_BATERIA = [
  { label: "90% a 100%", desconto: 0, valor: 0 },
  { label: "85% a 89%", desconto: 0.05, valor: 100 },
  { label: "80% a 84%", desconto: 0.1, valor: 200 },
  { label: "Abaixo de 80%", desconto: 0.18, valor: 350 },
]

export const OPCOES_CARCACA = [
  { label: "Perfeita", desconto: 0, valor: 0 },
  { label: "Riscos leves", desconto: 0.04, valor: 60 },
  { label: "Amassados ou riscos profundos", desconto: 0.1, valor: 180 },
  { label: "Trincada / rachada", desconto: 0.2, valor: 400 },
]

export const OPCOES_FUNCIONAMENTO = [
  { label: "Tudo funcionando perfeitamente", desconto: 0, valor: 0 },
  { label: "Defeito leve (câmera, Face ID, botão, alto-falante)", desconto: 0.3, valor: 500 },
  { label: "Não liga ou defeito grave", desconto: 0.7, valor: 1200 },
]

export const OPCOES_PECA = [
  { label: "Nenhuma peça trocada (original)", desconto: 0, valor: 0 },
  { label: "1 peça trocada", desconto: 0.05, valor: 100 },
  { label: "2 peças trocadas", desconto: 0.08, valor: 160 },
  { label: "3 peças trocadas ou mais", desconto: 0.1, valor: 220 },
]

export const CATEGORIAS_ANDROID = [
  { chave: "barato", nome: "Android barato", teto: 700 },
  { chave: "medio", nome: "Android médio", teto: 900 },
  { chave: "premium", nome: "Android premium", teto: 1000 },
]

export type OpcaoEstado = { label: string; desconto: number; valor?: number }
export type CategoriaAndroid = { chave: string; nome: string; teto: number }

export type AvaliacaoConfig = {
  opcoesTela: OpcaoEstado[]
  opcoesBateria: OpcaoEstado[]
  opcoesCarcaca: OpcaoEstado[]
  opcoesFuncionamento: OpcaoEstado[]
  opcoesPecaTrocada: OpcaoEstado[]
  bonusAcessorios: number
  descontoMaximo: number
  margemNegociacao: number
  descontoSemCaixaAndroid: number
  descontoInicialAndroid: number
  categoriasAndroid: CategoriaAndroid[]
  modoDesconto: "percentual" | "valor"
  mostrarMargem: boolean
  androidAtivo: boolean
  taxas: { parcelas: number; taxa: number }[]
  validadeDias: number
  editores: string[]
  /** Loja exibida no link público (página e prévia do WhatsApp). */
  marcaPublicaNome: string
}

export const CONFIG_PADRAO: AvaliacaoConfig = {
  opcoesTela: OPCOES_TELA,
  opcoesBateria: OPCOES_BATERIA,
  opcoesCarcaca: OPCOES_CARCACA,
  opcoesFuncionamento: OPCOES_FUNCIONAMENTO,
  opcoesPecaTrocada: OPCOES_PECA,
  bonusAcessorios: 0.03,
  descontoMaximo: 0.85,
  margemNegociacao: 0.05,
  descontoSemCaixaAndroid: 0.5,
  descontoInicialAndroid: 0.3,
  categoriasAndroid: CATEGORIAS_ANDROID,
  modoDesconto: "percentual",
  mostrarMargem: true,
  androidAtivo: false,
  taxas: [
    { parcelas: 3, taxa: 4.9 },
    { parcelas: 6, taxa: 7.9 },
    { parcelas: 10, taxa: 10.9 },
    { parcelas: 12, taxa: 12.9 },
  ],
  validadeDias: 7,
  editores: [],
  marcaPublicaNome: "",
}

export const TAXAS_CARTAO = [
  { nome: "Crédito 12x", taxa: 12.9, parcelas: 12 },
]

export type ModeloPreco = { nome: string; precoBase: number; tipo?: string }

export const PRECOS_INICIAIS: ModeloPreco[] = [
  { nome: "iPhone 11 64GB", precoBase: 700 },
  { nome: "iPhone 11 128GB", precoBase: 800 },
  { nome: "iPhone 12 128GB", precoBase: 1200 },
  { nome: "iPhone 13 128GB", precoBase: 1600 },
  { nome: "iPhone 13 256GB", precoBase: 1850 },
  { nome: "iPhone 14 128GB", precoBase: 2100 },
  { nome: "iPhone 14 Pro 128GB", precoBase: 2600 },
  { nome: "iPhone 15 128GB", precoBase: 2900 },
  { nome: "iPhone 15 Pro 128GB", precoBase: 3600 },
  { nome: "iPhone 16 128GB", precoBase: 4200 },
  { nome: "iPhone 16 Pro 256GB", precoBase: 5600 },
  { nome: "MacBook Air M1 256 GB", precoBase: 3200 },
  { nome: "MacBook Air M2 256 GB", precoBase: 4200 },
  { nome: "MacBook Air M3 256 GB", precoBase: 5200 },
  { nome: "iPad 10ª geração 64 GB", precoBase: 1400 },
  { nome: "iPad Air M2 128 GB", precoBase: 3200 },
  { nome: "iPad Pro 11 M4 256 GB", precoBase: 5500 },
]

type ModeloCatalogo = { chave: string; nome: string; gbs: number[] }

export const CATALOGO_IPHONE: { geracao: string; modelos: ModeloCatalogo[] }[] = [
  { geracao: "17", modelos: [
    { chave: "17", nome: "iPhone 17", gbs: [256, 512] },
    { chave: "17pro", nome: "iPhone 17 Pro", gbs: [256, 512, 1024] },
    { chave: "17promax", nome: "iPhone 17 Pro Max", gbs: [256, 512, 1024] },
  ] },
  { geracao: "16", modelos: [
    { chave: "16e", nome: "iPhone 16e", gbs: [128, 256, 512] },
    { chave: "16", nome: "iPhone 16", gbs: [128, 256, 512] },
    { chave: "16pro", nome: "iPhone 16 Pro", gbs: [128, 256, 512, 1024] },
    { chave: "16promax", nome: "iPhone 16 Pro Max", gbs: [256, 512, 1024] },
  ] },
  { geracao: "15", modelos: [
    { chave: "15", nome: "iPhone 15", gbs: [128, 256, 512] },
    { chave: "15pro", nome: "iPhone 15 Pro", gbs: [128, 256, 512, 1024] },
    { chave: "15promax", nome: "iPhone 15 Pro Max", gbs: [256, 512, 1024] },
  ] },
  { geracao: "14", modelos: [
    { chave: "14", nome: "iPhone 14", gbs: [128, 256, 512] },
    { chave: "14pro", nome: "iPhone 14 Pro", gbs: [128, 256, 512, 1024] },
    { chave: "14promax", nome: "iPhone 14 Pro Max", gbs: [128, 256, 512, 1024] },
  ] },
  { geracao: "13", modelos: [
    { chave: "13", nome: "iPhone 13", gbs: [128, 256, 512] },
    { chave: "13pro", nome: "iPhone 13 Pro", gbs: [128, 256, 512, 1024] },
    { chave: "13promax", nome: "iPhone 13 Pro Max", gbs: [128, 256, 512, 1024] },
  ] },
  { geracao: "12", modelos: [
    { chave: "12", nome: "iPhone 12", gbs: [64, 128, 256] },
    { chave: "12pro", nome: "iPhone 12 Pro", gbs: [128, 256, 512] },
  ] },
  { geracao: "11", modelos: [
    { chave: "11", nome: "iPhone 11", gbs: [64, 128, 256] },
    { chave: "11pro", nome: "iPhone 11 Pro", gbs: [64, 256, 512] },
  ] },
]

export const CATALOGO_MACBOOK: { geracao: string; modelos: ModeloCatalogo[] }[] = [
  { geracao: "Air", modelos: [
    { chave: "mb-air-m1", nome: "MacBook Air M1", gbs: [256, 512] },
    { chave: "mb-air-m2", nome: "MacBook Air M2", gbs: [256, 512, 1024] },
    { chave: "mb-air-m3", nome: "MacBook Air M3", gbs: [256, 512, 1024] },
    { chave: "mb-air-m4", nome: "MacBook Air M4", gbs: [256, 512, 1024] },
  ] },
  { geracao: "Pro", modelos: [
    { chave: "mb-pro-14-m3", nome: "MacBook Pro 14 M3", gbs: [512, 1024] },
    { chave: "mb-pro-14-m4", nome: "MacBook Pro 14 M4", gbs: [512, 1024] },
    { chave: "mb-pro-16-m3", nome: "MacBook Pro 16 M3", gbs: [512, 1024] },
  ] },
]

export const CATALOGO_IPAD: { geracao: string; modelos: ModeloCatalogo[] }[] = [
  { geracao: "iPad", modelos: [
    { chave: "ipad-9", nome: "iPad 9ª geração", gbs: [64, 256] },
    { chave: "ipad-10", nome: "iPad 10ª geração", gbs: [64, 256] },
    { chave: "ipad-11", nome: "iPad 11ª geração", gbs: [128, 256, 512] },
  ] },
  { geracao: "Air", modelos: [
    { chave: "ipad-air-5", nome: "iPad Air 5", gbs: [64, 256] },
    { chave: "ipad-air-m2", nome: "iPad Air M2", gbs: [128, 256, 512] },
  ] },
  { geracao: "Pro e mini", modelos: [
    { chave: "ipad-mini-6", nome: "iPad mini 6", gbs: [64, 256] },
    { chave: "ipad-pro-11-m4", nome: "iPad Pro 11 M4", gbs: [256, 512, 1024] },
  ] },
]

export const CATALOGO_ANDROID: { geracao: string; modelos: ModeloCatalogo[] }[] = [
  { geracao: "Samsung", modelos: [
    { chave: "galaxy-s", nome: "Galaxy S", gbs: [128, 256, 512] },
    { chave: "galaxy-a", nome: "Galaxy A", gbs: [64, 128, 256] },
    { chave: "galaxy-z", nome: "Galaxy Z Flip/Fold", gbs: [256, 512] },
  ] },
  { geracao: "Xiaomi", modelos: [
    { chave: "redmi", nome: "Redmi", gbs: [64, 128, 256] },
    { chave: "poco", nome: "Poco", gbs: [128, 256, 512] },
    { chave: "xiaomi", nome: "Xiaomi", gbs: [128, 256, 512] },
  ] },
  { geracao: "Motorola e outros", modelos: [
    { chave: "moto", nome: "Moto", gbs: [64, 128, 256] },
    { chave: "android-outro", nome: "Outro Android", gbs: [64, 128, 256] },
  ] },
]

export type TipoTroca = "iphone" | "macbook" | "ipad" | "android"

export function catalogoDaTroca(tipo: TipoTroca) {
  if (tipo === "macbook") return CATALOGO_MACBOOK
  if (tipo === "ipad") return CATALOGO_IPAD
  if (tipo === "android") return CATALOGO_ANDROID
  return CATALOGO_IPHONE
}

export function rotuloGb(gb: number) {
  return gb >= 1024 ? `${gb / 1024} TB` : `${gb} GB`
}

export function brl(valor: number) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

export function mesclarConfig(salvo?: Partial<AvaliacaoConfig> | null): AvaliacaoConfig {
  if (!salvo) return CONFIG_PADRAO
  return {
    ...CONFIG_PADRAO,
    ...salvo,
    opcoesTela: salvo.opcoesTela?.length ? salvo.opcoesTela : CONFIG_PADRAO.opcoesTela,
    opcoesBateria: salvo.opcoesBateria?.length ? salvo.opcoesBateria : CONFIG_PADRAO.opcoesBateria,
    opcoesCarcaca: salvo.opcoesCarcaca?.length ? salvo.opcoesCarcaca : CONFIG_PADRAO.opcoesCarcaca,
    opcoesFuncionamento: salvo.opcoesFuncionamento?.length ? salvo.opcoesFuncionamento : CONFIG_PADRAO.opcoesFuncionamento,
    opcoesPecaTrocada: salvo.opcoesPecaTrocada?.length ? salvo.opcoesPecaTrocada : CONFIG_PADRAO.opcoesPecaTrocada,
    categoriasAndroid: salvo.categoriasAndroid?.length ? salvo.categoriasAndroid : CONFIG_PADRAO.categoriasAndroid,
    modoDesconto: salvo.modoDesconto === "valor" ? "valor" : "percentual",
    mostrarMargem: salvo.mostrarMargem !== false,
    androidAtivo: salvo.androidAtivo === true,
    taxas: salvo.taxas?.length ? [...salvo.taxas].sort((a, b) => a.parcelas - b.parcelas) : CONFIG_PADRAO.taxas,
    validadeDias: Math.min(90, Math.max(1, Math.round(Number(salvo.validadeDias) || CONFIG_PADRAO.validadeDias))),
    editores: Array.isArray(salvo.editores) ? salvo.editores : [],
    marcaPublicaNome: String(salvo.marcaPublicaNome || ""),
  }
}

function normalizar(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
}

const CHAVES = CATALOGO_IPHONE.flatMap((grupo) => grupo.modelos).sort((a, b) => b.chave.length - a.chave.length)

export function reconhecerIphone(nome: string) {
  let texto = normalizar(nome)
  if (!texto || /poco|redmi|galaxy|samsung|moto|xiaomi/.test(texto)) return null
  const temIphone = texto.includes("iphone")
  texto = texto.replace("iphone", "")
  if (!temIphone && !/^(1[1-7])/.test(texto)) return null
  const modelo = CHAVES.find((item) => texto.startsWith(item.chave))
  if (!modelo) return null
  const resto = texto.slice(modelo.chave.length)
  const capacidade = resto.match(/(\d{1,4})(tb|t)?/)
  if (!capacidade) return { chave: modelo.chave, gb: null as number | null }
  let gb = Number(capacidade[1])
  if (capacidade[2] || gb <= 2) gb *= 1024
  if (!modelo.gbs.includes(gb)) return null
  return { chave: modelo.chave, gb }
}

const MODELOS_TROCA = [...CATALOGO_IPHONE, ...CATALOGO_MACBOOK, ...CATALOGO_IPAD, ...CATALOGO_ANDROID].flatMap((grupo) => grupo.modelos)

export function precoDoModelo(lista: ModeloPreco[], chave: string, gb: number) {
  const modelo = MODELOS_TROCA.find((item) => item.chave === chave)
  if (modelo) {
    const alvo = normalizar(`${modelo.nome} ${rotuloGb(gb)}`)
    const direto = lista.find((item) => normalizar(item.nome) === alvo)
    if (direto) return direto
  }
  for (const item of lista) {
    const achou = reconhecerIphone(item.nome)
    if (!achou || achou.chave !== chave) continue
    if (achou.gb === gb || achou.gb == null) return item
  }
  return null
}

export function calcularTroca(entrada: {
  precoBase: number
  tela: OpcaoEstado
  bateria: OpcaoEstado
  carcaca: OpcaoEstado
  funcionamento: OpcaoEstado
  peca: OpcaoEstado
  comAcessorios: boolean
  bonusAcessorios: number
  descontoMaximo: number
  modoDesconto?: "percentual" | "valor"
  bloqueado?: boolean
}) {
  if (entrada.bloqueado) return { valorTroca: 0, bonus: 0, descontos: [] }
  const descontos = [
    { criterio: "Tela", item: entrada.tela },
    { criterio: "Bateria", item: entrada.bateria },
    { criterio: "Carcaça", item: entrada.carcaca },
    { criterio: "Funcionamento", item: entrada.funcionamento },
    { criterio: "Peça trocada", item: entrada.peca },
  ].filter((item) => item.item.desconto > 0)
  let valor: number
  if (entrada.modoDesconto === "valor") {
    const somaValor = [entrada.tela, entrada.bateria, entrada.carcaca, entrada.funcionamento, entrada.peca]
      .reduce((total, item) => total + (item.valor || 0), 0)
    valor = entrada.precoBase - Math.min(somaValor, entrada.precoBase * entrada.descontoMaximo)
  } else {
    const soma = Math.min(
      entrada.tela.desconto + entrada.bateria.desconto + entrada.carcaca.desconto + entrada.funcionamento.desconto + entrada.peca.desconto,
      entrada.descontoMaximo,
    )
    valor = entrada.precoBase * (1 - soma)
  }
  let bonus = 0
  if (entrada.comAcessorios) {
    bonus = entrada.precoBase * entrada.bonusAcessorios
    valor += bonus
  }
  valor = Math.max(0, Math.min(valor, entrada.precoBase))
  return { valorTroca: arredondar5(valor), bonus, descontos }
}

/** Valor final arredonda para múltiplo de R$ 5. */
export function arredondar5(valor: number) {
  return Math.round(valor / 5) * 5
}

export function parcelaComTaxa(valor: number, parcelas: number, taxa: number) {
  if (!(valor > 0) || !(parcelas > 0)) return null
  const total = valor / (1 - taxa / 100)
  return { total, valorParcela: total / parcelas, parcelas, taxa }
}

export function parcela12(valor: number) {
  return parcelaComTaxa(valor, 12, TAXAS_CARTAO[0].taxa)
}
