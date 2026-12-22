export const OPCOES_TELA = [
  { label: "Perfeita, sem riscos", desconto: 0, valor: 0 },
  { label: "Riscos leves", desconto: 0, valor: 0 },
  { label: "Riscos profundos", desconto: 0, valor: 200 },
  { label: "Trincada ou com defeito", desconto: 0, valor: 600 },
]

/** Três faixas de bateria: só abaixo de 85% desconta (valor da tabela
 * de custos da linha, editável na Configuração); as outras, nada. */
export const OPCOES_BATERIA = [
  { label: "Entre 90% e 100%", desconto: 0, valor: 0 },
  { label: "Entre 85% e 89%", desconto: 0, valor: 0 },
  { label: "Abaixo de 85%", desconto: 0, valor: 350 },
]

export const OPCOES_CARCACA = [
  { label: "Perfeita", desconto: 0, valor: 0 },
  { label: "Riscos leves", desconto: 0, valor: 60 },
  { label: "Amassados ou riscos profundos", desconto: 0, valor: 180 },
  { label: "Trincada / rachada", desconto: 0, valor: 400 },
]

export const OPCOES_FUNCIONAMENTO = [
  { label: "Tudo funcionando perfeitamente", desconto: 0, valor: 0 },
  { label: "Defeito leve (câmera, Face ID, botão, alto-falante)", desconto: 0, valor: 500 },
  { label: "Não liga ou defeito grave", desconto: 0, valor: 1200 },
]

export const OPCOES_PECA = [
  { label: "Nenhuma peça não genuína (original)", desconto: 0, valor: 0 },
  { label: "1 peça não genuína", desconto: 0, valor: 100 },
  { label: "2 peças não genuínas", desconto: 0, valor: 160 },
  { label: "3 peças não genuínas ou mais", desconto: 0, valor: 220 },
]

export const CATEGORIAS_ANDROID = [
  { chave: "barato", nome: "Android barato", teto: 700 },
  { chave: "medio", nome: "Android médio", teto: 900 },
  { chave: "premium", nome: "Android premium", teto: 1000 },
]

export type OpcaoEstado = { label: string; desconto: number; valor?: number }

/**
 * Descontos em R$ de uma linha de aparelhos (ex.: todos os iPhone 13):
 * um valor para cada estado de cada pergunta da simulação.
 * Face ID e caixa são sim/não: vale o desconto quando não funciona /
 * quando não acompanha caixa e acessórios.
 */
export type DescontosLinha = {
  tela: number[]
  bateria: number[]
  faceId: number
  carcaca: number[]
  funcionamento: number[]
  peca: number[]
  semCaixa: number
  /** Câmera / dock de áudio / botão de volume com defeito: desconto em R$ da linha. */
  camera: number
  dockAudio: number
  botaoVolume: number
  lenteCamera: number
  cameraFrontal: number
  cameraTraseira: number
  auricular: number
  flash: number
  inducao: number
  power: number
  setorCarga: number
  tampaTraseira: number
}

export type PerguntaSimples = "lenteCamera" | "cameraFrontal" | "cameraTraseira" | "auricular" | "flash" | "inducao" | "power" | "setorCarga" | "tampaTraseira" | "camera" | "dockAudio" | "botaoVolume"
export const PERGUNTAS_SIMPLES: Array<{ id: PerguntaSimples; nome: string; pergunta: string }> = [
  { id: "lenteCamera", nome: "Lente da câmera traseira", pergunta: "Lente da câmera traseira com defeito?" },
  { id: "cameraFrontal", nome: "Câmera frontal", pergunta: "Câmera frontal com defeito?" },
  { id: "cameraTraseira", nome: "Câmera traseira", pergunta: "Câmera traseira com defeito?" },
  { id: "auricular", nome: "Auricular / sensor de proximidade", pergunta: "Auricular ou sensor de proximidade com defeito?" },
  { id: "flash", nome: "Flash", pergunta: "Flash com defeito?" },
  { id: "inducao", nome: "Indução", pergunta: "Indução com defeito?" },
  { id: "power", nome: "Power", pergunta: "Botão power com defeito?" },
  { id: "setorCarga", nome: "Setor de carga", pergunta: "Setor de carga com defeito?" },
  { id: "tampaTraseira", nome: "Tampa traseira", pergunta: "Tampa traseira com defeito?" },
  { id: "camera", nome: "Câmera", pergunta: "Câmera com defeito?" },
  { id: "dockAudio", nome: "Dock de áudio", pergunta: "Dock de áudio com defeito?" },
  { id: "botaoVolume", nome: "Botão de volume", pergunta: "Botão de volume com defeito?" },
]
/** Custos de peças por modelo: tela, bateria, lente, câmera frontal,
 * câmera traseira, auricular, flash, indução, power, sensor, setor de
 * carga, carcaça e tampa. Item juntado na tabela (ex.: indução+flash)
 * entra uma vez só, na primeira pergunta do conjunto. */
const CUSTOS_PECAS: Record<string, number[]> = {
  "iPhone 13": [350, 200, 150, 200, 350, 150, 170, 200, 0, 170, 200, 500, 200],
  "iPhone 13 Pro": [430, 200, 150, 200, 450, 150, 170, 200, 0, 170, 250, 500, 200],
  "iPhone 13 Pro Max": [500, 200, 150, 250, 450, 150, 170, 200, 0, 170, 300, 500, 200],
  "iPhone 14": [400, 200, 150, 200, 400, 200, 0, 250, 200, 150, 300, 700, 200],
  "iPhone 14 Plus": [400, 200, 150, 200, 400, 200, 0, 250, 200, 150, 250, 700, 200],
  "iPhone 14 Pro": [500, 200, 150, 200, 450, 200, 0, 300, 250, 200, 300, 700, 200],
  "iPhone 14 Pro Max": [500, 200, 150, 200, 450, 200, 0, 300, 250, 200, 300, 700, 200],
  "iPhone 15": [500, 200, 150, 250, 400, 200, 0, 250, 0, 200, 300, 550, 250],
  "iPhone 15 Plus": [500, 200, 150, 250, 400, 200, 0, 250, 0, 200, 300, 550, 250],
  "iPhone 15 Pro": [550, 200, 150, 300, 500, 200, 0, 300, 0, 200, 350, 750, 250],
  "iPhone 15 Pro Max": [600, 200, 150, 300, 500, 200, 0, 300, 0, 200, 350, 750, 250],
  "iPhone 16": [600, 200, 150, 300, 500, 200, 0, 300, 0, 200, 350, 750, 250],
  "iPhone 16 Plus": [600, 200, 150, 300, 500, 200, 0, 300, 0, 200, 350, 750, 250],
  "iPhone 16 Pro": [850, 200, 150, 300, 500, 200, 0, 300, 0, 200, 350, 750, 250],
  "iPhone 16 Pro Max": [950, 200, 150, 300, 500, 200, 0, 300, 0, 200, 350, 750, 250],
  "iPhone 17": [800, 200, 150, 300, 550, 200, 0, 300, 0, 200, 650, 750, 350],
  "iPhone Air": [800, 200, 150, 300, 550, 200, 0, 400, 0, 200, 650, 750, 350],
  "iPhone 17 Pro": [800, 200, 150, 300, 700, 200, 0, 400, 0, 200, 700, 950, 400],
  "iPhone 17 Pro Max": [900, 200, 150, 300, 700, 250, 0, 400, 0, 350, 700, 1000, 400],
}
function chaveCusto(valor: string) {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
}
function linhaVaziaCustos(): DescontosLinha {
  return { tela: [0, 0, 200, 600], bateria: [0, 0, 350], faceId: 0, carcaca: [0, 60, 180, 400], funcionamento: [0, 500, 1200], peca: [0, 100, 160, 220], semCaixa: 0, camera: 0, dockAudio: 0, botaoVolume: 0, lenteCamera: 0, cameraFrontal: 0, cameraTraseira: 0, auricular: 0, flash: 0, inducao: 0, power: 0, setorCarga: 0, tampaTraseira: 0 }
}
export function descontosCustosPecas(atual: Record<string, DescontosLinha>): Record<string, DescontosLinha> {
  const resultado = { ...atual }
  for (const [modelo, c] of Object.entries(CUSTOS_PECAS)) {
    const chave = `iphone:${chaveCusto(modelo)}`
    const geracao = modelo.match(/iphone\s*(\d+)/i)
    const base = resultado[chave] || (geracao ? resultado[`iphone:iphone${geracao[1]}`] : undefined) || linhaVaziaCustos()
    resultado[chave] = {
      ...base,
      tela: [0, 0, base.tela?.[2] || 200, c[0]],
      bateria: [0, 0, c[1]],
      carcaca: [0, base.carcaca?.[1] || 60, c[11], c[11]],
      lenteCamera: c[2], cameraFrontal: c[3], cameraTraseira: c[4], auricular: c[5] + c[9], flash: c[6],
      inducao: c[7], power: c[8], setorCarga: c[10], tampaTraseira: c[12],
    }
  }
  return resultado
}
export const MODELOS_BASE_CUSTOS: ModeloPreco[] = [
  ...[128, 256, 512].map((gb) => ({ nome: `iPhone 14 Plus ${gb} GB`, precoBase: 0, tipo: "iphone" })),
  ...[128, 256, 512].map((gb) => ({ nome: `iPhone 15 Plus ${gb} GB`, precoBase: 0, tipo: "iphone" })),
  ...[128, 256, 512].map((gb) => ({ nome: `iPhone 16 Plus ${gb} GB`, precoBase: 0, tipo: "iphone" })),
  { nome: "iPhone Air 256 GB", precoBase: 0, tipo: "iphone" },
  { nome: "iPhone Air 512 GB", precoBase: 0, tipo: "iphone" },
  { nome: "iPhone Air 1 TB", precoBase: 0, tipo: "iphone" },
]
export function completarModelosBaseCustos(precos: ModeloPreco[]): ModeloPreco[] {
  const presentes = new Set((Array.isArray(precos) ? precos : []).map((i) => chaveCusto(String(i?.nome || ""))))
  const faltantes = MODELOS_BASE_CUSTOS.filter((i) => !presentes.has(chaveCusto(i.nome)))
  return faltantes.length ? [...precos, ...faltantes] : precos
}

export type CategoriaAndroid = { chave: string; nome: string; teto: number }

export type AvaliacaoConfig = {
  opcoesTela: OpcaoEstado[]
  opcoesBateria: OpcaoEstado[]
  opcoesCarcaca: OpcaoEstado[]
  opcoesFuncionamento: OpcaoEstado[]
  opcoesPecaTrocada: OpcaoEstado[]
  bonusAcessorios: number
  /** Aparelho desejado na avaliação: desligado por padrão; só aparece se o lojista ativar na Configuração. */
  aparelhoDesejadoAtivo?: boolean
  descontoMaximo: number
  margemNegociacao: number
  descontoSemCaixaAndroid: number
  descontoInicialAndroid: number
  categoriasAndroid: CategoriaAndroid[]
  modoDesconto: "percentual" | "valor"
  mostrarMargem: boolean
  margemOptIn?: boolean
  androidAtivo: boolean
  /** O que a loja pega na troca. Por enquanto só iPhone ligado por padrão;
   * os outros tipos ficam desligados, sem apagar modelos, e o lojista
   * pode religar na Configuração quando quiser. */
  tiposAtivos: Record<TipoTroca, boolean>
  /** Marca do desligamento único dos tipos que não são iPhone: depois
   * dela, religar um tipo na Configuração vale e não é desligado de novo. */
  apenasIphoneV1?: boolean
  /** Perguntas ligadas por tipo; desligada some da simulação e não desconta. Padrão: tudo ligado, menos IMEI. */
  perguntasPorTipo: Record<TipoTroca, Record<PerguntaTroca, boolean>>
  tiposRestaurados?: boolean
  tiposRestauradosV2?: boolean
  /** Marca do reparo único que completa os 25 iPhones da tabela de
   * seminovos; depois dela, modelo excluído não volta sozinho. */
  tabelaSeminovosV1?: boolean
  /** Marca da base de custos de peças por modelo e das perguntas novas. */
  custosPecasV1?: boolean
  taxas: { parcelas: number; taxa: number }[]
  validadeDias: number
  editores: string[]
  /** Loja exibida no link público (página e prévia do WhatsApp). */
  marcaPublicaNome: string
  /**
   * Descontos por linha, chave "tipo:linha" (ex.: "iphone:iphone13").
   * Linha sem desconto configurado usa os descontos gerais acima.
   */
  descontosPorLinha: Record<string, DescontosLinha>
}

export const CONFIG_PADRAO: AvaliacaoConfig = {
  opcoesTela: OPCOES_TELA,
  opcoesBateria: OPCOES_BATERIA,
  opcoesCarcaca: OPCOES_CARCACA,
  opcoesFuncionamento: OPCOES_FUNCIONAMENTO,
  opcoesPecaTrocada: OPCOES_PECA,
  bonusAcessorios: 0.02,
  aparelhoDesejadoAtivo: false,
  descontoMaximo: 0.85,
  margemNegociacao: 0.05,
  descontoSemCaixaAndroid: 0.5,
  descontoInicialAndroid: 0.3,
  categoriasAndroid: CATEGORIAS_ANDROID,
  modoDesconto: "valor",
  mostrarMargem: false,
  androidAtivo: true,
  tiposAtivos: { iphone: true, macbook: false, ipad: false, watch: false, android: false },
  apenasIphoneV1: true,
  perguntasPorTipo: {
    iphone: { bloqueado: true, imei: false, faceId: true, tela: true, bateria: true, carcaca: true, funcionamento: true, peca: true, caixa: true, lenteCamera: true, cameraFrontal: true, cameraTraseira: true, auricular: true, flash: true, inducao: true, power: true, setorCarga: true, tampaTraseira: true, camera: false, dockAudio: false, botaoVolume: false },
    macbook: { bloqueado: true, imei: false, faceId: true, tela: true, bateria: true, carcaca: true, funcionamento: true, peca: true, caixa: true, lenteCamera: true, cameraFrontal: true, cameraTraseira: true, auricular: true, flash: true, inducao: true, power: true, setorCarga: true, tampaTraseira: true, camera: false, dockAudio: false, botaoVolume: false },
    ipad: { bloqueado: true, imei: false, faceId: true, tela: true, bateria: true, carcaca: true, funcionamento: true, peca: true, caixa: true, lenteCamera: true, cameraFrontal: true, cameraTraseira: true, auricular: true, flash: true, inducao: true, power: true, setorCarga: true, tampaTraseira: true, camera: false, dockAudio: false, botaoVolume: false },
    watch: { bloqueado: true, imei: false, faceId: true, tela: true, bateria: true, carcaca: true, funcionamento: true, peca: true, caixa: true, lenteCamera: true, cameraFrontal: true, cameraTraseira: true, auricular: true, flash: true, inducao: true, power: true, setorCarga: true, tampaTraseira: true, camera: false, dockAudio: false, botaoVolume: false },
    android: { bloqueado: true, imei: false, faceId: true, tela: true, bateria: true, carcaca: true, funcionamento: true, peca: true, caixa: true, lenteCamera: true, cameraFrontal: true, cameraTraseira: true, auricular: true, flash: true, inducao: true, power: true, setorCarga: true, tampaTraseira: true, camera: false, dockAudio: false, botaoVolume: false },
  },
  tiposRestaurados: true,
  tiposRestauradosV2: true,
  tabelaSeminovosV1: true,
  custosPecasV1: true,
  taxas: [
    { parcelas: 3, taxa: 4.9 },
    { parcelas: 6, taxa: 7.9 },
    { parcelas: 10, taxa: 10.9 },
    { parcelas: 12, taxa: 12.9 },
  ],
  validadeDias: 7,
  editores: [],
  marcaPublicaNome: "",
  descontosPorLinha: descontosCustosPecas({}),
}

export const TAXAS_CARTAO = [
  { nome: "Crédito 12x", taxa: 12.9, parcelas: 12 },
]

export type ModeloPreco = { nome: string; precoBase: number; tipo?: string }

export const PRECOS_INICIAIS: ModeloPreco[] = [
  { nome: "iPhone 13 128 GB", precoBase: 1350, tipo: "iphone" },
  { nome: "iPhone 13 256 GB", precoBase: 1550, tipo: "iphone" },
  { nome: "iPhone 13 Pro 128 GB", precoBase: 1700, tipo: "iphone" },
  { nome: "iPhone 13 Pro 256 GB", precoBase: 2050, tipo: "iphone" },
  { nome: "iPhone 13 Pro Max 128 GB", precoBase: 2100, tipo: "iphone" },
  { nome: "iPhone 13 Pro Max 256 GB", precoBase: 2400, tipo: "iphone" },
  { nome: "iPhone 14 128 GB", precoBase: 1600, tipo: "iphone" },
  { nome: "iPhone 14 Pro 128 GB", precoBase: 2250, tipo: "iphone" },
  { nome: "iPhone 14 Pro 256 GB", precoBase: 2450, tipo: "iphone" },
  { nome: "iPhone 14 Pro Max 128 GB", precoBase: 2650, tipo: "iphone" },
  { nome: "iPhone 14 Pro Max 256 GB", precoBase: 3000, tipo: "iphone" },
  { nome: "iPhone 15 128 GB", precoBase: 2200, tipo: "iphone" },
  { nome: "iPhone 15 256 GB", precoBase: 2450, tipo: "iphone" },
  { nome: "iPhone 15 Pro 128 GB", precoBase: 2850, tipo: "iphone" },
  { nome: "iPhone 15 Pro 256 GB", precoBase: 3100, tipo: "iphone" },
  { nome: "iPhone 15 Pro Max 256 GB", precoBase: 3450, tipo: "iphone" },
  { nome: "iPhone 15 Pro Max 512 GB", precoBase: 3850, tipo: "iphone" },
  { nome: "iPhone 16 128 GB", precoBase: 3300, tipo: "iphone" },
  { nome: "iPhone 16 Pro 128 GB", precoBase: 3400, tipo: "iphone" },
  { nome: "iPhone 16 Pro 256 GB", precoBase: 3850, tipo: "iphone" },
  { nome: "iPhone 16 Pro Max 256 GB", precoBase: 4400, tipo: "iphone" },
  { nome: "iPhone 16 Pro Max 512 GB", precoBase: 4600, tipo: "iphone" },
  { nome: "iPhone 17 256 GB", precoBase: 4250, tipo: "iphone" },
  { nome: "iPhone 17 Pro 256 GB", precoBase: 5700, tipo: "iphone" },
  { nome: "iPhone 17 Pro Max 256 GB", precoBase: 5900, tipo: "iphone" },
  // Na base sem preço: não aparecem na simulação deste lojista, mas
  // outro lojista pode pôr preço e pegar. Custos já vão na config.
  ...MODELOS_BASE_CUSTOS,
  { nome: "MacBook Air M1 256 GB", precoBase: 3200, tipo: "macbook" },
  { nome: "MacBook Air M2 256 GB", precoBase: 4200, tipo: "macbook" },
  { nome: "MacBook Air M3 256 GB", precoBase: 5200, tipo: "macbook" },
  { nome: "iPad 10ª geração 64 GB", precoBase: 1400, tipo: "ipad" },
  { nome: "iPad Air M2 128 GB", precoBase: 3200, tipo: "ipad" },
  { nome: "iPad Pro 11 M4 256 GB", precoBase: 5500, tipo: "ipad" },
  { nome: "MacBook Air M1 512 GB", precoBase: 3600, tipo: "macbook" },
  { nome: "MacBook Air M2 512 GB", precoBase: 4700, tipo: "macbook" },
  { nome: "MacBook Air M2 1 TB", precoBase: 5300, tipo: "macbook" },
  { nome: "MacBook Air M3 512 GB", precoBase: 5800, tipo: "macbook" },
  { nome: "MacBook Air M3 1 TB", precoBase: 6450, tipo: "macbook" },
  { nome: "MacBook Air M4 256 GB", precoBase: 6200, tipo: "macbook" },
  { nome: "MacBook Air M4 512 GB", precoBase: 6900, tipo: "macbook" },
  { nome: "MacBook Air M4 1 TB", precoBase: 7600, tipo: "macbook" },
  { nome: "MacBook Pro 14 M3 512 GB", precoBase: 6800, tipo: "macbook" },
  { nome: "MacBook Pro 14 M3 1 TB", precoBase: 7600, tipo: "macbook" },
  { nome: "MacBook Pro 14 M4 512 GB", precoBase: 7900, tipo: "macbook" },
  { nome: "MacBook Pro 14 M4 1 TB", precoBase: 8800, tipo: "macbook" },
  { nome: "MacBook Pro 16 M3 512 GB", precoBase: 8200, tipo: "macbook" },
  { nome: "MacBook Pro 16 M3 1 TB", precoBase: 9200, tipo: "macbook" },
  { nome: "iPad 9ª geração 64 GB", precoBase: 900, tipo: "ipad" },
  { nome: "iPad 9ª geração 256 GB", precoBase: 1200, tipo: "ipad" },
  { nome: "iPad 10ª geração 256 GB", precoBase: 1750, tipo: "ipad" },
  { nome: "iPad 11ª geração 128 GB", precoBase: 1750, tipo: "ipad" },
  { nome: "iPad 11ª geração 256 GB", precoBase: 2100, tipo: "ipad" },
  { nome: "iPad 11ª geração 512 GB", precoBase: 2550, tipo: "ipad" },
  { nome: "iPad Air 5 64 GB", precoBase: 1900, tipo: "ipad" },
  { nome: "iPad Air 5 256 GB", precoBase: 2400, tipo: "ipad" },
  { nome: "iPad Air M2 256 GB", precoBase: 3700, tipo: "ipad" },
  { nome: "iPad Air M2 512 GB", precoBase: 4300, tipo: "ipad" },
  { nome: "iPad mini 6 64 GB", precoBase: 2100, tipo: "ipad" },
  { nome: "iPad mini 6 256 GB", precoBase: 2600, tipo: "ipad" },
  { nome: "iPad Pro 11 M4 512 GB", precoBase: 6400, tipo: "ipad" },
  { nome: "iPad Pro 11 M4 1 TB", precoBase: 7400, tipo: "ipad" },
  { nome: "Galaxy S 128 GB", precoBase: 1800, tipo: "android" },
  { nome: "Galaxy S 256 GB", precoBase: 2200, tipo: "android" },
  { nome: "Galaxy S 512 GB", precoBase: 2700, tipo: "android" },
  { nome: "Galaxy A 64 GB", precoBase: 600, tipo: "android" },
  { nome: "Galaxy A 128 GB", precoBase: 800, tipo: "android" },
  { nome: "Galaxy A 256 GB", precoBase: 1050, tipo: "android" },
  { nome: "Galaxy Z Flip/Fold 256 GB", precoBase: 2600, tipo: "android" },
  { nome: "Galaxy Z Flip/Fold 512 GB", precoBase: 3200, tipo: "android" },
  { nome: "Redmi 64 GB", precoBase: 500, tipo: "android" },
  { nome: "Redmi 128 GB", precoBase: 700, tipo: "android" },
  { nome: "Redmi 256 GB", precoBase: 950, tipo: "android" },
  { nome: "Poco 128 GB", precoBase: 900, tipo: "android" },
  { nome: "Poco 256 GB", precoBase: 1200, tipo: "android" },
  { nome: "Poco 512 GB", precoBase: 1550, tipo: "android" },
  { nome: "Xiaomi 128 GB", precoBase: 1300, tipo: "android" },
  { nome: "Xiaomi 256 GB", precoBase: 1700, tipo: "android" },
  { nome: "Xiaomi 512 GB", precoBase: 2200, tipo: "android" },
  { nome: "Moto 64 GB", precoBase: 500, tipo: "android" },
  { nome: "Moto 128 GB", precoBase: 700, tipo: "android" },
  { nome: "Moto 256 GB", precoBase: 950, tipo: "android" },
  { nome: "Outro Android 64 GB", precoBase: 400, tipo: "android" },
  { nome: "Outro Android 128 GB", precoBase: 600, tipo: "android" },
  { nome: "Outro Android 256 GB", precoBase: 850, tipo: "android" },
  { nome: "Apple Watch S11 42mm", precoBase: 1400, tipo: "watch" },
  { nome: "Apple Watch S11 46mm", precoBase: 1600, tipo: "watch" },
  { nome: "Apple Watch Ultra 3 49mm", precoBase: 2250, tipo: "watch" },
]

/**
 * Reparo único da tabela de seminovos na leitura: iPhone da tabela que
 * falta entra com o preço dela e o que está zerado ganha o preço; preço
 * editado pelo lojista é preservado. Só vale antes da marca
 * tabelaSeminovosV1 — depois dela, modelo excluído não volta.
 */
export function completarTabelaSeminovos(precos: ModeloPreco[]): ModeloPreco[] {
  const normalizar = (valor: string) =>
    valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "")
  const tabela = PRECOS_INICIAIS.filter((item) => item.tipo === "iphone")
  const porChave = new Map<string, ModeloPreco>()
  for (const item of tabela) {
    porChave.set(normalizar(item.nome), item)
    porChave.set(normalizar(item.nome).replace(/^iphone/, ""), item)
  }
  const presentes = new Set<string>()
  const ajustados = (Array.isArray(precos) ? precos : []).map((item) => {
    const chave = normalizar(String(item?.nome || ""))
    const daTabela = porChave.get(chave) || porChave.get(chave.replace(/^iphone/, ""))
    if (!daTabela) return item
    presentes.add(normalizar(daTabela.nome))
    return Number(item.precoBase) > 0 ? item : { ...item, nome: daTabela.nome, precoBase: daTabela.precoBase, tipo: "iphone" }
  })
  for (const item of tabela) {
    if (!presentes.has(normalizar(item.nome))) ajustados.push({ ...item })
  }
  return ajustados
}

type ModeloCatalogo = { chave: string; nome: string; gbs: number[] }

export const CATALOGO_IPHONE: { geracao: string; modelos: ModeloCatalogo[] }[] = [
  { geracao: "17", modelos: [
    { chave: "17", nome: "iPhone 17", gbs: [256, 512] },
    { chave: "17pro", nome: "iPhone 17 Pro", gbs: [256, 512, 1024] },
    { chave: "17promax", nome: "iPhone 17 Pro Max", gbs: [256, 512, 1024] },
    { chave: "air", nome: "iPhone Air", gbs: [256, 512, 1024] },
  ] },
  { geracao: "16", modelos: [
    { chave: "16e", nome: "iPhone 16e", gbs: [128, 256, 512] },
    { chave: "16", nome: "iPhone 16", gbs: [128, 256, 512] },
    { chave: "16plus", nome: "iPhone 16 Plus", gbs: [128, 256, 512] },
    { chave: "16pro", nome: "iPhone 16 Pro", gbs: [128, 256, 512, 1024] },
    { chave: "16promax", nome: "iPhone 16 Pro Max", gbs: [256, 512, 1024] },
  ] },
  { geracao: "15", modelos: [
    { chave: "15", nome: "iPhone 15", gbs: [128, 256, 512] },
    { chave: "15plus", nome: "iPhone 15 Plus", gbs: [128, 256, 512] },
    { chave: "15pro", nome: "iPhone 15 Pro", gbs: [128, 256, 512, 1024] },
    { chave: "15promax", nome: "iPhone 15 Pro Max", gbs: [256, 512, 1024] },
  ] },
  { geracao: "14", modelos: [
    { chave: "14", nome: "iPhone 14", gbs: [128, 256, 512] },
    { chave: "14plus", nome: "iPhone 14 Plus", gbs: [128, 256, 512] },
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
    { chave: "12promax", nome: "iPhone 12 Pro Max", gbs: [128, 256, 512] },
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

export const CATALOGO_WATCH: { geracao: string; modelos: ModeloCatalogo[] }[] = [
  { geracao: "Apple Watch", modelos: [
    { chave: "watch-s11", nome: "Apple Watch S11", gbs: [42, 46] },
    { chave: "watch-ultra-3", nome: "Apple Watch Ultra 3", gbs: [49] },
  ] },
]

export type TipoTroca = "iphone" | "macbook" | "ipad" | "watch" | "android"

export const TIPOS_TROCA: Array<{ id: TipoTroca; nome: string; texto: string }> = [
  { id: "iphone", nome: "iPhone", texto: "Modelos da tabela de troca" },
  { id: "macbook", nome: "MacBook", texto: "Air e Pro" },
  { id: "ipad", nome: "iPad", texto: "iPad, Air, Pro e mini" },
  { id: "watch", nome: "Apple Watch", texto: "S11 e Ultra" },
  { id: "android", nome: "Android", texto: "Samsung, Xiaomi e Motorola" },
]

export type PerguntaTroca = "bloqueado" | "imei" | "faceId" | "tela" | "bateria" | "carcaca" | "funcionamento" | "peca" | "caixa" | "camera" | "dockAudio" | "botaoVolume" | "lenteCamera" | "cameraFrontal" | "cameraTraseira" | "auricular" | "flash" | "inducao" | "power" | "setorCarga" | "tampaTraseira"

export const PERGUNTAS_TROCA: Array<{ id: PerguntaTroca; nome: string }> = [
  { id: "bloqueado", nome: "Bloqueado" },
  { id: "imei", nome: "IMEI" },
  { id: "faceId", nome: "Face ID / biometria" },
  { id: "tela", nome: "Tela" },
  { id: "bateria", nome: "Bateria" },
  { id: "carcaca", nome: "Carcaça" },
  { id: "lenteCamera", nome: "Lente da câmera traseira" },
  { id: "cameraFrontal", nome: "Câmera frontal" },
  { id: "cameraTraseira", nome: "Câmera traseira" },
  { id: "auricular", nome: "Auricular / sensor de proximidade" },
  { id: "flash", nome: "Flash" },
  { id: "inducao", nome: "Indução" },
  { id: "power", nome: "Power" },
  { id: "setorCarga", nome: "Setor de carga" },
  { id: "tampaTraseira", nome: "Tampa traseira" },
  { id: "camera", nome: "Câmera" },
  { id: "dockAudio", nome: "Dock de áudio" },
  { id: "botaoVolume", nome: "Botão de volume" },
  { id: "peca", nome: "Peça não genuína" },
  { id: "caixa", nome: "Caixa / acessórios" },
]

export function imeiCom15Digitos(valor: string) {
  return valor.replace(/\D/g, "").length === 15
}

export function perguntasDoTipo(
  config: Pick<AvaliacaoConfig, "perguntasPorTipo"> | { perguntasPorTipo?: Partial<Record<TipoTroca, Partial<Record<PerguntaTroca, boolean>>>> } | null | undefined,
  tipo: TipoTroca,
): Record<PerguntaTroca, boolean> {
  const salvas = config?.perguntasPorTipo?.[tipo]
  return {
    bloqueado: salvas?.bloqueado !== false,
    // IMEI vem desligado: só aparece quando a loja liga na Configuração.
    imei: salvas?.imei === true,
    faceId: salvas?.faceId !== false,
    tela: salvas?.tela !== false,
    bateria: salvas?.bateria !== false,
    carcaca: salvas?.carcaca !== false,
    funcionamento: salvas?.funcionamento !== false,
    peca: salvas?.peca !== false,
    caixa: salvas?.caixa !== false,
    camera: salvas?.camera !== false,
    dockAudio: salvas?.dockAudio !== false,
    botaoVolume: salvas?.botaoVolume !== false,
    lenteCamera: salvas?.lenteCamera !== false,
    cameraFrontal: salvas?.cameraFrontal !== false,
    cameraTraseira: salvas?.cameraTraseira !== false,
    auricular: salvas?.auricular !== false,
    flash: salvas?.flash !== false,
    inducao: salvas?.inducao !== false,
    power: salvas?.power !== false,
    setorCarga: salvas?.setorCarga !== false,
    tampaTraseira: salvas?.tampaTraseira !== false,
  }
}

export function sanitizarPerguntasPorTipo(
  bruto: Partial<Record<TipoTroca, Partial<Record<PerguntaTroca, boolean>>>> | null | undefined,
): Record<TipoTroca, Record<PerguntaTroca, boolean>> {
  const tipos: TipoTroca[] = ["iphone", "macbook", "ipad", "watch", "android"]
  return Object.fromEntries(tipos.map((tipo) => [tipo, perguntasDoTipo({ perguntasPorTipo: bruto || undefined }, tipo)])) as Record<
    TipoTroca,
    Record<PerguntaTroca, boolean>
  >
}

export function catalogoDaTroca(tipo: TipoTroca) {
  if (tipo === "macbook") return CATALOGO_MACBOOK
  if (tipo === "ipad") return CATALOGO_IPAD
  if (tipo === "watch") return CATALOGO_WATCH
  if (tipo === "android") return CATALOGO_ANDROID
  return CATALOGO_IPHONE
}

export function rotuloVariante(chave: string, gb: number) {
  return chave.startsWith("watch-") ? `${gb}mm` : rotuloGb(gb)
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
    // Tela: perfeita e riscos leves nunca descontam; os rótulos novos valem
    // mesmo em config antiga, mantendo os valores de profundos/trincada.
    opcoesTela: (salvo.opcoesTela?.length ? salvo.opcoesTela : CONFIG_PADRAO.opcoesTela).map((opcao, indice) => ({
      ...opcao,
      label: CONFIG_PADRAO.opcoesTela[indice]?.label || opcao.label,
      valor: indice < 2 ? 0 : Math.max(0, opcao.valor || 0),
    })),
    // Acessórios acompanhando acrescentam 2% do valor, só interno.
    bonusAcessorios: 0.02,
    aparelhoDesejadoAtivo: salvo.aparelhoDesejadoAtivo === true,
    opcoesBateria: (salvo.opcoesBateria?.length === 3 ? salvo.opcoesBateria : CONFIG_PADRAO.opcoesBateria).map((opcao, indice) => ({
      ...opcao,
      label: CONFIG_PADRAO.opcoesBateria[indice].label,
      desconto: 0,
      valor: indice < 2 ? 0 : Math.max(0, opcao.valor || 0),
    })),
    opcoesCarcaca: salvo.opcoesCarcaca?.length ? salvo.opcoesCarcaca : CONFIG_PADRAO.opcoesCarcaca,
    opcoesFuncionamento: salvo.opcoesFuncionamento?.length ? salvo.opcoesFuncionamento : CONFIG_PADRAO.opcoesFuncionamento,
    opcoesPecaTrocada: salvo.opcoesPecaTrocada?.length ? salvo.opcoesPecaTrocada : CONFIG_PADRAO.opcoesPecaTrocada,
    categoriasAndroid: salvo.categoriasAndroid?.length ? salvo.categoriasAndroid : CONFIG_PADRAO.categoriasAndroid,
    modoDesconto: "valor",
    mostrarMargem: salvo.margemOptIn === true && salvo.mostrarMargem === true,
    margemOptIn: salvo.margemOptIn === true,
    // Por enquanto só iPhone: config antiga (sem a marca) nasce com os
    // outros tipos desligados; depois da marca, vale o que o lojista
    // ligar/desligar na Configuração. Modelos não são apagados.
    tiposAtivos: {
      iphone: salvo.tiposAtivos?.iphone !== false,
      macbook: salvo.apenasIphoneV1 === true && salvo.tiposAtivos?.macbook === true,
      ipad: salvo.apenasIphoneV1 === true && salvo.tiposAtivos?.ipad === true,
      watch: salvo.apenasIphoneV1 === true && salvo.tiposAtivos?.watch === true,
      android: salvo.apenasIphoneV1 === true && salvo.tiposAtivos?.android === true,
    },
    apenasIphoneV1: true,
    androidAtivo: salvo.apenasIphoneV1 === true && salvo.tiposAtivos?.android === true,
    perguntasPorTipo: (() => {
      const perguntas = sanitizarPerguntasPorTipo(salvo.perguntasPorTipo)
      if (salvo.custosPecasV1 !== true) {
        for (const tipo of Object.keys(perguntas) as TipoTroca[]) {
          perguntas[tipo].camera = false
          perguntas[tipo].dockAudio = false
          perguntas[tipo].botaoVolume = false
        }
      }
      return perguntas
    })(),
    tiposRestaurados: salvo.tiposRestaurados === true,
    tiposRestauradosV2: salvo.tiposRestauradosV2 === true,
    tabelaSeminovosV1: salvo.tabelaSeminovosV1 === true,
    custosPecasV1: salvo.custosPecasV1 === true,
    taxas: salvo.taxas?.length ? [...salvo.taxas].sort((a, b) => a.parcelas - b.parcelas) : CONFIG_PADRAO.taxas,
    validadeDias: Math.min(90, Math.max(1, Math.round(Number(salvo.validadeDias) || CONFIG_PADRAO.validadeDias))),
    editores: Array.isArray(salvo.editores) ? salvo.editores : [],
    marcaPublicaNome: String(salvo.marcaPublicaNome || ""),
    descontosPorLinha: (() => {
      const linhas =
        salvo.custosPecasV1 === true
          ? sanitizarDescontosPorLinha(salvo.descontosPorLinha)
          : descontosCustosPecas(sanitizarDescontosPorLinha(salvo.descontosPorLinha))
      // Bateria: só abaixo de 85% desconta; faixas acima ficam zeradas
      // mesmo em config antiga que guardava valor nelas.
      for (const linha of Object.values(linhas)) {
        if (Array.isArray(linha.bateria)) linha.bateria = [0, 0, Math.max(0, linha.bateria[2] || 0)]
      }
      return linhas
    })(),
  }
}

function numeroDesconto(valor: unknown) {
  return Math.max(0, Number(valor) || 0)
}

function sanitizarDescontosPorLinha(bruto: unknown): Record<string, DescontosLinha> {
  if (!bruto || typeof bruto !== "object") return {}
  const lista = (valor: unknown) => (Array.isArray(valor) ? valor.slice(0, 12).map(numeroDesconto) : [])
  const resultado: Record<string, DescontosLinha> = {}
  for (const [chave, item] of Object.entries(bruto as Record<string, Partial<DescontosLinha>>)) {
    if (!item || typeof item !== "object") continue
    resultado[String(chave).slice(0, 80)] = {
      tela: lista(item.tela),
      bateria: lista(item.bateria),
      faceId: numeroDesconto(item.faceId),
      carcaca: lista(item.carcaca),
      funcionamento: lista(item.funcionamento),
      peca: lista(item.peca),
      semCaixa: numeroDesconto(item.semCaixa),
      camera: numeroDesconto(item.camera),
      dockAudio: numeroDesconto(item.dockAudio),
      botaoVolume: numeroDesconto(item.botaoVolume),
      lenteCamera: numeroDesconto(item.lenteCamera),
      cameraFrontal: numeroDesconto(item.cameraFrontal),
      cameraTraseira: numeroDesconto(item.cameraTraseira),
      auricular: numeroDesconto(item.auricular),
      flash: numeroDesconto(item.flash),
      inducao: numeroDesconto(item.inducao),
      power: numeroDesconto(item.power),
      setorCarga: numeroDesconto(item.setorCarga),
      tampaTraseira: numeroDesconto(item.tampaTraseira),
    }
  }
  return resultado
}

/** Tipo do aparelho pelo nome, quando a tabela não diz. */
export function tipoDoNome(nome: string, tipo?: string): TipoTroca {
  if (tipo === "macbook" || tipo === "ipad" || tipo === "watch" || tipo === "android" || tipo === "iphone") return tipo
  const n = normalizar(nome || "")
  if (n.startsWith("macbook")) return "macbook"
  if (n.startsWith("ipad")) return "ipad"
  if (n.startsWith("applewatch") || n.startsWith("watch")) return "watch"
  if (/galaxy|redmi|poco|xiaomi|moto|android/.test(n)) return "android"
  return "iphone"
}

/**
 * Linha do aparelho: o modelo sem a capacidade (iPhone 13 Pro,
 * MacBook Air M2, Galaxy S...), porque o custo de peça muda por modelo.
 */
export function linhaDoModelo(nome: string, tipo?: string): { chave: string; nome: string; tipo: TipoTroca } {
  const tipoFinal = tipoDoNome(nome, tipo)
  const limpo = String(nome || "").trim()
  let linha = limpo.replace(/\s+\d+\s*(GB|TB|mm)$/i, "").trim()
  if (!linha) linha = limpo || "Novo modelo"
  return { chave: `${tipoFinal}:${normalizar(linha)}`, nome: linha, tipo: tipoFinal }
}

/** Descontos gerais atuais: é o padrão inicial de cada linha. */
export function descontosPadraoLinha(config: AvaliacaoConfig): DescontosLinha {
  const valores = (opcoes: OpcaoEstado[]) => opcoes.map((opcao) => Math.max(0, opcao.valor || 0))
  return {
    tela: valores(config.opcoesTela),
    bateria: valores(config.opcoesBateria),
    faceId: 0,
    carcaca: valores(config.opcoesCarcaca),
    funcionamento: valores(config.opcoesFuncionamento),
    peca: valores(config.opcoesPecaTrocada),
    semCaixa: 0,
    camera: 0,
    dockAudio: 0,
    botaoVolume: 0,
    lenteCamera: 0,
    cameraFrontal: 0,
    cameraTraseira: 0,
    auricular: 0,
    flash: 0,
    inducao: 0,
    power: 0,
    setorCarga: 0,
    tampaTraseira: 0,
  }
}

/**
 * Opções de desconto que valem para o aparelho: as da linha dele;
 * estado sem valor na linha cai no desconto geral atual.
 */
export function configDaLinha(config: AvaliacaoConfig, aparelho: string, tipo?: string) {
  const linha = linhaDoModelo(aparelho, tipo)
  const geracao = aparelho.match(/iphone\s*(\d+)/i)
  const daLinha =
    config.descontosPorLinha?.[linha.chave] ||
    (tipo === "iphone" && geracao ? config.descontosPorLinha?.[`iphone:iphone${geracao[1]}`] : undefined)
  const aplicar = (opcoes: OpcaoEstado[], valores?: number[]) =>
    opcoes.map((opcao, indice) =>
      daLinha && valores && indice < valores.length ? { ...opcao, valor: valores[indice] } : opcao,
    )
  return {
    linha,
    configurada: Boolean(daLinha),
    opcoesTela: aplicar(config.opcoesTela, daLinha?.tela),
    opcoesBateria: aplicar(config.opcoesBateria, daLinha?.bateria),
    opcoesCarcaca: aplicar(config.opcoesCarcaca, daLinha?.carcaca),
    opcoesFuncionamento: aplicar(config.opcoesFuncionamento, daLinha?.funcionamento),
    opcoesPecaTrocada: aplicar(config.opcoesPecaTrocada, daLinha?.peca),
    descontoFaceId: daLinha ? daLinha.faceId : 0,
    descontoSemCaixa: daLinha ? daLinha.semCaixa : 0,
    descontoCamera: daLinha ? daLinha.camera || 0 : 0,
    descontoDockAudio: daLinha ? daLinha.dockAudio || 0 : 0,
    descontoBotaoVolume: daLinha ? daLinha.botaoVolume || 0 : 0,
    descontosSimples: Object.fromEntries(
      PERGUNTAS_SIMPLES.map((item) => [item.id, daLinha ? daLinha[item.id] || 0 : 0]),
    ) as Record<PerguntaSimples, number>,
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
  const modelo = CHAVES.find((item) => {
    if (!texto.startsWith(item.chave)) return false
    const depois = texto.slice(item.chave.length)
    return !(depois.startsWith("max") && !item.chave.endsWith("max"))
  })
  if (!modelo) return null
  const resto = texto.slice(modelo.chave.length)
  const capacidade = resto.match(/(\d{1,4})(tb|t)?/)
  if (!capacidade) return { chave: modelo.chave, gb: null as number | null }
  let gb = Number(capacidade[1])
  if (capacidade[2] || gb <= 2) gb *= 1024
  if (!modelo.gbs.includes(gb)) return null
  return { chave: modelo.chave, gb }
}

const MODELOS_TROCA = [...CATALOGO_IPHONE, ...CATALOGO_MACBOOK, ...CATALOGO_IPAD, ...CATALOGO_WATCH, ...CATALOGO_ANDROID].flatMap((grupo) => grupo.modelos)

export function precoDoModelo(lista: ModeloPreco[], chave: string, gb: number) {
  const modelo = MODELOS_TROCA.find((item) => item.chave === chave)
  if (modelo) {
    const alvo = normalizar(`${modelo.nome} ${rotuloVariante(modelo.chave, gb)}`)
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
  /** Aparelho desejado na avaliação: desligado por padrão; só aparece se o lojista ativar na Configuração. */
  aparelhoDesejadoAtivo?: boolean
  descontoMaximo: number
  modoDesconto?: "percentual" | "valor"
  bloqueado?: boolean
  aparelho?: string
  tipo?: string
  /** Face ID / biometria funciona? Sem resposta, não desconta. */
  faceId?: boolean | null
  /** Desconto em R$ da linha quando o Face ID não funciona. */
  descontoFaceId?: number
  /** Desconto em R$ da linha quando não acompanha caixa/acessórios. */
  descontoSemCaixa?: number
  camera?: boolean | null
  dockAudio?: boolean | null
  botaoVolume?: boolean | null
  descontoCamera?: number
  descontoDockAudio?: number
  descontoBotaoVolume?: number
  respostasSimples?: Partial<Record<PerguntaSimples, boolean | null>>
  descontosSimples?: Partial<Record<PerguntaSimples, number>>
}) {
  if (entrada.bloqueado) return { valorTroca: 0, bonus: 0, descontos: [] }
  // Bateria nas três faixas (sem digitar % exata): só abaixo de 85%
  // desconta o valor da tabela da linha; 85-89% e 90-100%, nada.
  const faixa = normalizar(entrada.bateria.label || "")
  const bateriaDesconta = faixa.includes("abaixode85")
  const bateria = { ...entrada.bateria, valor: bateriaDesconta ? (entrada.bateria.valor ?? 350) : 0 }
  const telaLabel = normalizar(entrada.tela.label || "")
  const tela = { ...entrada.tela, valor: telaLabel.includes("perfeita") || telaLabel.includes("riscosleves") ? 0 : entrada.tela.valor }
  const criterios = [
    { criterio: "Tela", item: tela },
    { criterio: "Bateria", item: bateria },
    ...(entrada.faceId === false && (entrada.descontoFaceId || 0) > 0
      ? [{ criterio: "Face ID", item: { label: "Não funciona", desconto: 0, valor: entrada.descontoFaceId } }]
      : []),
    ...PERGUNTAS_SIMPLES.filter(
      (item) =>
        (entrada.respostasSimples?.[item.id] === true ||
          (item.id === "camera" && entrada.camera === true) ||
          (item.id === "dockAudio" && entrada.dockAudio === true) ||
          (item.id === "botaoVolume" && entrada.botaoVolume === true)) &&
        (entrada.descontosSimples?.[item.id] ||
          (item.id === "camera" ? entrada.descontoCamera : item.id === "dockAudio" ? entrada.descontoDockAudio : item.id === "botaoVolume" ? entrada.descontoBotaoVolume : 0) ||
          0) > 0,
    ).map((item) => ({
      criterio: item.nome,
      item: {
        label: "Com defeito",
        desconto: 0,
        valor:
          entrada.descontosSimples?.[item.id] ||
          (item.id === "camera" ? entrada.descontoCamera : item.id === "dockAudio" ? entrada.descontoDockAudio : item.id === "botaoVolume" ? entrada.descontoBotaoVolume : 0),
      },
    })),
    { criterio: "Carcaça", item: entrada.carcaca },
    { criterio: "Peça não genuína", item: entrada.peca },
    ...(!entrada.comAcessorios && (entrada.descontoSemCaixa || 0) > 0
      ? [{ criterio: "Caixa e acessórios", item: { label: "Sem caixa/acessórios", desconto: 0, valor: entrada.descontoSemCaixa } }]
      : []),
  ]
  const descontos = criterios.filter((item) => (item.item.valor || 0) > 0)
  const somaValor = criterios.reduce((total, item) => total + (item.item.valor || 0), 0)
  let valor = entrada.precoBase - Math.min(somaValor, entrada.precoBase * entrada.descontoMaximo)
  let bonus = 0
  if (entrada.comAcessorios) {
    // Acompanha acessórios: acrescenta 2% do valor do aparelho (interno).
    bonus = entrada.precoBase * 0.02
    valor += bonus
  }
  valor = Math.max(0, Math.min(valor, entrada.precoBase + bonus))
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

/** Páginas das perguntas sim/não: 3 a 4 por tela, sem scroll.
 * Bateria entra na página das câmeras e carcaça/peça/acessórios fecham. */
export const GRUPOS_PERGUNTAS_SIMPLES: Array<{ etapa: string; ids: PerguntaSimples[] }> = [
  { etapa: "defeitos2", ids: ["lenteCamera", "cameraFrontal", "cameraTraseira"] },
  { etapa: "defeitos3", ids: ["auricular", "flash", "inducao", "power"] },
  { etapa: "defeitos4", ids: ["setorCarga", "tampaTraseira"] },
  { etapa: "defeitos5", ids: ["camera", "dockAudio", "botaoVolume"] },
]

/** Cor de cada linha do resumo do resultado: bom verde, médio amarelo,
 * ruim vermelho e neutro sem destaque (ex.: acessórios que não acompanham). */
export function classeResumoUpgrade(titulo: string, valor: string): string {
  const t = titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  const v = valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  if (t.includes("bateria")) {
    if (v.includes("abaixo")) return "up-resumo-ruim"
    if (v.includes("85") && v.includes("89")) return "up-resumo-medio"
    return "up-resumo-bom"
  }
  if (t.includes("acessorio")) return v.includes("nao") ? "up-resumo-neutro" : "up-resumo-bom"
  if (t.includes("peca")) {
    if (v.includes("nenhuma") || v.includes("original")) return "up-resumo-bom"
    if (v.startsWith("1 ")) return "up-resumo-medio"
    return "up-resumo-ruim"
  }
  if (v.includes("sem defeito") || v === "funciona" || v.includes("perfeit") || v.includes("tudo funcionando")) return "up-resumo-bom"
  if (v.includes("riscos leves") || v.includes("defeito leve")) return "up-resumo-medio"
  if (
    v.includes("com defeito") || v.includes("nao funciona") || v.includes("profundo") ||
    v.includes("trincad") || v.includes("rachad") || v.includes("amassad") ||
    v.includes("nao liga") || v.includes("defeito grave")
  ) return "up-resumo-ruim"
  return "up-resumo-neutro"
}
