import { catalogoPronto, listCatalog } from "../catalog/catalogApi"
import { EVENTO_ALTERAR_LOJA, GROUP_EVENTS, eventoPermitido, type GroupEvent } from "./groupEvents"

/** Caminho da tela que já existe, do mais específico para o geral. */
const ROTAS: Array<[prefix: string, key: string]> = [
  ["/client/tabela-precos", "wm10.937"],
  ["/client/relatorios/imei", "wm10.904"],
  ["/client/relatorios/auditoria/autorizacao-venda", "wm10.905"],
  ["/client/relatorios/auditoria/itens-excluido", "wm10.906"],
  ["/client/relatorios/auditoria/preco-venda", "wm10.907"],
  ["/client/relatorios/auditoria/geral-log", "wm10.89"],
  ["/client/relatorios/auditoria/preco-compra", "wm10.374"],
  ["/client/relatorios/auditoria/estoque", "wm10.80"],
  ["/client/relatorios/clientes/impressao", "wm10.908"],
  ["/client/relatorios/clientes/sem-movimentacao", "wm10.200"],
  ["/client/relatorios/clientes/movimentacao", "wm10.412"],
  ["/client/relatorios/clientes/marketing", "wm10.178"],
  ["/client/relatorios/clientes/caixa", "wm10.344"],
  ["/client/relatorios/compras/sugestao", "wm10.909"],
  ["/client/relatorios/compras/detalhada", "wm10.92"],
  ["/client/relatorios/documentos-fiscais/nfse", "wm10.299"],
  ["/client/relatorios/documentos-fiscais", "wm10.241"],
  ["/client/relatorios/estoque/sem-movimentacao", "wm10.910"],
  ["/client/relatorios/estoque/retroativo", "wm10.911"],
  ["/client/relatorios/estoque/livro-inventario", "wm10.912"],
  ["/client/relatorios/estoque/por-grade", "wm10.129"],
  ["/client/relatorios/estoque/detalhado", "wm10.128"],
  ["/client/relatorios/estoque/por-status", "wm10.354"],
  ["/client/relatorios/estoque/minimo-maximo", "wm10.243"],
  ["/client/relatorios/estoque/contagem", "wm10.285"],
  ["/client/relatorios/estoque/fiscal", "wm10.342"],
  ["/client/relatorios/estoque", "wm10.71"],
  ["/client/relatorios/etiquetas/sigep/pacotes", "wm10.913"],
  ["/client/relatorios/etiquetas/sigep/etiqueta", "wm10.268"],
  ["/client/relatorios/etiquetas/sigep/postagem", "wm10.269"],
  ["/client/relatorios/etiquetas/envio", "wm10.260"],
  ["/client/relatorios/etiquetas/produtos", "wm10.91"],
  ["/client/relatorios/financeiro/conferencia-cartao", "wm10.123"],
  ["/client/relatorios/financeiro/recebimento", "wm10.289"],
  ["/client/relatorios/financeiro/cobranca", "wm10.114"],
  ["/client/relatorios/financeiro/cheque", "wm10.124"],
  ["/client/relatorios/financeiro/caixa", "wm10.41"],
  ["/client/relatorios/produto/tabela-preco-cliente", "wm10.915"],
  ["/client/relatorios/produto/lote", "wm10.914"],
  ["/client/relatorios/produto/tabela-preco", "wm10.321"],
  ["/client/relatorios/venda/custo-x-preco", "wm10.916"],
  ["/client/relatorios/venda/vale-desconto", "wm10.917"],
  ["/client/relatorios/venda/vale-presente", "wm10.918"],
  ["/client/relatorios/venda/forma-pagamento", "wm10.187"],
  ["/client/relatorios/venda/custos-vendas", "wm10.105"],
  ["/client/relatorios/venda/cliente-mes", "wm10.388"],
  ["/client/relatorios/venda/cliente-loja", "wm10.112"],
  ["/client/relatorios/venda/vendedores-mes", "wm10.125"],
  ["/client/relatorios/venda/descontos", "wm10.210"],
  ["/client/relatorios/venda/resumida", "wm10.95"],
  ["/client/relatorios/venda/comissao", "wm10.83"],
  ["/client/relatorios/venda/meta", "wm10.206"],
  ["/client/relatorios/venda/itens", "wm10.40"],
  ["/client/relatorios/venda-gerencial/giro-transferencia", "wm10.919"],
  ["/client/relatorios/venda-gerencial/faturamento-totalizador", "wm10.920"],
  ["/client/relatorios/venda-gerencial/aproveitamento", "wm10.921"],
  ["/client/relatorios/venda-gerencial/giro-grade", "wm10.343"],
  ["/client/relatorios/venda-gerencial/produto-mais-vendido", "wm10.163"],
  ["/client/relatorios/venda-gerencial/lucratividade", "wm10.185"],
  ["/client/relatorios/venda-gerencial/faturamento", "wm10.162"],
  ["/client/relatorios/venda-gerencial/giro", "wm10.175"],
  ["/client/relatorios/despesa", "wm10.184"],
  ["/client/relatorios/dre", "wm10.108"],
  ["/client/movimentacoes/vendas/entregas", "wm10.376"],
  ["/client/movimentacoes/vendas/pdv", "wm10.9"],
  ["/client/movimentacoes/vendas/imei", "wm10.16"],
  ["/client/movimentacoes/vendas", "wm10.13"],
  ["/client/movimentacoes/compras/nova", "wm10.45"],
  ["/client/movimentacoes/compras/xml", "wm10.165"],
  ["/client/movimentacoes/compras/imei", "wm10.52"],
  ["/client/movimentacoes/compras", "wm10.49"],
  ["/client/movimentacoes/caixa/conta-corrente", "wm10.311"],
  ["/client/movimentacoes/caixa/conciliacao", "wm10.302"],
  ["/client/movimentacoes/caixa/relatorio", "wm10.41"],
  ["/client/movimentacoes/caixa/detalhado", "wm10.41"],
  ["/client/movimentacoes/financeiro/despesas/cadastrar", "wm10.167"],
  ["/client/movimentacoes/financeiro/receitas/cadastrar", "wm10.167"],
  ["/client/movimentacoes/financeiro/despesas", "wm10.166"],
  ["/client/movimentacoes/financeiro/receber", "wm10.36"],
  ["/client/movimentacoes/financeiro/pagar", "wm10.38"],
  ["/client/movimentacoes/financeiro/fluxo", "wm10.127"],
  ["/client/movimentacoes/financeiro/plano-conta", "wm10.208"],
  ["/client/movimentacoes/transferencias", "wm10.72"],
  ["/client/movimentacoes/contagem", "wm10.211"],
  ["/client/movimentacoes/documentos-fiscais/nfe", "wm10.350"],
  ["/client/movimentacoes/documentos-fiscais/nfse", "wm10.299"],
  ["/client/movimentacoes/documentos-fiscais/manifestacao", "wm10.297"],
  ["/client/movimentacoes/documentos-fiscais/param-nfe", "wm10.207"],
  ["/client/movimentacoes/documentos-fiscais/param-nfse", "wm10.299"],
  ["/client/movimentacoes/documentos-fiscais/arquivos-contador", "wm10.224"],
  ["/client/clientes/cadastrar", "wm10.5"],
  ["/client/clientes", "wm10.4"],
  ["/client/fornecedores/cadastrar", "wm10.43"],
  ["/client/fornecedores", "wm10.42"],
  ["/client/produtos/categorias/cadastrar", "wm10.34"],
  ["/client/produtos/categorias", "wm10.33"],
  ["/client/produtos/promocoes/aplicar", "wm10.131"],
  ["/client/produtos/promocoes", "wm10.130"],
  ["/client/produtos/localizacao/produtos", "wm10.414"],
  ["/client/produtos/localizacao/setores", "wm10.415"],
  ["/client/produtos/localizacao", "wm10.413"],
  ["/client/produtos/variacoes", "wm10.96"],
  ["/client/produtos/marcas", "wm10.96"],
  ["/client/produtos/colecoes", "wm10.96"],
  ["/client/produtos/generos", "wm10.96"],
  ["/client/produtos/unidades", "wm10.203"],
  ["/client/produtos/tabela-preco", "wm10.235"],
  ["/client/produtos/etiquetas", "wm10.417"],
  ["/client/produtos/tray", "wm10.335"],
  ["/client/produtos/estoque", "wm10.404"],
  ["/client/produtos", "wm10.62"],
  ["/client/usuarios/grupos/eventos", "wm10.57"],
  ["/client/usuarios/grupos/cadastrar", "wm10.55"],
  ["/client/usuarios/grupos", "wm10.54"],
  ["/client/usuarios/representantes", "wm10.419"],
  ["/client/usuarios/comissoes", "wm10.182"],
  ["/client/usuarios/cadastrar", "wm10.1"],
  ["/client/usuarios", "wm10.2"],
  ["/client/financeiro/plano-conta", "wm10.208"],
  ["/client/documentos-fiscais/parametros", "wm10.207"],
  ["/client/configuracao/tipo-atividade", "wm10.325"],
  ["/client/configuracao/impressao", "wm10.237"],
  ["/client/configuracao/pacotes-sigep", "wm10.267"],
  ["/client/configuracao/transportadora", "wm10.121"],
  ["/client/grupos-de-loja/cadastrar", "wm10.236"],
  ["/client/grupos-de-loja", "wm10.254"],
  ["/client/pedidos", "wm10.902"],
  ["/client/pdv", "wm10.9"],
  ["/client/caixa", "wm10.119"],
  ["/client/trocar-senha", "wm10.102"],
]

export const CHAVES_DE_TELA = [...new Set(ROTAS.map((item) => item[1]))]

type Sessao = {
  pronto: boolean
  catalogo: boolean
  eventos: unknown
  nome: string
  email?: string
  login?: string
  loja?: string
  storeId?: string
  grupo?: string
}

let sessao: Sessao = { pronto: false, catalogo: false, eventos: null, nome: "" }
const ouvintes = new Set<() => void>()

function avisar() {
  ouvintes.forEach((ouvir) => ouvir())
}

export function observarEventos(ouvir: () => void) {
  ouvintes.add(ouvir)
  return () => ouvintes.delete(ouvir)
}

export function publicarSessao(proxima: Sessao) {
  sessao = proxima
  avisar()
}

export function avisoDoEvento(event: GroupEvent) {
  return event.code ? `Ligue o evento ${event.code} — ${event.label}.` : `Ligue o evento — ${event.label}.`
}

function caminhoDe(href: string) {
  const path = href.split("?")[0].split("#")[0]
  if (path.length > 1 && path.endsWith("/")) return path.slice(0, -1)
  return path
}

export function eventoDaRota(href: string) {
  const path = caminhoDe(href)
  const achou = ROTAS.filter(([prefix]) => path === prefix || path.startsWith(`${prefix}/`)).sort(
    (a, b) => b[0].length - a[0].length,
  )[0]
  if (!achou) return null
  return GROUP_EVENTS.find((event) => event.key === achou[1]) || null
}

export function aguardandoEvento(href: string) {
  return Boolean(eventoDaRota(href)) && !sessao.pronto
}

export function bloqueioDaRota(href: string) {
  if (!sessao.pronto || !sessao.catalogo) return ""
  const event = eventoDaRota(href)
  if (!event) return ""
  if (eventoPermitido(sessao.eventos, event.key)) return ""
  return avisoDoEvento(event)
}

/** Número do evento que precisa ser ligado para abrir a tela bloqueada. */
export function eventoBloqueado(href: string) {
  if (!bloqueioDaRota(href)) return null
  return eventoDaRota(href)
}

export function textoDoEventoBloqueado(href: string) {
  const event = eventoBloqueado(href)
  return event?.code ? `Evento ${event.code}` : ""
}

/** Evento 65. Sem catálogo (dono da conta fora da lista), a troca continua liberada. */
export function acessoDaSessao(email: string, username: string) {
  const mail = email.trim().toLowerCase()
  const login = username.trim().toLowerCase()
  const mesma = Boolean(
    sessao.pronto && ((mail && sessao.email === mail) || (login && sessao.login === login)),
  )
  if (!mesma) return { pronto: false, catalogo: false, pode: false, loja: "", storeId: "" }
  const grupo = String(sessao.grupo || "").trim().toUpperCase()
  const pode =
    !sessao.catalogo ||
    grupo === "DIRETOR" ||
    grupo === "SUPERVISOR" ||
    eventoPermitido(sessao.eventos, EVENTO_ALTERAR_LOJA)
  return {
    pronto: true,
    catalogo: sessao.catalogo,
    pode,
    loja: sessao.loja || "",
    storeId: sessao.storeId || "",
  }
}

function montarSessao(
  users: Awaited<ReturnType<typeof listCatalog>>,
  groups: Awaited<ReturnType<typeof listCatalog>>,
  email: string,
  username: string,
): Sessao {
  const mail = email.trim().toLowerCase()
  const login = username.trim().toLowerCase()
  const user = usuarioDaConta(users, mail, login)
  if (!user) return { pronto: true, catalogo: false, eventos: null, nome: "", email: mail, login, loja: "", storeId: "" }
  const nomeGrupo = String(user.payload.grupo || "").trim().toLocaleUpperCase("pt-BR")
  const group = groups.find((item) => item.name.trim().toLocaleUpperCase("pt-BR") === nomeGrupo)
  return {
    pronto: true,
    catalogo: true,
    eventos: group?.payload.eventos ?? null,
    nome: String(user.name || "").trim(),
    email: mail,
    login,
    grupo: String(user.payload.grupo || "").trim(),
    loja: String(user.payload.loja || "").trim(),
    storeId: String(user.payload.storeId || "").trim(),
  }
}

export function usuarioDaConta<T extends { payload: Record<string, unknown> }>(users: T[], email: string, username: string) {
  const mail = email.trim().toLowerCase()
  const login = username.trim().toLowerCase()
  if (mail) {
    const porEmail = users.find((item) => String(item.payload.email || "").trim().toLowerCase() === mail)
    if (porEmail) return porEmail
  }
  if (!login) return undefined
  const porLogin = users.filter((item) => String(item.payload.usuario || "").trim().toLowerCase() === login)
  return porLogin.length === 1 ? porLogin[0] : undefined
}

export function sessaoProntaPara(email: string, username: string) {
  const mail = email.trim().toLowerCase()
  const login = username.trim().toLowerCase()
  return Boolean(sessao.pronto && ((mail && sessao.email === mail) || (login && sessao.login === login)))
}

/** Permissão já guardada nesta sessão, sem esperar a rede. */
export function sessaoDoCache(email: string, username: string): Sessao | null {
  const users = catalogoPronto("user", true)
  const groups = catalogoPronto("group", true)
  if (!users || !groups) return null
  return montarSessao(users, groups, email, username)
}

function liberadoNaSessao(item: Sessao, key: string) {
  return !item.catalogo || eventoPermitido(item.eventos, key)
}

/** true ou false se a permissão já está na memória. null enquanto a sessão ainda não chegou. */
export function permissaoDaSessao(email: string, username: string, key: string): boolean | null {
  if (sessaoProntaPara(email, username)) return liberadoNaSessao(sessao, key)
  const cache = sessaoDoCache(email, username)
  if (!cache) return null
  return liberadoNaSessao(cache, key)
}

export async function carregarEventos(email: string, username: string): Promise<Sessao> {
  const [users, groups] = await Promise.all([listCatalog("user", true), listCatalog("group", true)])
  return montarSessao(users, groups, email, username)
}
