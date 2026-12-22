import { CSSProperties, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Ban, Boxes, CircleCheck, ClipboardList, List, LoaderCircle, MousePointerClick, PackageX, PartyPopper, Search, ShoppingBag, ShoppingCart, Trash2, Wallet, X } from "lucide-react";
import { api, parseError } from "../../../services/api";
import { categoriaMostraNoPedido, openCategoryRank } from "../cadastros/produtos/categoryModel";
function supplierOrderPrice(product: { tableSalePrice?: number | null; salePrice?: number | null }) {
  const tabela = Number(product.tableSalePrice);
  if (product.tableSalePrice != null && Number.isFinite(tabela) && tabela > 0) {
    return tabela;
  }
  return Number(product.salePrice) || 0;
}
import { ProductPhoto } from "../cadastros/produtos/GradePhotoThumb";
import { CategoryCoverImage } from "../cadastros/produtos/categoryCover";
import { pedirLiberacaoLoja } from "../dashboard/menuData";
import PdvShell, { usePdvSession } from "../dashboard/PdvShell";
import { DatePreset } from "../cadastros/catalog/FormBits";
import { clienteSoCompras, useClientAuth } from "../../../hooks/clientAuth";
import { carregarCatalogoPedido, carregarCategoriasPedido, carregarContaPedido, carregarHistoricoPedido, lerCategoriasPedido, lerContaPedido, lerHistoricoPedido, lerProdutosPedido } from "./pedidoCatalogo";
import "../dashboard/dashboard.css";
import "./pedidos.css";

function capaDaCategoria(id: string, name: string) {
  const texto = `${id} ${name}`.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (texto.includes("seminovo")) return "/capa-seminovos.png?v=6";
  if (texto.includes("airpod")) return "/capa-airpods.png?v=6";
  if (texto.includes("mac")) return "/capa-macbook.png?v=6";
  if (texto.includes("ipad")) return "/capa-ipad.png?v=6";
  if (texto.includes("watch")) return "/capa-watch.png?v=6";
  if (texto.includes("novo")) return "/capa-novos.png?v=6";
  if (texto.includes("iten") || texto.includes("acessor")) return "/capa-itens.png?v=6";
  return "";
}

function LojaScrim({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return createPortal(
    <div className="loja-confirm" role="presentation" onClick={onClick}>
      {children}
    </div>,
    document.body,
  )
}

type CatalogProduct = {
  id: string;
  name: string;
  code: string;
  price: number;
  costPrice: number;
  category: string;
  categoryId: string;
  photoFileId: string | null;
  stockQuantity: number;
  search: string;
};

function saleBelowCost(price: number, cost: number) {
  const costCents = Math.round((Number(cost) || 0) * 100);
  if (costCents <= 0) return false;
  return Math.round((Number(price) || 0) * 100) < costCents;
}

type StoreCategory = {
  id: string;
  name: string;
  code: number;
  coverFileId: string | null;
  mostraPedido: boolean;
};

type CartLine = CatalogProduct & { qty: number; imeis?: string[] };

type Address = {
  titulo?: string;
  nome?: string;
  cep?: string;
  rua?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  obs?: string;
};

type SavedOrder = {
  id: string;
  lines: CartLine[];
  address: Address;
  total: number;
  observacao?: string;
  createdAt: string;
  closedAt: string | null;
  estornada?: boolean;
  estornadaAt?: string | null;
  dispatchStatus?: string;
};

type PurchaseView = {
  number: string;
  date: string;
  observacao: string;
  lines: Array<{ code: string; name: string; qty: number }>;
};

const EMPTY_ADDRESS: Address = {};

const NAV = [
  { to: "/client/pedidos", label: "Início", end: true },
  { to: "/client/pedidos/venda", label: "Novo pedido" },
  { to: "/client/pedidos/historico", label: "Histórico" },
  { to: "/client/pedidos/financeiro", label: "Financeiro" },
];

function orderDone(value?: string) {
  return value === "ENVIADO" || value === "CONFERIDO";
}

function lojaDaSessao() {
  try {
    return sessionStorage.getItem("pdv-store-id") || "";
  } catch {
    return "";
  }
}

function faixaDoHistorico(lista: SavedOrder[]): "separacao" | "concluidas" | "estornadas" {
  if (lista.some((order) => !order.estornada && !orderDone(order.dispatchStatus))) return "separacao";
  if (lista.some((order) => !order.estornada && orderDone(order.dispatchStatus))) return "concluidas";
  if (lista.some((order) => order.estornada)) return "estornadas";
  return "separacao";
}

function orderStatus(value?: string) {
  return orderDone(value) ? "Concluído" : "Em separação";
}

function StatusLabel({ value, estornada }: { value?: string; estornada?: boolean }) {
  if (estornada) return <span className="loja-status loja-status-void">Estornada</span>;
  const done = orderDone(value);
  return <span className={done ? "loja-status loja-status-done" : "loja-status loja-status-wait"}>{orderStatus(value)}</span>;
}

function money(value: number) {
  const numero = Number(value);
  return (Number.isFinite(numero) ? numero : 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function signedMoney(value: number) {
  const text = money(Math.abs(value));
  if (value < 0) return `-${text}`;
  if (value > 0) return text;
  return text;
}

function stockLevel(quantity: number) {
  if (quantity <= 0) return "indisponivel";
  if (quantity <= 10) return "baixo";
  if (quantity <= 30) return "medio";
  return "alto";
}

function stockLabel(quantity: number) {
  const level = stockLevel(quantity);
  if (level === "indisponivel") return "Indisponível";
  if (level === "baixo") return "Baixo";
  if (level === "medio") return "Médio";
  return "Alto";
}

const PEDIDO_ABERTO = "gv:pedido-aberto";
let pedidoMemoria: SavedOrder | null | undefined;
let pedidoVoo: Promise<SavedOrder | null> | null = null;
let pedidoGeracao = 0;

function lerPedidoMemoria() {
  if (pedidoMemoria !== undefined) return pedidoMemoria;
  try {
    const salvo = sessionStorage.getItem(PEDIDO_ABERTO);
    pedidoMemoria = salvo ? (JSON.parse(salvo) as SavedOrder) : null;
  } catch {
    pedidoMemoria = null;
  }
  return pedidoMemoria;
}

function gravarPedidoMemoria(order: SavedOrder | null) {
  pedidoGeracao += 1;
  pedidoMemoria = order;
  try {
    if (order) sessionStorage.setItem(PEDIDO_ABERTO, JSON.stringify(order));
    else sessionStorage.removeItem(PEDIDO_ABERTO);
  } catch {
    /* a memória segue */
  }
}

async function loadOpen(): Promise<SavedOrder | null> {
  if (pedidoVoo) return pedidoVoo;
  const geracao = pedidoGeracao;
  const pedido = api
    .get("/clients/pre-vendas/aberta")
    .then(({ data }) => {
      const order = (data?.order as SavedOrder | null) ?? null;
      if (pedidoGeracao === geracao) gravarPedidoMemoria(order);
      return order;
    })
    .finally(() => {
      if (pedidoVoo === pedido) pedidoVoo = null;
    });
  pedidoVoo = pedido;
  return pedido;
}

function saveOpen(lines: CartLine[], address: Address, observacao?: string, storeId?: string) {
  const atual = lerPedidoMemoria();
  gravarPedidoMemoria({
    id: atual?.id || "",
    lines,
    address,
    observacao,
    total: cartTotal(lines),
    createdAt: atual?.createdAt || new Date().toISOString(),
    closedAt: null,
  });
  return api.put("/clients/pre-vendas/aberta", { lines, address, observacao, storeId: storeId || undefined });
}

function cartTotal(lines: CartLine[], discount = 0) {
  const raw = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  return Math.max(0, raw - discount);
}

const cartBadge = { count: 0, open: () => {} };
const cartBadgeListeners = new Set<() => void>();

function publishCartBadge(next: { count: number; open: () => void }) {
  cartBadge.count = next.count;
  cartBadge.open = next.open;
  cartBadgeListeners.forEach((listener) => listener());
}

function useCartBadge() {
  const [, refresh] = useState(0);
  useEffect(() => {
    const listener = () => refresh((value) => value + 1);
    cartBadgeListeners.add(listener);
    return () => {
      cartBadgeListeners.delete(listener);
    };
  }, []);
  return cartBadge;
}

function QtyField({
  stock,
  value,
  onChange,
  disabled = false,
}: {
  stock: number;
  value: number;
  onChange: (qty: number) => void;
  disabled?: boolean;
}) {
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState("");
  const qty = Math.max(1, Math.floor(Number(value) || 1));
  const knownStock = Math.floor(Number(stock));
  const max = Math.max(qty, Number.isFinite(knownStock) && knownStock > 0 ? knownStock : qty);
  const shown = Math.min(qty, max);
  const presets = [1, 2, 3, 4, 5].filter((item) => item <= max);
  return (
    <div className="loja-qty-field">
      <label>
        Quantidade
        <select
          aria-label="Quantidade"
          value={more ? "more" : String(shown)}
          disabled={disabled || max <= 0}
          onChange={(event) => {
            if (event.target.value === "more") {
              setMore(true);
              setDraft(String(Math.min(max, Math.max(shown, 6))));
              return;
            }
            setMore(false);
            onChange(Number(event.target.value));
          }}
        >
          {presets.map((item) => (
            <option key={item} value={item}>
              {item} {item === 1 ? "unidade" : "unidades"}
            </option>
          ))}
          {shown > 5 ? <option value={shown}>{shown} unidades</option> : null}
          {max > 5 ? <option value="more">Mais de 5 unidades</option> : null}
        </select>
      </label>
      {more ? (
        <div className="loja-qty-more">
          <label>
            Quantidade
            <input
              type="number"
              min={1}
              max={max}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              const next = Math.min(max, Math.max(1, Math.round(Number(draft) || 1)));
              onChange(next);
              setMore(false);
            }}
          >
            Aplicar
          </button>
        </div>
      ) : null}
    </div>
  );
}

function LojaFrame({ children }: { children: ReactNode }) {
  const { client } = useClientAuth();
  useEffect(() => {
    const header = document.querySelector(".loja-vitrine .pdv-header");
    if (!header) return;
    const aplicar = () => {
      document.documentElement.style.setProperty("--loja-head-top", `${header.getBoundingClientRect().height}px`);
    };
    aplicar();
    const obs = new ResizeObserver(aplicar);
    obs.observe(header);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    void loadOpen().catch(() => undefined);
  }, []);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const cart = useCartBadge();
  const onSale = pathname.startsWith("/client/pedidos/venda");
  const onHome = pathname === "/client/pedidos" || pathname === "/client/pedidos/";
  function goBack() {
    if (onSale) {
      const event = new CustomEvent("loja-voltar", { cancelable: true });
      if (window.dispatchEvent(event)) navigate("/client/pedidos");
      return;
    }
    if (onHome) {
      if (clienteSoCompras(client)) pedirLiberacaoLoja();
      else navigate("/client/dashboard");
      return;
    }
    if (pathname.includes("/historico/") || pathname.includes("/imprimir")) {
      navigate("/client/pedidos/historico");
      return;
    }
    navigate("/client/pedidos");
  }
  return (
      <div className="loja-pedidos">
        <div className="loja-head loja-no-print">
        <div className="loja-top">
          <div className="loja-top-title">
            <button type="button" className="loja-back" onClick={goBack}>
              <ArrowLeft size={15} aria-hidden="true" />
              Voltar
            </button>
            <p className="loja-kicker">Gestão de pedidos</p>
          </div>
          <nav className="loja-nav" aria-label="Pedidos do lojista">
            {NAV.map((item) => {
              const current = item.end ? pathname === item.to : pathname.startsWith(item.to);
              return (
                <Link key={item.to} to={item.to} aria-current={current ? "page" : undefined}>
                  {item.label}
                </Link>
              );
            })}
            {pathname.includes("/imprimir") ? (
              <button type="button" className="loja-print-btn" onClick={() => window.print()}>
                Imprimir
              </button>
            ) : null}
          </nav>
          <div className="loja-top-actions">
            {onSale ? (
              <button type="button" className="loja-cart-top" onClick={cart.open} aria-label="Abrir carrinho">
                <ShoppingCart size={16} strokeWidth={1.9} aria-hidden="true" />
                <span>Carrinho</span>
                {cart.count > 0 ? <b>{cart.count}</b> : null}
              </button>
            ) : null}
          </div>
        </div>
        </div>
        {children}
      </div>
  );
}

function Home() {
  const [lines, setLines] = useState<CartLine[]>([]);
  useEffect(() => {
    loadOpen()
      .then((order) => setLines(order?.lines || []))
      .catch(() => setLines([]));
  }, []);
  return (
    <>
      <header>
        <h1 className="loja-title">Pedidos</h1>
        <p className="loja-lede">
          {lines.length
            ? `${lines.length} ${lines.length === 1 ? "item" : "itens"} no pedido aberto.`
            : "Nenhum pedido aberto. Escolha por onde começar."}
        </p>
      </header>
      <div className="loja-split-home">
        <Link className="loja-order-panel" to="/client/pedidos/venda">
          <img src="/pedidos-novo-claro.jpg" alt="" />
          <span className="loja-order-panel-copy">
            <strong>Novo pedido</strong>
            <span>
              {lines.length
                ? `${lines.length} ${lines.length === 1 ? "item" : "itens"} no pedido aberto.`
                : "Escolha os produtos e a quantidade."}
            </span>
          </span>
        </Link>
        <div className="loja-side-actions">
          <Link className="loja-action" to="/client/pedidos/criar-vendas">
            <span className="loja-action-ico" aria-hidden="true">
              <MousePointerClick size={30} strokeWidth={1.75} />
            </span>
            <strong>Criar vendas</strong>
            <span>Seu pedido com 1 clique.</span>
          </Link>
          <Link className="loja-action" to="/client/pedidos/historico">
            <span className="loja-action-ico" aria-hidden="true">
              <ClipboardList size={30} strokeWidth={1.75} />
            </span>
            <strong>Histórico</strong>
            <span>Pedidos já fechados.</span>
          </Link>
          <Link className="loja-action" to="/client/pedidos/financeiro">
            <span className="loja-action-ico" aria-hidden="true">
              <Wallet size={30} strokeWidth={1.75} />
            </span>
            <strong>Financeiro</strong>
            <span>Conta da loja com o atacado.</span>
          </Link>
        </div>
      </div>
    </>
  );
}

function mapCatalog(list: Record<string, unknown>[]): CatalogProduct[] {
  return list.map((item) => ({
    id: String(item.id),
    name: String(item.lojaName || "").trim() || String(item.name || ""),
    code: String(item.code || ""),
    price: supplierOrderPrice(item as { tableSalePrice?: number | null; salePrice?: number | null }),
    costPrice: Number(item.costPrice || 0),
    category: String(item.category || ""),
    categoryId: String(item.categoryId || ""),
    photoFileId: item.photoFileId ? String(item.photoFileId) : null,
    stockQuantity: Number(item.stockQuantity || 0),
    search: [item.name, item.lojaName, item.code, item.category, item.barcode, item.brand, item.model, item.reference, item.description, item.supplierCode, item.supplierName, item.ncm]
      .filter(Boolean)
      .join(" ")
      .toLowerCase(),
  }));
}

function produtoNaCategoria(product: { categoryId?: string; category?: string }, item: { id: string; name: string; code?: number }) {
  const id = String(product.categoryId || "").trim();
  const name = String(product.category || "").trim().toLowerCase();
  return id === item.id || (item.code ? id === String(item.code) : false) || name === item.name.trim().toLowerCase();
}

function mapStoreCategories(items: Array<{ code?: number; name?: string; payload?: { slug?: string; coverFileId?: string; mostraPedido?: unknown } }>): StoreCategory[] {
  return items
    .map((item) => ({
      id: String(item.payload?.slug || item.name || ""),
      name: String(item.name || ""),
      code: Number(item.code) || 0,
      coverFileId: item.payload?.coverFileId ? String(item.payload.coverFileId) : null,
      mostraPedido: item.payload?.mostraPedido !== false && item.payload?.mostraPedido !== "false",
    }))
    .filter((item) => item.id && item.name);
}

function precoDoPedido(item: { tableSalePrice?: number | null; salePrice?: number | null; lojaSalePrice?: number | null; costPrice?: number | null }) {
  const tabela = supplierOrderPrice(item);
  if (tabela > 0) return tabela;
  return Number(item.lojaSalePrice) || Number(item.salePrice) || Number(item.costPrice) || 0;
}

function CriarVendas() {
  const navigate = useNavigate();
  const { storeId } = usePdvSession();
  const feito = useRef(false);

  useEffect(() => {
    if (!storeId || feito.current) return;
    let cancelado = false;
    (async () => {
      let aviso = "";
      let linhas: CartLine[] = (lerPedidoMemoria()?.lines || []).map((line) => ({ ...line }));
      try {
        const [reposicaoRes, aberto] = await Promise.all([
          api.get("/clients/products/reposicao", { params: { storeId } }),
          loadOpen().catch(() => null),
        ]);
        const faltas = (reposicaoRes.data?.items || []) as Array<Record<string, unknown>>;
        linhas = (aberto?.lines || linhas).map((line) => ({ ...line }));
        let entrou = 0;
        for (const falta of faltas) {
          const fixo = Math.max(0, Math.floor(Number(falta.fixedStock) || 0));
          const aCaminho = Math.max(0, Math.floor(Number(falta.aCaminho) || 0));
          const naLoja = Math.max(0, Math.floor(Number(falta.estoqueLoja ?? falta.lojaStock) || 0));
          const alvo = Math.max(0, fixo - naLoja - (falta.estoqueLoja == null ? 0 : aCaminho));
          const geral = Math.max(0, Math.floor(Number(falta.stockQuantity) || 0));
          if (alvo <= 0 || geral <= 0) continue;
          const produto = mapCatalog([falta])[0];
          const preco = precoDoPedido(falta as { tableSalePrice?: number | null; salePrice?: number | null; lojaSalePrice?: number | null; costPrice?: number | null });
          if (!produto || !(preco > 0)) continue;
          produto.price = preco;
          const querer = Math.min(alvo, geral);
          const atual = linhas.find((line) => line.id === produto.id);
          if (atual) {
            if (atual.qty >= querer) continue;
            atual.qty = querer;
            atual.stockQuantity = geral;
            atual.price = preco;
          } else {
            linhas.push({ ...produto, stockQuantity: geral, qty: querer });
          }
          entrou += 1;
        }
        if (entrou) {
          gravarPedidoMemoria({
            id: aberto?.id || "",
            lines: linhas,
            address: aberto?.address || EMPTY_ADDRESS,
            observacao: aberto?.observacao,
            total: cartTotal(linhas),
            createdAt: aberto?.createdAt || new Date().toISOString(),
            closedAt: null,
          });
          void saveOpen(linhas, aberto?.address || EMPTY_ADDRESS, aberto?.observacao, storeId);
        } else {
          aviso = faltas.length
            ? "Nenhum produto abaixo do estoque fixo está disponível no estoque geral."
            : "Nenhum produto está abaixo do estoque fixo.";
        }
      } catch (err) {
        const parsed = parseError(err);
        aviso = parsed.friend || parsed.message || "Não foi possível montar o pedido.";
      }
      if (cancelado) return;
      feito.current = true;
      navigate("/client/pedidos/venda", { replace: true, state: { abrirCarrinho: true, aviso, linhas } });
    })();
    return () => {
      cancelado = true;
    };
  }, [navigate, storeId]);

  return (
    <section className="loja-panel">
      <h1 className="loja-title">Criar vendas</h1>
      <p className="loja-lede">Montando o pedido e abrindo o carrinho…</p>
    </section>
  );
}

function Venda() {
  const navigate = useNavigate();
  const location = useLocation();
  const { storeId } = usePdvSession();
  const [products, setProducts] = useState<CatalogProduct[]>(() => mapCatalog(lerProdutosPedido() || []));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Todas");
  const [onlyInStock, setOnlyInStock] = useState(true);
  const [listView, setListView] = useState(false);
  const [storeCategories, setStoreCategories] = useState<StoreCategory[]>(() => mapStoreCategories((lerCategoriasPedido() || []) as Array<{ code?: number; name?: string; payload?: { slug?: string; coverFileId?: string; mostraPedido?: unknown } }>));
  const pedidoInicial = (() => {
    const estado = location.state as { linhas?: CartLine[] } | null;
    if (estado?.linhas?.length) return { lines: estado.linhas, address: lerPedidoMemoria()?.address || EMPTY_ADDRESS, observacao: lerPedidoMemoria()?.observacao || "" };
    const salvo = lerPedidoMemoria();
    return { lines: salvo?.lines || [], address: salvo?.address || EMPTY_ADDRESS, observacao: salvo?.observacao || "" };
  })();
  const [lines, setLines] = useState<CartLine[]>(pedidoInicial.lines);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(() => Boolean((location.state as { abrirCarrinho?: boolean } | null)?.abrirCarrinho));
  const [addedPopup, setAddedPopup] = useState<{ product: CatalogProduct; qty: number } | null>(null);
  const [address, setAddress] = useState<Address>(pedidoInicial.address);
  const [observacao, setObservacao] = useState(pedidoInicial.observacao);
  const [ready, setReady] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closeStep, setCloseStep] = useState<"ask" | "sending" | "done">("ask");
  const [closedFlash, setClosedFlash] = useState<{ id: string; total: number; qty: number } | null>(null);
  const [error, setError] = useState("");
  const [closeError, setCloseError] = useState("");
  const [blockedNotice, setBlockedNotice] = useState<CatalogProduct[]>([]);
  const hadOpen = useRef(false);
  const closing = useRef(false);

  useEffect(() => {
    if (pedidoInicial.lines.length) {
      hadOpen.current = true;
      setReady(true);
    }
    loadOpen()
      .then((order) => {
        if (pedidoInicial.lines.length) return;
        if (order) {
          hadOpen.current = true;
          setLines(order.lines || []);
          setAddress(order.address || EMPTY_ADDRESS);
          setObservacao(order.observacao || "");
        }
      })
      .catch(() => {
        if (!pedidoInicial.lines.length) setError("Não foi possível abrir o pedido gravado.");
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready || closing.current) return;
    if (!lines.length && !hadOpen.current) return;
    const timer = window.setTimeout(() => {
      hadOpen.current = true;
      saveOpen(lines, address, observacao, storeId).catch(() => setError("Não foi possível gravar o pedido."));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [lines, address, observacao, ready, storeId]);

  useEffect(() => {
    let ativo = true;
    function aplicarCategorias() {
      if (!ativo) return;
      setStoreCategories(
        mapStoreCategories(
          (lerCategoriasPedido() || []) as Array<{ code?: number; name?: string; payload?: { slug?: string; coverFileId?: string; mostraPedido?: unknown } }>,
        ),
      );
    }
    function atualizar() {
      if (document.visibilityState === "hidden") return;
      aplicarCategorias();
      void carregarCategoriasPedido().then(aplicarCategorias).catch(() => undefined);
    }
    const timer = window.setTimeout(() => {
      carregarCatalogoPedido()
        .then(() => {
          if (!ativo) return;
          setProducts(mapCatalog(lerProdutosPedido() || []));
          aplicarCategorias();
        })
        .catch(() => {
          if (ativo && !(lerProdutosPedido() || []).length) setError("Não foi possível carregar o catálogo da central.");
        });
    }, cartOpen ? 700 : 0);
    window.addEventListener("gv-categorias-pedido", aplicarCategorias);
    window.addEventListener("focus", atualizar);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      ativo = false;
      window.clearTimeout(timer);
      window.removeEventListener("gv-categorias-pedido", aplicarCategorias);
      window.removeEventListener("focus", atualizar);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, []);

  useEffect(() => {
    if (!products.length) return;
    setLines((current) => {
      let changed = false;
      const next = current.map((line) => {
        const product = products.find((item) => item.id === line.id);
        if (!product) return line;
        if (
          line.photoFileId === product.photoFileId &&
          line.stockQuantity === product.stockQuantity &&
          line.price === product.price &&
          line.costPrice === product.costPrice
        ) {
          return line;
        }
        changed = true;
        return {
          ...line,
          photoFileId: product.photoFileId,
          stockQuantity: product.stockQuantity || line.stockQuantity,
          price: product.price,
          costPrice: product.costPrice,
        };
      });
      return changed ? next : current;
    });
  }, [products]);

  const categories = useMemo(() => {
    const ordered = storeCategories
      .filter((item) => item.mostraPedido !== false)
      .sort((a, b) => {
        const rankA = openCategoryRank(a.id, a.name);
        const rankB = openCategoryRank(b.id, b.name);
        if (rankA !== -1 || rankB !== -1) {
          if (rankA === -1) return 1;
          if (rankB === -1) return -1;
          return rankA - rankB;
        }
        return a.code - b.code || a.name.localeCompare(b.name, "pt-BR");
      });
    return [{ id: "Todas", name: "Todas", code: 0, coverFileId: null, mostraPedido: true }, ...ordered];
  }, [storeCategories]);

  const categoryCards = useMemo(() => {
    return categories
      .filter((item) => item.id !== "Todas" && item.id !== "papelaria" && item.name.toLowerCase() !== "papelaria")
      .map((item) => {
        const inCategory = products.filter((product) => produtoNaCategoria(product, item));
        const comEstoque = inCategory.filter((product) => product.stockQuantity > 0);
        const sample = comEstoque.find((product) => product.photoFileId) || inCategory.find((product) => product.photoFileId) || comEstoque[0] || inCategory[0];
        return {
          ...item,
          productId: sample?.id || "",
          photoFileId: sample?.photoFileId || null,
          inStock: comEstoque.length,
        };
      });
  }, [categories, products]);

  const showCategories = category === "Todas" && !query.trim();

  const visible = products
    .filter((item) => {
      if (!item) return false;
      const text = String(item.search || `${item.name || ""} ${item.code || ""} ${item.category || ""}`).toLowerCase();
      const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matchesQuery = !terms.length || terms.every((term) => text.includes(term));
      const visivelNoPedido = categoriaMostraNoPedido(item.categoryId, item.category, storeCategories);
      const matchesCategory =
        category === "Todas"
          ? visivelNoPedido
          : visivelNoPedido && storeCategories.some((row) => (row.id === category || row.name === category) && produtoNaCategoria(item, row));
      const hasBackofficeStock = item.stockQuantity > 0;
      const matchesStock = !onlyInStock || hasBackofficeStock;
      return matchesQuery && matchesCategory && matchesStock;
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base", numeric: true }));

  function add(product: CatalogProduct, amount = 1) {
    if (!(Number(product.price) > 0)) return false;
    if (saleBelowCost(product.price, product.costPrice)) {
      setBlockedNotice([product]);
      return false;
    }
    const stock = Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
    const want = Math.max(1, Math.round(Number(amount) || 1));
    const found = lines.find((line) => line.id === product.id);
    if (stock <= 0 || stock - (found?.qty || 0) <= 0) return false;
    setLines((current) => {
      const line = current.find((item) => item.id === product.id);
      const room = stock - (line?.qty || 0);
      if (room <= 0) return current;
      const extra = Math.min(room, want);
      if (line) {
        return current.map((item) =>
          item.id === product.id ? { ...item, qty: item.qty + extra, stockQuantity: stock } : item,
        );
      }
      return [...current, { ...product, stockQuantity: stock, qty: extra }];
    });
    return true;
  }

  async function finish() {
    // Confirmar nunca pode ficar mudo: qualquer caminho mostra enviando,
    // sucesso ou o motivo do erro dentro do modal.
    if (!lines.length) {
      setCloseStep("ask");
      setCloseError("O pedido está vazio. Volte e escolha os produtos de novo.");
      return;
    }
    if (closing.current) {
      setCloseStep("sending");
      return;
    }
    closing.current = true;
    setCloseError("");
    setCloseStep("sending");
    try {
      const blocked = lines.filter((line) => saleBelowCost(line.price, line.costPrice));
      if (blocked.length) {
        setCloseStep("ask");
        setCloseError(`Compra bloqueada: ${blocked.map((line) => line.name).join(", ")}. Produto abaixo do preço de custo. Entre em contato com o suporte.`);
        return;
      }
      const texto = (valor: unknown) => (valor == null ? undefined : String(valor));
      const payload = {
        lines: lines.map((line) => ({
          id: String(line.id || ""),
          name: String(line.name || ""),
          code: String(line.code || ""),
          price: Number(line.price) || 0,
          qty: Math.max(1, Math.round(Number(line.qty) || 0)),
          category: texto(line.category),
        })),
        address: {
          titulo: texto(address?.titulo),
          nome: texto(address?.nome),
          cep: texto(address?.cep),
          rua: texto(address?.rua),
          numero: texto(address?.numero),
          bairro: texto(address?.bairro),
          cidade: texto(address?.cidade),
          obs: texto(address?.obs),
        },
        observacao: texto(observacao),
        storeId: storeId || undefined,
      };
      const qty = payload.lines.reduce((sum, line) => sum + line.qty, 0);
      const total = payload.lines.reduce((sum, line) => sum + line.price * line.qty, 0);
      let data: any;
      try {
        ({ data } = await api.post("/clients/pre-vendas/fechar", payload, { timeout: 20000 }));
      } catch (err) {
        // Loja guardada na aba pode ser de outra conta que usou o aparelho:
        // nesse caso tenta uma vez sem loja e o servidor usa a loja da conta.
        const parsed = parseError(err);
        const lojaVelha =
          parsed.code === "STORE_FORBIDDEN" ||
          parsed.code === "STORE_REQUIRED" ||
          /loja não está no seu acesso|escolha a loja/i.test(parsed.message || parsed.friend || "");
        if (!lojaVelha || !payload.storeId) throw err;
        ({ data } = await api.post(
          "/clients/pre-vendas/fechar",
          { ...payload, storeId: undefined },
          { timeout: 20000 },
        ));
      }
      const order = (data?.order || {}) as { id?: string; total?: number };
      setLines([]);
      setClosedFlash({
        id: String(order.id || ""),
        total: Number(order.total) || total,
        qty,
      });
      setCloseStep("done");
    } catch (err) {
      setCloseStep("ask");
      if ((err as { code?: string })?.code === "ECONNABORTED") {
        setCloseError("A confirmação demorou demais. Olha o histórico antes de tentar de novo.");
        return;
      }
      const parsed = parseError(err);
      setCloseError(parsed.friend || parsed.message || "Não foi possível gravar o pedido fechado. Tente de novo.");
    } finally {
      closing.current = false;
    }
  }

  function openClosedHistory() {
    navigate("/client/pedidos/historico", { state: { justClosed: closedFlash } });
  }

  function sairDoParabens() {
    setConfirmClose(false);
    setCloseStep("ask");
  }

  useEffect(() => {
    if (!confirmClose || closeStep === "sending") return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (closeStep === "done") sairDoParabens();
      else setConfirmClose(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmClose, closeStep]);

  function setQty(id: string, qty: number) {
    setLines((current) => {
      const line = current.find((item) => item.id === id);
      if (!line) return current;
      if (qty < 1) return current.filter((item) => item.id !== id);
      const stock = Math.max(0, Math.floor(Number(line.stockQuantity) || 0));
      const next = Math.min(qty, stock || qty);
      if (stock > 0 && qty > stock) return current.map((item) => (item.id === id ? { ...item, qty: stock } : item));
      return current.map((item) => (item.id === id ? { ...item, qty: next } : item));
    });
  }

  const splitRef = useRef<HTMLDivElement>(null);
  const categoryRef = useRef(category);
  const queryRef = useRef(query);
  const cartOpenRef = useRef(cartOpen);
  categoryRef.current = category;
  queryRef.current = query;
  cartOpenRef.current = cartOpen;
  useEffect(() => {
    publishCartBadge({
      count: lines.reduce((sum, line) => sum + line.qty, 0),
      open: () => setCartOpen(true),
    });
    return () => publishCartBadge({ count: 0, open: () => {} });
  }, [lines]);
  useEffect(() => {
    function onBack(event: Event) {
      if (cartOpenRef.current) {
        event.preventDefault();
        setCartOpen(false);
        return;
      }
      if (categoryRef.current === "Todas" && !queryRef.current.trim()) return;
      event.preventDefault();
      setCategory("Todas");
      setQuery("");
    }
    window.addEventListener("loja-voltar", onBack);
    return () => window.removeEventListener("loja-voltar", onBack);
  }, []);
  useEffect(() => {
    const root = splitRef.current?.closest(".loja-pedidos");
    if (!root) return;
    root.toggleAttribute("data-categorias", showCategories && !cartOpen);
    return () => root.removeAttribute("data-categorias");
  }, [showCategories, cartOpen]);

  const cartUnits = lines.reduce((sum, line) => sum + line.qty, 0);

  return (
    <div className={showCategories && !cartOpen ? "loja-split loja-split-cats" : "loja-split loja-split-full"} ref={splitRef}>
      <section className={cartOpen ? "loja-cart-section" : undefined}>
        <h1 className="loja-title">{cartOpen ? "Carrinho" : showCategories ? "Categoria" : "Pedido"}</h1>
        {showCategories && !cartOpen ? null : (
        <p className="loja-lede">
          {cartOpen
            ? cartUnits
              ? `${cartUnits} ${cartUnits === 1 ? "unidade" : "unidades"} no carrinho.`
              : "O carrinho está vazio."
            : "Escolha o produto e a quantidade."}
        </p>
        )}
        {error ? <p className="loja-note">{error}</p> : null}
        {cartOpen && (location.state as { aviso?: string } | null)?.aviso ? (
          <p className="loja-note" role="status">{(location.state as { aviso?: string }).aviso}</p>
        ) : null}
        {cartOpen ? null : (
        <div className="loja-tools loja-search-line">
          <label className="loja-search">
            <Search size={16} strokeWidth={2.4} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={category === "Todas" ? "Buscar em todas as categorias" : "Buscar nesta categoria"}
              aria-label={category === "Todas" ? "Buscar em todas as categorias" : "Buscar nesta categoria"}
            />
          </label>
          {showCategories ? null : (
            <>
              <button
                type="button"
                className="loja-stock-switch"
                aria-pressed={onlyInStock}
                onClick={() => setOnlyInStock((current) => !current)}
              >
                {onlyInStock ? <Boxes size={16} aria-hidden="true" /> : <PackageX size={16} aria-hidden="true" />}
                <span>EXIBIR DISPONÍVEIS</span>
                <span className="loja-switch" aria-hidden="true">
                  <span className="loja-switch-knob" />
                </span>
              </button>
              <button
                type="button"
                className="loja-stock-switch"
                aria-pressed={listView}
                onClick={() => setListView((current) => !current)}
              >
                <List size={16} aria-hidden="true" />
                <span>EXIBIR EM LISTA</span>
                <span className="loja-switch" aria-hidden="true">
                  <span className="loja-switch-knob" />
                </span>
              </button>
            </>
          )}
        </div>
        )}
        {cartOpen ? (
          <div className="loja-cart-page">
            <div className="loja-cart-list">
              {lines.length === 0 ? <p className="loja-lede">Nenhum item no carrinho.</p> : null}
              {lines.map((line) => {
                const stock = Math.max(0, Math.floor(Number(line.stockQuantity) || line.qty));
                return (
                  <article key={line.id} className="loja-cart-row">
                    <ProductPhoto productId={line.id} photoFileId={line.photoFileId} name={line.name} />
                    <div className="loja-cart-row-body">
                      <strong>{line.name}</strong>
                      {line.code ? <small>Cód. {line.code}</small> : null}
                      <div className="loja-step">
                        <button type="button" aria-label={`Diminuir ${line.name}`} onClick={() => setQty(line.id, line.qty - 1)}>
                          −
                        </button>
                        <span>{line.qty}</span>
                        <button
                          type="button"
                          aria-label={`Aumentar ${line.name}`}
                          disabled={line.qty >= stock}
                          onClick={() => setQty(line.id, line.qty + 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    {line.price > 0 ? (
                      <div className="loja-cart-price">
                        <span className="loja-money">{money(line.price * line.qty)}</span>
                        {line.qty > 1 ? <small>{money(line.price)} un.</small> : null}
                      </div>
                    ) : (
                      <span />
                    )}
                    <button type="button" className="loja-cart-remove" aria-label={`Remover ${line.name}`} onClick={() => setQty(line.id, 0)}>
                      <Trash2 size={18} strokeWidth={1.7} />
                    </button>
                  </article>
                );
              })}
            </div>
            <aside className="loja-cart-summary">
              <h2>Resumo da compra</h2>
              <p>
                <span>Produtos ({lines.length})</span>
                <b>{money(cartTotal(lines))}</b>
              </p>
              <p className="loja-cart-total">
                <span>Total</span>
                <b>{money(cartTotal(lines))}</b>
              </p>
              <button
                type="button"
                className="loja-btn primary loja-buy-now"
                disabled={!lines.length}
                onClick={() => {
                  const blocked = lines.filter((line) => saleBelowCost(line.price, line.costPrice));
                  if (blocked.length) {
                    setBlockedNotice(blocked);
                    return;
                  }
                  setCloseError("");
                  setCloseStep("ask");
                  setConfirmClose(true);
                }}
              >
                Finalizar pedido{cartUnits ? ` (${cartUnits})` : ""}
              </button>
              <button
                type="button"
                className="loja-cart-keep"
                onClick={() => {
                  setCartOpen(false);
                  setCategory("Todas");
                  setQuery("");
                }}
              >
                Continuar comprando
              </button>
            </aside>
          </div>
        ) : showCategories ? (
          <div
            className="loja-cat-cards"
            aria-label="Categorias"
            style={
              {
                "--cat-cols": String(categoryCards.length > 4 ? 4 : Math.max(categoryCards.length, 1)),
                "--cat-rows": String(Math.ceil(categoryCards.length / (categoryCards.length > 4 ? 4 : Math.max(categoryCards.length, 1)))),
              } as CSSProperties
            }
          >
            {categoryCards.map((item) => {
              const capa = capaDaCategoria(item.id, item.name);
              const hasCover = Boolean(capa || item.photoFileId || item.coverFileId);
              return (
              <button
                key={item.id}
                type="button"
                className={hasCover ? "loja-cat-card has-cover" : "loja-cat-card"}
                onClick={() => setCategory(item.id)}
              >
                {item.coverFileId && item.code ? (
                  <span className="loja-photo">
                    <CategoryCoverImage code={item.code} coverFileId={item.coverFileId} name={item.name} fallback={capa} />
                  </span>
                ) : capa ? (
                  <span className="loja-photo">
                    <img src={capa} alt="" />
                  </span>
                ) : item.photoFileId ? (
                  <ProductPhoto productId={item.productId} photoFileId={item.photoFileId} name={item.name} />
                ) : null}
                <strong>{item.name}</strong>
              </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className={listView ? "loja-products loja-products-list" : "loja-products"}>
          {visible.map((product) => {
            const nome = String(product.name || "");
            const inCart = (Array.isArray(lines) ? lines : []).find((item) => item.id === product.id)?.qty ?? 0;
            const stock = Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
            const semPreco = !(Number(product.price) > 0);
            const pick = Math.min(Math.max(1, picks[product.id] || 1), Math.max(stock, 1));
            const nivel = product.stockQuantity <= 0 ? "indisponivel" : stockLevel(product.stockQuantity);
            const nivelTexto = product.stockQuantity <= 0 ? "Indisponível" : stockLabel(product.stockQuantity);
            return (
              <article key={product.id || nome} className="loja-product">
                {listView ? <span className="loja-list-code">Cód. {product.code}</span> : null}
                <ProductPhoto productId={product.id} photoFileId={product.photoFileId} name={nome} />
                <div className="loja-product-body">
                  <div className="loja-product-title">
                    <strong title={nome}>
                      {nome}
                    </strong>
                  </div>
                  {listView ? (
                    <b className={`loja-stock loja-list-level loja-stock-${nivel}`}>{nivelTexto}</b>
                  ) : (
                  <p className="loja-meta">
                    <span className="loja-stock">
                      Estoque:{" "}
                      {product.stockQuantity <= 0 ? (
                        <b className="loja-stock-indisponivel">Indisponível</b>
                      ) : (
                        <b className={`loja-stock-${stockLevel(product.stockQuantity)}`}>{stockLabel(product.stockQuantity)}</b>
                      )}
                    </span>
                    <small>Cód. {product.code}</small>
                  </p>
                  )}
                  <div className="loja-buy loja-buy-actions">
                    <span className="loja-money">{money(product.price)}</span>
                    <QtyField
                      stock={stock}
                      value={pick}
                      disabled={semPreco}
                      onChange={(qty) => setPicks((current) => ({ ...current, [product.id]: qty }))}
                    />
                    <button
                      type="button"
                      className="loja-btn primary loja-buy-now"
                      disabled={semPreco || stock <= 0 || inCart >= stock}
                      onClick={() => {
                        if (!add(product, pick)) return;
                        setCartOpen(true);
                      }}
                    >
                      Comprar agora
                    </button>
                    <button
                      type="button"
                      className="loja-btn loja-add-cart"
                      disabled={semPreco || stock <= 0 || inCart >= stock}
                      onClick={() => {
                        if (!add(product, pick)) return;
                        setAddedPopup({ product, qty: pick });
                      }}
                    >
                      <ShoppingCart size={16} strokeWidth={2} aria-hidden="true" />
                      Adicionar ao carrinho
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
          </>
        )}
      </section>
      {blockedNotice.length ? (
        <LojaScrim onClick={() => setBlockedNotice([])}>
          <div
            className="loja-confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="loja-blocked-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="loja-confirm-status">
              <span className="loja-confirm-icon loja-confirm-block" aria-hidden="true">
                <Ban size={28} strokeWidth={1.8} />
              </span>
              <h2 id="loja-blocked-title">Compra bloqueada</h2>
              <p>Produto abaixo do preço de custo. Entre em contato com o suporte.</p>
              <ul>
                {blockedNotice.map((item) => (
                  <li key={item.id}>
                    <span>{item.name}</span>
                    {item.code ? <b>Cód. {item.code}</b> : null}
                  </li>
                ))}
              </ul>
              <div className="loja-confirm-actions loja-blocked-actions">
                <button type="button" className="loja-btn primary" onClick={() => setBlockedNotice([])}>
                  Entendi
                </button>
              </div>
            </div>
          </div>
        </LojaScrim>
      ) : null}
      {addedPopup ? (
        <LojaScrim onClick={() => setAddedPopup(null)}>
          <div
            className="loja-confirm-card loja-added-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="loja-added-title"
            onClick={(event) => event.stopPropagation()}
          >
            <ProductPhoto productId={addedPopup.product.id} photoFileId={addedPopup.product.photoFileId} name={addedPopup.product.name} />
            <h2 id="loja-added-title">Adicionado ao carrinho</h2>
            <p>{addedPopup.product.name}</p>
            <strong>
              {addedPopup.qty} {addedPopup.qty === 1 ? "unidade" : "unidades"}
              {addedPopup.product.price > 0 ? ` · ${money(addedPopup.product.price * addedPopup.qty)}` : ""}
            </strong>
            <div className="loja-confirm-actions">
              <button
                type="button"
                className="loja-btn primary loja-buy-now"
                onClick={() => {
                  setAddedPopup(null);
                  setCartOpen(true);
                }}
              >
                Ir ao carrinho
              </button>
              <button type="button" className="loja-btn loja-go-cart" onClick={() => setAddedPopup(null)}>
                Continuar comprando
              </button>
            </div>
          </div>
        </LojaScrim>
      ) : null}
      {confirmClose ? (
        <LojaScrim>
          <div
            className="loja-confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="loja-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            {closeStep === "sending" ? (
              <div className="loja-confirm-status">
                <span className="loja-confirm-icon loja-confirm-spin" aria-hidden="true">
                  <LoaderCircle size={28} strokeWidth={1.8} />
                </span>
                <h2 id="loja-confirm-title">Estamos confirmando seu pedido</h2>
                <p>Só um instante.</p>
              </div>
            ) : null}
            {closeStep === "done" ? (
              <div className="loja-confirm-status">
                <button className="loja-order-close" type="button" aria-label="Fechar" onClick={sairDoParabens}>
                  <X size={18} />
                </button>
                <span className="loja-confirm-icon loja-confirm-ok" aria-hidden="true">
                  <PartyPopper size={28} strokeWidth={1.8} />
                </span>
                <h2 id="loja-confirm-title">Parabéns!</h2>
                <p>Seu pedido foi confirmado com sucesso.</p>
                <div className="loja-confirm-sum">
                  <span>{closedFlash?.id ? `Pedido ${closedFlash.id.slice(0, 8).toUpperCase()}` : "Pedido fechado"}</span>
                  {closedFlash && closedFlash.total > 0 ? <strong>{money(closedFlash.total)}</strong> : null}
                </div>
                <div className="loja-confirm-actions">
                  <button type="button" className="loja-btn primary" onClick={openClosedHistory}>
                    <CircleCheck size={16} strokeWidth={2} aria-hidden="true" />
                    Ver no histórico
                  </button>
                </div>
              </div>
            ) : null}
            {closeStep === "ask" ? (
              <>
                <button className="loja-order-close" type="button" aria-label="Fechar" onClick={() => setConfirmClose(false)}>
                  <X size={18} />
                </button>
                <div className="loja-confirm-head">
                  <span className="loja-confirm-icon" aria-hidden="true">
                    <ShoppingBag size={22} strokeWidth={1.8} />
                  </span>
                  <div>
                    <h2 id="loja-confirm-title">Fechar pedido?</h2>
                    <p>Confira os itens antes de enviar.</p>
                  </div>
                </div>
                <div className="loja-confirm-sum">
                  <span>
                    {lines.reduce((sum, line) => sum + line.qty, 0)}{" "}
                    {lines.reduce((sum, line) => sum + line.qty, 0) === 1 ? "item" : "itens"}
                  </span>
                  {cartTotal(lines) > 0 ? <strong>{money(cartTotal(lines))}</strong> : null}
                </div>
                <ul>
                  {lines.map((line) => (
                    <li key={line.id}>
                      <span className="loja-confirm-item">
                        <ProductPhoto productId={line.id} photoFileId={line.photoFileId} name={line.name} />
                        {line.name}
                      </span>
                      <b>{line.qty}</b>
                    </li>
                  ))}
                </ul>
                {closeError ? <p className="loja-confirm-error" role="alert">{closeError}</p> : null}
                <div className="loja-confirm-actions loja-confirm-actions-center">
                  <button type="button" className="loja-btn primary" onClick={finish}>
                    <CircleCheck size={16} strokeWidth={2} aria-hidden="true" />
                    {closeError ? "Tentar de novo" : "Confirmar"}
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </LojaScrim>
      ) : null}
    </div>
  );
}

function shown(value?: string | null) {
  const text = (value || "").trim();
  return text || "—";
}

function when(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function ledgerDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sem data";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function ledgerIso(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addressLine(address: Address) {
  const street = [address.rua, address.numero, address.bairro].filter(Boolean).join(", ");
  const city = [address.cidade, address.cep].filter(Boolean).join(" · ");
  return [street, city].filter(Boolean).join(" — ") || "—";
}

function Historico() {
  const navigate = useNavigate();
  const location = useLocation();
  const { client } = useClientAuth();
  const { storeId } = usePdvSession();
  const semLoja = clienteSoCompras(client);
  const loja = semLoja ? "" : (storeId || lojaDaSessao());
  const justClosed = (location.state as { justClosed?: { id: string; total: number; qty: number } } | null)?.justClosed || null;
  const [orders, setOrders] = useState<SavedOrder[]>(() => (lerHistoricoPedido(loja) || []) as SavedOrder[]);
  const [faixa, setFaixa] = useState<"separacao" | "concluidas" | "estornadas">(() => faixaDoHistorico((lerHistoricoPedido(loja) || []) as SavedOrder[]));
  const faixaEscolhida = useRef(false);
  useEffect(() => {
    if (!semLoja && !loja) {
      setOrders([]);
      return;
    }
    let ativo = true;
    setOrders((lerHistoricoPedido(loja) || []) as SavedOrder[]);
    carregarHistoricoPedido(loja, Boolean(justClosed))
      .then((lista) => {
        if (!ativo) return;
        const pedidos = lista as SavedOrder[];
        setOrders(pedidos);
        if (!faixaEscolhida.current) setFaixa(faixaDoHistorico(pedidos));
      })
      .catch(() => {
        if (ativo && !(lerHistoricoPedido(loja) || []).length) setOrders([]);
      });
    return () => {
      ativo = false;
    };
  }, [justClosed, loja, semLoja]);
  const grupos = useMemo(() => ({
    separacao: orders.filter((order) => !order.estornada && !orderDone(order.dispatchStatus)),
    concluidas: orders.filter((order) => !order.estornada && orderDone(order.dispatchStatus)),
    estornadas: orders.filter((order) => order.estornada),
  }), [orders]);
  const visiveis = grupos[faixa];
  const cards = [
    ["separacao", "Em separação", grupos.separacao.length, "hist-card-separacao"],
    ["concluidas", "Concluídas", grupos.concluidas.length, "hist-card-concluidas"],
    ["estornadas", "Estornadas", grupos.estornadas.length, "hist-card-estornadas"],
  ] as const;
  return (
    <section className="loja-panel">
      {justClosed ? (
        <div className="loja-success">
          <span className="loja-confirm-icon loja-confirm-ok" aria-hidden="true">
            <PartyPopper size={22} strokeWidth={1.8} />
          </span>
          <div>
            <h2>Parabéns! Pedido confirmado com sucesso.</h2>
            <p>
              {justClosed.id ? `Pedido ${justClosed.id.slice(0, 8).toUpperCase()}` : "Seu pedido"}
              {justClosed.qty ? ` · ${justClosed.qty} ${justClosed.qty === 1 ? "item" : "itens"}` : ""}
              {justClosed.total > 0 ? ` · ${money(justClosed.total)}` : ""}
              {" "}já está na lista.
            </p>
          </div>
        </div>
      ) : null}
      <h1 className="loja-title">Histórico de pedido</h1>
      <div className="hist-cards">
        {cards.map(([id, label, total, tone]) => (
          <button
            key={id}
            type="button"
            className={`hist-card ${tone}${faixa === id ? " is-on" : ""}`}
            onClick={() => {
              faixaEscolhida.current = true;
              setFaixa(id);
            }}
          >
            <span>{label}</span>
            <strong>{total}</strong>
          </button>
        ))}
      </div>
      <table className="loja-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Feito em</th>
            <th>Estornado em</th>
            <th>Valor</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {visiveis.map((order) => (
            <tr
              key={order.id}
              className="loja-row-link"
              onClick={() => navigate(`/client/pedidos/historico/${order.id}`)}
            >
              <td>{order.id.slice(0, 8)}</td>
              <td>{when(order.closedAt || order.createdAt)}</td>
              <td>{order.estornada ? when(order.estornadaAt) : ""}</td>
              <td className="loja-money">{money(order.total)}</td>
              <td><StatusLabel value={order.dispatchStatus} estornada={order.estornada} /></td>
              <td>
                <Link to={`/client/pedidos/imprimir/${order.id}`} onClick={(event) => event.stopPropagation()}>
                  Imprimir
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function TrocaImeiPedido({
  orderId,
  productId,
  value,
  storeId,
  onTrocou,
}: {
  orderId: string;
  productId: string;
  value: string;
  storeId: string;
  onTrocou: (imeisPorCodigo: Map<string, string[]>) => void;
}) {
  const [lista, setLista] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!productId) return;
    let vivo = true;
    api.get(`/clients/products/${productId}/imeis`).then(({ data }) => {
      if (!vivo) return;
      const imeis = ((data?.imeis || []) as string[]).map((item) => String(item || "").trim()).filter((item) => item.length >= 8);
      setLista(imeis);
    }).catch(() => {
      if (vivo) setLista([]);
    });
    return () => { vivo = false; };
  }, [productId]);
  const atual = value.trim();
  const opcoes = [...new Set([atual, ...lista].filter((item) => item.length >= 8))];
  return (
    <li>
      <select
        value={atual}
        aria-label="Trocar IMEI"
        onChange={(event) => {
          const novo = event.target.value.trim();
          if (!novo || novo === atual) return;
          setErro("");
          void api.put(`/clients/transferencias/${orderId}/imei`, { antigo: atual, novo, storeId }).then(({ data }) => {
            const lines = (data?.order?.lines || []) as Array<{ code?: string; imeis?: string[] }>;
            const mapa = new Map<string, string[]>();
            for (const line of lines) mapa.set(String(line.code || ""), line.imeis || []);
            onTrocou(mapa);
          }).catch((err) => {
            setErro(parseError(err).friend || parseError(err).message || "Não foi possível trocar o IMEI.");
          });
        }}
      >
        {opcoes.map((imei) => <option key={imei} value={imei}>{imei}</option>)}
      </select>
      {erro ? <span>{erro}</span> : null}
    </li>
  );
}

function PedidoDetalhe() {
  const { pathname } = useLocation();
  const { client } = useClientAuth();
  const { storeId } = usePdvSession();
  const orderId = pathname.split("/historico/")[1]?.split("/")[0] || "";
  const [order, setOrder] = useState<SavedOrder | null>(null);
  const [missing, setMissing] = useState(false);
  const [openLines, setOpenLines] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!orderId || !storeId) {
      setMissing(true);
      return;
    }
    api
      .get("/clients/pre-vendas/fechadas", { params: { storeId } })
      .then(({ data }) => {
        const found = ((data?.orders || []) as SavedOrder[]).find((item) => item.id === orderId) || null;
        setOrder(found);
        setMissing(!found);
      })
      .catch(() => setMissing(true));
  }, [orderId, storeId]);

  if (missing) {
    return (
      <section className="loja-panel">
        <h1 className="loja-title">Pedido</h1>
        <p className="loja-lede">Esse pedido não está no histórico desta loja.</p>
        <Link className="loja-btn" to="/client/pedidos/historico">
          Voltar ao histórico
        </Link>
      </section>
    );
  }

  if (!order) return <p className="loja-lede">Carregando pedido…</p>;

  const lines = order.lines || [];
  const gross = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const total = order.total || gross;
  const qty = lines.reduce((sum, line) => sum + line.qty, 0);
  const code = order.id.slice(0, 8).toUpperCase();

  return (
    <section className="loja-panel loja-detail">
      <div className="loja-detail-head">
        <div>
          <p className="loja-kicker">Pedido</p>
          <h1 className="loja-title">Pedido nº {code}</h1>
        </div>
        <div className="loja-detail-actions">
          <Link className="loja-btn" to="/client/pedidos/historico">
            Voltar
          </Link>
          <Link className="loja-btn primary" to={`/client/pedidos/imprimir/${order.id}`}>
            Imprimir
          </Link>
        </div>
      </div>
      <p className="loja-detail-meta">
        Abertura: {when(order.createdAt)}
        <span>Fechamento: {when(order.closedAt)}</span>
      </p>

      <div className="loja-detail-sheet">
        <p>Nome: {shown(order.address?.nome || client?.name)}</p>
        <p>CPF/CNPJ: {shown(client?.document)}</p>
        <p>E-mail: {shown(client?.email)}</p>
        <p>Endereço: {addressLine(order.address || {})}</p>
      </div>

      <table className="loja-table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Produto</th>
            <th>Valor unit.</th>
            <th>Qtd</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const imeis = line.imeis || [];
            const open = !!openLines[line.id];
            return (
              <tr key={line.id}>
                <td>{shown(line.code)}</td>
                <td>
                  <div className="loja-prod">
                    {imeis.length ? (
                      <button
                        type="button"
                        className="loja-plus"
                        aria-expanded={open}
                        aria-label={open ? "Fechar IMEIs" : "Abrir IMEIs"}
                        onClick={() => setOpenLines((current) => ({ ...current, [line.id]: !current[line.id] }))}
                      >
                        {open ? "–" : "+"}
                      </button>
                    ) : null}
                    <span>{line.name}</span>
                  </div>
                  {open && imeis.length ? (
                    <ul className="loja-imeis">
                      {imeis.map((serial) => (
                        <TrocaImeiPedido
                          key={serial}
                          orderId={order.id}
                          productId={line.id}
                          value={serial}
                          storeId={storeId}
                          onTrocou={(mapa) => setOrder((current) => current ? {
                            ...current,
                            lines: current.lines.map((item) => ({
                              ...item,
                              imeis: mapa.get(item.code) || item.imeis,
                            })),
                          } : current)}
                        />
                      ))}
                    </ul>
                  ) : null}
                </td>
                <td>{money(line.price)}</td>
                <td>{line.qty}</td>
                <td className="loja-money">{money(line.price * line.qty)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="loja-totals">
        <p><span>Total sem desconto</span><strong>{money(gross)}</strong></p>
        <p><span>Total descontos</span><strong>{money(0)}</strong></p>
        <p><span>Total frete</span><strong>{money(0)}</strong></p>
        <p><span>Total outras despesas</span><strong>{money(0)}</strong></p>
        <p><span>Total seguro</span><strong>{money(0)}</strong></p>
        <p><span>Total itens</span><strong>{qty}</strong></p>
        <p className="loja-totals-main"><span>Total do pedido</span><strong>{money(total)}</strong></p>
      </div>

      <div className="loja-detail-sheet">
        <p>Feito em: {when(order.closedAt || order.createdAt)}</p>
        <p>Estornado em: {order.estornada ? when(order.estornadaAt) : "—"}</p>
        <p>Status: <StatusLabel value={order.dispatchStatus} estornada={order.estornada} /></p>
        <p>Obs: {shown(order.observacao || order.address?.obs)}</p>
      </div>
    </section>
  );
}

function mesAtualFinanceiro() {
  const hoje = new Date();
  const iso = (data: Date) => {
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${data.getFullYear()}-${mes}-${dia}`;
  };
  return {
    de: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)),
    ate: iso(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0)),
  };
}

function pagamentosDaConta(lines: unknown) {
  const lista = Array.isArray(lines) ? lines : [];
  return lista.filter(
    (line: { description?: string }) => !/^(pedido|estorno pedido)\b/i.test(line.description || ""),
  ) as { date: string; description: string; value: number }[];
}

function Financeiro() {
  const { client } = useClientAuth();
  const { storeId } = usePdvSession();
  const semLoja = clienteSoCompras(client);
  const loja = semLoja ? "" : (storeId || lojaDaSessao());
  const [orders, setOrders] = useState<SavedOrder[]>(() => (lerHistoricoPedido(loja) || []) as SavedOrder[]);
  const [payments, setPayments] = useState(() => pagamentosDaConta(lerContaPedido(loja)));
  const [openId, setOpenId] = useState<string | null>(null);
  const inicial = mesAtualFinanceiro();
  const [de, setDe] = useState(inicial.de);
  const [ate, setAte] = useState(inicial.ate);
  const [periodo, setPeriodo] = useState(inicial);
  useEffect(() => {
    if (!semLoja && !loja) {
      setOrders([]);
      setPayments([]);
      return;
    }
    let ativo = true;
    setOrders((lerHistoricoPedido(loja) || []) as SavedOrder[]);
    setPayments(pagamentosDaConta(lerContaPedido(loja)));
    carregarHistoricoPedido(loja)
      .then((lista) => {
        if (ativo) setOrders(lista as SavedOrder[]);
      })
      .catch(() => {
        if (ativo && !(lerHistoricoPedido(loja) || []).length) setOrders([]);
      });
    carregarContaPedido(loja)
      .then((lista) => {
        if (ativo) setPayments(pagamentosDaConta(lista));
      })
      .catch(() => {
        if (ativo && !(lerContaPedido(loja) || []).length) setPayments([]);
      });
    return () => {
      ativo = false;
    };
  }, [loja, semLoja]);

  const groups = useMemo(() => {
    const sorted = [...orders].sort(
      (a, b) => new Date(a.closedAt || a.createdAt).getTime() - new Date(b.closedAt || b.createdAt).getTime(),
    );
    let balance = 0;
    const byDate = new Map<string, { label: string; amount: number; balance: number; orderId: string }[]>();
    const events = [
      ...sorted.flatMap((order) => {
        const code = order.id.slice(0, 8).toUpperCase();
        const rows = [{ at: order.closedAt || order.createdAt, label: `Pedido: ${code}`, amount: -Math.abs(order.total || 0), orderId: order.id }];
        if (order.estornada) {
          rows.push({
            at: order.estornadaAt || order.closedAt || order.createdAt,
            label: `Estorno pedido: ${code}`,
            amount: Math.abs(order.total || 0),
            orderId: order.id,
          });
        }
        return rows;
      }),
      ...payments.map((line) => ({
        at: line.date,
        label: line.description || "Lançamento",
        amount: Number(line.value) || 0,
        orderId: "",
      })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    let anterior = 0;
    events.forEach((event) => {
      const key = ledgerIso(event.at);
      if (!key) return;
      if (periodo.de && key < periodo.de) anterior += event.amount;
    });
    balance = anterior;
    events.forEach((event) => {
      const key = ledgerIso(event.at);
      if (!key) return;
      if (periodo.de && key < periodo.de) return;
      if (periodo.ate && key > periodo.ate) return;
      const date = ledgerDay(event.at);
      balance += event.amount;
      const rows = byDate.get(date) || [];
      rows.push({ label: event.label, amount: event.amount, balance, orderId: event.orderId });
      byDate.set(date, rows);
    });
    return { balance, anterior, dates: [...byDate.entries()] };
  }, [orders, payments, periodo]);

  const openOrder = orders.find((order) => order.id === openId) || null;

  useEffect(() => {
    if (!openOrder) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenId(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openOrder]);

  return (
    <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista loja-page loja-fin" aria-labelledby="loja-fin-title">
      <div className="pdv-cad-sheet">
        <h1 id="loja-fin-title">FINANCEIRO</h1>
        <form
          className="pdv-cad-filters pdv-cad-filters-linha"
          onSubmit={(event) => {
            event.preventDefault();
            const inicio = de && ate && de > ate ? ate : de;
            const fim = de && ate && de > ate ? de : ate;
            setDe(inicio);
            setAte(fim);
            setPeriodo({ de: inicio, ate: fim });
          }}
        >
          <label>
            De
            <span className="pdv-date-field">
              <input type="date" value={de} onChange={(event) => setDe(event.target.value)} />
              <DatePreset
                onPick={(inicio, fim) => {
                  setDe(inicio);
                  setAte(fim);
                  setPeriodo({ de: inicio, ate: fim });
                }}
              />
            </span>
          </label>
          <label>
            Até
            <span className="pdv-date-field">
              <input type="date" value={ate} onChange={(event) => setAte(event.target.value)} />
              <DatePreset
                onPick={(inicio, fim) => {
                  setDe(inicio);
                  setAte(fim);
                  setPeriodo({ de: inicio, ate: fim });
                }}
              />
            </span>
          </label>
          <div className="pdv-cad-filters-go">
            <button className="pdv-cad-btn pdv-cad-btn-ink" type="submit">Filtrar</button>
          </div>
        </form>
        {groups.dates.length === 0 ? <p className="pdv-cad-hint">{periodo.de || periodo.ate ? "Nenhum movimento neste período." : "Nenhum movimento nesta conta."}</p> : null}
        {groups.dates.length > 0 ? (
          <p className="loja-fin-saldo">
            <span>Saldo anterior</span>
            <strong className={groups.anterior < 0 ? "pdv-valor-neg" : "pdv-valor-pos"}>{signedMoney(groups.anterior)}</strong>
          </p>
        ) : null}
        {groups.dates.map(([date, rows]) => {
          const dayBalance = rows[rows.length - 1]?.balance || 0;
          return (
            <div key={date} className="pdv-cad-table-wrap">
              <h2 className="loja-fin-dia">{date}</h2>
              <table className="pdv-cad-table">
                <thead>
                  <tr>
                    <th className="pdv-col-texto">Movimento</th>
                    <th className="pdv-col-num">Valor</th>
                    <th className="pdv-col-num">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.orderId}-${row.label}`}>
                      <td className="pdv-col-texto">
                        {row.orderId ? (
                          <button type="button" onClick={() => setOpenId(row.orderId)}>{row.label}</button>
                        ) : row.label}
                      </td>
                      <td className="pdv-col-num">
                        <span className={row.amount < 0 ? "pdv-valor-neg" : "pdv-valor-pos"}>{signedMoney(row.amount)}</span>
                      </td>
                      <td className="pdv-col-num">
                        <span className={row.balance < 0 ? "pdv-valor-neg" : "pdv-valor-pos"}>{signedMoney(row.balance)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="pdv-col-texto">Saldo do dia</td>
                    <td className="pdv-col-num" />
                    <td className="pdv-col-num">
                      <span className={dayBalance < 0 ? "pdv-valor-neg" : "pdv-valor-pos"}>{signedMoney(dayBalance)}</span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          );
        })}
        {groups.dates.length > 0 ? (
          <p className="loja-fin-final">
            <span>Saldo</span>
            <strong className={groups.balance < 0 ? "pdv-valor-neg" : "pdv-valor-pos"}>{signedMoney(groups.balance)}</strong>
          </p>
        ) : null}
      </div>
      {openOrder ? (
        <LojaScrim onClick={() => setOpenId(null)}>
          <div
            className="loja-confirm-card loja-order-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="loja-order-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button className="loja-order-close" type="button" aria-label="Fechar" onClick={() => setOpenId(null)}>
              <X size={18} />
            </button>
            <h2 id="loja-order-title">Pedido {openOrder.id.slice(0, 8).toUpperCase()}</h2>
            <p>{when(openOrder.closedAt || openOrder.createdAt)} · {money(openOrder.total || 0)}</p>
            <ul className="loja-order-lines">
              {openOrder.lines.map((line) => (
                <li key={`${line.id}-${line.code}`}>
                  <b>{line.name}</b>
                  <span>{line.code}</span>
                  <span>{line.qty} × {money(line.price || 0)}</span>
                </li>
              ))}
            </ul>
            <p>Status: <StatusLabel value={openOrder.dispatchStatus} estornada={openOrder.estornada} /></p>
            <p>Obs: {shown(openOrder.observacao || openOrder.address?.obs)}</p>
          </div>
        </LojaScrim>
      ) : null}
    </section>
  );
}

function Rastreio() {
  const [code, setCode] = useState("");
  const [cep, setCep] = useState("");
  const [result, setResult] = useState("");

  function search(event: FormEvent) {
    event.preventDefault();
    if (code.trim().length < 8) {
      setResult("Informe o código de rastreio.");
      return;
    }
    setResult(
      `Simulação Correios para ${code.trim().toUpperCase()}${cep ? `, CEP ${cep}` : ""}. Objeto postado. A API dos Correios ainda não está ligada.`,
    );
  }

  return (
    <section className="loja-panel">
      <h1 className="loja-title">Rastreio</h1>
      <p className="loja-note">Os Correios ainda não estão ligados. Esta tela mostra um rastreio de exemplo.</p>
      <form className="loja-tools" onSubmit={search}>
        <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Código de rastreio" aria-label="Código de rastreio" />
        <input value={cep} onChange={(event) => setCep(event.target.value)} placeholder="CEP" aria-label="CEP" />
        <button className="loja-btn primary" type="submit">
          Buscar
        </button>
      </form>
      {result ? <p>{result}</p> : null}
    </section>
  );
}

function Observacao() {
  const [term, setTerm] = useState("");
  const [order, setOrder] = useState<PurchaseView | null>(null);
  const [message, setMessage] = useState("");

  async function search(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setOrder(null);
    if (term.trim().length < 8) {
      setMessage("Digite pelo menos 8 caracteres do IMEI ou do serial.");
      return;
    }
    try {
      const { data } = await api.get("/clients/pre-vendas/imei", { params: { imei: term.trim() } });
      setOrder((data?.order as PurchaseView) || null);
      if (!data?.order) setMessage("Nenhum pedido encontrado para esse IMEI ou serial.");
    } catch {
      setMessage("Nenhum pedido encontrado para esse IMEI ou serial.");
    }
  }

  return (
    <section className="loja-panel">
      <h1 className="loja-title">Busca IMEI/serial</h1>
      <p className="loja-lede">
        A lista só abre se este IMEI estiver na compra desta loja. Compra de outra loja, ou nota de fornecedor, não aparece.
      </p>
      <form className="loja-tools" onSubmit={search}>
        <input
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="IMEI ou serial, ex. SDRD4GN7FW0"
          aria-label="IMEI ou serial"
        />
        <button className="loja-btn primary" type="submit">
          Buscar
        </button>
      </form>
      {message ? <p>{message}</p> : null}
      {order ? (
        <>
          <p>
            Pedido {order.number}
            {order.date ? ` · ${new Date(order.date).toLocaleDateString("pt-BR")}` : ""}
            {order.observacao ? ` · ${order.observacao}` : ""}
          </p>
          <table className="loja-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Produto</th>
                <th>Qtd</th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((line, index) => (
                <tr key={`${line.code}-${index}`}>
                  <td>{line.code || "—"}</td>
                  <td>{line.name}</td>
                  <td>{line.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

function Endereco() {
  const navigate = useNavigate();
  const { storeId } = usePdvSession();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [form, setForm] = useState({
    titulo: "",
    nome: "",
    cep: "",
    rua: "",
    numero: "",
    bairro: "",
    cidade: "",
    obs: "",
  });

  useEffect(() => {
    loadOpen()
      .then((order) => {
        if (!order) return;
        setLines(order.lines || []);
        const saved = order.address || {};
        setForm({
          titulo: saved.titulo || "",
          nome: saved.nome || "",
          cep: saved.cep || "",
          rua: saved.rua || "",
          numero: saved.numero || "",
          bairro: saved.bairro || "",
          cidade: saved.cidade || "",
          obs: saved.obs || "",
        });
      })
      .catch(() => undefined);
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    await saveOpen(lines, form, undefined, storeId);
    navigate("/client/pedidos/venda");
  }

  function set(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  return (
    <form className="loja-panel loja-field" onSubmit={save}>
      <h1 className="loja-title">Endereço de entrega</h1>
      <input placeholder="Título" value={form.titulo} onChange={(event) => set("titulo", event.target.value)} />
      <input placeholder="Nome" value={form.nome} onChange={(event) => set("nome", event.target.value)} />
      <input placeholder="CEP" value={form.cep} onChange={(event) => set("cep", event.target.value)} />
      <input placeholder="Rua" value={form.rua} onChange={(event) => set("rua", event.target.value)} />
      <input placeholder="Número" value={form.numero} onChange={(event) => set("numero", event.target.value)} />
      <input placeholder="Bairro" value={form.bairro} onChange={(event) => set("bairro", event.target.value)} />
      <input placeholder="Cidade" value={form.cidade} onChange={(event) => set("cidade", event.target.value)} />
      <textarea placeholder="Observação" value={form.obs} onChange={(event) => set("obs", event.target.value)} />
      <button className="loja-btn primary" type="submit">
        Usar este endereço
      </button>
    </form>
  );
}

const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

function code128Bars(value: string) {
  const codes = [104];
  for (const char of value) {
    const symbol = char.charCodeAt(0) - 32;
    if (symbol >= 0 && symbol <= 94) codes.push(symbol);
  }
  let checksum = codes[0];
  for (let index = 1; index < codes.length; index += 1) checksum += codes[index] * index;
  codes.push(checksum % 103, 106);
  const bars: { x: number; width: number }[] = [];
  let cursor = 0;
  codes.forEach((code) => {
    const pattern = CODE128_PATTERNS[code] || "";
    let ink = true;
    for (const part of pattern) {
      const width = Number(part);
      if (ink) bars.push({ x: cursor, width });
      cursor += width;
      ink = !ink;
    }
  });
  return { bars, width: cursor };
}

function barcodePng(value: string) {
  const { bars, width } = code128Bars(value);
  const scale = 3;
  const height = 46;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width * scale);
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111";
  bars.forEach((bar) => {
    ctx.fillRect(bar.x * scale, 0, Math.max(1, bar.width * scale), canvas.height);
  });
  return canvas.toDataURL("image/png");
}

function OrderBarcode({ value }: { value: string }) {
  const src = useMemo(() => barcodePng(value), [value]);
  if (!src) return null;
  return <img className="loja-slip-barcode" src={src} alt={`Código de barras do pedido ${value}`} />;
}

function Imprimir() {
  const { pathname } = useLocation();
  const { client } = useClientAuth();
  const { storeId } = usePdvSession();
  const orderId = pathname.split("/imprimir/")[1] || "";
  const [order, setOrder] = useState<SavedOrder | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!orderId || !storeId) {
      setMissing(true);
      return;
    }
    api
      .get("/clients/pre-vendas/fechadas", { params: { storeId } })
      .then(({ data }) => {
        const found = ((data?.orders || []) as SavedOrder[]).find((item) => item.id === orderId) || null;
        setOrder(found);
        setMissing(!found);
      })
      .catch(() => setMissing(true));
  }, [orderId, storeId]);

  if (missing) {
    return (
      <section className="loja-panel">
        <h1 className="loja-title">Imprimir</h1>
        <p className="loja-lede">A impressão abre só depois que o pedido está fechado, pelo histórico.</p>
        <Link className="loja-btn" to="/client/pedidos/historico">
          Histórico
        </Link>
      </section>
    );
  }

  if (!order) return <p className="loja-lede">Carregando pedido…</p>;

  const lines = order.lines || [];
  const code = order.id.slice(0, 8).toUpperCase();

  return (
    <section className="loja-print">
      <article className="loja-slip">
        <p className="loja-slip-kicker">Pedido</p>
        <OrderBarcode value={code} />
        <strong className="loja-slip-code">{code}</strong>
        <p className="loja-slip-when">{when(order.closedAt || order.createdAt)}</p>
        <div className="loja-slip-client">
          <span>Cliente</span>
          <strong>{shown(order.address?.nome || client?.name)}</strong>
        </div>
        <ul className="loja-slip-items">
          {lines.map((line) => (
            <li key={line.id}>
              <b>{shown(line.code)}</b>
              <span>{line.qty} un</span>
              <em>{line.name}</em>
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
}

export default function LojistaPedidos() {
  const { pathname } = useLocation();
  const view =
    pathname.endsWith("/venda") ? (
      <Venda />
    ) : pathname.endsWith("/criar-vendas") ? (
      <CriarVendas />
    ) : pathname.includes("/historico/") ? (
      <PedidoDetalhe />
    ) : pathname.endsWith("/historico") ? (
      <Historico />
    ) : pathname.endsWith("/financeiro") ? (
      <Financeiro />
    ) : pathname.endsWith("/rastreio") ? (
      <Rastreio />
    ) : pathname.endsWith("/observacao") ? (
      <Observacao />
    ) : pathname.endsWith("/endereco") ? (
      <Endereco />
    ) : pathname.includes("/imprimir") ? (
      <Imprimir />
    ) : (
      <Home />
    );

  return (
    <PdvShell className="loja-vitrine">
      <LojaFrame>{view}</LojaFrame>
    </PdvShell>
  );
}
