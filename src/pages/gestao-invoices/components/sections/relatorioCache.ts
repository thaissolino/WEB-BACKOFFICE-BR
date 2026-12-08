import { api } from "../../../../services/api";

type PacoteRelatorio = {
  invoices: any[];
  suppliers: { id: string; name: string }[];
};

let pacote: PacoteRelatorio | null = null;
let voo: Promise<PacoteRelatorio> | null = null;
let catalogo: any[] | null = null;
let vooCatalogo: Promise<any[]> | null = null;
const notas = new Map<string, any>();

export function lerRelatorio() {
  return pacote;
}

export function carregarRelatorio() {
  if (voo) return voo;
  const pedido = Promise.all([api.get("/invoice/report"), api.get("/invoice/supplier")])
    .then(([invoices, suppliers]) => {
      pacote = {
        invoices: Array.isArray(invoices.data) ? invoices.data : [],
        suppliers: Array.isArray(suppliers.data) ? suppliers.data : [],
      };
      return pacote;
    })
    .finally(() => {
      if (voo === pedido) voo = null;
    });
  voo = pedido;
  return pedido;
}

export function lerCatalogo() {
  return catalogo;
}

export function carregarCatalogo() {
  if (catalogo) return Promise.resolve(catalogo);
  if (vooCatalogo) return vooCatalogo;
  const pedido = api
    .get("/invoice/product", { params: { limit: 5000, page: 1 } })
    .then(({ data }) => {
      catalogo = Array.isArray(data) ? data : data.products || [];
      return catalogo;
    })
    .finally(() => {
      if (vooCatalogo === pedido) vooCatalogo = null;
    });
  vooCatalogo = pedido;
  return pedido;
}

export function lerNota(id: string) {
  return notas.get(id) || null;
}

export function guardarNota(nota: any) {
  if (nota?.id) notas.set(nota.id, nota);
}

/** Começa a lista junto com o menu, antes de abrir Relatórios. */
export function aquecerRelatorio() {
  void carregarRelatorio().catch(() => undefined);
  void carregarCatalogo().catch(() => undefined);
}
