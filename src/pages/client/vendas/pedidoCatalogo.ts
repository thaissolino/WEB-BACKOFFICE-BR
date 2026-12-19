import { api } from "../../../services/api";

type Bruto = Record<string, unknown>;

const produtos = { lista: null as Bruto[] | null };
const categorias = { lista: null as Bruto[] | null };
const historico = new Map<string, Bruto[]>();
const conta = new Map<string, Bruto[]>();
let voo: Promise<void> | null = null;
let geracao = 0;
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

export function lerProdutosPedido() {
  if (produtos.lista) return produtos.lista;
  const salva = lerSessao(PRODUTOS);
  if (salva) produtos.lista = salva;
  return salva;
}

export function lerCategoriasPedido() {
  if (categorias.lista) return categorias.lista;
  const salva = lerSessao(CATEGORIAS);
  if (salva) categorias.lista = salva;
  return salva;
}

export function esquecerCatalogoPedido() {
  geracao += 1;
  voo = null;
  categorias.lista = null;
  try {
    sessionStorage.removeItem(CATEGORIAS);
  } catch {
    /* a próxima abertura busca de novo */
  }
}

/** A marca entra na hora. A busca antiga do catálogo não pode escrever por cima. */
export function marcarCategoriaPedido(code: number, mostra: boolean) {
  geracao += 1;
  voo = null;
  const atual = categorias.lista || lerSessao(CATEGORIAS);
  if (atual) {
    const next = atual.map((item) => {
      if (Number(item.code) !== code) return item;
      const payload = item.payload && typeof item.payload === "object" ? { ...(item.payload as Bruto), mostraPedido: mostra } : { mostraPedido: mostra };
      return { ...item, payload };
    });
    categorias.lista = next;
    guardar(CATEGORIAS, next);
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
  guardar(CATEGORIAS, itens);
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
  const categoriasPedido = api.get("/clients/catalog/product_category", { params: { ativo: "1" } }).then(({ data }) => {
    const itens = Array.isArray(data?.items) ? (data.items as Bruto[]) : [];
    guardarCategorias(itens, marca);
  });
  const pedido = Promise.all([
    api.get("/clients/products", { params: { ativo: "1", vitrine: "1" } }),
    categoriasPedido,
  ])
    .then(([produtosRes]) => {
      const lista = Array.isArray(produtosRes.data?.products) ? (produtosRes.data.products as Bruto[]) : [];
      produtos.lista = lista;
      guardar(PRODUTOS, lista);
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

/** Começa o catálogo no menu do lojista, antes de abrir a página. */
export function aquecerCatalogoPedido() {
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
