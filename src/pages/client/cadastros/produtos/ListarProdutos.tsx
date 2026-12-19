import { Component, CSSProperties, FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Plus, X } from "lucide-react";
import Swal from "sweetalert2";
import "sweetalert2/dist/sweetalert2.min.css";
import { api, parseError } from "../../../../services/api";
import { avisarSalvo } from "../../avisoSalvo";
import { scrollPageToTop } from "../../dashboard/PageJumps";
import { usePdvSession } from "../../dashboard/PdvShell";
import CadastroShell from "../CadastroShell";
// import EstoqueGradeModal from "./EstoqueGradeModal";
import { urlFotoProduto, useProductPhotoUrl } from "./GradePhotoThumb";
import { loadProductCategories, toFlatOptions, type FlatOption } from "./categoryModel";
import {
  CLIENT_PRODUCT_FILTER_KEY,
  CLIENT_PRODUCT_LIST_PAGE_KEY,
  CLIENT_PRODUCT_OPEN_KEY,
  CLIENT_PRODUCT_RETURN_CODE_KEY,
  CLIENT_PRODUCT_RETURN_ID_KEY,
  EMPTY_PRODUCT_FILTERS,
  PRODUCT_PAGE_SIZE,
  ProductFilterForm,
  filtrosDaCategoria,
  productFilterParams,
  readProductFilters,
  type CatalogoModo,
  type ProductFacets,
  type ProductFilters,
} from "./productFilters";
import { imprimirCatalogoPreco } from "./catalogoPreco";
import { lojaProductTitle, moneyWidthCh, type PdvProduct } from "./types";
import { usePermissoesProduto, useVerCusto } from "../usuarios/useVerCusto";

type ProdutoTab = "produto" | "grade" | "kits" | "grade-beta";

function tabFromSearch(_raw: string | null): ProdutoTab {
  return "produto";
}

class BlocoSeguro extends Component<{ children: ReactNode; chave: string }, { erro: boolean }> {
  state = { erro: false };

  static getDerivedStateFromError() {
    return { erro: true };
  }

  componentDidUpdate(prev: { chave: string }) {
    if (prev.chave !== this.props.chave && this.state.erro) this.setState({ erro: false });
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return <p className="pdv-cad-error" role="alert">Não foi possível mostrar esta lista. Ajuste o filtro e busque de novo.</p>;
  }
}

function TabelaBusca({ montar }: { montar: () => ReactNode }) {
  return montar();
}

class FotoSegura extends Component<{ children: ReactNode }, { erro: boolean }> {
  state = { erro: false };

  static getDerivedStateFromError() {
    return { erro: true };
  }

  render() {
    if (this.state.erro) return <span className="text-[11px] text-gray-400">Sem foto</span>;
    return this.props.children;
  }
}

function texto(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function categoryLabel(id: string, options: FlatOption[]) {
  const achou = options.find((item) => item && item.id === id)?.label;
  return texto(achou) || texto(id) || "—";
}

function uniqField(rows: PdvProduct[], key: keyof PdvProduct) {
  const set = new Set<string>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row) continue;
    const value = texto(row[key]).trim();
    if (value) set.add(value);
  }
  return Array.from(set).sort((a, b) => {
    try {
      return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
    } catch {
      return a < b ? -1 : a > b ? 1 : 0;
    }
  });
}

export default function ListarProdutos() {
  const location = useLocation();
  return (
    <CadastroShell>
      <ProdutosBoard key={location.key} />
    </CadastroShell>
  );
}

type PriceTable = { id: string; name: string; slug?: string; isDefault: boolean };

function tabelaLojas(table: PriceTable) {
  const slug = String(table?.slug || "").trim().toLowerCase();
  const name = String(table?.name || "").trim().toLowerCase();
  return slug === "lojas" || name === "lojas" || name === "preço lojas" || name === "preco lojas";
}
type CellField = "sale" | "cost" | "stock" | "fixed" | "weight" | `table:${string}`;

type SomaLoja = { estoque: number; manutencao: number; fixo: number; venda: number; compra: number; peso: number };

function somaLojaVazia(): SomaLoja {
  return { estoque: 0, manutencao: 0, fixo: 0, venda: 0, compra: 0, peso: 0 };
}

function somarItemLoja(acc: SomaLoja, item: { lojaStock?: number; manutencao?: number; fixedStock?: number; lojaSalePrice?: number; lojaCostAverage?: number; weightAverage?: number }) {
  const qtde = Math.floor(Number(item.lojaStock) || 0);
  acc.estoque += qtde;
  acc.manutencao += Math.floor(Number(item.manutencao) || 0);
  acc.fixo += Math.floor(Number(item.fixedStock) || 0);
  acc.venda += (Number(item.lojaSalePrice) || 0) * qtde;
  acc.compra += (Number(item.lojaCostAverage) || 0) * qtde;
  acc.peso += (Number(item.weightAverage) || 0) * qtde;
}

function money(value: unknown) {
  const n = typeof value === "number" ? value : Number(texto(value).replace(/\./g, "").replace(",", "."));
  const safe = Number.isFinite(n) ? n : 0;
  try {
    return safe.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return safe.toFixed(2).replace(".", ",");
  }
}

function rememberProductList(filters: ProductFilters, nextPage: number) {
  sessionStorage.setItem(CLIENT_PRODUCT_FILTER_KEY, JSON.stringify(filters));
  sessionStorage.setItem(CLIENT_PRODUCT_LIST_PAGE_KEY, String(nextPage));
}

function readReturnProduct() {
  const id = sessionStorage.getItem(CLIENT_PRODUCT_RETURN_ID_KEY) || "";
  const code = sessionStorage.getItem(CLIENT_PRODUCT_RETURN_CODE_KEY) || "";
  let product: PdvProduct | null = null;
  try {
    const raw = sessionStorage.getItem(CLIENT_PRODUCT_OPEN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PdvProduct;
      if (parsed?.id && (!id || parsed.id === id)) product = parsed;
    }
  } catch {
    product = null;
  }
  return { id: id || product?.id || "", code: code || product?.code || "", product };
}

function clearReturnProduct() {
  sessionStorage.removeItem(CLIENT_PRODUCT_RETURN_CODE_KEY);
  sessionStorage.removeItem(CLIENT_PRODUCT_RETURN_ID_KEY);
  sessionStorage.removeItem(CLIENT_PRODUCT_OPEN_KEY);
}

let heldReturn: { id: string; code: string; product: PdvProduct | null } | null = null;
let heldReturnReady = false;

function takeReturnedProduct(fromBack: boolean, stateId: string) {
  const empty = { id: "", code: "", product: null as PdvProduct | null };
  if (!fromBack) {
    clearReturnProduct();
    heldReturn = null;
    heldReturnReady = false;
    return empty;
  }
  if (heldReturnReady && heldReturn) return heldReturn;
  heldReturnReady = true;
  const data = readReturnProduct();
  clearReturnProduct();
  const id = data.id || stateId;
  const product = data.product && (!id || data.product.id === id) ? data.product : null;
  heldReturn = { id, code: data.code || product?.code || "", product };
  return heldReturn.id ? heldReturn : empty;
}

function ProdutosBoard() {
  const { storeId, storeName } = usePdvSession();
  const verCusto = useVerCusto();
  const { verVenda, editarVenda, editarEstoque, editarFixo, editarPeso, editarLista, editarProduto, verOutras } = usePermissoesProduto();
  const navigate = useNavigate();
  const location = useLocation();
  const backState = location.state as { returnedProductId?: string } | null;
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<ProdutoTab>(() => tabFromSearch(params.get("tipo")));
  const [returned] = useState(() => takeReturnedProduct(Boolean(backState?.returnedProductId), backState?.returnedProductId || ""));
  const categoriaUrl = (params.get("categoria") || "").trim();
  const categoriaNomeUrl = (params.get("categoriaNome") || "").trim();
  const filtroCategoria = !returned.id && categoriaUrl ? filtrosDaCategoria(categoriaUrl, categoriaNomeUrl) : null;
  const [draft, setDraft] = useState<ProductFilters>(filtroCategoria || EMPTY_PRODUCT_FILTERS);
  const [applied, setApplied] = useState<ProductFilters>(filtroCategoria || EMPTY_PRODUCT_FILTERS);
  const [rows, setRows] = useState<PdvProduct[]>(() => (returned.product ? [returned.product] : []));
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(() => (returned.product ? 1 : 0));
  const [somaLista, setSomaLista] = useState<{ geral: SomaLoja; pagina: SomaLoja; completo: boolean } | null>(null);
  const [facets, setFacets] = useState<ProductFacets>({ brands: [], collections: [], genders: [], suppliers: [] });
  const [loading, setLoading] = useState((Boolean(returned.id) && !returned.product) || Boolean(filtroCategoria));
  const [searched, setSearched] = useState(Boolean(returned.id) || Boolean(filtroCategoria));
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState(() => (returned.id ? "" : params.get("cod") || ""));
  // const [estoqueProduct, setEstoqueProduct] = useState<PdvProduct | null>(null);
  const [photoProduct, setPhotoProduct] = useState<PdvProduct | null>(null);
  const [categoryOptions, setCategoryOptions] = useState<FlatOption[]>([]);
  const categoryOptionsRef = useRef(categoryOptions);
  categoryOptionsRef.current = categoryOptions;
  const categoriaNomeRef = useRef(filtroCategoria ? categoriaNomeUrl : "");
  const [gridTables, setGridTables] = useState<PriceTable[]>([]);
  const [gridPrices, setGridPrices] = useState<Record<string, Record<string, number>>>({});
  const [editingCell, setEditingCell] = useState<{ id: string; field: CellField } | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [outras, setOutras] = useState<{ nome: string; linhas: Array<{ id: string; loja: string; qtde: number }> } | null>(null);
  const [sortBy, setSortBy] = useState<"name" | "code">("name");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [mediaSalvando, setMediaSalvando] = useState(false);
  const [catalogoGerando, setCatalogoGerando] = useState(false);
  const sortRef = useRef(sortBy);
  sortRef.current = sortBy;
  const appliedRef = useRef(applied);
  appliedRef.current = applied;
  const searchedRef = useRef(searched);
  searchedRef.current = searched;
  const selectedRef = useRef<HTMLTableRowElement>(null);
  const skipBlur = useRef(false);

  useEffect(() => {
    const tipo = params.get("tipo");
    if (tipo !== "grade" && tipo !== "kits" && tipo !== "grade-beta") return;
    const next = new URLSearchParams(params);
    next.delete("tipo");
    setParams(next, { replace: true });
  }, [params, setParams]);

  function setTabAndUrl(next: ProdutoTab, code?: string) {
    setTab(next);
    const nextParams = new URLSearchParams(params);
    if (next === "produto") nextParams.delete("tipo");
    else nextParams.set("tipo", next);
    const cod = code ?? selectedId;
    if (cod) nextParams.set("cod", cod);
    else nextParams.delete("cod");
    setParams(nextParams, { replace: true });
  }

  const buscaRef = useRef(0);
  const lojaAtual = useRef(storeId);
  lojaAtual.current = storeId;
  const primeiraOrdem = useRef(true);

  useEffect(() => {
    if (primeiraOrdem.current) {
      primeiraOrdem.current = false;
      return;
    }
    if (!searchedRef.current) return;
    load(1, appliedRef.current, true, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortBy]);

  const lojaVista = useRef(storeId);
  useEffect(() => {
    if (lojaVista.current === storeId) return;
    lojaVista.current = storeId;
    setRows([]);
    setTotal(0);
    if (!searchedRef.current) return;
    load(1, appliedRef.current, true, true, storeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  async function loadGrid(ids: string[]) {
    if (!ids.length) {
      setGridTables([]);
      setGridPrices({});
      return;
    }
    try {
      const { data } = await api.get("/clients/price-tables/grid", { params: { ids: ids.join(",") } });
      const tables = ((data.tables || []) as PriceTable[]).filter((table) => table && table.id && !table.isDefault);
      const prices: Record<string, Record<string, number>> = {};
      for (const row of (data.prices || []) as Array<{ productId: string; priceTableId: string; price: number }>) {
        if (!prices[row.productId]) prices[row.productId] = {};
        prices[row.productId][row.priceTableId] = Number(row.price) || 0;
      }
      setGridTables(tables);
      setGridPrices(prices);
    } catch {
      setGridTables([]);
      setGridPrices({});
    }
  }

  function load(nextPage: number, filters: ProductFilters, remember = true, scrollTop = false, lojaId = lojaAtual.current) {
    const token = ++buscaRef.current;
    if (scrollTop) scrollPageToTop();
    if (remember) rememberProductList(filters, nextPage);
    setLoading(true);
    setError("");
    setMarcados([]);
    setPage(nextPage);
    api
      .get("/clients/products", { params: { ...productFilterParams(filters, nextPage, "loja", { order: sortRef.current, categoryOptions: categoryOptionsRef.current, categoryNames: categoriaNomeRef.current ? [categoriaNomeRef.current] : [] }), storeId: lojaId } })
      .then(async ({ data }) => {
        if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
        const products = (Array.isArray(data?.products) ? data.products : []).filter((item: PdvProduct) => item && item.id);
        const totalNum = Number(data.total) || products.length;
        setTotal(totalNum);
        const pagina = somaLojaVazia();
        for (const item of products) somarItemLoja(pagina, item);
        if (totalNum <= products.length) {
          setSomaLista({ geral: { ...pagina }, pagina, completo: true });
        } else {
          setSomaLista(null);
          void (async () => {
            const geral = { ...pagina };
            const vistos = new Set(products.map((item) => item.id));
            const paginas = Math.min(40, Math.ceil(totalNum / PRODUCT_PAGE_SIZE));
            try {
              for (let paginaNum = 2; paginaNum <= paginas; paginaNum += 1) {
                const resposta = await api.get("/clients/products", {
                  params: { ...productFilterParams(filters, paginaNum, "loja", { order: sortRef.current, categoryOptions: categoryOptionsRef.current, categoryNames: categoriaNomeRef.current ? [categoriaNomeRef.current] : [] }), storeId: lojaId },
                });
                if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
                for (const item of (Array.isArray(resposta.data?.products) ? resposta.data.products : []) as PdvProduct[]) {
                  if (!item?.id || vistos.has(item.id)) continue;
                  vistos.add(item.id);
                  somarItemLoja(geral, item);
                }
              }
              if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
              setSomaLista({ geral, pagina, completo: true });
            } catch {
              if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
              setSomaLista({ geral: { ...pagina }, pagina, completo: false });
            }
          })();
        }
        if (data.facets && Array.isArray(data.facets.brands)) setFacets(data.facets as ProductFacets);
        setError("");
        await loadGrid(products.map((item: PdvProduct) => String(item.id)));
        if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
        setRows(products);
      })
      .catch((err) => {
        if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
        const parsed = parseError(err);
        setError(typeof parsed.friend === "string" && parsed.friend.trim() ? parsed.friend : typeof parsed.message === "string" && parsed.message.trim() ? parsed.message : "Não foi possível carregar os produtos.");
        setRows([]);
        setTotal(0);
        setSomaLista(null);
        setGridTables([]);
        setGridPrices({});
      })
      .finally(() => {
        if (token !== buscaRef.current || lojaId !== lojaAtual.current) return;
        setLoading(false);
        if (scrollTop) requestAnimationFrame(() => scrollPageToTop());
      });
  }

  useEffect(() => {
    if (!filtroCategoria || returned.id) return;
    load(1, filtroCategoria);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!returned.id) return;
    if (params.get("cod")) {
      const next = new URLSearchParams(params);
      next.delete("cod");
      setParams(next, { replace: true });
    }
    if (!returned.product) setLoading(true);
    api
      .get(`/clients/products/${returned.id}`, { params: { storeId } })
      .then(({ data }) => {
        const product = data.product as PdvProduct;
        if (!product?.id) return;
        setRows([product]);
        setTotal(1);
        setPage(1);
        setSearched(true);
        setError("");
        void loadGrid([product.id]);
      })
      .catch((err) => {
        if (returned.product) return;
        const parsed = parseError(err);
        setError(parsed.friend || parsed.message || "Não foi possível carregar o produto.");
        setRows([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadProductCategories(true)
      .then((rows) => setCategoryOptions(toFlatOptions(rows)))
      .catch(() => setCategoryOptions([]));
  }, []);

  useEffect(() => {
    if (!selectedId || !selectedRef.current) return;
    selectedRef.current.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId, tab, loading]);

  const brands = Array.isArray(facets?.brands) && facets.brands.length ? facets.brands.map((item) => texto(item)).filter(Boolean) : uniqField(rows, "brand");
  const collections = Array.isArray(facets?.collections) && facets.collections.length ? facets.collections.map((item) => texto(item)).filter(Boolean) : uniqField(rows, "collection");
  const genders = Array.isArray(facets?.genders) && facets.genders.length ? facets.genders.map((item) => texto(item)).filter(Boolean) : uniqField(rows, "gender");
  const suppliers = Array.isArray(facets?.suppliers) && facets.suppliers.length ? facets.suppliers.map((item) => texto(item)).filter(Boolean) : uniqField(rows, "supplierName");
  const visible = (Array.isArray(rows) ? rows : []).filter((item) => item && item.id);
  const tabelas = gridTables.filter((table) => !tabelaLojas(table));
  const pageCount = Math.max(1, Math.ceil(total / PRODUCT_PAGE_SIZE));
  const totais = visible.reduce(
    (acc, item) => {
      const qtde = Math.floor(Number(item.lojaStock) || 0);
      acc.estoque += qtde;
      acc.manutencao += Math.floor(Number(item.manutencao) || 0);
      acc.fixo += Math.floor(Number(item.fixedStock) || 0);
      acc.venda += (Number(item.lojaSalePrice) || 0) * qtde;
      acc.compra += (Number(item.lojaCostAverage) || 0) * qtde;
      acc.peso += (Number(item.weightAverage) || 0) * qtde;
      for (const table of tabelas) {
        const preco = Number(gridPrices[item.id]?.[table.id]);
        if (!Number.isFinite(preco)) continue;
        acc.tabelas[table.id] = (acc.tabelas[table.id] || 0) + preco * qtde;
      }
      return acc;
    },
    { estoque: 0, manutencao: 0, fixo: 0, venda: 0, compra: 0, peso: 0, tabelas: {} as Record<string, number> },
  );
  const somaPronta = Boolean(somaLista?.completo);
  const aguardandoTotal = visible.length < total && !somaPronta;
  function rodape(campo: keyof SomaLoja) {
    if (!somaLista?.completo) return totais[campo];
    return somaLista.geral[campo] - somaLista.pagina[campo] + totais[campo];
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    sessionStorage.removeItem(CLIENT_PRODUCT_RETURN_CODE_KEY);
    sessionStorage.removeItem(CLIENT_PRODUCT_RETURN_ID_KEY);
    categoriaNomeRef.current = "";
    setApplied(draft);
    setSearched(true);
    load(1, draft);
  }

  function onClear() {
    sessionStorage.removeItem(CLIENT_PRODUCT_LIST_PAGE_KEY);
    sessionStorage.removeItem(CLIENT_PRODUCT_RETURN_CODE_KEY);
    sessionStorage.removeItem(CLIENT_PRODUCT_RETURN_ID_KEY);
    categoriaNomeRef.current = "";
    setDraft(EMPTY_PRODUCT_FILTERS);
    setApplied(EMPTY_PRODUCT_FILTERS);
    setSearched(false);
    setRows([]);
    setTotal(0);
    setPage(1);
    setGridTables([]);
    setGridPrices({});
    setError("");
  }

  function onLastFilter() {
    const last = readProductFilters(CLIENT_PRODUCT_FILTER_KEY);
    categoriaNomeRef.current = "";
    setDraft(last);
    setApplied(last);
    setSearched(true);
    load(1, last);
  }

  async function saveAmount(item: PdvProduct, field: "sale" | "cost" | "stock" | "fixed" | "weight", next: number) {
    const key = field === "stock" ? "lojaStock" : field === "fixed" ? "fixedStock" : field === "sale" ? "lojaSalePrice" : field === "cost" ? "lojaCostAverage" : "weightAverage";
    const previous = Number(item[key]) || 0;
    setRows((current) => current.map((row) => (row.id === item.id ? { ...row, [key]: next } : row)));
    try {
      if (field === "stock") await api.patch(`/clients/products/${item.id}/stock`, { stockQuantity: next, storeId });
      else if (field === "fixed") await api.patch(`/clients/products/${item.id}/fixed-stock`, { fixedStock: next, storeId });
      else if (field === "weight") await api.put(`/clients/products/${item.id}`, { weightAverage: next });
      else await api.put(`/clients/products/${item.id}`, field === "sale" ? { lojaSalePrice: next, storeId } : { lojaCostAverage: next });
      avisarSalvo("Salvo.");
      setError("");
    } catch (err) {
      setRows((current) => current.map((row) => (row.id === item.id ? { ...row, [key]: previous } : row)));
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível salvar.");
    }
  }

  async function saveTablePrice(item: PdvProduct, tableId: string, next: number | null) {
    const table = gridTables.find((entry) => entry.id === tableId);
    const previous = gridPrices[item.id]?.[tableId];
    setGridPrices((current) => {
      const copy = { ...current, [item.id]: { ...(current[item.id] || {}) } };
      if (next == null) delete copy[item.id][tableId];
      else copy[item.id][tableId] = next;
      return copy;
    });
    try {
      await api.put(`/clients/products/${item.id}/table-prices`, {
        prices: [{ priceTableId: tableId, price: next }],
      });
      avisarSalvo("Salvo.");
      setError("");
    } catch (err) {
      setGridPrices((current) => {
        const copy = { ...current, [item.id]: { ...(current[item.id] || {}) } };
        if (previous == null) delete copy[item.id][tableId];
        else copy[item.id][tableId] = previous;
        return copy;
      });
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || `Não foi possível atualizar a tabela ${table?.name || ""}.`);
    }
  }

  function podeEditarCelula(field: CellField) {
    if (!editarLista) return false;
    if (field === "sale" || field.startsWith("table:")) return editarVenda;
    if (field === "stock") return editarEstoque;
    if (field === "fixed") return editarFixo;
    if (field === "cost") return verCusto;
    if (field === "weight") return editarPeso;
    return false;
  }

  function startCellEdit(item: PdvProduct, field: CellField) {
    if (!podeEditarCelula(field)) return;
    if (field.startsWith("table:")) {
      const current = gridPrices[item.id]?.[field.slice(6)];
      setEditingCell({ id: item.id, field });
      setEditingValue(current == null ? "" : String(current));
      return;
    }
    const current =
      field === "sale" ? Number(item.lojaSalePrice) || 0
      : field === "cost" ? Number(item.lojaCostAverage) || 0
      : field === "stock" ? Number(item.lojaStock) || 0
      : field === "fixed" ? Number(item.fixedStock) || 0
      : Number(item.weightAverage) || 0;
    setEditingCell({ id: item.id, field });
    setEditingValue(current === 0 ? "" : String(current));
  }

  function cancelCellEdit() {
    setEditingCell(null);
    setEditingValue("");
  }

  function commitCellEdit(item: PdvProduct) {
    if (!editingCell || editingCell.id !== item.id) return;
    const field = editingCell.field;
    const raw = editingValue.trim();
    if (field.startsWith("table:")) {
      const parsed = raw === "" ? null : parseFloat(raw.replace(",", "."));
      if (parsed != null && (Number.isNaN(parsed) || parsed < 0)) {
        cancelCellEdit();
        return;
      }
      cancelCellEdit();
      void saveTablePrice(item, field.slice(6), parsed);
      return;
    }
    const parsed = raw === "" ? 0 : parseFloat(raw.replace(",", "."));
    if (Number.isNaN(parsed) || parsed < 0) {
      cancelCellEdit();
      return;
    }
    cancelCellEdit();
    if (!podeEditarCelula(field)) return;
    if (field === "sale" || field === "cost" || field === "stock" || field === "fixed" || field === "weight") {
      void saveAmount(item, field, parsed);
    }
  }

  function cellInput(item: PdvProduct) {
    return (
      <input
        autoFocus
        type="text"
        inputMode="decimal"
        value={editingValue}
        className="gestao-prod-edit"
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          const value = event.target.value.replace(",", ".");
          if (/^\d*\.?\d{0,2}$/.test(value) || value === "") setEditingValue(value);
        }}
        onBlur={() => {
          if (skipBlur.current) {
            skipBlur.current = false;
            return;
          }
          commitCellEdit(item);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            skipBlur.current = true;
            commitCellEdit(item);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            skipBlur.current = true;
            cancelCellEdit();
          }
        }}
      />
    );
  }

  useEffect(() => {
    if (!outras) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOutras(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [outras]);

  async function verOutrasLojas(item: PdvProduct) {
    try {
      const { data } = await api.post("/clients/products/outras-lojas", {
        storeId: storeId || item.id,
        products: [{ id: item.id, code: item.code, barcode: item.barcode }],
      });
      const linhas = ((data?.lojas?.[item.id] || []) as Array<{ id: string; name: string; quantity: number }>)
        .filter((loja) => loja.id && (loja.id === "geral" || loja.id !== storeId))
        .map((loja) => ({ id: loja.id, loja: loja.name, qtde: Math.max(0, Math.floor(Number(loja.quantity) || 0)) }));
      setOutras({ nome: lojaProductTitle(item).main, linhas });
    } catch (error) {
      setOutras({ nome: lojaProductTitle(item).main, linhas: [] });
      void error;
    }
  }


  async function cadastrarImei(item: PdvProduct) {
    const nome = lojaProductTitle(item).main;
    const resultado = await Swal.fire({
      title: "Cadastrar IMEI",
      html: `<p style="margin:0 0 8px">${nome.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p><p style="margin:0">Loja atual: <strong>${(storeName || "loja da sessão").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</strong></p>`,
      input: "text",
      inputLabel: "IMEI do aparelho",
      inputPlaceholder: "Digite ou cole o IMEI",
      inputAttributes: { inputmode: "numeric", autocomplete: "off", "aria-label": "IMEI do aparelho" },
      showCancelButton: true,
      confirmButtonText: "Cadastrar IMEI",
      cancelButtonText: "Cancelar",
      buttonsStyling: false,
      customClass: {
        confirmButton: "!bg-blue-600 !text-white hover:!bg-blue-700 px-5 py-2.5 rounded-md font-semibold shadow-sm mr-2",
        cancelButton: "!bg-gray-500 !text-white hover:!bg-gray-600 px-5 py-2.5 rounded-md font-semibold shadow-sm",
      },
      preConfirm: (value) => {
        const imei = String(value || "").replace(/\D/g, "");
        if (imei.length < 14 || imei.length > 17) {
          Swal.showValidationMessage("Confira o IMEI: ele deve ter de 14 a 17 números.");
          return false;
        }
        return imei;
      },
    });
    if (!resultado.isConfirmed || !resultado.value) return;
    setError("");
    try {
      const { data } = await api.post(`/clients/products/${item.id}/imeis`, { imei: resultado.value, storeId });
      const mensagem = data?.jaEstava ? "Esse IMEI já estava cadastrado neste produto." : "IMEI cadastrado no estoque da loja atual.";
      avisarSalvo(mensagem);
      await Swal.fire({ icon: "success", title: "Pronto!", text: mensagem, confirmButtonText: "OK", buttonsStyling: false, customClass: { confirmButton: "!bg-blue-600 !text-white hover:!bg-blue-700 px-5 py-2.5 rounded-md font-semibold shadow-sm" } });
      load(page, applied, false);
    } catch (err) {
      const parsed = parseError(err);
      const textoErro = parsed.friend || parsed.message || "Não foi possível cadastrar o IMEI. Confira o número e tente de novo.";
      setError(textoErro);
      await Swal.fire({ icon: "error", title: "Não cadastrou", text: textoErro, confirmButtonText: "OK", buttonsStyling: false, customClass: { confirmButton: "!bg-blue-600 !text-white hover:!bg-blue-700 px-5 py-2.5 rounded-md font-semibold shadow-sm" } });
    }
  }

  function openProduct(item: PdvProduct) {
    heldReturn = null;
    heldReturnReady = false;
    sessionStorage.setItem(CLIENT_PRODUCT_RETURN_CODE_KEY, item.code);
    sessionStorage.setItem(CLIENT_PRODUCT_RETURN_ID_KEY, item.id);
    sessionStorage.setItem(CLIENT_PRODUCT_OPEN_KEY, JSON.stringify(item));
    navigate(`/client/produtos/cadastrar?id=${item.id}`);
  }

  function selectProduct(item: PdvProduct) {
    setSelectedId(item.id);
    const nextParams = new URLSearchParams(params);
    nextParams.delete("tipo");
    nextParams.set("cod", item.code);
    setParams(nextParams, { replace: true });
    setTab("produto");
  }

  const escolhidos = visible.filter((item) => marcados.includes(item.id));
  const naMedia = escolhidos.filter((item) => (Number(item.lojaCostAverage) || 0) > 0 && (Number(item.lojaStock) || 0) > 0);
  const foraDaMedia = escolhidos.length - naMedia.length;
  const qtdeMedia = naMedia.reduce((soma, item) => soma + (Number(item.lojaStock) || 0), 0);
  const valorMedia = naMedia.reduce((soma, item) => soma + (Number(item.lojaStock) || 0) * (Number(item.lojaCostAverage) || 0), 0);
  const media = qtdeMedia > 0 ? Math.round((valorMedia / qtdeMedia) * 100) / 100 : 0;
  const todosMarcados = visible.length > 0 && visible.every((item) => marcados.includes(item.id));

  function marcarPagina() {
    const ids = visible.map((item) => item.id);
    setMarcados(todosMarcados ? marcados.filter((id) => !ids.includes(id)) : [...new Set([...marcados, ...ids])]);
  }

  function marcarUm(id: string) {
    setMarcados((atual) => (atual.includes(id) ? atual.filter((item) => item !== id) : [...atual, id]));
  }

  async function confirmarMedia() {
    if (mediaSalvando || marcados.length < 2) return;
    const reais = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const nomeDe = (item: PdvProduct) => lojaProductTitle({ name: texto(item.name), lojaName: texto(item.lojaName) }).main
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const linhas = naMedia
      .slice(0, 6)
      .map((item) => `${nomeDe(item)}: ${Math.floor(Number(item.lojaStock) || 0)} un. a ${reais(Number(item.lojaCostAverage) || 0)}`)
      .join("<br>");
    const mais = naMedia.length > 6 ? `<br>e mais ${naMedia.length - 6} produto(s)` : "";
    const junto = naMedia.length > 1
      ? `<br><br>A média pelo estoque fica ${reais(media)} e entra só nos produtos acima.`
      : "<br><br>Precisa de pelo menos dois produtos com preço de compra e estoque maiores que zero.";
    const fora = foraDaMedia
      ? `<br><br>${foraDaMedia} marcado(s) com preço ou estoque zero ficam de fora e não mudam.`
      : "";
    const resultado = await Swal.fire({
      title: "Calcular custo médio?",
      html: `${linhas}${mais}${junto}${fora}`,
      icon: "question",
      showCancelButton: true,
      buttonsStyling: false,
      customClass: {
        confirmButton: "!bg-blue-600 !text-white hover:!bg-blue-700 px-5 py-2.5 rounded-md font-semibold shadow-sm mr-2",
        cancelButton: "!bg-gray-500 !text-white hover:!bg-gray-600 px-5 py-2.5 rounded-md font-semibold shadow-sm",
      },
      confirmButtonText: "Calcular",
      cancelButtonText: "Cancelar",
    });
    if (!resultado.isConfirmed || naMedia.length < 2 || !(media > 0)) return;
    setMediaSalvando(true);
    setError("");
    try {
      await Promise.all(naMedia.map((item) => api.put(`/clients/products/${item.id}`, { lojaCostAverage: media })));
      avisarSalvo("Custo médio salvo.");
      load(page, applied, false);
    } catch (err) {
      const parsed = parseError(err);
      const textoErro = parsed.friend || parsed.message || "Não foi possível calcular o custo médio.";
      setError(textoErro);
      void Swal.fire({
        icon: "error",
        title: "Erro!",
        text: textoErro,
        confirmButtonText: "OK",
        buttonsStyling: false,
        customClass: {
          confirmButton: "!bg-blue-600 !text-white hover:!bg-blue-700 px-5 py-2.5 rounded-md font-semibold shadow-sm",
        },
      });
    } finally {
      setMediaSalvando(false);
    }
  }

  async function gerarCatalogo(modo: CatalogoModo) {
    setCatalogoGerando(true);
    setError("");
    try {
      const produtos: PdvProduct[] = [];
      const vistos = new Set<string>();
      let pagina = 1;
      let totalNum = 0;
      do {
        const { data } = await api.get("/clients/products", {
          params: { ...productFilterParams(draft, pagina, "loja", { order: sortBy, categoryOptions, categoryNames: categoriaNomeRef.current ? [categoriaNomeRef.current] : [] }), storeId },
        });
        const lista = (Array.isArray(data?.products) ? data.products : []) as PdvProduct[];
        for (const item of lista) {
          if (!item?.id || vistos.has(item.id)) continue;
          vistos.add(item.id);
          produtos.push(item);
        }
        totalNum = Number(data?.total) || produtos.length;
        pagina += 1;
      } while (produtos.length < totalNum && pagina <= 30);
      if (!produtos.length) {
        setError("Nenhum produto para montar o catálogo.");
        return;
      }
      await imprimirCatalogoPreco(produtos, modo, storeName);
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível gerar o catálogo.");
    } finally {
      setCatalogoGerando(false);
    }
  }

  const showForm = tab === "produto" || tab === "grade";

  return (
    <>
      <section className="pdv-cad-page pdv-prod-page pdv-cat-page" aria-labelledby="pdv-prod-list-title">
        <div className="pdv-cad-sheet pdv-prod-sheet">
          <div className="pdv-prod-cad-head">
            <h1 id="pdv-prod-list-title">LISTAR PRODUTO</h1>
          </div>

          {showForm ? (
            <ProductFilterForm
              draft={draft}
              onChange={setDraft}
              onSubmit={onSearch}
              onClear={onClear}
              onLastFilter={onLastFilter}
              categoryOptions={categoryOptions}
              showInStock
              brands={brands}
              collections={collections}
              genders={genders}
              suppliers={suppliers}
              busy={loading}
              onCatalog={(modo) => void gerarCatalogo(modo)}
              catalogBusy={catalogoGerando}
              exibirPor={sortBy}
              onExibirPor={setSortBy}
              acoes={verCusto && tab === "produto" && marcados.length > 1 ? (
                <button
                  className="pdv-prod-btn pdv-prod-btn-ink"
                  type="button"
                  disabled={mediaSalvando}
                  onClick={() => void confirmarMedia()}
                >
                  Custo médio
                </button>
              ) : null}
            />
          ) : null}
          {error ? <p className="pdv-cad-error">{error}</p> : null}

          {tab === "produto" ? (
            <>
              {searched && !loading && !error && visible.length === 0 ? (
                <p className="pdv-cad-kicker">Nenhum produto para esse filtro.</p>
              ) : null}
              {searched && visible.length > 0 ? (
                <BlocoSeguro chave={`${page}:${visible.length}:${texto(visible[0]?.id)}`}>
                <TabelaBusca montar={() => (
                <div className={`pdv-cad-table-wrap${loading ? " pdv-prod-refreshing" : ""}`}>
                  <table
                    className="pdv-cad-table"
                    style={{
                      "--sale-ch": `${moneyWidthCh(visible.map((product) => product.lojaSalePrice))}ch`,
                      "--cost-ch": `${moneyWidthCh(visible.map((product) => product.lojaCostAverage))}ch`,
                    } as CSSProperties}
                  >
                    <thead>
                      <tr>
                        {verCusto ? (
                          <th className="pdv-prod-mark">
                            <input
                              type="checkbox"
                              aria-label="Marcar os produtos desta página"
                              checked={todosMarcados}
                              onChange={marcarPagina}
                            />
                          </th>
                        ) : null}
                        <th className="pdv-prod-code">Cód</th>
                        <th className="pdv-prod-cat">Categoria</th>
                        <th className="gestao-prod-photo">Foto</th>
                        <th className="gestao-prod-name">Nome</th>
                        <th className="num">Estoque</th>
                        <th className="num pdv-prod-manut">Manutenção</th>
                        <th className="num" title="Quantidade que a loja precisa manter">Estoque fixo</th>
                        {verCusto ? (
                          <th className="num gestao-prod-cost">
                            <span className="gestao-prod-money-title">Preço de compra</span>
                          </th>
                        ) : null}
                        {verVenda ? (
                          <th className="num gestao-prod-sale">
                            <span className="gestao-prod-money-title">Preço de venda</span>
                          </th>
                        ) : null}
                        {tabelas.map((table) => (
                          <th
                            key={table.id}
                            className="num gestao-prod-sale gestao-prod-table-price"
                            style={{ "--money-ch": `${moneyWidthCh(visible.map((product) => gridPrices[product.id]?.[table.id]))}ch` } as CSSProperties}
                          >
                            <span className="gestao-prod-money-title">{texto(table?.name) || "Tabela"}</span>
                          </th>
                        ))}
                        <th className="num">Peso</th>
                        <th className="act">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((item) => {
                        const title = lojaProductTitle({ name: texto(item.name), lojaName: texto(item.lojaName) });
                        const foto = texto(item.photoFileId);
                        return (
                          <tr
                            key={texto(item.id) || "produto"}
                            ref={selectedId === item.id ? selectedRef : undefined}
                            data-pick="true"
                            data-selected={selectedId === item.id ? "true" : undefined}
                            onClick={() => selectProduct(item)}
                          >
                            {verCusto ? (
                              <td className="pdv-prod-mark" onClick={(event) => event.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  aria-label={`Marcar ${title.main}`}
                                  checked={marcados.includes(item.id)}
                                  onChange={() => marcarUm(item.id)}
                                />
                              </td>
                            ) : null}
                            <td className="pdv-prod-code text-sm">{texto(item.code) || "—"}</td>
                            <td className="pdv-prod-cat text-sm">{texto(item.category).trim() || categoryLabel(texto(item.categoryId), categoryOptions)}</td>
                            <td className="gestao-prod-photo">
                              <FotoSegura>
                                <ListPhoto
                                  productId={texto(item.id)}
                                  photoFileId={foto || null}
                                  name={title.main}
                                  onOpen={() => setPhotoProduct(item)}
                                />
                              </FotoSegura>
                            </td>
                            <td className="gestao-prod-name text-sm">
                              <button
                                type="button"
                                className={editarProduto ? "pdv-prod-name-link" : "pdv-prod-name-text"}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (!editarProduto) return;
                                  openProduct(item);
                                }}
                              >
                                {title.main}
                              </button>
                              {title.linked ? <span className="pdv-prod-linked">Vinculado: {title.linked}</span> : null}
                            </td>
                            <td
                              className="num text-sm pdv-prod-estoque"
                              title={editarLista && editarEstoque ? "Clique duas vezes para editar o estoque" : "Estoque"}
                              onClick={(event) => event.stopPropagation()}
                              onDoubleClick={() => startCellEdit(item, "stock")}
                            >
                              {editingCell?.id === item.id && editingCell.field === "stock" ? cellInput(item) : <span className="cursor-text">{String(Number(item.lojaStock) || 0)}</span>}
                            </td>
                            <td
                              className="num text-sm pdv-prod-manut"
                              title="Quantidade em manutenção"
                              onClick={(event) => event.stopPropagation()}
                              onDoubleClick={(event) => event.stopPropagation()}
                            >
                              {String(Math.floor(Number(item.manutencao) || 0))}
                            </td>
                            <td
                              className="num text-sm pdv-prod-fixo"
                              title={editarLista && editarFixo ? "Clique duas vezes para definir o estoque fixo" : "Estoque fixo"}
                              onClick={(event) => event.stopPropagation()}
                              onDoubleClick={() => startCellEdit(item, "fixed")}
                            >
                              {editingCell?.id === item.id && editingCell.field === "fixed" ? cellInput(item) : <span className="cursor-text">{String(Number(item.fixedStock) || 0)}</span>}
                            </td>
                            {verCusto ? (
                              <td
                                className="num text-sm gestao-prod-cost"
                                title={editarLista ? "Clique duas vezes para editar o preço de compra" : "Preço de compra"}
                                onClick={(event) => event.stopPropagation()}
                                onDoubleClick={() => startCellEdit(item, "cost")}
                              >
                                <span className="gestao-prod-money">
                                  <span className="gestao-prod-rs">R$</span>
                                  {editingCell?.id === item.id && editingCell.field === "cost" ? cellInput(item) : <span className="cursor-text">{money(Number(item.lojaCostAverage) || 0)}</span>}
                                </span>
                              </td>
                            ) : null}
                            {verVenda ? (
                              <td
                                className="num text-sm gestao-prod-sale"
                                title={editarLista && editarVenda ? "Clique duas vezes para editar o preço de venda" : "Preço de venda"}
                                onClick={(event) => event.stopPropagation()}
                                onDoubleClick={() => startCellEdit(item, "sale")}
                              >
                                <span className="gestao-prod-money">
                                  <span className="gestao-prod-rs">R$</span>
                                  {editingCell?.id === item.id && editingCell.field === "sale" ? cellInput(item) : <span className="cursor-text">{money(Number(item.lojaSalePrice) || 0)}</span>}
                                </span>
                              </td>
                            ) : null}
                            {tabelas.map((table) => {
                              const value = gridPrices[item.id]?.[table.id];
                              const editing = editingCell?.id === item.id && editingCell.field === `table:${table.id}`;
                              return (
                                <td
                                  key={table.id}
                                  className="num text-sm gestao-prod-sale gestao-prod-table-price"
                                  style={{ "--money-ch": `${moneyWidthCh(visible.map((product) => gridPrices[product.id]?.[table.id]))}ch` } as CSSProperties}
                                  title={editarLista && editarVenda ? (value == null ? `Usa o preço de venda. Duplo clique para definir ${texto(table?.name) || "a tabela"}.` : `Clique duas vezes para editar ${texto(table?.name) || "a tabela"}`) : (texto(table?.name) || "Preço")}
                                  onClick={(event) => event.stopPropagation()}
                                  onDoubleClick={() => startCellEdit(item, `table:${table.id}`)}
                                >
                                  {editing ? (
                                    <span className="gestao-prod-money">
                                      <span className="gestao-prod-rs">R$</span>
                                      {cellInput(item)}
                                    </span>
                                  ) : value == null ? (
                                    <span className="cursor-text text-gray-400">—</span>
                                  ) : (
                                    <span className="gestao-prod-money">
                                      <span className="gestao-prod-rs">R$</span>
                                      <span className="cursor-text">{money(value)}</span>
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td
                              className="num text-sm pdv-prod-peso"
                              title={editarLista && editarPeso ? "Clique duas vezes para editar o peso" : "Peso"}
                              onClick={(event) => event.stopPropagation()}
                              onDoubleClick={() => startCellEdit(item, "weight")}
                            >
                              {editingCell?.id === item.id && editingCell.field === "weight"
                                ? cellInput(item)
                                : <span className="cursor-text">{`${money(Number(item.weightAverage) || 0)} kg`}</span>}
                            </td>
                            <td className="act pdv-prod-actions-cell">
                              <div className="pdv-prod-row-actions" style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end" }}>
                                  <button
                                    type="button"
                                    className="pdv-prod-mais"
                                    style={{ width: "auto", minWidth: 52, minHeight: 36, padding: "0 10px", fontSize: 13, fontWeight: 700 }}
                                    title="Cadastrar IMEI neste produto"
                                    aria-label={`Cadastrar IMEI em ${title.main}`}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void cadastrarImei(item);
                                    }}
                                  >
                                    IMEI
                                  </button>
                                  {verOutras ? (
                                  <button
                                    type="button"
                                    className="pdv-prod-mais"
                                    title="Outras lojas"
                                    aria-label={`Outras lojas de ${title.main}`}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void verOutrasLojas(item);
                                    }}
                                  >
                                    <Plus size={15} aria-hidden="true" />
                                  </button>
                                  ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="pdv-prod-total">
                        {verCusto ? <td className="pdv-prod-mark" /> : null}
                        <td className="pdv-prod-code" />
                        <td />
                        <td className="gestao-prod-photo" />
                        <td className="gestao-prod-name">Total</td>
                        <td className="num pdv-prod-estoque">{aguardandoTotal ? "…" : String(rodape("estoque"))}</td>
                        <td className="num pdv-prod-manut">{aguardandoTotal ? "…" : String(rodape("manutencao"))}</td>
                        <td className="num pdv-prod-fixo">{aguardandoTotal ? "…" : String(rodape("fixo"))}</td>
                        {verCusto ? (
                          <td className="num gestao-prod-cost">
                            <span className="gestao-prod-money">
                              <span className="gestao-prod-rs">R$</span>
                              <span>{aguardandoTotal ? "…" : money(rodape("compra"))}</span>
                            </span>
                          </td>
                        ) : null}
                        {verVenda ? (
                          <td className="num gestao-prod-sale">
                            <span className="gestao-prod-money">
                              <span className="gestao-prod-rs">R$</span>
                              <span>{aguardandoTotal ? "…" : money(rodape("venda"))}</span>
                            </span>
                          </td>
                        ) : null}
                        {tabelas.map((table) => (
                          <td key={table.id} className="num gestao-prod-sale gestao-prod-table-price" style={{ "--money-ch": `${moneyWidthCh(visible.map((product) => gridPrices[product.id]?.[table.id]))}ch` } as CSSProperties}>
                            {totais.tabelas[table.id] == null ? (
                              <span>—</span>
                            ) : (
                              <span className="gestao-prod-money">
                                <span className="gestao-prod-rs">R$</span>
                                <span>{money(totais.tabelas[table.id])}</span>
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="num pdv-prod-peso">{aguardandoTotal ? "…" : `${money(rodape("peso"))} kg`}</td>
                        <td className="act" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
                )} />
                </BlocoSeguro>
              ) : null}
            </>
          ) : null}

          {/* {tab === "grade" ? (
            <>
              <h2 className="pdv-prod-grade-title">Listagem por Grade</h2>
              {!loading && visible.length === 0 ? (
                <p className="pdv-cad-kicker">Nenhum produto na grade.</p>
              ) : null}
              {!loading && visible.length > 0 ? (
                <div className="pdv-cad-table-wrap pdv-prod-grade-wrap">
                  <table className="pdv-prod-grade-table">
                    <thead>
                      <tr>
                        <th rowSpan={3}>Cod Grade</th>
                        <th rowSpan={3}>Foto</th>
                        <th rowSpan={3}>Loja</th>
                        <th rowSpan={3}>Nome Grade</th>
                        <th rowSpan={3}>Cor</th>
                        <th colSpan={GRADE_SIZES.length * 2}>Tamanho</th>
                        <th rowSpan={3}>Outras Lojas</th>
                      </tr>
                      <tr>
                        {GRADE_SIZES.map((size) => (
                          <th key={size} colSpan={2}>
                            {size}
                          </th>
                        ))}
                      </tr>
                      <tr>
                        {GRADE_SIZES.map((size) => (
                          <Fragment key={size}>
                            <th>P.V.</th>
                            <th>E.A.</th>
                          </Fragment>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((item) => {
                        const sale = Number(item.lojaSalePrice) || 0;
                        const selected = selectedId === item.id || selectedId === item.code;
                        return (
                          <tr
                            key={item.id}
                            ref={selected ? selectedRef : undefined}
                            data-selected={selected ? "true" : undefined}
                            onClick={() => selectProduct(item)}
                          >
                            <td>{item.code}</td>
                            <td>
                              <GradePhotoThumb
                                productId={item.id}
                                photoFileId={item.photoFileId}
                                name={item.name}
                                onOpen={() => setPhotoProduct(item)}
                              />
                            </td>
                            <td>{storeName || "—"}</td>
                            <td className="pdv-prod-grade-name">{item.name}</td>
                            <td>S/C</td>
                            {GRADE_SIZES.map((size) => {
                              const isDefault = size === "S/T";
                              return (
                                <Fragment key={`${item.id}-${size}`}>
                                  <td className="pdv-prod-grade-pv">{formatMoneyRs(isDefault ? sale : 0)}</td>
                                  <td className="pdv-prod-grade-ea">
                                    {isDefault ? String(Number(item.lojaStock) || 0).replace(".", ",") : "0"}
                                  </td>
                                </Fragment>
                              );
                            })}
                            <td>
                              <button
                                className="pdv-prod-grade-plus"
                                type="button"
                                aria-label="Outras Lojas"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectProduct(item, true);
                                }}
                              >
                                <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null} */}

          {tab === "kits" || tab === "grade-beta" ? <div className="pdv-prod-stub" /> : null}

          {showForm && searched && (rows.length > 0 || !loading) ? (
            <p className="pdv-cad-record">
              {total === 0
                ? "Nenhum registro"
                : `Página ${page} de ${pageCount} · ${rows.length} nesta página · ${total} no total`}
            </p>
          ) : null}
          {showForm && searched && pageCount > 1 ? (
            <div className="pdv-prod-toolbar">
              <button
                className="pdv-prod-btn"
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => load(page - 1, applied, true, true)}
              >
                Anterior
              </button>
              <button
                className="pdv-prod-btn"
                type="button"
                disabled={page >= pageCount || loading}
                onClick={() => load(page + 1, applied, true, true)}
              >
                Próxima
              </button>
            </div>
          ) : null}
        </div>
      </section>

      {/* {estoqueProduct ? (
        <EstoqueGradeModal product={estoqueProduct} onClose={() => setEstoqueProduct(null)} />
      ) : null} */}

      {photoProduct ? (
        <PhotoPreview product={photoProduct} onClose={() => setPhotoProduct(null)} />
      ) : null}
      {outras ? (
        <div className="pdv-caixa-confirm" onClick={() => setOutras(null)}>
          <div className="pdv-caixa-confirm-card pdv-prod-ajuste" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h2>Outras lojas</h2>
            <p>{outras.nome}</p>
            <ul>
              {outras.linhas.map((linha) => (
                <li key={linha.id || linha.loja}>
                  <span>{linha.loja}</span>
                  <b>{linha.qtde}</b>
                </li>
              ))}
              <li className="pdv-prod-outras-total">
                <span>Total</span>
                <b>{(() => {
                  const lojas = outras.linhas.filter((linha) => linha.id !== "geral");
                  return lojas.length && lojas.every((linha) => linha.qtde === lojas[0].qtde) ? lojas[0].qtde : lojas.reduce((soma, linha) => soma + (Number(linha.qtde) || 0), 0);
                })()}</b>
              </li>
            </ul>
            <div className="pdv-caixa-confirm-actions">
              <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" onClick={() => setOutras(null)}>Fechar</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function ListPhoto({
  productId,
  photoFileId,
  name,
  onOpen,
}: {
  productId: string;
  photoFileId: string | null;
  name: string;
  onOpen: () => void;
}) {
  const [remota, setRemota] = useState(false);
  const direta = remota ? "" : urlFotoProduto(productId, photoFileId);
  const loaded = useProductPhotoUrl(remota ? photoFileId : null);
  const src = direta || loaded;

  return (
    <button
      type="button"
      className="pdv-prod-grade-photo"
      title={photoFileId ? `Foto de ${name}` : "Sem foto"}
      onClick={(event) => {
        event.stopPropagation();
        if (photoFileId) onOpen();
      }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-contain"
          onError={() => {
            if (!remota) setRemota(true);
          }}
        />
      ) : (
        <span className="text-[11px] text-gray-400">{photoFileId ? "" : "Sem foto"}</span>
      )}
    </button>
  );
}

function PhotoPreview({ product, onClose }: { product: PdvProduct; onClose: () => void }) {
  const src = useProductPhotoUrl(product.photoFileId);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return createPortal(
    <div className="pdv-photo-zoom" role="dialog" aria-modal="true" aria-label={product.name} onClick={onClose}>
      <button type="button" className="pdv-photo-zoom-close" aria-label="Fechar" onClick={onClose}>
        <X size={22} strokeWidth={2.4} aria-hidden="true" />
      </button>
      <figure className="pdv-photo-zoom-frame" onClick={(event) => event.stopPropagation()}>
        {src ? <img src={src} alt={product.name} /> : <p>Carregando foto...</p>}
        <figcaption>{product.name}</figcaption>
      </figure>
    </div>,
    document.body,
  );
}
