import { History, Eye, Edit, XIcon, RotateCcw, Check, Loader2, Undo2, AlertTriangle, Printer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../../services/api";
import { carregarCatalogo, guardarNota, lerCatalogo, lerNota } from "./relatorioCache";
import { Product } from "./ProductsTab";
import { ModalAnaliseProduct } from "../modals/ModalAnaliseProduct";
import Swal from "sweetalert2";
import { ProductImeis } from "../ProductImeis";
import {
  calcValorRealUnitario,
  formatProductMoney,
  isBrlSupplierCurrency,
  productCurrencySymbol,
  SupplierCurrency,
} from "../utils/invoiceCurrency";
import { barcodeFromProductCode } from "../utils/productBarcode";
import { formatMoneyBr, parseMoneyBr } from "../../../client/cadastros/produtos/types";

export type exchange = {
  id: string;
  date: Date;
  type: string;
  usd: number;
  rate: number;
  description: string;
  invoiceId: string;
  createdAt: Date;
  updatedAt: Date;
};

export type Carrier = {
  id: string;
  name: string;
  type: string;
  value: number;
  active: boolean;
};
export type InvoiceData = {
  id: string;
  number: string;
  date: string;
  supplierId: string;
  carrierId: string;
  carrier2Id: string;
  taxaSpEs: number;
  amountTaxcarrier: number;
  amountTaxcarrier2: number;
  amountTaxSpEs: number;
  subAmount: number;
  overallValue: number;
  paid: boolean;
  paidDate: string | null;
  paidDollarRate: number | null;
  completed: boolean;
  completedDate: string | null;
  /** Snapshot da % do freteiro no momento da nota (imutável). Quando presente, sobrescreve carrier.value nos cálculos. */
  carrierRateSnapshot?: number | null;
  carrier2RateSnapshot?: number | null;
  products: {
    id: string;
    invoiceId: string;
    productId: string;
    quantity: number;
    value: number;
    weight: number;
    total: number;
    received: boolean;
    analising: boolean;
    receivedQuantity: number;
    quantityAnalizer: number;
    lostQuantity?: number;
    product: {
      id: string;
      name: string;
      code: string;
      priceweightAverage: number;
      weightAverage: number;
      description: string;
      active: boolean;
    };
  }[];
  supplier: {
    id: string;
    name: string;
    phone: string;
    active: boolean;
    currency?: SupplierCurrency;
  };
  carrier: {
    id: string;
    name: string;
    type: string;
    value: number;
    active: boolean;
  };
  carrier2: {
    id: string;
    name: string;
    type: string;
    value: number;
    active: boolean;
  };
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
};

type ProductData = {
  id: string;
  invoiceId: string;
  productId: string;
  quantity: number;
  value: number;
  weight: number;
  total: number;
  received: boolean;
  receivedQuantity: number;
  quantityAnalizer: number;
  product: {
    id: string;
    name: string;
    code: string;
    priceweightAverage: number;
    weightAverage: number;
    description: string;
    active: boolean;
  };
};

function remainingQty(item: {
  quantity: number;
  quantityAnalizer?: number;
  receivedQuantity?: number;
  lostQuantity?: number;
}) {
  return Math.max(
    0,
    item.quantity - (item.quantityAnalizer || 0) - (item.receivedQuantity || 0) - (item.lostQuantity || 0),
  );
}

function remainingTotal(item: {
  value: number;
  quantity: number;
  quantityAnalizer?: number;
  receivedQuantity?: number;
}) {
  return item.value * remainingQty(item);
}

function remainingWeight(item: {
  weight: number;
  quantity: number;
  quantityAnalizer?: number;
  receivedQuantity?: number;
}) {
  return item.weight * remainingQty(item);
}

export function saoPauloDay(value: string) {
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(when);
}

function formatSpDate(value: string) {
  const day = saoPauloDay(value);
  if (!day) return "";
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

function formatSpDateTime(value: string | null) {
  if (!value) return "—";
  const when = new Date(value);
  const day = saoPauloDay(value);
  if (Number.isNaN(when.getTime()) || !day) return "—";
  const [year, month, date] = day.split("-");
  const hora = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(when);
  return `${date}/${month}/${year} ${hora}`;
}

type ReceiptPrintEntry = {
  id: string;
  date: string;
  quantity: number;
  invoiceId: string;
  invoiceNumber: string;
  supplierName: string;
  productName: string;
  productCode: string;
  operator?: string;
  labelPrintedAt?: string | null;
};

type LabelRow = {
  key: string;
  date: string;
  invoiceId: string;
  invoiceNumber: string;
  supplierName: string;
  operator: string;
  quantity: number;
  items: { code: string; name: string; quantity: number }[];
  historyIds: string[];
  printedAt: string;
};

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

type LabelPdf = {
  setFillColor: (r: number, g: number, b: number) => void;
  setDrawColor: (r: number, g: number, b: number) => void;
  setTextColor: (r: number, g: number, b: number) => void;
  setLineWidth: (w: number) => void;
  setFont: (name: string, style: string) => void;
  setFontSize: (size: number) => void;
  getTextWidth: (text: string) => number;
  text: (text: string, x: number, y: number, options?: { angle?: number; align?: "left" | "center" | "right" }) => void;
  rect: (x: number, y: number, w: number, h: number, style?: string) => void;
  roundedRect: (x: number, y: number, w: number, h: number, rx: number, ry: number, style?: string) => void;
};

const PAGE_W = 100;
const PAGE_H = 30;
const LABEL_W = 42;
const COLS = [
  { x: 4, w: LABEL_W },
  { x: 54, w: LABEL_W },
];
const ROW_Y = [2];

function code128Symbols(value: string) {
  const digits = value.replace(/\D/g, "");
  const payload = digits.length % 2 === 0 ? digits : `0${digits}`;
  const codes = [105];
  for (let index = 0; index < payload.length; index += 2) {
    codes.push(Number(payload.slice(index, index + 2)));
  }
  let checksum = codes[0];
  for (let index = 1; index < codes.length; index += 1) checksum += codes[index] * index;
  codes.push(checksum % 103, 106);
  return codes;
}

function drawCode128(doc: LabelPdf, value: string, x: number, y: number, barHeight: number, moduleWidth: number) {
  let cursor = x;
  doc.setFillColor(0, 0, 0);
  code128Symbols(value).forEach((code) => {
    const pattern = CODE128_PATTERNS[code];
    let bar = true;
    for (const width of pattern) {
      const span = Number(width) * moduleWidth;
      if (bar) doc.rect(cursor, y, span, barHeight, "F");
      cursor += span;
      bar = !bar;
    }
  });
  return cursor;
}

function barcodeModules(value: string) {
  return code128Symbols(value).reduce((total, code) => {
    return total + CODE128_PATTERNS[code].split("").reduce((sum, part) => sum + Number(part), 0);
  }, 0);
}

function drawEntryLabel(doc: LabelPdf, data: { code: string; name: string }, x: number, y: number, width: number) {
  const barcode = barcodeFromProductCode(data.code);
  const product = (data.name || "Produto").toUpperCase();
  const maxBar = width - 6;
  const moduleWidth = Math.min(0.33, maxBar / Math.max(1, barcodeModules(barcode)));
  const symbolWidth = barcodeModules(barcode) * moduleWidth;
  const barHeight = 11;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.roundedRect(x + 0.6, y + 0.6, width - 1.2, 25, 1.2, 1.2, "S");

  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  let nameSize = 9.5;
  doc.setFontSize(nameSize);
  while (nameSize > 6 && doc.getTextWidth(product) > width - 4) {
    nameSize -= 0.5;
    doc.setFontSize(nameSize);
  }
  doc.text(product, x + width / 2, y + 6, { align: "center" });

  const barY = y + 8;
  drawCode128(doc, barcode, x + (width - symbolWidth) / 2, barY, barHeight, moduleWidth);

  doc.setFont("courier", "bold");
  doc.setFontSize(9);
  doc.text(barcode, x + width / 2, y + 23.6, { align: "center" });
}

type InvoiceHistoryReportProps = {
  invoiceHistory: InvoiceData[];
  setInvoiceHistory: React.Dispatch<React.SetStateAction<InvoiceData[]>>;
  printTable?: boolean;
  printInvoiceIds?: string[];
  reprint?: boolean;
  listReady?: boolean;
  seedEntries?: ReceiptPrintEntry[];
  onReload?: () => void;
  onLabelsPrinted?: (row: { invoiceId: string; invoiceNumber: string; day?: string; historyIds?: string[] }) => void | Promise<void>;
  mostrarConclusao?: boolean;
  invoicesReady?: boolean;
};

const CORES_CONHECIDAS = [
  "SPACE GRAY",
  "SPACE GREY",
  "SPACE BLACK",
  "STARLIGHT",
  "MIDNIGHT",
  "ULTRAMARINE",
  "NATURAL TITANIUM",
  "BLACK TITANIUM",
  "WHITE TITANIUM",
  "DESERT TITANIUM",
  "PRETO",
  "BRANCO",
  "AZUL",
  "ROSA",
  "VERDE",
  "LARANJA",
  "ROXO",
  "NATURAL",
  "DOURADO",
  "PRATA",
  "GRAFITE",
  "ROSE",
  "PINK",
  "GOLD",
  "SILVER",
  "BLUE",
  "GREEN",
  "PURPLE",
  "BLACK",
  "WHITE",
  "YELLOW",
  "AMARELO",
  "BEGE",
  "BORDO VINHO",
  "VINHO BORDO",
  "DEEP BURGUNDY",
  "BURGUNDY",
  "BURGUNDY RED",
  "BORDO",
  "VINHO",
].sort((a, b) => b.length - a.length);

function rotuloDaCor(cor: string) {
  const chave = nomeLimpo(cor);
  if (
    chave === "BORDO VINHO" ||
    chave === "VINHO BORDO" ||
    chave === "DEEP BURGUNDY" ||
    chave === "BURGUNDY" ||
    chave === "BURGUNDY RED" ||
    chave === "BORDO" ||
    chave === "VINHO"
  ) {
    return "BORDO";
  }
  return cor;
}

function nomeLimpo(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function idsDasTabelas(
  tables: Array<{ id: string; slug?: string; name?: string; isDefault?: boolean }>
) {
  const nome = (value: string | undefined) =>
    String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  const padrao = tables.find((table) => table.isDefault || nome(table.slug) === "padrao" || nome(table.name) === "padrao");
  const lojas = tables.find((table) => nome(table.slug) === "lojas" || nome(table.name) === "lojas");
  return { padrao: padrao?.id || "", lojas: lojas?.id || "" };
}

function familiaDaCor(name: string) {
  const limpo = nomeLimpo(name);
  for (const cor of CORES_CONHECIDAS) {
    if (limpo.endsWith(` ${cor}`)) {
      return { familia: limpo.slice(0, -cor.length).trim(), cor: rotuloDaCor(cor) };
    }
  }
  const partes = limpo.split(" ").filter(Boolean);
  if (partes.length < 3) return null;
  return { familia: partes.slice(0, -1).join(" "), cor: partes[partes.length - 1] };
}

export function InvoiceHistoryReport({
  invoiceHistory: invoices,
  setInvoiceHistory: setInvoices,
  printTable = false,
  printInvoiceIds,
  reprint = false,
  listReady = true,
  seedEntries,
  onReload,
  onLabelsPrinted,
  mostrarConclusao = false,
  invoicesReady = true,
}: InvoiceHistoryReportProps) {
  const [receiptHistoryModal, setReceiptHistoryModal] = useState<{
    open: boolean;
    invoiceProductId: string | null;
    productName: string;
  }>({
    open: false,
    invoiceProductId: null,
    productName: "",
  });
  const [receiptHistory, setReceiptHistory] = useState<{
    grouped: Array<{ date: string; quantity: number; entries: any[] }>;
    all: any[];
    totalReceivedFromInvoice?: number;
    invoiceNumber?: string;
  }>({ grouped: [], all: [] });
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [receiptEntries, setReceiptEntries] = useState<ReceiptPrintEntry[]>([]);
  const [receiptLoading, setReceiptLoading] = useState(printTable);
  const [receiptReload, setReceiptReload] = useState(0);
  const [etiquetaList, setEtiquetaList] = useState<LabelRow | null>(null);
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [viewingEntry, setViewingEntry] = useState<any | null>(null);
  // const [invoices, setInvoices] = useState<InvoiceData[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [products, setProducts] = useState<Product[]>(() => (lerCatalogo() || []) as Product[]);
  const [carregandoNota, setCarregandoNota] = useState(false);
  const notaAberta = useRef("");
  const notaVersao = useRef(0);
  const productsRef = useRef(products);
  productsRef.current = products;
  const [saleDrafts, setSaleDrafts] = useState<Record<string, { sale: string; lojas: string }>>({});
  const [priceTableIds, setPriceTableIds] = useState({ padrao: "", lojas: "" });
  const [coresAlvo, setCoresAlvo] = useState<{ productId: string; nome: string } | null>(null);
  const [coresMarcadas, setCoresMarcadas] = useState<Record<string, boolean>>({});
  const [aplicandoCores, setAplicandoCores] = useState(false);
  const [coresAviso, setCoresAviso] = useState("");
  const [selectedInvoice, setSelectedInvoiceRaw] = useState<InvoiceData | null>(null);

  // Imutabilidade da % do freteiro: ao selecionar uma nota, aplica o snapshot
  // congelado (quando existir) sobre carrier.value / carrier2.value, para que
  // todos os cálculos e exibições deste relatório usem a % da época da nota,
  // e não a % atual do cadastro do freteiro.
  const setSelectedInvoice = (inv: InvoiceData | null) =>
    setSelectedInvoiceRaw(
      inv
        ? {
            ...inv,
            carrier: inv.carrier
              ? { ...inv.carrier, value: inv.carrierRateSnapshot ?? inv.carrier.value }
              : inv.carrier,
            carrier2: inv.carrier2
              ? { ...inv.carrier2, value: inv.carrier2RateSnapshot ?? inv.carrier2.value }
              : inv.carrier2,
          }
        : null
    );
  const [, setIsSaving] = useState(false);
  const [isSavingId, setIsSavingId] = useState("");
  const [exchanges, setExchangeResponse] = useState<exchange[]>([]);
  const [selectedProductToAnalyze, setSelectedProductToAnalyze] = useState<ProductData | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const itemsPerPage = 25;
  const pageSize = printTable ? 25 : itemsPerPage;

  const fetchInvoicesAndSuppliers = async () => {
    try {
      if (!printTable) setLoading(true);
      const [invoiceResponse, supplierResponse, productsResponse, exchangeResponse] = await Promise.all([
        api.get("/invoice/get"),
        api.get("/invoice/supplier"),
        api.get("/invoice/product", { params: { limit: 5000, page: 1 } }),
        api.get("/invoice/exchange-records"),
      ]);
      setExchangeResponse(exchangeResponse.data);
      // O backend agora retorna { products: [...], totalProducts: ..., page: ..., limit: ..., totalPages: ... }
      setProducts(Array.isArray(productsResponse.data) ? productsResponse.data : productsResponse.data.products || []);
      setInvoices(invoiceResponse.data);
      setSuppliers(supplierResponse.data);
    } catch (error) {
      console.error("Erro ao buscar dados:", error);
    } finally {
      if (!printTable) setLoading(false);
    }
  };
  useEffect(() => {
    if (!isModalOpen) return;
    let cancel = false;
    if (!products.length) {
      carregarCatalogo()
        .then((lista) => {
          if (!cancel) setProducts(lista);
        })
        .catch(() => undefined);
    }
    if (!exchanges.length) {
      api
        .get("/invoice/exchange-records")
        .then(({ data }) => {
          if (!cancel) setExchangeResponse(Array.isArray(data) ? data : []);
        })
        .catch(() => undefined);
    }
    return () => {
      cancel = true;
    };
    // carrega catálogo e câmbio só quando a nota abre
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isModalOpen]);

  useEffect(() => {
    setCurrentPage(0);
  }, [printTable]);

  const precosChave = selectedInvoice
    ? [
        ...new Set(
          selectedInvoice.products
            .filter((item) => item.analising && item.quantityAnalizer > 0)
            .map((item) => item.productId)
        ),
      ].join(",")
    : "";

  useEffect(() => {
    if (!selectedInvoice) {
      setSaleDrafts({});
      setCoresAlvo(null);
      return;
    }
    const ids = precosChave ? precosChave.split(",") : [];
    if (!ids.length) return;
    let cancel = false;
    Promise.all([
      api.get("/clients/price-tables"),
      api.get("/clients/price-tables/grid", { params: { ids: precosChave } }),
    ])
      .then(([tablesRes, gridRes]) => {
        if (cancel) return;
        const tabelas = idsDasTabelas(tablesRes.data?.tables || []);
        setPriceTableIds(tabelas);
        const prices = (gridRes.data?.prices || []) as Array<{
          productId: string;
          priceTableId: string;
          price: number;
        }>;
        const sales = new Map(
          ((gridRes.data?.sales || []) as Array<{ productId: string; salePrice: number }>).map((row) => [
            String(row.productId),
            Number(row.salePrice) || 0,
          ])
        );
        const precoTabela = (productId: string, tableId: string) => {
          if (!tableId) return null;
          const row = prices.find((item) => item.productId === productId && item.priceTableId === tableId);
          return row ? Number(row.price) : null;
        };
        const vazio = (valor?: string) => !valor || parseMoneyBr(valor) <= 0;
        setSaleDrafts((current) => {
          const next = { ...current };
          for (const id of ids) {
            const vendaTabela = precoTabela(id, tabelas.padrao);
            const lojasTabela = precoTabela(id, tabelas.lojas);
            const venda = vendaTabela != null && vendaTabela > 0 ? vendaTabela : sales.get(id) || 0;
            const lojas = lojasTabela != null && lojasTabela > 0 ? lojasTabela : 0;
            const atual = current[id];
            next[id] = {
              sale: atual && !vazio(atual.sale) ? atual.sale : venda > 0 ? formatMoneyBr(venda) : "",
              lojas: atual && !vazio(atual.lojas) ? atual.lojas : lojas > 0 ? formatMoneyBr(lojas) : "",
            };
          }
          return next;
        });
      })
      .catch((error) => {
        console.error("Erro ao carregar preços de venda:", error);
      });
    return () => {
      cancel = true;
    };
    // recarrega quando os produtos da análise chegam; não enquanto a pessoa digita
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInvoice?.id, precosChave]);

  async function gravarPrecosDaAnalise(productIds: string[]) {
    const unique = [...new Set(productIds.filter(Boolean))];
    if (!unique.length) return;
    let tabelas = priceTableIds;
    if (!tabelas.padrao && !tabelas.lojas) {
      const { data } = await api.get("/clients/price-tables");
      tabelas = idsDasTabelas(data?.tables || []);
      setPriceTableIds(tabelas);
    }
    if (!tabelas.padrao && !tabelas.lojas) {
      throw new Error("Tabelas de preço não encontradas.");
    }
    await Promise.all(
      unique.map(async (productId) => {
        const draft = saleDrafts[productId];
        if (!draft) return;
        const prices: Array<{ priceTableId: string; price: number | null }> = [];
        if (tabelas.padrao) {
          prices.push({ priceTableId: tabelas.padrao, price: parseMoneyBr(draft.sale) });
        }
        if (tabelas.lojas) {
          prices.push({ priceTableId: tabelas.lojas, price: parseMoneyBr(draft.lojas) });
        }
        if (!prices.length) return;
        await api.put(`/clients/products/${productId}/table-prices`, { prices });
      })
    );
    setProducts((current) =>
      current.map((product) => {
        const draft = saleDrafts[product.id];
        if (!draft || !unique.includes(product.id)) return product;
        return { ...product, salePrice: parseMoneyBr(draft.sale) };
      })
    );
  }

  const coresIrmas = useMemo(() => {
    if (!coresAlvo) return [];
    const base = familiaDaCor(coresAlvo.nome);
    if (!base) return [];
    return products
      .filter((item) => item.id !== coresAlvo.productId && item.active !== false)
      .map((item) => ({ item, parte: familiaDaCor(item.name) }))
      .filter((row) => row.parte?.familia === base.familia)
      .map((row) => ({
        id: row.item.id,
        code: row.item.code,
        name: row.item.name,
        cor: row.parte?.cor || row.item.name,
      }))
      .sort((a, b) => a.cor.localeCompare(b.cor, "pt-BR"));
  }, [coresAlvo, products]);

  async function aplicarPrecoNasCores() {
    if (!coresAlvo || aplicandoCores) return;
    const draft = saleDrafts[coresAlvo.productId];
    const ids = coresIrmas.filter((item) => coresMarcadas[item.id]).map((item) => item.id);
    if (!draft || !ids.length) return;
    setAplicandoCores(true);
    setCoresAviso("");
    try {
      let tabelas = priceTableIds;
      if (!tabelas.padrao && !tabelas.lojas) {
        const { data } = await api.get("/clients/price-tables");
        tabelas = idsDasTabelas(data?.tables || []);
        setPriceTableIds(tabelas);
      }
      if (!tabelas.padrao && !tabelas.lojas) {
        setCoresAviso("Não achei a tabela Padrão nem a tabela Lojas.");
        return;
      }
      const prices: Array<{ priceTableId: string; price: number | null }> = [];
      if (tabelas.padrao) prices.push({ priceTableId: tabelas.padrao, price: parseMoneyBr(draft.sale) });
      if (tabelas.lojas) prices.push({ priceTableId: tabelas.lojas, price: parseMoneyBr(draft.lojas) });
      await Promise.all(ids.map((productId) => api.put(`/clients/products/${productId}/table-prices`, { prices })));
      setSaleDrafts((current) => {
        const next = { ...current };
        for (const id of ids) next[id] = { sale: draft.sale, lojas: draft.lojas };
        return next;
      });
      setProducts((current) =>
        current.map((product) => (ids.includes(product.id) ? { ...product, salePrice: parseMoneyBr(draft.sale) } : product))
      );
      setCoresAlvo(null);
      setCoresMarcadas({});
    } catch (error) {
      console.error("Erro ao aplicar preço nas cores:", error);
      setCoresAviso("Não foi possível gravar o preço nessas cores.");
    } finally {
      setAplicandoCores(false);
    }
  }

  useEffect(() => {
    if (!isModalOpen || !etiquetaList) return;
    const timer = window.setTimeout(() => {
      document.getElementById("etiqueta-recebidos")?.scrollIntoView({ block: "start" });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isModalOpen, etiquetaList]);

  useEffect(() => {
    if (!printTable) return;
    if (seedEntries) {
      setReceiptEntries(seedEntries);
      setReceiptLoading(false);
      return;
    }
    let cancel = false;
    setReceiptLoading(true);
    api
      .get("/invoice/receipt-history")
      .then(({ data }) => {
        if (cancel) return;
        const grouped = Array.isArray(data?.grouped) ? data.grouped : [];
        const entries = grouped.flatMap((group: { entries?: ReceiptPrintEntry[] }) => group.entries || []);
        setReceiptEntries(entries);
      })
      .catch(() => {
        if (!cancel) setReceiptEntries([]);
      })
      .finally(() => {
        if (!cancel) setReceiptLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [printTable, receiptReload, seedEntries]);

  const printRows = useMemo(() => {
    const rows = new Map<string, LabelRow>();
    for (const entry of receiptEntries) {
      if (reprint ? !entry.labelPrintedAt : entry.labelPrintedAt) continue;
      const day = saoPauloDay(entry.date);
      if (!day) continue;
      const name = entry.productName || "Produto";
      const code = entry.productCode || "—";
      const key = `${entry.invoiceId || entry.invoiceNumber}|${day}`;
      if (printInvoiceIds && !printInvoiceIds.includes(entry.invoiceId) && !printInvoiceIds.includes(entry.invoiceNumber)) {
        continue;
      }
      const quantity = Math.max(0, Math.round(Number(entry.quantity) || 0));
      const operator = entry.operator || "—";
      const current = rows.get(key);
      if (!current) {
        rows.set(key, {
          key,
          date: entry.date,
          invoiceId: entry.invoiceId,
          invoiceNumber: entry.invoiceNumber,
          supplierName: entry.supplierName || "—",
          operator,
          quantity,
          items: [{ code, name, quantity }],
          historyIds: entry.id ? [entry.id] : [],
          printedAt: entry.labelPrintedAt || "",
        });
        continue;
      }
      current.quantity += quantity;
      if (operator !== "—" && !current.operator.split(", ").includes(operator)) {
        current.operator = current.operator === "—" ? operator : `${current.operator}, ${operator}`;
      }
      if (new Date(entry.date).getTime() > new Date(current.date).getTime()) current.date = entry.date;
      if (entry.labelPrintedAt && entry.labelPrintedAt > current.printedAt) current.printedAt = entry.labelPrintedAt;
      const same = current.items.find((item) => item.name === name && item.code === code);
      if (same) same.quantity += quantity;
      else current.items.push({ code, name, quantity });
      if (entry.id && !current.historyIds.includes(entry.id)) current.historyIds.push(entry.id);
    }
    const invoiceNumber = (value: string) => {
      const parsed = Number(String(value).replace(/\D/g, ""));
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const dayOf = (value: string) => saoPauloDay(value);
    const momentOf = (row: LabelRow) => (reprint ? row.printedAt || row.date : row.date);
    return Array.from(rows.values()).sort((a, b) => {
      const byDay = dayOf(momentOf(b)).localeCompare(dayOf(momentOf(a)));
      if (byDay) return byDay;
      const byTime = new Date(momentOf(b)).getTime() - new Date(momentOf(a)).getTime();
      if (byTime) return byTime;
      const byNumber = invoiceNumber(b.invoiceNumber) - invoiceNumber(a.invoiceNumber);
      if (byNumber) return byNumber;
      return a.key.localeCompare(b.key);
    });
  }, [receiptEntries, printInvoiceIds, reprint]);

  useEffect(() => {
    setPicked((current) => current.filter((key) => printRows.some((row) => row.key === key)));
  }, [printRows]);

  const getStatusText = (invoice: InvoiceData) => {
    console.log(invoice);
    if (invoice.labelsPrintedAt && invoice.completed && invoice.paid) return "Impressa";
    if (invoice.completed && invoice.paid) return "Concluída";
    if (!invoice.completed && invoice.paid) return "Pago";
    return "Pendente";
  };

  const getStatusClass = (invoice: InvoiceData) => {
    if (invoice.labelsPrintedAt && invoice.completed && invoice.paid) return "bg-teal-100 text-teal-800";
    if (invoice.completed && invoice.paid) return "bg-blue-100 text-blue-800";
    if (!invoice.completed && invoice.paid) return "bg-green-100 text-green-800";
    return "bg-yellow-100 text-yellow-800";
  };

  function notaLeve(atual: InvoiceData, completa: InvoiceData): InvoiceData {
    const total = completa.products?.reduce((sum, product) => sum + (Number(product.total) || 0), 0) || 0;
    return {
      ...atual,
      ...completa,
      supplier: completa.supplier || atual.supplier,
      carrier: completa.carrier || atual.carrier,
      carrier2: completa.carrier2 || atual.carrier2,
      user: completa.user || atual.user,
      products: [{ total } as InvoiceData["products"][number]],
    };
  }

  async function atualizarNota(id: string) {
    const { data } = await api.get(`/invoice/get/${id}`);
    if (!data?.id) return null;
    guardarNota(data);
    setInvoices((current) => current.map((item) => (item.id === id ? notaLeve(item, data) : item)));
    return data as InvoiceData;
  }

  const openModal = (invoice: InvoiceData, editMode: boolean) => {
    // Pendente (não paga) e concluída ficam somente leitura.
    const canEdit = Boolean(editMode && invoice.paid && !invoice.completed);
    setIsEditMode(canEdit);
    notaAberta.current = invoice.id;
    const versao = ++notaVersao.current;
    const pronta = invoice.products?.[0]?.id ? invoice : (lerNota(invoice.id) as InvoiceData | null);
    if (pronta?.products?.[0]?.id) {
      setCarregandoNota(false);
      setSelectedInvoice(pronta);
      setIsModalOpen(true);
    } else {
      setSelectedInvoice({ ...invoice, products: [] });
      setCarregandoNota(true);
      setIsModalOpen(true);
    }
    api
      .get(`/invoice/get/${invoice.id}`)
      .then(({ data }) => {
        if (versao !== notaVersao.current) return;
        if (!data?.id || notaAberta.current !== data.id) return;
        guardarNota(data);
        setSelectedInvoice(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (notaAberta.current === invoice.id) setCarregandoNota(false);
      });
  };

  async function printLabels(rows: LabelRow[]) {
    if (!rows.length) return;
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: [PAGE_W, PAGE_H], orientation: "landscape" });
    let slotIndex = 0;
    for (const row of rows) {
      const grouped = new Map<string, { code: string; name: string; quantity: number }>();
      row.items.forEach((item) => {
        const code = item.code || "—";
        const name = item.name || "Produto";
        const key = `${code}::${name}`;
        const quantity = Math.max(0, Math.round(Number(item.quantity) || 0));
        const current = grouped.get(key);
        if (current) current.quantity += quantity;
        else grouped.set(key, { code, name, quantity });
      });
      const labels = grouped.size ? Array.from(grouped.values()) : [{ code: "—", name: "Produto", quantity: 1 }];
      for (const item of labels) {
        const copies = Math.max(1, Math.round(Number(item.quantity) || 0));
        for (let copy = 0; copy < copies; copy += 1) {
          if (slotIndex > 0 && slotIndex % 2 === 0) doc.addPage([PAGE_W, PAGE_H], "landscape");
          const column = COLS[slotIndex % 2];
          const y = ROW_Y[0];
          drawEntryLabel(doc as unknown as LabelPdf, item, column.x, y, column.w);
          slotIndex += 1;
        }
      }
    }
    const url = URL.createObjectURL(doc.output("blob"));
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;";
    frame.onload = () => {
      window.setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch (error) {
          console.error("Erro ao imprimir etiquetas:", error);
          window.open(url, "_blank");
        }
      }, 300);
    };
    frame.src = url;
    document.body.appendChild(frame);
    window.setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 10 * 60 * 1000);
    const failed: string[] = [];
    for (const row of rows) {
      const day = row.key.slice(row.key.indexOf("|") + 1);
      try {
        await onLabelsPrinted?.({
          invoiceId: row.invoiceId,
          invoiceNumber: row.invoiceNumber,
          day: reprint || !day ? undefined : day,
          historyIds: row.historyIds,
        });
        if (!reprint && day) {
          setReceiptEntries((current) =>
            current.map((entry) => {
              const entryDay = saoPauloDay(entry.date);
              if (!entryDay || entry.labelPrintedAt) return entry;
              const sameInvoice =
                (row.invoiceId && entry.invoiceId === row.invoiceId) ||
                String(entry.invoiceNumber) === String(row.invoiceNumber);
              return sameInvoice && entryDay === day
                ? { ...entry, labelPrintedAt: new Date().toISOString() }
                : entry;
            }),
          );
        }
      } catch (error) {
        console.error("Erro ao marcar a linha impressa:", error);
        failed.push(row.invoiceNumber || row.key);
      }
    }
    setPicked((current) => current.filter((key) => rows.some((row) => row.key === key && failed.includes(row.invoiceNumber || row.key))));
    setReceiptReload((value) => value + 1);
    if (failed.length) {
      void Swal.fire({
        icon: "warning",
        title: "Atenção",
        text: `Não foi possível marcar: ${failed.join(", ")}. As outras ficam impressas.`,
        confirmButtonText: "OK",
      });
    }
  }

  const UndoInvoicePaid = (idInvoice: string) => {
    if (!idInvoice) return;

    Swal.fire({
      title: "Tem certeza?",
      text: "Você não poderá reverter isso!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sim, estornar!",
      cancelButtonText: "Cancelar",
      customClass: {
        confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
        cancelButton: "bg-gray-300 text-gray-800 hover:bg-gray-400 px-4 py-2 rounded font-semibold",
      },
    }).then((result) => {
      if (result.isConfirmed) {
        api
          .post(`/invoice/return-paid`, {
            idInvoice: idInvoice,
          })
          .then(() => {
            fetchInvoicesAndSuppliers();
            // Disparar evento customizado para atualizar outras abas
            window.dispatchEvent(new CustomEvent("invoiceUpdated"));
            Swal.fire({
              icon: "success",
              title: "Estornado!",
              text: "Invoice estornada com sucesso.",
              confirmButtonText: "Ok",
              buttonsStyling: false,
              customClass: {
                confirmButton: "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
              },
            });
          })
          .catch((error) => {
            console.error("Erro ao deletar invoice:", error);
            Swal.fire({
              icon: "error",
              title: "Error ",
              text: "Erro ao estornar invoice. Tente novamente.",
              confirmButtonText: "Ok",
              buttonsStyling: false,
              customClass: {
                confirmButton: "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
              },
            });
          });
      }
    });
  };

  const closeModal = () => {
    notaAberta.current = "";
    setIsModalOpen(false);
    setSelectedInvoice(null);
    setIsEditMode(false);
    setIsSavingId("");
    setSelectedProductToAnalyze(null);
    setEtiquetaList(null);
    setCarregandoNota(false);
  };

  useEffect(() => {
    if (!isModalOpen && !receiptHistoryModal.open && !viewingEntry) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (coresAlvo) {
        setCoresAlvo(null);
        return;
      }
      if (selectedProductToAnalyze) return;
      event.preventDefault();
      if (viewingEntry) {
        setViewingEntry(null);
        return;
      }
      if (receiptHistoryModal.open) {
        setReceiptHistoryModal({ open: false, invoiceProductId: null, productName: "" });
        return;
      }
      closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isModalOpen, receiptHistoryModal.open, viewingEntry, selectedProductToAnalyze, coresAlvo]);

  const lineName = (line: InvoiceData["products"][number]) =>
    line.product?.name || products.find((item) => item.id === line.productId)?.name || "";

  const listQuantity = (line: InvoiceData["products"][number]) => {
    if (!etiquetaList) return null;
    const found = etiquetaList.items.find((item) => item.name === lineName(line));
    return found ? found.quantity : null;
  };

  const getShippingTypeText = (type: string) => {
    switch (type) {
      case "percentage":
        return "%";
      case "perKg":
        return "$/kg";
      case "perUnit":
        return "$/un";
      default:
        return type;
    }
  };

  const shippingStrategies: Record<string, (carrierSelectedType: Carrier, item: any) => number> = {
    percentage: (carrierSelectedType, item) => item.value * (carrierSelectedType.value / 100),
    perKg: (carrierSelectedType, item) => item.weight * carrierSelectedType.value,
    perUnit: (carrierSelectedType, item) => carrierSelectedType.value,
  };

  const taxInvoice = exchanges.find((item) => item.invoiceId === selectedInvoice?.id);
  const supplierCurrency = selectedInvoice?.supplier?.currency;
  const isBrlSupplier = isBrlSupplierCurrency(supplierCurrency);
  const moneySymbol = productCurrencySymbol(supplierCurrency);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeModal();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- closeModal is stable for Escape handler
  }, []);

  const handleReturnToPending = async (product: ProductData) => {
    try {
      setIsSavingId(product.id);
      setIsSaving(true);

      await api.patch("/invoice/update/product", {
        idProductInvoice: product.id,
        bodyupdate: {
          analising: false,
          quantityAnalizer: 0,
        },
      });

      const updated = await atualizarNota(product.invoiceId);
      setSelectedInvoice(updated);
    } catch (err) {
      console.error("Erro ao devolver produto para pendente", err);
    } finally {
      setIsSaving(false);
      setIsSavingId("");
    }
  };

  const totaisValor = useMemo(() => {
    let usd = 0;
    let brl = 0;
    let temUsd = false;
    let temBrl = false;
    for (const invoice of invoices) {
      const total = invoice.products?.reduce((sum, product) => sum + (Number(product.total) || 0), 0) || 0;
      if (isBrlSupplierCurrency(invoice.supplier?.currency)) {
        brl += total;
        temBrl = true;
      } else {
        usd += total;
        temUsd = true;
      }
    }
    return { usd, brl, temUsd, temBrl };
  }, [invoices]);

  return (
    <div className="mt-8 min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <h2 className="text-xl w-full justify-between items-center flex flex-row font-semibold mb-4 border-b px-6 pt-4 pb-2 text-blue-700">
        <div className="flex justify-center items-center gap-3">
          <History className="mr-2 inline" size={18} />
          {printTable ? (reprint ? "Impressas" : "Gerar etiquetas") : "Histórico de Invoices"}
          {printTable ? (
            <button
              type="button"
              data-allow-click
              className="iv-imprimir px-3 py-1 text-sm"
              disabled={!picked.length}
              onClick={() => printLabels(printRows.filter((row) => picked.includes(row.key)))}
            >
              Imprimir selecionadas{picked.length ? ` (${picked.length})` : ""}
            </button>
          ) : null}
        </div>
        <button
          onClick={() => {
            if (printTable) {
              if (onReload) onReload();
              else setReceiptReload((value) => value + 1);
            }
            else if (onReload) onReload();
            else fetchInvoicesAndSuppliers();
          }}
          className="flex justify-center items-center"
        >
          <RotateCcw className="mr-2 inline" size={24} />
        </button>
      </h2>

      <div className="iv-linhas overflow-x-auto">
        {(printTable ? receiptLoading || !listReady : loading || !invoicesReady) ? (
          <p className="text-center text-gray-500 py-6">{printTable ? "Carregando etiquetas..." : "Carregando invoices..."}</p>
        ) : printTable ? (
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todas"
                    checked={printRows.length > 0 && printRows.every((row) => picked.includes(row.key))}
                    onChange={(event) => setPicked(event.target.checked ? printRows.map((row) => row.key) : [])}
                  />
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Data</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Invoice Número</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Fornecedor</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Usuário</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Quantidade</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Ações</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {printRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-4 text-center text-gray-500">Nenhuma lista para etiqueta</td>
                </tr>
              ) : (
                printRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map((row) => {
                  return (
                    <tr key={row.key} className="odd:bg-blue-50 even:bg-green-50">
                      <td className="px-4 py-4">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar invoice ${row.invoiceNumber}`}
                          checked={picked.includes(row.key)}
                          onChange={() =>
                            setPicked((current) =>
                              current.includes(row.key) ? current.filter((key) => key !== row.key) : [...current, row.key],
                            )
                          }
                        />
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        <i className="fas fa-clock text-green-500 mr-2"></i>
                        {formatSpDate(reprint ? row.printedAt || row.date : row.date)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{row.invoiceNumber}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{row.supplierName || "—"}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{row.operator || "—"}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-semibold text-gray-900">{row.quantity}</td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <button
                          type="button"
                          data-allow-click
                          className={reprint ? "iv-impressa px-2 inline-flex text-xs leading-5 font-semibold" : "iv-imprimir px-2 inline-flex text-xs leading-5 font-semibold"}
                          onClick={() => printLabels([row])}
                        >
                          {reprint ? "Impressa" : "Imprimir"}
                        </button>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="text-gray-800 hover:text-black"
                            title={reprint ? "Reimprimir etiqueta" : "Gerar etiqueta"}
                            onClick={() => printLabels([row])}
                          >
                            <Printer size={16} />
                          </button>
                          <button
                            type="button"
                            className="text-blue-600 hover:text-blue-900"
                            title="Visualizar"
                            onClick={() => {
                              const abrir = (invoice: InvoiceData) => {
                                setEtiquetaList(row);
                                openModal(invoice, false);
                              };
                              const invoice =
                                invoices.find((item) => item.id === row.invoiceId) ||
                                invoices.find((item) => String(item.number) === String(row.invoiceNumber));
                              if (invoice) {
                                abrir(invoice);
                                return;
                              }
                              if (!row.invoiceId) return;
                              api.get(`/invoice/get/${row.invoiceId}`).then(({ data }) => {
                                if (!data?.id) return;
                                setInvoices((current) => (current.some((item) => item.id === data.id) ? current : [...current, data]));
                                abrir(data);
                              });
                            }}
                          >
                            <Eye size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        ) : (
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Data
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Invoice Número
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Fornecedor
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Freteiro
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Freteiro 2
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Valor
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Usuário
                </th>
                {mostrarConclusao ? (
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Data conclusão
                  </th>
                ) : null}
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={mostrarConclusao ? 10 : 9} className="px-6 py-4 text-center text-gray-500">
                    Nenhuma invoice encontrada
                  </td>
                </tr>
              ) : (
                invoices.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map((invoice) => {
                  const supplier = invoice.supplier?.id ? invoice.supplier : suppliers.find((s) => s.id === invoice.supplierId);
                  const subtotal = invoice.products?.reduce((sum, product) => sum + product.total, 0) || 0;
                  const total = subtotal;

                  return (
                    <tr key={invoice.id} className="odd:bg-blue-50 even:bg-green-50">
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        <i className="fas fa-clock text-green-500 mr-2"></i>
                        {(() => {
                          const date = new Date(invoice.date);
                          const horas = date.getHours();
                          const minutos = date.getMinutes();
                          const segundos = date.getSeconds();
                          const dataFormatada = date.toLocaleDateString("pt-BR");
                          const horaFormatada = `${String(horas).padStart(2, "0")}:${String(minutos).padStart(
                            2,
                            "0"
                          )}:${String(segundos).padStart(2, "0")}`;
                          return horas + minutos + segundos > 0 ? `${dataFormatada} ${horaFormatada}` : dataFormatada;
                        })()}{" "}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                        {invoice.number}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{supplier?.name || "-"}</td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {invoice.carrier?.name || "-"}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {invoice.carrier2?.name || "-"}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 text-right">
                        {formatProductMoney(total, invoice.supplier?.currency)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span
                          className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${getStatusClass(
                            invoice
                          )}`}
                        >
                          {getStatusText(invoice)}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {invoice.user ? (
                          <span title={invoice.user.email}>{invoice.user.name || invoice.user.email || "Usuário"}</span>
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                      {mostrarConclusao ? (
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {formatSpDateTime(invoice.completedDate)}
                        </td>
                      ) : null}
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                        <div className="flex justify-end items-center gap-2">
                          {invoice.completed ? (
                            <button
                              onClick={() => openModal(invoice, false)}
                              className="text-blue-600 hover:text-blue-900"
                            >
                              <Eye size={16} />
                            </button>
                          ) : invoice.paid ? (
                            <div className="flex gap-2">
                              <button
                                onClick={() => UndoInvoicePaid(invoice.id)}
                                className="text-red-600 hover:text-red-900"
                                title="Desfazer Pagamento"
                              >
                                <Undo2 size={16} />
                              </button>
                              <button
                                onClick={() => openModal(invoice, true)}
                                className="text-green-600 hover:text-green-900"
                                title="Editar"
                              >
                                <Edit size={16} />
                              </button>
                              <button
                                onClick={() => openModal(invoice, false)}
                                className="text-blue-600 hover:text-blue-900"
                                title="Visualizar"
                              >
                                <Eye size={16} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex gap-2">
                              <button
                                onClick={() => openModal(invoice, false)}
                                className="text-blue-600 hover:text-blue-900"
                                title="Visualizar — invoice pendente não pode ser editada"
                              >
                                <Eye size={16} />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {invoices.length ? (
              <tfoot>
                <tr className="iv-total-valor">
                  <td colSpan={5}>Valor total</td>
                  <td className="text-right">
                    {totaisValor.temUsd && totaisValor.temBrl
                      ? `${formatProductMoney(totaisValor.usd, "USD")} · ${formatProductMoney(totaisValor.brl, "BRL")}`
                      : totaisValor.temBrl
                        ? formatProductMoney(totaisValor.brl, "BRL")
                        : formatProductMoney(totaisValor.usd, "USD")}
                  </td>
                  <td colSpan={mostrarConclusao ? 4 : 3} />
                </tr>
              </tfoot>
            ) : null}
          </table>
        )}
        {/* Paginação */}
        {(printTable ? printRows.length : invoices.length) > pageSize && (
          <div className="flex justify-between items-center px-6 pb-4 mt-4">
            <button
              onClick={() => setCurrentPage((prev) => Math.max(0, prev - 1))}
              disabled={currentPage === 0}
              className="px-3 py-1 bg-gray-200 text-sm rounded disabled:opacity-50"
            >
              Anterior
            </button>
            <span className="text-sm text-gray-600">
              Página {currentPage + 1} de {Math.ceil((printTable ? printRows.length : invoices.length) / pageSize)}
            </span>
            <button
              onClick={() =>
                setCurrentPage((prev) =>
                  Math.min(prev + 1, Math.ceil((printTable ? printRows.length : invoices.length) / pageSize) - 1),
                )
              }
              disabled={(currentPage + 1) * pageSize >= (printTable ? printRows.length : invoices.length)}
              className="px-3 py-1 bg-gray-200 text-sm rounded disabled:opacity-50"
            >
              Próxima
            </button>
          </div>
        )}
      </div>

      {isModalOpen && selectedInvoice && (
        <div
          id="modalViewInvoice"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) event.preventDefault();
          }}
        >
          <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-xl">
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] overflow-y-auto overscroll-contain p-6 [scrollbar-gutter:stable]"
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-lg font-medium">
                  Invoice #<span id="modalInvoiceNumber">{selectedInvoice.number}</span>
                </h3>
                <p className="text-sm text-gray-600">
                  ID: <span id="modalInvoiceSupplier">{selectedInvoice.id}</span>
                </p>
                <p className="text-sm text-gray-600">
                  Fornecedor: <span id="modalInvoiceSupplier">{selectedInvoice.supplier?.name || "—"}</span>
                </p>
                <p className="text-sm text-gray-600">
                  Data:{" "}
                  <span id="modalInvoiceDate">
                    {etiquetaList
                      ? new Date(etiquetaList.date).toLocaleDateString("pt-BR")
                      : new Date(new Date(selectedInvoice.date).getTime() + 3 * 60 * 60 * 1000).toLocaleDateString(
                          "pt-BR"
                        )}
                  </span>
                </p>
                {!etiquetaList && (
                  <>
                    <p className="text-sm text-gray-600">
                      Freteiro:{" "}
                      <span id="modalInvoiceCarrier">
                        {selectedInvoice.carrier
                          ? `${selectedInvoice.carrier.name} - ${selectedInvoice.carrier.value} ${getShippingTypeText(
                              selectedInvoice.carrier.type
                            )}`
                          : "não existe"}
                      </span>
                    </p>
                    <p className="text-sm text-gray-600">
                      Freteiro 2:{" "}
                      <span id="modalInvoiceCarrier">
                        {selectedInvoice.carrier2
                          ? `${selectedInvoice.carrier2.name} - ${selectedInvoice.carrier2.value} ${getShippingTypeText(
                              selectedInvoice.carrier2.type
                            )}`
                          : "não existe"}
                      </span>
                    </p>
                    <p className="text-sm text-gray-600">
                      Frete Sp x ES: R$ <span id="modalInvoiceCarrier">{selectedInvoice.taxaSpEs}</span>
                    </p>
                  </>
                )}
              </div>
              <div>
                <span id="modalInvoiceStatus" className="px-3 py-1 rounded-full text-xs font-medium"></span>
                <button onClick={closeModal} className="ml-2 text-gray-500 hover:text-gray-700">
                  <XIcon className="mr-2 inline" size={26} />
                </button>
              </div>
            </div>

            {carregandoNota ? (
              <p className="py-8 text-center text-gray-500">Carregando produtos...</p>
            ) : (
            <>
            {!etiquetaList && <div className="mt-2">
              <h4 className="font-medium mb-2 text-blue-700 border-b pb-2">
                Produtos Pendentes
                <span className="ml-2 text-sm font-normal text-gray-600">
                  (valor a receber)
                </span>
              </h4>
              <div className="overflow-x-auto bg-white p-4 rounded-2xl shadow-md border border-gray-200">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Produto
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Qtd
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        {isBrlSupplier ? `Valor (${moneySymbol})` : "Valor ($)"}
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Peso (kg)
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        {isBrlSupplier ? `Total (${moneySymbol})` : "Total ($)"}
                      </th>
                      {isEditMode && (
                        <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                          Ações
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody id="modalInvoicePendingProducts" className="bg-white divide-y divide-gray-200">
                    {selectedInvoice.products
                      .filter((item) => {
                        if (item.received) return false;
                        if (remainingQty(item) <= 0 || item.quantity <= 0) return false;
                        return true;
                      })
                      .sort((a, b) => {
                        const nameA = a.product?.name || products.find((p) => p.id === a.productId)?.name || "";
                        const nameB = b.product?.name || products.find((p) => p.id === b.productId)?.name || "";
                        return nameA.localeCompare(nameB, "pt-BR", { sensitivity: "base" });
                      })
                      .map((product) => (
                        <tr key={product.id}>
                          <td className="px-4 py-2 text-sm text-gray-700">
                            <div>
                              {lineName(product)}
                              <ProductImeis
                                invoiceProductId={product.id}
                                productName={lineName(product) || "Produto"}
                              />
                            </div>
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {remainingQty(product)}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {formatProductMoney(product.value, supplierCurrency)}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {(Number(product.weight) || 0).toFixed(2)}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {formatProductMoney(remainingTotal(product), supplierCurrency)}
                          </td>
                          {isEditMode && (
                            <td className="px-4 py-2 text-sm text-right">
                              <div className="flex justify-end items-center gap-2">
                                <button
                                  onClick={() =>
                                    setSelectedProductToAnalyze({
                                      ...product,
                                      product:
                                        product.product ||
                                        products.find((p) => p.id === product.productId) || {
                                          id: product.productId,
                                          name: "Produto",
                                          code: "",
                                          priceweightAverage: 0,
                                          weightAverage: 0,
                                          description: "",
                                          active: true,
                                        },
                                    })
                                  }
                                  disabled={remainingQty(product) <= 0}
                                  className={`flex items-center gap-1 text-white px-2 py-1 rounded-md text-sm transition font-medium shadow-sm 
                      ${
                        remainingQty(product) <= 0
                          ? "bg-gray-400 cursor-not-allowed opacity-60"
                          : "bg-yellow-600 hover:bg-yellow-500"
                      }`}
                                >
                                  <Check size={18} /> Analisar
                                </button>
                                <button
                                  onClick={async () => {
                                    const maxQuantity = remainingQty(product);
                                    const productName = lineName(product);

                                    const result = await Swal.fire({
                                      title: "Marcar como Perdido",
                                      html: `
                                        <div style="text-align: left; padding: 0.5rem 0;">
                                          <div style="margin-bottom: 1.5rem; padding: 0.75rem; background-color: #f3f4f6; border-radius: 0.5rem; border-left: 4px solid #ef4444;">
                                            <p style="margin: 0; font-size: 0.875rem; color: #6b7280; margin-bottom: 0.25rem;">Produto:</p>
                                            <p style="margin: 0; font-size: 1rem; font-weight: 600; color: #111827;">${productName}</p>
                                          </div>
                                          <label style="display: block; font-size: 0.875rem; font-weight: 500; color: #374151; margin-bottom: 0.5rem;">Quantidade Perdida:</label>
                                          <input 
                                            id="lostQuantity" 
                                            type="text" 
                                            inputmode="numeric" 
                                            pattern="[0-9]*"
                                            value="${maxQuantity}" 
                                            style="width: 100%; padding: 0.75rem; border: 2px solid #d1d5db; border-radius: 0.5rem; font-size: 1rem; transition: border-color 0.2s; outline: none;" 
                                            placeholder="Digite a quantidade"
                                            onfocus="this.style.borderColor='#ef4444'"
                                            onblur="this.style.borderColor='#d1d5db'"
                                          />
                                          <p style="margin: 0.5rem 0 0 0; font-size: 0.75rem; color: #6b7280;">Máximo disponível: ${maxQuantity}</p>
                                        </div>
                                      `,
                                      width: "480px",
                                      showCancelButton: true,
                                      confirmButtonText: "Confirmar",
                                      cancelButtonText: "Cancelar",
                                      buttonsStyling: false,
                                      customClass: {
                                        confirmButton:
                                          "bg-red-600 text-white hover:bg-red-700 px-6 py-2.5 rounded-lg font-semibold mr-2 transition-colors",
                                        cancelButton:
                                          "bg-gray-500 text-white hover:bg-gray-600 px-6 py-2.5 rounded-lg font-semibold transition-colors",
                                      },
                                      didOpen: () => {
                                        const input = document.getElementById("lostQuantity") as HTMLInputElement;
                                        if (input) {
                                          input.focus();
                                          input.select();
                                          // Prevenir scroll do mouse no input
                                          input.addEventListener("wheel", (e) => e.preventDefault(), {
                                            passive: false,
                                          });
                                          input.addEventListener("keydown", (e) => {
                                            // Permitir apenas números e teclas de controle
                                            if (
                                              !/[0-9]/.test(e.key) &&
                                              ![
                                                "Backspace",
                                                "Delete",
                                                "ArrowLeft",
                                                "ArrowRight",
                                                "Tab",
                                                "Enter",
                                              ].includes(e.key)
                                            ) {
                                              e.preventDefault();
                                            }
                                          });
                                        }
                                      },
                                      preConfirm: () => {
                                        const quantity = (document.getElementById("lostQuantity") as HTMLInputElement)
                                          ?.value;
                                        const quantityInt = Number.parseInt(quantity || "0", 10);
                                        if (!quantity || quantityInt <= 0 || !Number.isInteger(quantityInt)) {
                                          Swal.showValidationMessage(
                                            "Informe uma quantidade inteira válida (1, 2, 3...)"
                                          );
                                          return false;
                                        }
                                        if (quantityInt > maxQuantity) {
                                          Swal.showValidationMessage(
                                            `A quantidade não pode ser maior que ${maxQuantity}`
                                          );
                                          return false;
                                        }
                                        return { quantity: quantityInt.toString(), freightPercentage: "0", notes: "" };
                                      },
                                    });

                                    if (result.isConfirmed && result.value) {
                                      try {
                                        setIsSavingId(product.id);
                                        setIsSaving(true);
                                        await api.post("/invoice/lost-products", {
                                          invoiceId: selectedInvoice.id,
                                          productId: product.productId,
                                          quantity: Number.parseInt(result.value.quantity, 10),
                                          freightPercentage: 0,
                                          notes: undefined,
                                        });

                                        Swal.fire({
                                          icon: "success",
                                          title: "Sucesso!",
                                          text: "Produto marcado como perdido.",
                                          confirmButtonText: "Ok",
                                          buttonsStyling: false,
                                          customClass: {
                                            confirmButton:
                                              "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
                                          },
                                        });

                                        if (selectedInvoice?.id) {
                                          const updatedInvoice = await atualizarNota(selectedInvoice.id);
                                          if (updatedInvoice) {
                                            setSelectedInvoice(updatedInvoice);

                                            // Se invoice foi automaticamente concluída, fechar modal
                                            if (updatedInvoice.completed && updatedInvoice.paid) {
                                              setSelectedInvoice(null);
                                              setIsModalOpen(false);
                                              Swal.fire({
                                                icon: "success",
                                                title: "Invoice Concluída!",
                                                text: "Todos os produtos foram processados e a invoice foi concluída automaticamente!",
                                                confirmButtonText: "Ok",
                                                buttonsStyling: false,
                                                customClass: {
                                                  confirmButton:
                                                    "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
                                                },
                                              });
                                            }
                                          }
                                        }
                                      } catch (error: any) {
                                        console.error("Erro ao marcar produto como perdido:", error);
                                        Swal.fire({
                                          icon: "error",
                                          title: "Erro!",
                                          text:
                                            error?.response?.data?.message ||
                                            "Não foi possível marcar o produto como perdido.",
                                          confirmButtonText: "Ok",
                                          buttonsStyling: false,
                                          customClass: {
                                            confirmButton:
                                              "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
                                          },
                                        });
                                      } finally {
                                        setIsSaving(false);
                                        setIsSavingId("");
                                      }
                                    }
                                  }}
                                  className="flex items-center gap-1 text-white px-2 py-1 rounded-md text-sm transition font-medium shadow-sm bg-red-600 hover:bg-red-500"
                                  title="Marcar como perdido"
                                >
                                  <AlertTriangle size={18} /> Perdido
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    <tr className="bg-yellow-100 font-semibold">
                      <td className="px-4 py-2 text-sm text-left text-gray-800">
                        Subtotal pendente
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => {
                            if (item.received) return false;
                            return remainingQty(item) > 0;
                          })
                          .reduce((sum, item) => sum + remainingQty(item), 0)}
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">—</td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => {
                            if (item.received) return false;
                            return remainingQty(item) > 0;
                          })
                          .reduce((sum, item) => sum + remainingWeight(item), 0)
                          .toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => {
                            if (item.received) return false;
                            return remainingQty(item) > 0;
                          })
                          .reduce((sum, item) => sum + remainingTotal(item), 0)
                          .toLocaleString("pt-BR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                      </td>
                      {isEditMode && <td className="px-4 py-2 text-sm text-right text-gray-800">—</td>}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>}

            {!etiquetaList && <div className="mt-2">
              <h4 className="font-medium mb-2 text-blue-700 border-b pb-2">Produtos Pendentes de Análise</h4>
              <div className="overflow-x-auto bg-white p-4 rounded-2xl shadow-md border border-gray-200">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr className="align-bottom">
                      <th className="px-3 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        Produto
                      </th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        Qtd
                      </th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        {isBrlSupplier ? `Valor (${moneySymbol})` : "Valor ($)"}
                      </th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        Peso (kg)
                      </th>
                      <th className="px-3 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        {isBrlSupplier ? `Total (${moneySymbol})` : "Total ($)"}
                      </th>
                      <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        Venda sugerida (R$)
                      </th>
                      <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                        Tabela lojas (R$)
                      </th>
                      {isEditMode && (
                        <th className="px-3 py-2 text-center text-xs font-medium text-gray-500 uppercase tracking-wider whitespace-nowrap">
                          Ações
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody id="modalInvoicePendingProducts" className="bg-white divide-y divide-gray-200">
                    {selectedInvoice.products
                      .filter((item) => item.analising && item.quantityAnalizer > 0)
                      .sort((a, b) => {
                        const nameA = a.product?.name || products.find((p) => p.id === a.productId)?.name || "";
                        const nameB = b.product?.name || products.find((p) => p.id === b.productId)?.name || "";
                        return nameA.localeCompare(nameB, "pt-BR", { sensitivity: "base" });
                      })
                      .map((product) => (
                        <tr key={product.id} className="align-middle">
                          <td className="px-3 py-2 text-sm text-left text-gray-700">
                            <div>{lineName(product)}</div>
                            {isEditMode ? (
                              <label className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-gray-600">
                                <input
                                  type="checkbox"
                                  checked={coresAlvo?.productId === product.productId}
                                  onChange={(event) => {
                                    if (!event.target.checked) {
                                      setCoresAlvo(null);
                                      return;
                                    }
                                    setCoresAviso("");
                                    setCoresMarcadas({});
                                    setCoresAlvo({ productId: product.productId, nome: lineName(product) });
                                  }}
                                />
                                Outras cores
                              </label>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-sm text-right whitespace-nowrap">{Math.abs(product.quantityAnalizer)}</td>
                          <td className="px-3 py-2 text-sm text-right whitespace-nowrap">
                            {(() => {
                              const taxCarrie = selectedInvoice.carrier
                                ? shippingStrategies[selectedInvoice.carrier?.type](selectedInvoice.carrier, product)
                                : 0;
                              const taxCarrie2 = selectedInvoice.carrier2
                                ? shippingStrategies[selectedInvoice.carrier2?.type](selectedInvoice.carrier2, product)
                                : 0;
                              const valorUnitarioComTaxasFrete = product.value + taxCarrie + taxCarrie2;

                              const totalQtdProdutos = selectedInvoice.products.reduce((acc, p) => acc + p.quantity, 0);
                              const freteSpEsRate = selectedInvoice.amountTaxSpEs / totalQtdProdutos;
                              const valorBaseReal = calcValorRealUnitario(
                                valorUnitarioComTaxasFrete,
                                freteSpEsRate,
                                supplierCurrency,
                                taxInvoice?.rate
                              );

                              return `R$ ${valorBaseReal.toLocaleString("pt-BR", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`;
                            })()}
                          </td>
                          <td className="px-3 py-2 text-sm text-right whitespace-nowrap">
                            {(Number(product.weight) || 0).toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-sm text-right whitespace-nowrap">
                            {(() => {
                              const taxCarrie = selectedInvoice.carrier
                                ? shippingStrategies[selectedInvoice.carrier?.type](selectedInvoice.carrier, product)
                                : 0;
                              const taxCarrie2 = selectedInvoice.carrier2
                                ? shippingStrategies[selectedInvoice.carrier2?.type](selectedInvoice.carrier2, product)
                                : 0;
                              const valorUnitarioComTaxasFrete = product.value + taxCarrie + taxCarrie2;

                              const totalQtdProdutos = selectedInvoice.products.reduce((acc, p) => acc + p.quantity, 0);
                              const freteSpEsRate = selectedInvoice.amountTaxSpEs / totalQtdProdutos;
                              const valorBaseReal = calcValorRealUnitario(
                                valorUnitarioComTaxasFrete,
                                freteSpEsRate,
                                supplierCurrency,
                                taxInvoice?.rate
                              );
                              const custoFinal = valorBaseReal * product.quantityAnalizer;

                              return `R$ ${custoFinal.toLocaleString("pt-BR", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`;
                            })()}
                          </td>
                          <td className="px-3 py-2 text-sm text-center">
                            {isEditMode ? (
                              <div className="mx-auto flex w-full max-w-[11rem] items-center gap-1">
                                <span className="shrink-0 text-xs font-medium text-gray-500">R$</span>
                                <input
                                  className="w-full min-w-0 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                                  inputMode="decimal"
                                  aria-label="Venda sugerida"
                                  value={saleDrafts[product.productId]?.sale ?? ""}
                                  onChange={(event) =>
                                    setSaleDrafts((current) => ({
                                      ...current,
                                      [product.productId]: {
                                        sale: event.target.value,
                                        lojas: current[product.productId]?.lojas ?? "",
                                      },
                                    }))
                                  }
                                />
                              </div>
                            ) : (
                              `R$ ${
                                saleDrafts[product.productId]?.sale ||
                                formatMoneyBr(Number(products.find((item) => item.id === product.productId)?.salePrice) || 0)
                              }`
                            )}
                          </td>
                          <td className="px-3 py-2 text-sm text-center">
                            {isEditMode ? (
                              <div className="mx-auto flex w-full max-w-[11rem] items-center gap-1">
                              <span className="shrink-0 text-xs font-medium text-gray-500">R$</span>
                              <input
                                className="w-full min-w-0 rounded border border-gray-300 px-2 py-1 text-right text-sm"
                                inputMode="decimal"
                                aria-label="Tabela lojas"
                                value={saleDrafts[product.productId]?.lojas ?? ""}
                                onChange={(event) =>
                                  setSaleDrafts((current) => ({
                                    ...current,
                                    [product.productId]: {
                                      sale: current[product.productId]?.sale ?? "",
                                      lojas: event.target.value,
                                    },
                                  }))
                                }
                              />
                              </div>
                            ) : (
                              `R$ ${saleDrafts[product.productId]?.lojas || "0,00"}`
                            )}
                          </td>
                          {isEditMode && (
                            <td className="px-3 py-2 text-sm text-center">
                              <div className="flex justify-center">
                                  <button
                                    onClick={() => handleReturnToPending(product)}
                                    disabled={isSavingId === product.id}
                                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-md text-sm font-medium shadow-sm transition
                                      ${
                                        isSavingId === product.id
                                          ? "bg-gray-400 cursor-not-allowed opacity-60 text-white"
                                          : "bg-red-600 hover:bg-red-500 text-white"
                                      }`}
                                  >
                                    {isSavingId === product.id ? (
                                      <>
                                        <Loader2 className="animate-spin" size={16} /> Removendo...
                                      </>
                                    ) : (
                                      <>
                                        <RotateCcw size={16} /> Devolver
                                      </>
                                    )}
                                  </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    <tr className="bg-green-100 font-semibold">
                      <td className="px-3 py-2 text-sm text-left text-gray-800">
                        Subtotal
                      </td>
                      <td className="px-3 py-2 text-sm text-right whitespace-nowrap text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => item.analising && !item.received)
                          .reduce((sum, item) => sum + Math.abs(item.quantityAnalizer), 0)}
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">—</td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => item.analising && !item.received)
                          .reduce((sum, item) => sum + item.weight * item.quantityAnalizer, 0)
                          .toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {(() => {
                          const total = selectedInvoice.products
                            .filter((item) => item.analising && !item.received)
                            .reduce((sum, item) => {
                              const taxCarrie = selectedInvoice.carrier
                                ? shippingStrategies[selectedInvoice.carrier?.type](selectedInvoice.carrier, item)
                                : 0;
                              const taxCarrie2 = selectedInvoice.carrier2
                                ? shippingStrategies[selectedInvoice.carrier2?.type](selectedInvoice.carrier2, item)
                                : 0;
                              const valorUnitarioComTaxasFrete = item.value + taxCarrie + taxCarrie2;

                              const totalQtdProdutos = selectedInvoice.products.reduce((acc, p) => acc + p.quantity, 0);
                              const freteSpEsRate = selectedInvoice.amountTaxSpEs / totalQtdProdutos;
                              const valorBaseReal = calcValorRealUnitario(
                                valorUnitarioComTaxasFrete,
                                freteSpEsRate,
                                supplierCurrency,
                                taxInvoice?.rate
                              );
                              return sum + valorBaseReal * item.quantityAnalizer;
                            }, 0);

                          return `R$ ${total.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                        })()}
                      </td>
                      <td className="px-3 py-2 text-sm text-center text-gray-800">—</td>
                      <td className="px-3 py-2 text-sm text-center text-gray-800">—</td>
                      {isEditMode && (
                        <td className="px-3 py-2 text-sm text-center">
                          <div className="flex justify-center">
                          <button
                            onClick={async () => {
                              const versao = ++notaVersao.current;
                              setIsSavingId("all");
                              try {
                              const productsToReceive = selectedInvoice.products.filter(
                                (item) => item.analising && !item.received
                              );
                              try {
                                await gravarPrecosDaAnalise(productsToReceive.map((item) => item.productId));
                              } catch (error) {
                                console.error("Erro ao gravar preço de venda:", error);
                                Swal.fire({
                                  icon: "error",
                                  title: "Preço de venda",
                                  text: "Não foi possível gravar a venda sugerida e a tabela lojas. A entrada não foi finalizada.",
                                  confirmButtonText: "Ok",
                                  buttonsStyling: false,
                                  customClass: {
                                    confirmButton: "bg-red-600 text-white hover:bg-red-700 px-4 py-2 rounded font-semibold",
                                  },
                                });
                                return;
                              }

                              const today = new Date().toISOString();
                              let anyDuplicate = false;
                              let entrouMercadoria = false;
                              for (const item of productsToReceive) {
                                const allreceived = item.receivedQuantity + item.quantityAnalizer >= item.quantity;
                                const quantityReceived = item.quantityAnalizer;

                                await api.patch("/invoice/update/product", {
                                  idProductInvoice: item.id,
                                  bodyupdate: {
                                    received: allreceived,
                                    receivedQuantity: item.receivedQuantity + item.quantityAnalizer,
                                    quantityAnalizer: 0,
                                  },
                                });

                                if (quantityReceived > 0) {
                                  try {
                                    const receiptRes = await api.post("/invoice/product/receipt-history", {
                                      invoiceProductId: item.id,
                                      date: today,
                                      quantity: quantityReceived,
                                    });
                                    const isDuplicate = receiptRes?.headers?.["x-receipt-history-duplicate"] === "true";
                                    if (isDuplicate) anyDuplicate = true;
                                    else entrouMercadoria = true;
                                  } catch (error) {
                                    console.error("Erro ao registrar histórico de recebimento:", error);
                                  }
                                }
                              }
                              if (entrouMercadoria) {
                                api.post("/invoice/mercadoria-chegou").catch(() => undefined);
                              }
                              if (anyDuplicate) {
                                Swal.fire({
                                  icon: "info",
                                  title: "Recebimento já registrado",
                                  text: "Algumas entradas foram tratadas como duplicata (janela de 10 segundos). Aguarde alguns segundos para registrar outro recebimento no mesmo produto.",
                                  confirmButtonText: "Ok",
                                  buttonsStyling: false,
                                  customClass: {
                                    confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold",
                                  },
                                });
                              }

                              const recebidos = new Set(productsToReceive.map((item) => item.id));
                              const notaLocal = {
                                ...selectedInvoice,
                                products: selectedInvoice.products.map((item) => {
                                  if (!recebidos.has(item.id)) return item;
                                  const quantidade = Math.abs(Number(item.quantityAnalizer) || 0);
                                  const recebido = (Number(item.receivedQuantity) || 0) + quantidade;
                                  return {
                                    ...item,
                                    received: recebido >= item.quantity,
                                    receivedQuantity: recebido,
                                    quantityAnalizer: 0,
                                  };
                                }),
                              };
                              guardarNota(notaLocal);
                              if (versao !== notaVersao.current) return;
                              setSelectedInvoice(notaLocal);
                              window.setTimeout(() => {
                                document.getElementById("etiqueta-recebidos")?.scrollIntoView({ block: "start" });
                              }, 50);

                              const updatedInvoice = await atualizarNota(selectedInvoice.id);
                              if (versao !== notaVersao.current) return;
                              if (updatedInvoice) setSelectedInvoice(updatedInvoice);

                              // Se invoice foi automaticamente concluída, fechar modal
                              if (updatedInvoice?.completed && updatedInvoice?.paid) {
                                setSelectedInvoice(null);
                                setIsModalOpen(false);
                                Swal.fire({
                                  icon: "success",
                                  title: "Invoice Concluída!",
                                  text: "Todos os produtos foram recebidos e a invoice foi concluída automaticamente!",
                                  confirmButtonText: "Ok",
                                  buttonsStyling: false,
                                  customClass: {
                                    confirmButton:
                                      "bg-green-600 text-white hover:bg-green-700 px-4 py-2 rounded font-semibold",
                                  },
                                });
                              }

                              } catch (error) {
                                console.error("Erro ao receber todos os produtos:", error);
                              } finally {
                                setIsSavingId("");
                              }
                            }}
                            disabled={isSavingId === "all"}
                            className={`inline-flex items-center gap-2 whitespace-nowrap px-3 py-1 rounded-md text-sm font-medium shadow-sm transition
    ${
      isSavingId === "all"
        ? "bg-gray-400 cursor-not-allowed opacity-60 text-white"
        : "bg-green-600 hover:bg-green-500 text-white"
    }`}
                          >
                            {isSavingId === "all" ? (
                              <>
                                <Loader2 className="animate-spin" size={16} /> Recebendo...
                              </>
                            ) : (
                              <>
                                <Check size={16} /> Receber Todos
                              </>
                            )}
                          </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>}

            <div className="mt-2" id="etiqueta-recebidos">
              <div className="flex justify-between items-center mb-2">
                <h4 className="font-medium text-blue-700 border-b pb-2 flex-1">Produtos Recebidos</h4>
                {!etiquetaList && <button
                  onClick={async () => {
                    setIsModalOpen(false);
                    setReceiptHistoryModal({
                      open: true,
                      invoiceProductId: null,
                      productName: "Todos os Produtos Recebidos",
                    });
                    setLoadingHistory(true);
                    try {
                      // 1 request: GET histórico da invoice inteira (mais rápido)
                      try {
                        const response = await api.get(
                          `/invoice/receipt-history/by-invoice/${selectedInvoice.id}`
                        );
                        const data = response.data;
                        const grouped = Array.isArray(data?.grouped) ? data.grouped : [];
                        const all = Array.isArray(data?.all) ? data.all : [];
                        setReceiptHistory({
                          grouped: grouped.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime()),
                          all,
                          totalReceivedFromInvoice: data?.totalReceivedFromInvoice,
                          invoiceNumber: data?.invoiceNumber,
                        });
                      } catch (byInvoiceError) {
                        // Fallback: N chamadas por produto (comportamento anterior)
                        const allHistories: any[] = [];
                        for (const product of selectedInvoice.products.filter((item) => item.receivedQuantity > 0)) {
                          try {
                            const resp = await api.get(`/invoice/product/receipt-history/${product.id}`);
                            if (resp.data?.all) {
                              resp.data.all.forEach((entry: any) => {
                                allHistories.push({
                                  ...entry,
                                  productName: lineName(product) || "Produto",
                                  invoiceNumber: selectedInvoice.number,
                                  invoiceProductId: product.id,
                                });
                              });
                            }
                          } catch (err) {
                            console.error(`Erro ao buscar histórico do produto ${product.id}:`, err);
                          }
                        }
                        const seenEntries = new Set<string>();
                        const deduplicatedHistories: any[] = [];
                        allHistories.forEach((entry: any) => {
                          const entryDate = new Date(entry.date);
                          const dateRounded = new Date(entryDate.getTime() - (entryDate.getTime() % (5 * 60 * 1000)));
                          const dateKey = dateRounded.toISOString().substring(0, 16);
                          const uniqueKey = entry.id
                            ? `${entry.id}`
                            : `${dateKey}-${entry.invoiceNumber || selectedInvoice.number}-${entry.quantity}-${entry.productName || entry.invoiceProductId}`;
                          if (!seenEntries.has(uniqueKey)) {
                            seenEntries.add(uniqueKey);
                            deduplicatedHistories.push(entry);
                          }
                        });
                        const grouped = deduplicatedHistories.reduce((acc: any, entry: any) => {
                          const entryDate = new Date(entry.date);
                          const localDate = new Date(entryDate.getTime() - entryDate.getTimezoneOffset() * 60000);
                          const date = localDate.toISOString().split("T")[0];
                          if (!acc[date]) acc[date] = { date, quantity: 0, entries: [] };
                          acc[date].quantity += entry.quantity;
                          acc[date].entries.push(entry);
                          return acc;
                        }, {});
                        const groupedArray = Object.values(grouped) as Array<{ date: string; quantity: number; entries: any[] }>;
                        setReceiptHistory({
                          grouped: groupedArray.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
                          all: allHistories,
                        });
                      }
                    } catch (error) {
                      console.error("Erro ao buscar histórico:", error);
                      setReceiptHistory({ grouped: [], all: [] });
                    } finally {
                      setLoadingHistory(false);
                    }
                  }}
                  className="text-blue-600 hover:text-blue-800 text-sm font-medium ml-4 border-b border-blue-600 pb-1"
                >
                  Meus Históricos
                </button>}
              </div>
              <div className="overflow-x-auto bg-white p-4 rounded-2xl shadow-md border border-gray-200">
                {etiquetaList ? (
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Código</th>
                        <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Produto</th>
                        <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Quantidade</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {etiquetaList.items.map((item) => (
                        <tr key={`${item.code}-${item.name}`}>
                          <td className="px-4 py-2 text-sm text-gray-700">{item.code}</td>
                          <td className="px-4 py-2 text-sm text-gray-700">{item.name}</td>
                          <td className="px-4 py-2 text-sm text-right">{item.quantity}</td>
                        </tr>
                      ))}
                      <tr className="bg-blue-100 font-semibold">
                        <td className="px-4 py-2 text-sm text-gray-800"></td>
                        <td className="px-4 py-2 text-sm text-gray-800">Subtotal</td>
                        <td className="px-4 py-2 text-sm text-right text-gray-800">{etiquetaList.quantity}</td>
                      </tr>
                    </tbody>
                  </table>
                ) : (
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Produto
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Qtd
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        {isBrlSupplier ? `Valor (${moneySymbol})` : "Valor ($)"}
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Peso (kg)
                      </th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        {isBrlSupplier ? `Total (${moneySymbol})` : "Total ($)"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {selectedInvoice.products
                      .filter((item) => (etiquetaList ? listQuantity(item) != null : item.receivedQuantity > 0))
                      .sort((a, b) => {
                        const nameA = a.product?.name || products.find((p) => p.id === a.productId)?.name || "";
                        const nameB = b.product?.name || products.find((p) => p.id === b.productId)?.name || "";
                        return nameA.localeCompare(nameB, "pt-BR", { sensitivity: "base" });
                      })
                      .map((product) => (
                        <tr key={product.id}>
                          <td className="px-4 py-2 text-sm text-gray-700">
                            {lineName(product)}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {etiquetaList ? listQuantity(product) : `${product.receivedQuantity} / ${product.quantity}`}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {(() => {
                              const taxCarrie = selectedInvoice.carrier
                                ? shippingStrategies[selectedInvoice.carrier?.type](selectedInvoice.carrier, product)
                                : 0;
                              const taxCarrie2 = selectedInvoice.carrier2
                                ? shippingStrategies[selectedInvoice.carrier2?.type](selectedInvoice.carrier2, product)
                                : 0;
                              const valorUnitarioComTaxasFrete = product.value + taxCarrie + taxCarrie2;

                              const totalQtdProdutos = selectedInvoice.products.reduce((acc, p) => acc + p.quantity, 0);
                              const freteSpEsRate = selectedInvoice.amountTaxSpEs / totalQtdProdutos;
                              const valorBaseReal = calcValorRealUnitario(
                                valorUnitarioComTaxasFrete,
                                freteSpEsRate,
                                supplierCurrency,
                                taxInvoice?.rate
                              );

                              return valorBaseReal.toLocaleString("pt-BR", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              });
                            })()}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {(Number(product.weight) || 0).toFixed(2)}
                          </td>
                          <td className="px-4 py-2 text-sm text-right">
                            {(() => {
                              const taxCarrie = selectedInvoice.carrier
                                ? shippingStrategies[selectedInvoice.carrier?.type](selectedInvoice.carrier, product)
                                : 0;
                              const taxCarrie2 = selectedInvoice.carrier2
                                ? shippingStrategies[selectedInvoice.carrier2?.type](selectedInvoice.carrier2, product)
                                : 0;
                              const valorUnitarioComTaxasFrete = product.value + taxCarrie + taxCarrie2;

                              const totalQtdProdutos = selectedInvoice.products.reduce((acc, p) => acc + p.quantity, 0);
                              const freteSpEsRate = selectedInvoice.amountTaxSpEs / totalQtdProdutos;
                              const valorBaseReal = calcValorRealUnitario(
                                valorUnitarioComTaxasFrete,
                                freteSpEsRate,
                                supplierCurrency,
                                taxInvoice?.rate
                              );

                              return (valorBaseReal * (etiquetaList ? listQuantity(product) || 0 : product.receivedQuantity)).toLocaleString("pt-BR", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              });
                            })()}
                          </td>
                        </tr>
                      ))}
                    <tr className="bg-blue-100 font-semibold">
                      <td className="px-4 py-2 text-sm text-left text-gray-800">
                        Subtotal
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => (etiquetaList ? listQuantity(item) != null : item.receivedQuantity > 0))
                          .reduce((sum, item) => sum + (etiquetaList ? listQuantity(item) || 0 : item.receivedQuantity), 0)}
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">—</td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {selectedInvoice.products
                          .filter((item) => (etiquetaList ? listQuantity(item) != null : item.receivedQuantity > 0))
                          .reduce((sum, item) => sum + item.weight * (etiquetaList ? listQuantity(item) || 0 : item.receivedQuantity), 0)
                          .toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-sm text-right text-gray-800">
                        {(() => {
                          const total = selectedInvoice.products
                            .filter((item) => (etiquetaList ? listQuantity(item) != null : item.receivedQuantity > 0))
                            .reduce((sum, item) => {
                              const taxCarrie = selectedInvoice.carrier
                                ? shippingStrategies[selectedInvoice.carrier?.type](selectedInvoice.carrier, item)
                                : 0;
                              const taxCarrie2 = selectedInvoice.carrier2
                                ? shippingStrategies[selectedInvoice.carrier2?.type](selectedInvoice.carrier2, item)
                                : 0;
                              const valorUnitarioComTaxasFrete = item.value + taxCarrie + taxCarrie2;

                              const totalQtdProdutos = selectedInvoice.products.reduce((acc, p) => acc + p.quantity, 0);
                              const freteSpEsRate = selectedInvoice.amountTaxSpEs / totalQtdProdutos;
                              const valorBaseReal = calcValorRealUnitario(
                                valorUnitarioComTaxasFrete,
                                freteSpEsRate,
                                supplierCurrency,
                                taxInvoice?.rate
                              );
                              return sum + valorBaseReal * (etiquetaList ? listQuantity(item) || 0 : item.receivedQuantity);
                            }, 0);

                          return total.toLocaleString("pt-BR", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          });
                        })()}
                      </td>
                    </tr>
                  </tbody>
                </table>
                )}
              </div>
            </div>

            {!etiquetaList && <div className="mt-2 grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-white p-4 rounded-2xl shadow-md border border-gray-200 transition hover:shadow-lg">
                <p className="text-sm text-gray-600">Frete 1:</p>
                <p id="modalInvoiceSubtotal" className="text-lg font-semibold">
                  {isBrlSupplier ? (
                    <>—</>
                  ) : taxInvoice?.rate ? (
                    <>
                      R${" "}
                      {(selectedInvoice.amountTaxcarrier * taxInvoice.rate).toLocaleString("pt-BR", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  ) : (
                    <>
                      ${" "}
                      {selectedInvoice.amountTaxcarrier.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  )}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl shadow-md border border-gray-200 transition hover:shadow-lg">
                <p className="text-sm text-gray-600">Frete 2:</p>
                <p id="modalInvoiceShipping" className="text-lg font-semibold">
                  {isBrlSupplier ? (
                    <>—</>
                  ) : taxInvoice?.rate ? (
                    <>
                      R${" "}
                      {(selectedInvoice.amountTaxcarrier2 * taxInvoice.rate).toLocaleString("pt-BR", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  ) : (
                    <>
                      ${" "}
                      {selectedInvoice.amountTaxcarrier2.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  )}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl shadow-md border border-gray-200 transition hover:shadow-lg">
                <p className="text-sm text-gray-600">Frete SP x ES:</p>
                <p id="modalInvoiceTax" className="text-lg font-semibold">
                  R${" "}
                  {selectedInvoice.amountTaxSpEs.toLocaleString("pt-BR", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl shadow-md border border-gray-200 transition hover:shadow-lg">
                <p className="text-sm text-gray-600">Total sem taxas:</p>
                <p id="modalInvoiceTax" className="text-lg font-semibold">
                  {isBrlSupplier ? (
                    <>
                      R${" "}
                      {selectedInvoice.subAmount.toLocaleString("pt-BR", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  ) : taxInvoice?.rate ? (
                    <>
                      R${" "}
                      {(selectedInvoice.subAmount * taxInvoice.rate).toLocaleString("pt-BR", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  ) : (
                    <>
                      ${" "}
                      {(
                        selectedInvoice.subAmount +
                        selectedInvoice.amountTaxcarrier +
                        selectedInvoice.amountTaxcarrier2
                      ).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </>
                  )}
                </p>
              </div>
            </div>}

            {!etiquetaList && <div className="bg-blue-50 p-4 rounded-2xl border border-blue-200 shadow mt-0">
              <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-2">
                <div>
                  <p className="text-sm font-medium text-blue-800">Total da Invoice:</p>
                  <p id="modalInvoiceTotal" className="text-xl font-bold text-blue-800">
                    {isBrlSupplier ? (
                      <>
                        R${" "}
                        {(selectedInvoice.subAmount + selectedInvoice.amountTaxSpEs).toLocaleString("pt-BR", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </>
                    ) : taxInvoice?.rate ? (
                      <>
                        R${" "}
                        {(
                          (selectedInvoice.subAmount +
                            selectedInvoice.amountTaxcarrier +
                            selectedInvoice.amountTaxcarrier2) *
                            taxInvoice.rate +
                          selectedInvoice.amountTaxSpEs
                        ).toLocaleString("pt-BR", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </>
                    ) : (
                      <>
                        ${" "}
                        {selectedInvoice.subAmount.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </>
                    )}
                  </p>
                </div>
                <div className="text-sm font-medium text-green-600">
                  {selectedInvoice.paidDate && (
                    <>
                      Pago em:{" "}
                      <span className="text-gray-800">
                        {new Date(selectedInvoice.paidDate).toLocaleDateString("pt-BR")}
                      </span>
                      <br />
                      {taxInvoice?.rate && !isBrlSupplier && (
                        <span className="text-blue-700 text-xs">Câmbio - (R$ {taxInvoice?.rate.toFixed(4)})</span>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>}

            {selectedProductToAnalyze && (
              <ModalAnaliseProduct
                product={selectedProductToAnalyze}
                onClose={() => setSelectedProductToAnalyze(null)}
                onConfirm={async (quantityAnalizer: number) => {
                  try {
                    setIsSavingId(selectedProductToAnalyze.id);
                    setIsSaving(true);

                    await api.patch("/invoice/update/product", {
                      idProductInvoice: selectedProductToAnalyze.id,
                      bodyupdate: {
                        analising: true,
                        quantityAnalizer: (Number(selectedProductToAnalyze.quantityAnalizer) || 0) + quantityAnalizer,
                      },
                    });
                    setIsSavingId("");

                    const novaInvoice = await atualizarNota(selectedProductToAnalyze.invoiceId);
                    setSelectedInvoice(novaInvoice);
                  } catch (err) {
                    console.error("Erro ao enviar para análise", err);
                    Swal.fire({
                      icon: "error",
                      title: "Erro ao enviar para análise",
                      text: "Não foi possível salvar. Tente novamente.",
                    });
                  } finally {
                    setIsSaving(false);
                    setIsSavingId("");
                    setSelectedProductToAnalyze(null);
                  }
                }}
              />
            )}

            </>
            )}

            <div className="mt-6 flex justify-end">
              {/* <button id="printInvoiceBtn" className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-md mr-2">
                            <i className="fas fa-print mr-2"></i>Imprimir
                        </button>
                        <button id="exportInvoiceBtn" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md">
                            <i className="fas fa-file-export mr-2"></i>Exportar
                        </button> */}
              {/* <button id="completeInvoiceBtn" className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-md ml-2">
                            <i className="fas fa-check mr-2"></i>Marcar como Concluída
                        </button> */}
            </div>
          </div>
          </div>
        </div>
      )}

      {coresAlvo ? (
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 p-3 sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCoresAlvo(null);
          }}
        >
          <div
            className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl bg-white p-4 text-left shadow-xl"
            role="dialog"
            aria-labelledby="cores-preco-titulo"
          >
            <h2 id="cores-preco-titulo" className="text-lg font-semibold text-gray-900">
              Aplicar este preço nas cores
            </h2>
            <p className="mt-1 text-sm text-gray-600">{coresAlvo.nome}</p>
            <p className="mt-2 text-sm font-medium text-gray-800">
              Venda R$ {saleDrafts[coresAlvo.productId]?.sale || "0,00"} · Lojas R${" "}
              {saleDrafts[coresAlvo.productId]?.lojas || "0,00"}
            </p>
            <p className="mt-1 text-xs text-gray-500">A quantidade da nota fica como está. Só o preço muda.</p>
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
              {coresIrmas.length ? (
                <ul className="divide-y divide-gray-100">
                  {coresIrmas.map((item) => (
                    <li key={item.id}>
                      <label className="flex min-h-11 items-center gap-3 py-2">
                        <input
                          type="checkbox"
                          checked={Boolean(coresMarcadas[item.id])}
                          onChange={(event) =>
                            setCoresMarcadas((current) => ({ ...current, [item.id]: event.target.checked }))
                          }
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-gray-900">{item.cor}</span>
                          <span className="block truncate text-xs text-gray-500">
                            {item.code} · {item.name}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-6 text-sm text-gray-500">Nenhuma outra cor desse produto.</p>
              )}
            </div>
            {coresAviso ? <p className="mt-2 text-sm text-red-700">{coresAviso}</p> : null}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {coresIrmas.length ? (
                <button
                  type="button"
                  className="mr-auto min-h-11 rounded-xl border border-gray-200 px-3 text-sm font-medium text-gray-700"
                  onClick={() => {
                    const todas = coresIrmas.every((item) => coresMarcadas[item.id]);
                    const next: Record<string, boolean> = {};
                    if (!todas) for (const item of coresIrmas) next[item.id] = true;
                    setCoresMarcadas(next);
                  }}
                >
                  {coresIrmas.every((item) => coresMarcadas[item.id]) ? "Desmarcar" : "Marcar todas"}
                </button>
              ) : null}
              <button
                type="button"
                className="min-h-11 rounded-xl border border-gray-200 px-4 text-sm font-medium text-gray-700"
                onClick={() => setCoresAlvo(null)}
              >
                Fechar
              </button>
              <button
                type="button"
                className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
                disabled={aplicandoCores || !coresIrmas.some((item) => coresMarcadas[item.id])}
                onClick={() => void aplicarPrecoNasCores()}
              >
                {aplicandoCores ? "Aplicando..." : "Aplicar preço"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal de Histórico de Recebimentos */}
      {receiptHistoryModal.open && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) event.preventDefault();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white p-6 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto mx-4"
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-lg font-medium text-blue-700">Histórico de Recebimentos</h3>
                <p className="text-sm text-gray-600">
                  Produto: <span className="font-semibold">{receiptHistoryModal.productName}</span>
                </p>
                {receiptHistoryModal.productName === "Todos os Produtos Recebidos" && (selectedInvoice || receiptHistory.totalReceivedFromInvoice != null) && (
                  <p className="text-sm font-semibold text-green-700 mt-1">
                    Quantidade total recebida (invoice):{" "}
                    {receiptHistory.totalReceivedFromInvoice ?? selectedInvoice?.products
                      ?.filter((item) => item.receivedQuantity > 0)
                      .reduce((sum, item) => sum + item.receivedQuantity, 0) ?? 0}
                  </p>
                )}
              </div>
              <button
                onClick={() => setReceiptHistoryModal({ open: false, invoiceProductId: null, productName: "" })}
                className="text-gray-500 hover:text-gray-700"
              >
                <XIcon size={24} />
              </button>
            </div>

            {loadingHistory ? (
              <div className="flex justify-center items-center py-8">
                <Loader2 className="h-8 w-8 text-blue-500 animate-spin" />
              </div>
            ) : receiptHistory.grouped.length === 0 ? (
              <div className="text-center py-8 text-gray-500">Nenhum registro de recebimento encontrado.</div>
            ) : (
              <div className="space-y-3">
                {receiptHistory.grouped.map((group, index) => (
                  <div key={index} className="border border-gray-200 rounded-lg overflow-hidden">
                    <button
                      onClick={() => setExpandedDate(expandedDate === group.date ? null : group.date)}
                      className="w-full px-4 py-3 bg-gray-50 hover:bg-gray-100 flex items-center justify-between transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <Eye size={18} className="text-blue-600" />
                        <div className="text-left">
                          <div className="font-semibold text-gray-900 flex flex-col">
                            <span>
                              {new Date(group.date + "T00:00:00").toLocaleDateString("pt-BR", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                              })}
                            </span>
                          </div>
                          <div className="text-sm text-gray-600">
                            {group.entries.length} {group.entries.length === 1 ? "recebimento" : "recebimentos"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="font-bold text-green-600 text-lg">Qtd: {group.quantity}</span>
                        <span
                          className={`transform transition-transform ${
                            expandedDate === group.date ? "rotate-180" : ""
                          }`}
                        >
                          ▼
                        </span>
                      </div>
                    </button>
                    {expandedDate === group.date && (
                      <div className="bg-white border-t border-gray-200">
                        <table className="min-w-full divide-y divide-gray-200">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                                Data e Horário
                              </th>
                              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                                Operador
                              </th>
                              <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">
                                Invoice
                              </th>
                              <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">
                                Quantidade
                              </th>
                              <th className="px-4 py-2 text-center text-xs font-medium text-gray-500 uppercase">
                                Visualizar
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {group.entries.map((entry: any, entryIndex: number) => {
                              const entryDate = new Date(entry.date);
                              // Converter para timezone local
                              const localDate = new Date(entryDate.getTime() - entryDate.getTimezoneOffset() * 60000);
                              const dataFormatada = localDate.toLocaleDateString("pt-BR", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                              });
                              const horaFormatada = localDate.toLocaleTimeString("pt-BR", {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              });
                              return (
                                <tr key={entry.id || entryIndex} className="hover:bg-gray-50">
                                  <td className="px-4 py-2 text-sm text-gray-700">
                                    <div className="flex flex-col">
                                      <span>{dataFormatada}</span>
                                      <span className="text-gray-500 text-xs">{horaFormatada}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-2 text-sm text-gray-700">
                                    {entry.user?.name || entry.operator?.name || entry.userName || "—"}
                                  </td>
                                  <td className="px-4 py-2 text-sm text-gray-700">
                                    {entry.invoiceNumber || selectedInvoice?.number || "—"}
                                  </td>
                                  <td className="px-4 py-2 text-sm text-right font-semibold text-green-600">
                                    {entry.quantity}
                                  </td>
                                  <td className="px-4 py-2 text-sm text-center">
                                    <button
                                      onClick={() => setViewingEntry(entry)}
                                      className="text-blue-600 hover:text-blue-800 p-1 rounded hover:bg-blue-50"
                                      title="Ver detalhes"
                                    >
                                      <Eye size={18} />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Detalhes do Recebimento */}
      {viewingEntry && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) event.preventDefault();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white p-6 rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto mx-4"
          >
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-lg font-medium text-blue-700">Detalhes do Recebimento</h3>
                <p className="text-sm text-gray-600">
                  Produto: <span className="font-semibold">{viewingEntry.productName || "—"}</span>
                </p>
              </div>
              <button onClick={() => setViewingEntry(null)} className="text-gray-500 hover:text-gray-700">
                <XIcon size={24} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-gray-700">Data e Horário:</p>
                  <p className="text-sm text-gray-900">
                    {(() => {
                      const entryDate = new Date(viewingEntry.date);
                      const localDate = new Date(entryDate.getTime() - entryDate.getTimezoneOffset() * 60000);
                      return localDate.toLocaleString("pt-BR", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      });
                    })()}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-700">Quantidade:</p>
                  <p className="text-sm font-semibold text-green-600">{viewingEntry.quantity}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-700">Operador:</p>
                  <p className="text-sm text-gray-900">
                    {viewingEntry.user?.name || viewingEntry.operator?.name || viewingEntry.userName || "—"}
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-700">Invoice:</p>
                  <p className="text-sm text-gray-900">
                    {viewingEntry.invoiceNumber || selectedInvoice?.number || "—"}
                  </p>
                </div>
              </div>

              {viewingEntry.productName && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">Produtos Recebidos:</p>
                  <div className="bg-gray-50 p-3 rounded">
                    <p className="text-sm text-gray-900">
                      <strong>{viewingEntry.productName}</strong> - Qtd: {viewingEntry.quantity}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
