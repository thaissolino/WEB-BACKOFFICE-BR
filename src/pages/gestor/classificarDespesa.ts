type Lancamento = { name?: string; payload?: Record<string, unknown> | null }

const GRUPOS = [
  "CUSTO COM PESSOAL",
  "DESPESAS COMERCIAIS",
  "DESPESAS OPERACIONAIS",
  "DESPESAS BANCÁRIAS",
  "AJUSTES DE LUCROS",
  "INVESTIMENTOS",
  "RETIRADA DOS SÓCIOS",
]

const REGRAS: Array<{ grupo: string; termos: string[] }> = [
  { grupo: "RETIRADA DOS SÓCIOS", termos: ["RETIRADA", "AJUDA PARENT", "CONTAS MATEO", "PARTICULAR"] },
  { grupo: "CUSTO COM PESSOAL", termos: ["SALARIO", "FOLHA", "FGTS", "INSS", "FERIAS", "DECIMO", "PRO-LABORE", "PROLABORE", "PLANO DE SAUDE", "VALE ALIMENT", "VALE TRANSP", "ENCARGO"] },
  { grupo: "DESPESAS COMERCIAIS", termos: ["COMISSAO", "PUBLICIDADE", "PROPAGANDA", "MARKETING", "ANUNCIO"] },
  { grupo: "DESPESAS BANCÁRIAS", termos: ["TARIFA", "JUROS", "IOF"] },
  { grupo: "INVESTIMENTOS", termos: ["OBRA", "REFORMA", "CONSTRUCAO", "IMOVEL", "EQUIPAMENTO", "MAQUINA"] },
  { grupo: "AJUSTES DE LUCROS", termos: ["AJUSTE DE LUCRO"] },
  { grupo: "DESPESAS OPERACIONAIS", termos: ["GASOLINA", "COMBUSTIVEL", "ETANOL", "DIESEL", "ENERGIA", "ALUGUEL", "CONDOMINIO", "CONTABIL", "HONORARIO", "MANUTEN", "FRETE", "INTERNET", "TELEFONE", "FAZENDA", "PLANTIO", "AGUA", "LUZ"] },
]

function semAcento(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim()
}

function planoUtil(value: string) {
  const texto = value.trim()
  if (!texto || texto === "—" || texto === "–" || texto === "-") return ""
  return texto
}

function achar(texto: string) {
  const base = semAcento(texto)
  if (!base) return ""
  for (const regra of REGRAS) {
    if (regra.termos.some((termo) => base.includes(semAcento(termo)))) return regra.grupo
  }
  return ""
}

export function classificarDespesa(item: Lancamento) {
  const payload = item.payload || {}
  const plano = planoUtil(String(payload.plano || payload.planoConta || ""))
  const nome = String(item.name || "")
  const pelaConta = achar(plano) || achar(nome)
  if (pelaConta) return { grupo: pelaConta, pelaConta: true }
  const grupo = semAcento(String(payload.grupo || ""))
  const exato = GRUPOS.find((nomeGrupo) => semAcento(nomeGrupo) === grupo)
  return { grupo: exato || "DESPESAS OPERACIONAIS", pelaConta: false }
}
