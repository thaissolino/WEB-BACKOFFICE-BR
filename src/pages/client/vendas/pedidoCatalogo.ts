import { api } from "../../../services/api";

type Bruto = Record<string, unknown>;

const produtos = { lista: null as Bruto[] | null };
const categorias = { lista: null as Bruto[] | null };
const historico = new Map<string, Bruto[]>();
const conta = new Map<string, Bruto[]>();
let voo: Promise<void> | null = null;
let geracao = 0;
let sequenciaCatalogo = 0;
let catalogoEm = 0;
const CATALOGO_VALIDADE_MS = 10 * 60 * 1000;
const voosHist = new Map<string, Promise<Bruto[]>>();
const voosConta = new Map<string, Promise<Bruto[]>>();
const HISTORICO = "gv:pedido-historico";
const CONTA = "gv:pedido-conta";
const PRODUTOS = "gv:pedido-produtos";
const CATEGORIAS = "gv:pedido-categorias";

function lerSessao(chave: string) {
  try {
    const bruto = sessionStorage.getItem(chave);
    if (!bruto) return null;
    const lista = JSON.parse(bruto) as unknown;
    return Array.isArray(lista) ? (lista as Bruto[]) : null;
  } catch {
    return null;
  }
}

/** Guardado com hora: preco/estoque velho nao volta como se fosse de agora. */
function lerSessaoComHora(chave: string) {
  try {
    const bruto = sessionStorage.getItem(chave);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as { em?: number; lista?: unknown } | unknown[];
    if (Array.isArray(dados)) return dados as Bruto[];
    if (!Array.isArray(dados?.lista)) return null;
    if (typeof dados.em === "number" && Date.now() - dados.em > CATALOGO_VALIDADE_MS) return null;
    return dados.lista as Bruto[];
  } catch {
    return null;
  }
}

function guardarComHora(chave: string, lista: Bruto[]) {
  try {
    sessionStorage.setItem(chave, JSON.stringify({ em: Date.now(), lista }));
  } catch {
    /* a lista da memória segue */
  }
}

export function lerProdutosPedido() {
  if (produtos.lista) return produtos.lista;
  const salva = lerSessaoComHora(PRODUTOS);
  if (salva) produtos.lista = salva;
  return salva;
}

export function lerCategoriasPedido() {
  if (categorias.lista) return categorias.lista;
  const salva = lerSessaoComHora(CATEGORIAS);
  if (salva) categorias.lista = salva;
  return salva;
}

export function esquecerCatalogoPedido() {
  geracao += 1;
  voo = null;
  catalogoEm = 0;
  categorias.lista = null;
  produtos.lista = null;
  try {
    sessionStorage.removeItem(CATEGORIAS);
    sessionStorage.removeItem(PRODUTOS);
  } catch {
    /* a próxima abertura busca de novo */
  }
}

/** A marca entra na hora. A busca antiga do catálogo não pode escrever por cima. */
export function marcarCategoriaPedido(code: number, mostra: boolean) {
  geracao += 1;
  voo = null;
  const atual = categorias.lista || lerSessaoComHora(CATEGORIAS);
  if (atual) {
    const next = atual.map((item) => {
      if (Number(item.code) !== code) return item;
      const payload = item.payload && typeof item.payload === "object" ? { ...(item.payload as Bruto), mostraPedido: mostra } : { mostraPedido: mostra };
      return { ...item, payload };
    });
    categorias.lista = next;
    guardarComHora(CATEGORIAS, next);
  }
  window.dispatchEvent(new CustomEvent("gv-categorias-pedido"));
}

function guardar(chave: string, lista: Bruto[]) {
  try {
    sessionStorage.setItem(chave, JSON.stringify(lista));
  } catch {
    /* a lista da memória segue */
  }
}

function guardarCategorias(itens: Bruto[], marca: number) {
  if (marca !== geracao) return;
  categorias.lista = itens;
  guardarComHora(CATEGORIAS, itens);
  window.dispatchEvent(new CustomEvent("gv-categorias-pedido"));
}

export function carregarCategoriasPedido() {
  const marca = geracao;
  return api.get("/clients/catalog/product_category", { params: { ativo: "1" } }).then(({ data }) => {
    const itens = Array.isArray(data?.items) ? (data.items as Bruto[]) : [];
    guardarCategorias(itens, marca);
  });
}

export function carregarCatalogoPedido(fresco = false) {
  if (!fresco && voo) return voo;
  const marca = geracao;
  const sequencia = ++sequenciaCatalogo;
  const categoriasPedido = api.get("/clients/catalog/product_category", { params: { ativo: "1" } }).then(({ data }) => {
    const itens = Array.isArray(data?.items) ? (data.items as Bruto[]) : [];
    guardarCategorias(itens, marca);
  });
  const pedido = Promise.all([
    api.get("/clients/products", { params: { ativo: "1", vitrine: "1" } }),
    categoriasPedido,
  ])
    .then(([produtosRes]) => {
      // Busca antiga nao escreve por cima da mais nova.
      if (sequencia !== sequenciaCatalogo || marca !== geracao) return;
      const lista = Array.isArray(produtosRes.data?.products) ? (produtosRes.data.products as Bruto[]) : [];
      produtos.lista = lista;
      catalogoEm = Date.now();
      guardarComHora(PRODUTOS, lista);
    })
    .finally(() => {
      if (voo === pedido) voo = null;
    });
  voo = pedido;
  return pedido;
}

function lojaDoHistorico(storeId?: string) {
  return (storeId || "").trim();
}

function chaveHistorico(storeId?: string) {
  const loja = lojaDoHistorico(storeId) || "conta";
  let dono = "";
  try {
    const user = JSON.parse(localStorage.getItem("@client:user") || "{}") as { id?: string };
    dono = String(user.id || "");
  } catch {
    dono = "";
  }
  return `${dono}:${loja}`;
}

export function lerHistoricoPedido(storeId?: string) {
  const loja = chaveHistorico(storeId);
  const naMemoria = historico.get(loja);
  if (naMemoria) return naMemoria;
  const salva = lerSessao(`${HISTORICO}:${loja}`);
  if (salva) historico.set(loja, salva);
  return salva;
}

export function carregarHistoricoPedido(storeId?: string, fresco = false) {
  const pedida = lojaDoHistorico(storeId);
  const loja = chaveHistorico(storeId);
  const emVoo = voosHist.get(loja);
  if (!fresco && emVoo) return emVoo;
  const pedido = api
    .get("/clients/pre-vendas/fechadas", { params: pedida ? { storeId: pedida } : {} })
    .then(({ data }) => {
      const lista = Array.isArray(data?.orders) ? (data.orders as Bruto[]) : [];
      if (voosHist.get(loja) !== pedido) return lista;
      historico.set(loja, lista);
      guardar(`${HISTORICO}:${loja}`, lista);
      return lista;
    })
    .finally(() => {
      if (voosHist.get(loja) === pedido) voosHist.delete(loja);
    });
  voosHist.set(loja, pedido);
  return pedido;
}

/** Começa o catálogo no menu do lojista, antes de abrir a página. Recem-baixado nao baixa de novo. */
export function aquecerCatalogoPedido() {
  if (produtos.lista && Date.now() - catalogoEm < 60_000) return;
  void carregarCatalogoPedido().catch(() => undefined);
}

/** Puxa o histórico na entrada, para a página abrir com a lista pronta. */
export function aquecerHistoricoPedido(storeId?: string) {
  void carregarHistoricoPedido(storeId).catch(() => undefined);
}

export function lerContaPedido(storeId?: string) {
  const loja = chaveHistorico(storeId);
  const naMemoria = conta.get(loja);
  if (naMemoria) return naMemoria;
  const salva = lerSessao(`${CONTA}:${loja}`);
  if (salva) conta.set(loja, salva);
  return salva;
}

export function carregarContaPedido(storeId?: string, fresco = false) {
  const pedida = lojaDoHistorico(storeId);
  const loja = chaveHistorico(storeId);
  const emVoo = voosConta.get(loja);
  if (!fresco && emVoo) return emVoo;
  const pedido = api
    .get("/clients/conta", { params: pedida ? { storeId: pedida } : {} })
    .then(({ data }) => {
      const lista = Array.isArray(data?.lines) ? (data.lines as Bruto[]) : [];
      if (voosConta.get(loja) !== pedido) return lista;
      conta.set(loja, lista);
      guardar(`${CONTA}:${loja}`, lista);
      return lista;
    })
    .finally(() => {
      if (voosConta.get(loja) === pedido) voosConta.delete(loja);
    });
  voosConta.set(loja, pedido);
  return pedido;
}

/** Puxa o financeiro na entrada, para a página abrir com a conta pronta. */
export function aquecerFinanceiroPedido(storeId?: string) {
  aquecerHistoricoPedido(storeId);
  void carregarContaPedido(storeId).catch(() => undefined);
}
