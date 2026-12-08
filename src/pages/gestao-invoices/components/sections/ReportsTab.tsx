import { useEffect, useState } from "react";
import { formatCurrency } from "../../../cambiobackoffice/formatCurrencyUtil";
import { InvoiceData, InvoiceHistory } from "./InvoiceHistory";
import { api } from "../../../../services/api";
import { InvoiceHistoryReport, saoPauloDay } from "./InvoiceHistoryReport";
import { contarEtiquetas, periodoEtiquetas, type LinhaRecebimento } from "./contagemEtiquetas";
import { carregarGruposEtiqueta, lerGruposEtiqueta } from "./etiquetaCache";
import { carregarRelatorio, lerRelatorio } from "./relatorioCache";
import { DatePreset } from "../../../client/cadastros/catalog/FormBits";
import SearchableSelect from "../../../client/cadastros/produtos/SearchableSelect";

const STATUS_OPCOES = [
  { id: "all", label: "Pendentes + Pagas" },
  { id: "pending", label: "Apenas Pendentes" },
  { id: "paid", label: "Apenas Pagas" },
  { id: "completed", label: "Apenas Concluídas" },
  { id: "finalized", label: "Apenas Impressas" },
];

function isFinalizedInvoice(invoice: InvoiceData) {
  return Boolean(invoice.completed && invoice.paid && invoice.labelsPrintedAt);
}

function noPeriodo(dia: string, inicio: string, fim: string) {
  if (!inicio && !fim) return true;
  if (!dia) return false;
  if (inicio && dia < inicio) return false;
  if (fim && dia > fim) return false;
  return true;
}

export function ReportsTab() {
  const guardado = lerRelatorio();
  const [invoices, setInvoices] = useState<InvoiceData[]>(() => (guardado?.invoices || []) as InvoiceData[]);

  const [isSaving, setIsSaving] = useState(false);
  const [isSaving2, setIsSaving2] = useState(false);
  const [loading, setLoading] = useState(!guardado);

  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>(() => guardado?.suppliers || []);

  const fetchData = async () => {
    try {
      const dados = await carregarRelatorio();
      setSuppliers(dados.suppliers);
      setInvoices(dados.invoices);
    } catch (error) {
      console.error("Erro ao buscar dados:", error);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchData();
  }, []);

  const faixaEtiquetas = periodoEtiquetas();
  const initialRange = {
    startDate: faixaEtiquetas.inicio,
    endDate: faixaEtiquetas.fim,
  };
  const filtroInicial = {
    startDate: initialRange.startDate,
    endDate: initialRange.endDate,
    status: "all",
    supplier: "all",
  };
  const [draft, setDraft] = useState(filtroInicial);
  const [filters, setFilters] = useState(filtroInicial);
  const [showReceipts, setShowReceipts] = useState(false);
  const contaInicial = (() => {
    const groups = lerGruposEtiqueta(initialRange.startDate, initialRange.endDate);
    return groups ? contarEtiquetas(groups as Array<{ entries?: LinhaRecebimento[] }>, initialRange.startDate, initialRange.endDate) : null;
  })();
  const [printCount, setPrintCount] = useState(contaInicial?.printCount ?? 0);
  const [printedCount, setPrintedCount] = useState(contaInicial?.printedCount ?? 0);
  const [linhasEtiqueta, setLinhasEtiqueta] = useState<LinhaRecebimento[]>(contaInicial?.linhas ?? []);
  const [idsGerar, setIdsGerar] = useState<string[]>(contaInicial?.idsGerar ?? []);
  const [idsImpressas, setIdsImpressas] = useState<string[]>(contaInicial?.idsImpressas ?? []);
  const [etiquetasProntas, setEtiquetasProntas] = useState(Boolean(contaInicial));
  const [markTick, setMarkTick] = useState(0);

  const pickStatus = (status: string) => {
    setShowReceipts(false);
    setFilters((current) => ({ ...current, status }));
    setDraft((current) => ({ ...current, status }));
  };

  const aplicarFiltro = (event?: React.FormEvent) => {
    event?.preventDefault();
    if (draft.status !== filters.status) setShowReceipts(false);
    setFilters(draft);
  };

  const passaData = (invoice: InvoiceData, status: string) => {
    const base = status === "completed" ? invoice.completedDate || "" : invoice.date;
    return noPeriodo(saoPauloDay(base), filters.startDate, filters.endDate);
  };

  const mesmoFornecedor = (invoice: InvoiceData) =>
    filters.supplier === "all" || invoice.supplierId === filters.supplier;

  const filteredInvoices = invoices.filter((invoice) => {
    if (!mesmoFornecedor(invoice)) return false;

    // Concluída é a nota em que todos os produtos chegaram. Impressão fica nos cards de etiqueta.
    if (filters.status === "pending") {
      return !invoice.completed && !invoice.paid && passaData(invoice, "pending");
    }
    if (filters.status === "paid") {
      return invoice.paid && !invoice.completed && passaData(invoice, "paid");
    }
    if (filters.status === "completed") {
      return Boolean(invoice.completed) && passaData(invoice, "completed");
    }
    if (filters.status === "finalized") {
      return isFinalizedInvoice(invoice) && passaData(invoice, "finalized");
    }
    return !invoice.completed && passaData(invoice, "all");
  });

  const invoicesDaAba = filters.status === "completed"
    ? [...filteredInvoices].sort((a, b) => {
        const momento = (valor: string | null) => {
          const ms = valor ? new Date(valor).getTime() : 0;
          return Number.isNaN(ms) ? 0 : ms;
        };
        return momento(b.completedDate) - momento(a.completedDate) || momento(b.date) - momento(a.date);
      })
    : filteredInvoices;

  const pendingCount = invoices.filter((inv) => !inv.completed && !inv.paid && mesmoFornecedor(inv) && passaData(inv, "pending")).length;
  const paidCount = invoices.filter((inv) => inv.paid && !inv.completed && mesmoFornecedor(inv) && passaData(inv, "paid")).length;
  const completedCount = invoices.filter((inv) => inv.completed && mesmoFornecedor(inv) && passaData(inv, "completed")).length;

  useEffect(() => {
    let cancel = false;
    const aplicar = () => {
      const groups = lerGruposEtiqueta(filters.startDate, filters.endDate);
      if (!groups) return;
      const conta = contarEtiquetas(groups as Array<{ entries?: LinhaRecebimento[] }>, filters.startDate, filters.endDate);
      setLinhasEtiqueta(conta.linhas);
      setIdsGerar(conta.idsGerar);
      setIdsImpressas(conta.idsImpressas);
      setPrintCount(conta.printCount);
      setPrintedCount(conta.printedCount);
      setEtiquetasProntas(true);
    };
    aplicar();
    carregarGruposEtiqueta(filters.startDate, filters.endDate, markTick > 0)
      .then(() => {
        if (!cancel) aplicar();
      })
      .catch(() => {
        if (!cancel) setEtiquetasProntas(true);
      });
    return () => {
      cancel = true;
    };
  }, [filters.startDate, filters.endDate, markTick]);

  const statusLabel = STATUS_OPCOES.find((item) => item.id === draft.status)?.label || "Pendentes + Pagas";
  const supplierName = draft.supplier === "all" ? "" : suppliers.find((item) => item.id === draft.supplier)?.name || "";

  return (
    <div className="pdv-cli-page pdv-relatorio-compra">
      <form className="pdv-cad-filters pdv-rel-filters" onSubmit={aplicarFiltro}>
        <label>
          Data inicial
          <span className="pdv-date-field">
            <input
              type="date"
              value={draft.startDate}
              onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
            />
            <DatePreset onPick={(startDate, endDate) => setDraft({ ...draft, startDate, endDate })} />
          </span>
        </label>
        <label>
          Data final
          <span className="pdv-date-field">
            <input
              type="date"
              value={draft.endDate}
              onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
            />
            <DatePreset onPick={(startDate, endDate) => setDraft({ ...draft, startDate, endDate })} />
          </span>
        </label>
        <label>
          Status
          <SearchableSelect
            value={draft.status === "all" ? "" : statusLabel}
            emptyLabel="Pendentes + Pagas"
            options={STATUS_OPCOES.filter((item) => item.id !== "all").map((item) => item.label)}
            onChange={(next) => {
              const achado = STATUS_OPCOES.find((item) => item.label === next);
              setDraft({ ...draft, status: achado?.id || "all" });
            }}
          />
        </label>
        <label>
          Fornecedor
          <SearchableSelect
            value={supplierName}
            emptyLabel="Todos"
            options={suppliers.map((item) => item.name)}
            onChange={(next) => {
              const achado = suppliers.find((item) => item.name === next);
              setDraft({ ...draft, supplier: achado?.id || "all" });
            }}
          />
        </label>
        <div className="pdv-cad-filters-go">
          <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">Filtrar</button>
        </div>
      </form>

      <div className="pdv-compra-cards pdv-rel-cards">
        <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${filters.status === "pending" && !showReceipts ? " is-on" : ""}`} onClick={() => pickStatus("pending")}>
          <span>Pendentes</span>
          <strong>{pendingCount}</strong>
          <em>Aguardando pagamento</em>
        </button>
        <button type="button" className={`pdv-compra-card pdv-compra-card-concluidas${filters.status === "paid" && !showReceipts ? " is-on" : ""}`} onClick={() => pickStatus("paid")}>
          <span>Pagas</span>
          <strong>{paidCount}</strong>
          <em>Invoices pagas</em>
        </button>
        <button type="button" className={`pdv-compra-card pdv-compra-card-nova${filters.status === "completed" && !showReceipts ? " is-on" : ""}`} onClick={() => pickStatus("completed")}>
          <span>Concluídas</span>
          <strong>{completedCount}</strong>
          <em>Todos os produtos chegaram</em>
        </button>
        <button type="button" className={`pdv-compra-card pdv-compra-card-estornadas${showReceipts ? " is-on" : ""}`} onClick={() => setShowReceipts(true)}>
          <span>Etiquetas</span>
          <strong>{printCount}</strong>
          <em>Recebimento do dia</em>
        </button>
        <button type="button" className={`pdv-compra-card pdv-rel-card-impressas${filters.status === "finalized" && !showReceipts ? " is-on" : ""}`} onClick={() => pickStatus("finalized")}>
          <span>Impressas</span>
          <strong>{printedCount}</strong>
          <em>Depois da impressão</em>
        </button>
      </div>

      {/* Tabela de Relatórios */}
      {/* <InvoiceHistoryReport invoiceHistory={filteredInvoices} setInvoiceHistory={setInvoices} /> */}
      <InvoiceHistoryReport
        invoicesReady={!loading}
        onReload={fetchData}
        printTable={showReceipts || filters.status === "finalized"}
        listReady={etiquetasProntas}
        seedEntries={linhasEtiqueta}
        reprint={filters.status === "finalized" && !showReceipts}
        printInvoiceIds={
          showReceipts
            ? idsGerar
            : filters.status === "finalized"
              ? idsImpressas
              : undefined
        }
        onLabelsPrinted={async ({ invoiceId, invoiceNumber, day, historyIds }) => {
          const id = invoiceId || invoices.find((invoice) => String(invoice.number) === String(invoiceNumber))?.id;
          if (!id) return;
          const reprint = filters.status === "finalized" && !showReceipts;
          const { data } = await api.post(`/invoice/labels-printed/${id}`, {
            ...(day && !reprint ? { day } : {}),
            ...(historyIds?.length ? { ids: historyIds } : {}),
          });
          if (!data?.invoicePrinted) {
            setMarkTick((value) => value + 1);
            return;
          }
          const stamped = data.labelsPrintedAt || new Date().toISOString();
          setInvoices((current) =>
            current.map((invoice) => (invoice.id === id ? { ...invoice, labelsPrintedAt: stamped } : invoice)),
          );
          setMarkTick((value) => value + 1);
        }}
        mostrarConclusao={filters.status === "completed" && !showReceipts}
        invoiceHistory={invoicesDaAba as unknown as import("./InvoiceHistoryReport").InvoiceData[]}
        setInvoiceHistory={
          setInvoices as unknown as React.Dispatch<React.SetStateAction<import("./InvoiceHistoryReport").InvoiceData[]>>
        }
      />
    </div>
  );
}
