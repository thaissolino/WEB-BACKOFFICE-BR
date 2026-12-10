import { api } from "../../services/api";

type Linha = { cost?: number; code?: string; productId?: string; id?: string };
type Venda = { lines?: Linha[] };
type ProdutoCusto = {
  id?: string;
  code?: string;
  costPrice?: number;
  lojaCostPrice?: number;
  lojaCostAverage?: number;
  priceweightAverage?: number;
};

export type OrigemCusto = "estoque" | "loja";

/** Estoque usa o custo da nota. A loja usa a média dela quando existe. */
export function custoConhecido(product: ProdutoCusto | undefined, origem: OrigemCusto = "estoque") {
  if (!product) return 0;
  const cost = Number(product.costPrice) || 0;
  const medio = Number(product.priceweightAverage) || 0;
  const lojaPreco = Number(product.lojaCostPrice) || 0;
  const loja = Number(product.lojaCostAverage) || 0;
  const ordem = origem === "loja" ? [loja, cost, lojaPreco, medio] : [cost, medio, lojaPreco, loja];
  for (const valor of ordem) if (valor > 0) return valor;
  return 0;
}

async function custosDosCodigos(codes: string[], origem: OrigemCusto) {
  const porCodigo = new Map<string, number>();
  const porId = new Map<string, number>();
  for (let inicio = 0; inicio < codes.length; inicio += 150) {
    const lote = codes.slice(inicio, inicio + 150);
    const { data } = await api.get("/clients/products", {
      params: {
        page: "1",
        limit: "800",
        wide: "1",
        todos: "1",
        light: "1",
        exactCodes: "1",
        codProduto: lote.join(","),
      },
    });
    for (const product of (data?.products || []) as ProdutoCusto[]) {
      const custo = custoConhecido(product, origem);
      if (!(custo > 0)) continue;
      const code = String(product.code || "").trim().toUpperCase();
      if (code) porCodigo.set(code, custo);
      if (product.id) porId.set(product.id, custo);
    }
  }
  return { porCodigo, porId };
}

/** Linha gravada com custo 0 passa a usar o custo que o produto ainda tem no cadastro. */
export async function completarCustos<T extends Venda>(sales: T[], origem: OrigemCusto = "estoque"): Promise<T[]> {
  const faltam = new Set<string>();
  for (const sale of sales) {
    for (const line of sale.lines || []) {
      if ((Number(line.cost) || 0) > 0) continue;
      const code = String(line.code || "").trim();
      if (code) faltam.add(code);
    }
  }
  if (!faltam.size) return sales;
  try {
    const mapa = await custosDosCodigos([...faltam], origem);
    return sales.map((sale) => ({
      ...sale,
      lines: (sale.lines || []).map((line) => {
        if ((Number(line.cost) || 0) > 0) return line;
        const code = String(line.code || "").trim().toUpperCase();
        const id = String(line.productId || line.id || "");
        const custo = (code && mapa.porCodigo.get(code)) || (id && mapa.porId.get(id)) || 0;
        return custo > 0 ? { ...line, cost: custo } : line;
      }),
    }));
  } catch {
    return sales;
  }
}
