import { listCatalog, type CatalogItem } from "../catalog/catalogApi";

export type ProductCategory = {
  id: string;
  code: number;
  name: string;
  parentId?: string;
  grade: string;
  commission: string;
  discount: string;
  profit: string;
  type: string;
  description: string;
  ncmSuggest: boolean;
  ncm: string;
  defaultDiscount: boolean;
  defaultDiscountValue: string;
  active: boolean;
  storePick?: boolean;
  /** Sem o campo salvo, as categorias atuais exigem IMEI ou serial. */
  requireSerial: boolean;
  /** Sem o campo salvo, a categoria aparece em gestão de pedidos. */
  mostraPedido: boolean;
  coverFileId: string | null;
};

export type FlatOption = {
  id: string;
  label: string;
  depth: number;
};

function asBool(value: unknown, fallback = false) {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === "1") return true;
  return fallback;
}

export function categoryFromCatalog(item: CatalogItem): ProductCategory {
  const payload = item.payload;
  const slug = String(payload.slug ?? "").trim() || String(item.code);
  const parentSlug = String(payload.parentSlug ?? "").trim();
  return {
    id: slug,
    code: item.code,
    name: item.name,
    parentId: parentSlug || undefined,
    grade: String(payload.grade ?? "Sem Grade"),
    commission: String(payload.commission ?? "0,00"),
    discount: String(payload.discount ?? "0,00"),
    profit: String(payload.profit ?? "0,00"),
    type: String(payload.type ?? "Produto c/ Controle de Estoque"),
    description: String(payload.description ?? ""),
    ncmSuggest: asBool(payload.ncmSuggest),
    ncm: String(payload.ncm ?? ""),
    defaultDiscount: asBool(payload.defaultDiscount),
    defaultDiscountValue: String(payload.defaultDiscountValue ?? ""),
    active: item.active,
    storePick: asBool(payload.storePick),
    requireSerial: asBool(payload.requireSerial, true),
    mostraPedido: payload.mostraPedido === false || payload.mostraPedido === "false" || payload.mostraPedido === "0" ? false : asBool(payload.mostraPedido, true),
    coverFileId: String(payload.coverFileId || "") || null,
  };
}

export function sortCategoryTree(rows: ProductCategory[]) {
  const byParent = new Map<string | undefined, ProductCategory[]>();
  const ids = new Set(rows.map((item) => item.id));
  rows.forEach((item) => {
    const key = item.parentId && ids.has(item.parentId) ? item.parentId : undefined;
    const list = byParent.get(key) ?? [];
    list.push(item);
    byParent.set(key, list);
  });
  const ordered: ProductCategory[] = [];
  function walk(parentId?: string) {
    (byParent.get(parentId) ?? [])
      .slice()
      .sort((a, b) => a.code - b.code)
      .forEach((item) => {
        ordered.push(item);
        walk(item.id);
      });
  }
  walk(undefined);
  return ordered;
}

export function categoryDepth(row: ProductCategory, all: ProductCategory[]) {
  let depth = 0;
  let current = row.parentId;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    seen.add(current);
    depth += 1;
    current = all.find((item) => item.id === current)?.parentId;
  }
  return depth;
}

export function toFlatOptions(rows: ProductCategory[]): FlatOption[] {
  return sortCategoryTree(rows).map((item) => ({
    id: item.id,
    label: item.name,
    depth: categoryDepth(item, rows),
  }));
}

let cachedCategories: ProductCategory[] | null = null
let loadingCategories: Promise<ProductCategory[]> | null = null

export function clearProductCategoryCache() {
  cachedCategories = null
  loadingCategories = null
}

export async function loadProductCategories(ativo?: boolean) {
  if (ativo !== false && cachedCategories) return cachedCategories
  if (ativo !== false && loadingCategories) return loadingCategories
  const request = listCatalog("product_category", ativo)
    .then((items) => items.map(categoryFromCatalog))
    .then((rows) => {
      if (ativo !== false) cachedCategories = rows
      return rows
    })
    .catch((error) => {
      if (ativo !== false) loadingCategories = null
      throw error
    })
  if (ativo !== false) loadingCategories = request
  return request
}

export function categoryPaths(pathname: string) {
  const office = pathname.startsWith("/gestao/");
  const base = office ? "/gestao/cadastro/categorias" : "/client/produtos/categorias";
  return {
    office,
    list: base,
    create: `${base}/cadastrar`,
    inactive: `${base}/inativas`,
    adjust: `${base}/reajuste`,
    products: office ? "/gestao/cadastro?aba=products" : "/client/produtos",
  };
}

export const OPEN_STORE_CATEGORIES = ["iphone-novos", "iphone-seminovos", "apple-watch", "ipad", "macbook"];

export function isOpenStoreCategory(id: string, name = "") {
  const idSlug = slugifyCategory(id);
  const nameSlug = name ? slugifyCategory(name) : "";
  return OPEN_STORE_CATEGORIES.includes(idSlug) || OPEN_STORE_CATEGORIES.includes(nameSlug);
}

export function openCategoryRank(id: string, name = "") {
  const byId = OPEN_STORE_CATEGORIES.indexOf(slugifyCategory(id));
  if (byId !== -1) return byId;
  return OPEN_STORE_CATEGORIES.indexOf(name ? slugifyCategory(name) : "");
}

export function categoriaMostraNoPedido(
  categoryId: string,
  categoryName: string,
  rows: Array<{ id: string; name: string; code?: number; mostraPedido?: boolean }>,
) {
  const id = String(categoryId || "").trim();
  const name = String(categoryName || "").trim().toLowerCase();
  const row = rows.find((item) =>
    item.id === id
    || item.name.trim().toLowerCase() === name
    || (item.code ? String(item.code) === id : false)
    || (name && item.id.trim().toLowerCase() === name),
  );
  if (!row) return true;
  return row.mostraPedido !== false;
}

export function slugifyCategory(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "categoria";
}
