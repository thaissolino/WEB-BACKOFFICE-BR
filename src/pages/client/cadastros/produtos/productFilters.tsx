import { FormEvent, ReactNode, useId, useRef, useState } from "react";
import { Check, ChevronDown, Eraser, Filter, LayoutGrid, List, Search, X } from "lucide-react";
import CategorySelect from "./CategorySelect";
import SearchableSelect from "./SearchableSelect";
import { useDismissable } from "./SelectOverlay";
import type { FlatOption } from "./categoryModel";
import { GRADE_COMPARE_OPS, parseMoneyBr, type GradeCompareOp } from "./types";

export const CLIENT_PRODUCT_FILTER_KEY = "pdv-prod-last-filter";
export const CLIENT_PRODUCT_LIST_PAGE_KEY = "pdv-prod-list-page";
export const CLIENT_PRODUCT_RETURN_CODE_KEY = "pdv-prod-return-code";
export const CLIENT_PRODUCT_RETURN_ID_KEY = "pdv-prod-return-id";
export const CLIENT_PRODUCT_OPEN_KEY = "pdv-prod-open";
export const OFFICE_PRODUCT_FILTER_KEY = "gestao-prod-last-filter";

export type CompareFilter = { op: GradeCompareOp; value: string };

export type ProductFacets = {
  brands: string[];
  collections: string[];
  genders: string[];
  suppliers: string[];
};

export type ProductFilters = {
  codProduto: string;
  codBarra: string;
  codGrade: string;
  codFornecedor: string;
  nome: string;
  modelo: string;
  referencia: string;
  categorias: string[];
  marca: string;
  colecao: string;
  genero: string;
  fornecedor: string;
  preco: CompareFilter;
  precoLv: CompareFilter;
  estoque: CompareFilter;
  comEstoque: boolean;
};

const EMPTY_COMPARE: CompareFilter = { op: "Todos", value: "" };

export const EMPTY_PRODUCT_FILTERS: ProductFilters = {
  codProduto: "",
  codBarra: "",
  codGrade: "",
  codFornecedor: "",
  nome: "",
  modelo: "",
  referencia: "",
  categorias: [],
  marca: "",
  colecao: "",
  genero: "",
  fornecedor: "",
  preco: EMPTY_COMPARE,
  precoLv: EMPTY_COMPARE,
  estoque: EMPTY_COMPARE,
  comEstoque: false,
};

const CATALOG_ITEMS = [
  { id: "com-preco", label: "Com Preço de Venda", kind: "ok" as const },
  { id: "com-preco-estoque", label: "Com Preço de Venda e Estoque", kind: "ok" as const },
  { id: "por-grade", label: "Por Grade Com Preço de Venda", kind: "grid" as const },
  { id: "sem-preco", label: "Sem Preço de Venda", kind: "off" as const },
  { id: "sem-preco-estoque", label: "Sem Preço de Venda com Estoque", kind: "off" as const },
  { id: "simplificado", label: "Catálogo Simplificado", kind: "list" as const },
];

export type CatalogoModo = (typeof CATALOG_ITEMS)[number]["id"];

export type FilterableProduct = {
  code?: string;
  barcode?: string;
  supplierCode?: string;
  supplierName?: string;
  name?: string;
  model?: string;
  reference?: string;
  categoryId?: string;
  category?: string;
  brand?: string;
  collection?: string;
  gender?: string;
  salePrice?: number;
  lojaSalePrice?: number;
  priceweightAverage?: number;
};

export function readProductFilters(key: string): ProductFilters {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return EMPTY_PRODUCT_FILTERS;
    const parsed = JSON.parse(raw) as Partial<ProductFilters>;
    return {
      ...EMPTY_PRODUCT_FILTERS,
      ...parsed,
      categorias: Array.isArray(parsed.categorias) ? parsed.categorias : [],
      preco: { ...EMPTY_COMPARE, ...parsed.preco },
      precoLv: { ...EMPTY_COMPARE, ...parsed.precoLv },
      estoque: { ...EMPTY_COMPARE, ...parsed.estoque },
      comEstoque: parsed.comEstoque === true,
    };
  } catch {
    return EMPTY_PRODUCT_FILTERS;
  }
}

function categoryLabel(id: string, options: FlatOption[]) {
  return options.find((item) => item.id === id)?.label ?? id;
}

function matchCompare(op: GradeCompareOp, actual: number, raw: string) {
  if (op === "Todos") return true;
  const expected = parseMoneyBr(raw);
  if (op === "=") return actual === expected;
  if (op === ">") return actual > expected;
  if (op === ">=") return actual >= expected;
  if (op === "<") return actual < expected;
  if (op === "<=") return actual <= expected;
  if (op === "<>") return actual !== expected;
  return true;
}

export const PRODUCT_PAGE_SIZE = 50;

export function categoriasDaBusca(ids: string[], options: FlatOption[] = [], nomes: string[] = []) {
  const saida: string[] = [];
  const por = (valor: string) => {
    const limpo = valor.trim();
    if (limpo && !saida.includes(limpo)) saida.push(limpo);
  };
  for (const id of ids) {
    por(id);
    por(options.find((item) => item && item.id === id)?.label || "");
  }
  for (const nome of nomes) por(nome);
  return saida;
}

export function filtrosDaCategoria(slug: string, nome = ""): ProductFilters {
  const id = slug.trim();
  return {
    ...EMPTY_PRODUCT_FILTERS,
    categorias: id ? [id] : nome.trim() ? [nome.trim()] : [],
  };
}

export function productFilterParams(
  filters: ProductFilters,
  page: number,
  stockField: "loja" | "backoffice",
  extra?: { ativo?: "0" | "1"; order?: "name" | "code"; categoryOptions?: FlatOption[]; categoryNames?: string[] },
) {
  const categorias = categoriasDaBusca(filters.categorias, extra?.categoryOptions, extra?.categoryNames);
  return {
    ativo: extra?.ativo ?? "1",
    page,
    limit: PRODUCT_PAGE_SIZE,
    stockField,
    order: extra?.order,
    codProduto: filters.codProduto || undefined,
    codBarra: filters.codBarra || undefined,
    codGrade: filters.codGrade || undefined,
    codFornecedor: filters.codFornecedor || undefined,
    nome: filters.nome || undefined,
    modelo: filters.modelo || undefined,
    referencia: filters.referencia || undefined,
    categorias: categorias.length ? categorias.join(",") : undefined,
    marca: filters.marca || undefined,
    colecao: filters.colecao || undefined,
    genero: filters.genero || undefined,
    fornecedor: filters.fornecedor || undefined,
    precoOp: filters.preco.op,
    preco: filters.preco.op === "Todos" ? undefined : filters.preco.value,
    estoqueOp: filters.estoque.op,
    estoque: filters.estoque.op === "Todos" ? undefined : filters.estoque.value,
    comEstoque: filters.comEstoque ? "1" : undefined,
    _t: Date.now(),
  };
}

export function productMatchesFilters(
  item: FilterableProduct,
  applied: ProductFilters,
  categoryOptions: FlatOption[],
  stock: number,
) {
  const qNome = applied.nome.trim().toLowerCase();
  const qCode = applied.codProduto.trim();
  const qGrade = applied.codGrade.trim();
  const qBar = applied.codBarra.trim();
  const qForn = applied.codFornecedor.trim().toLowerCase();
  const qModel = applied.modelo.trim().toLowerCase();
  const qRef = applied.referencia.trim().toLowerCase();
  const code = item.code || "";
  const barcode = item.barcode || "";
  if (qCode && !code.includes(qCode)) return false;
  if (qGrade && !code.includes(qGrade)) return false;
  if (qBar && !barcode.includes(qBar)) return false;
  if (qForn && !`${item.supplierCode || ""} ${item.supplierName || ""}`.toLowerCase().includes(qForn)) {
    return false;
  }
  if (qNome && !(item.name || "").toLowerCase().includes(qNome)) return false;
  if (qModel && !(item.model || "").toLowerCase().includes(qModel)) return false;
  if (qRef && !(item.reference || "").toLowerCase().includes(qRef)) return false;
  if (applied.categorias.length > 0) {
    const hit = applied.categorias.some(
      (cat) =>
        item.categoryId === cat ||
        item.category === cat ||
        item.category === categoryLabel(cat, categoryOptions),
    );
    if (!hit) return false;
  }
  if (applied.marca && item.brand !== applied.marca) return false;
  if (applied.colecao && item.collection !== applied.colecao) return false;
  if (applied.genero && item.gender !== applied.genero) return false;
  if (applied.fornecedor && item.supplierName !== applied.fornecedor) return false;
  if (!matchCompare(applied.preco.op, item.salePrice || item.priceweightAverage || 0, applied.preco.value)) {
    return false;
  }
  if (!matchCompare(applied.estoque.op, stock, applied.estoque.value)) return false;
  if (applied.comEstoque && stock <= 0) return false;
  return true;
}

function CompareField({
  label,
  prefix,
  value,
  onChange,
}: {
  label: string;
  prefix?: string;
  value: CompareFilter;
  onChange: (next: CompareFilter) => void;
}) {
  const name = useId();
  return (
    <fieldset className="pdv-prod-more-cmp">
      <legend>{label}</legend>
      <div className="pdv-prod-more-ops">
        {GRADE_COMPARE_OPS.map((op) => (
          <label key={op}>
            <input
              type="radio"
              name={name}
              checked={value.op === op}
              onChange={() => onChange({ ...value, op })}
            />
            {op}
          </label>
        ))}
      </div>
      <div className="pdv-prod-more-amt">
        {prefix ? <span>{prefix}</span> : null}
        <input
          value={value.value}
          onChange={(event) => onChange({ ...value, value: event.target.value })}
          autoComplete="off"
        />
      </div>
    </fieldset>
  );
}

export function ProductFilterForm({
  draft,
  onChange,
  onSubmit,
  onClear,
  onLastFilter,
  categoryOptions,
  showInStock,
  showCatalog = true,
  brands,
  collections,
  genders,
  suppliers,
  busy = false,
  exibirPor,
  onExibirPor,
  filtrosCompletos = false,
  acoes,
  onCatalog,
  catalogBusy = false,
}: {
  draft: ProductFilters;
  onChange: (next: ProductFilters) => void;
  onSubmit: (event: FormEvent) => void;
  onClear: () => void;
  onLastFilter: () => void;
  categoryOptions: FlatOption[];
  showInStock?: boolean;
  showCatalog?: boolean;
  brands: string[];
  collections: string[];
  genders: string[];
  suppliers: string[];
  busy?: boolean;
  exibirPor?: "name" | "code";
  onExibirPor?: (ordem: "name" | "code") => void;
  filtrosCompletos?: boolean;
  acoes?: ReactNode;
  onCatalog?: (modo: CatalogoModo) => void;
  catalogBusy?: boolean;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const catalogRef = useRef<HTMLDivElement>(null);
  const catLabelId = useId();
  useDismissable(catalogOpen, () => setCatalogOpen(false), catalogRef);

  return (
    <form className="pdv-prod-list-form" onSubmit={onSubmit}>
      <div className="pdv-prod-list-grid">
        <label>
          Cód. Produto
          <input
            value={draft.codProduto}
            onChange={(event) => onChange({ ...draft, codProduto: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          Cód. Barra
          <input
            value={draft.codBarra}
            onChange={(event) => onChange({ ...draft, codBarra: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          Cód. Grade:
          <input
            value={draft.codGrade}
            onChange={(event) => onChange({ ...draft, codGrade: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          Cód. Produto Fornecedor
          <input
            value={draft.codFornecedor}
            onChange={(event) => onChange({ ...draft, codFornecedor: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          Nome do produto
          <input
            value={draft.nome}
            onChange={(event) => onChange({ ...draft, nome: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          Modelo
          <input
            value={draft.modelo}
            onChange={(event) => onChange({ ...draft, modelo: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          Referência
          <input
            value={draft.referencia}
            onChange={(event) => onChange({ ...draft, referencia: event.target.value })}
            autoComplete="off"
          />
        </label>
        <label>
          <span id={catLabelId}>Categoria</span>
          <CategorySelect
            multiple
            selected={draft.categorias}
            onChange={(categorias) => onChange({ ...draft, categorias })}
            labelledBy={catLabelId}
            placeholder="Nenhum selecionado"
            options={categoryOptions}
          />
        </label>
      </div>

      {moreOpen ? (
        <div className={onExibirPor && !filtrosCompletos ? "pdv-prod-more pdv-prod-exibir" : "pdv-prod-more"} aria-label="Mais filtros">
          {onExibirPor ? (
            <label>
              Exibir por
              <SearchableSelect
                hideEmpty
                value={exibirPor === "code" ? "Código" : "Nome"}
                options={["Código", "Nome"]}
                onChange={(ordem) => onExibirPor(ordem === "Código" ? "code" : "name")}
              />
            </label>
          ) : null}
          {!onExibirPor || filtrosCompletos ? (
          <>
          <label>
            Marca
            <SearchableSelect
              value={draft.marca}
              onChange={(marca) => onChange({ ...draft, marca })}
              options={brands}
              emptyLabel="Todas"
            />
          </label>
          <label>
            Coleção
            <SearchableSelect
              value={draft.colecao}
              onChange={(colecao) => onChange({ ...draft, colecao })}
              options={collections}
              emptyLabel="Todas"
            />
          </label>
          <label>
            Gênero
            <SearchableSelect
              value={draft.genero}
              onChange={(genero) => onChange({ ...draft, genero })}
              options={genders}
              emptyLabel="Todos"
            />
          </label>
          <label>
            Fornecedor
            <SearchableSelect
              value={draft.fornecedor}
              onChange={(fornecedor) => onChange({ ...draft, fornecedor })}
              options={suppliers}
              emptyLabel="Todos"
            />
          </label>
          <CompareField
            label="Preço"
            prefix="R$"
            value={draft.preco}
            onChange={(preco) => onChange({ ...draft, preco })}
          />
          <CompareField
            label="Preço LV"
            prefix="R$"
            value={draft.precoLv}
            onChange={(precoLv) => onChange({ ...draft, precoLv })}
          />
          <CompareField
            label="Estoque"
            value={draft.estoque}
            onChange={(estoque) => onChange({ ...draft, estoque })}
          />
          </>
          ) : null}
        </div>
      ) : null}

      <div className="pdv-prod-toolbar">
        {showInStock ? (
          <label className="pdv-prod-stock-flag">
            <input
              type="checkbox"
              checked={draft.comEstoque}
              onChange={(event) => onChange({ ...draft, comEstoque: event.target.checked })}
            />
            Exibir com estoque
          </label>
        ) : null}
        <button className="pdv-prod-btn" type="button" onClick={onLastFilter}>
          <Filter size={15} strokeWidth={2.2} aria-hidden="true" />
          Ultimo Filtro
        </button>
        <button className="pdv-prod-btn" type="button" onClick={onClear}>
          <Eraser size={15} strokeWidth={2.2} aria-hidden="true" />
          Limpar
        </button>
        <button
          className="pdv-prod-btn"
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((current) => !current)}
        >
          <ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
          Mais filtros
        </button>
        {showCatalog ? <div className="pdv-prod-catalog-wrap" ref={catalogRef}>
          <button
            className={`pdv-prod-btn pdv-prod-btn-ink${catalogBusy ? " is-busy" : ""}`}
            type="button"
            aria-haspopup="menu"
            aria-expanded={catalogOpen}
            aria-busy={catalogBusy || undefined}
            disabled={catalogBusy}
            onClick={() => setCatalogOpen((current) => !current)}
          >
            {catalogBusy ? <span className="pdv-cad-spin" aria-hidden="true" /> : <List size={15} strokeWidth={2.2} aria-hidden="true" />}
            Catálogo Virtual
          </button>
          {catalogOpen ? (
            <ul className="pdv-prod-catalog-menu" role="menu">
              {CATALOG_ITEMS.map((item) => (
                <li key={item.id} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCatalogOpen(false)
                      onCatalog?.(item.id)
                    }}
                  >
                    {item.kind === "ok" ? <Check size={16} className="pdv-prod-ico-ok" aria-hidden="true" /> : null}
                    {item.kind === "off" ? <X size={16} className="pdv-prod-ico-off" aria-hidden="true" /> : null}
                    {item.kind === "grid" ? <LayoutGrid size={16} aria-hidden="true" /> : null}
                    {item.kind === "list" ? <List size={16} aria-hidden="true" /> : null}
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div> : null}
        {acoes}
        <button className={`pdv-prod-btn pdv-prod-btn-ink${busy ? " is-busy" : ""}`} type="submit" aria-busy={busy || undefined}>
          {busy ? <span className="pdv-cad-spin" aria-hidden="true" /> : <Search size={15} strokeWidth={2.2} aria-hidden="true" />}
          Buscar
        </button>
      </div>
    </form>
  );
}
