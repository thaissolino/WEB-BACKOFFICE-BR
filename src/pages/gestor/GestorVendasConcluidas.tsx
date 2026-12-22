import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search, Truck, X } from "lucide-react";
import Swal from "sweetalert2";
import { api, parseError } from "../../services/api";
import { printNotinha } from "../../lib/notinhaZebra";
import GestaoShell from "./GestaoShell";
import { carregarVendas, lerVendas } from "./vendasCache";
import { SaleFilterBar } from "../client/movimentacoes/LojaVendasPainel";
import { ALL_SALE_FILTERS, type SaleFilters } from "../client/movimentacoes/lojaSalesFilters";
import "../client/cadastros/cadastros.css";

type Line = {
  id: string;
  name: string;
  code: string;
  price: number;
  qty: number;
  imeis?: string[];
};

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

type Buyer = {
  id: string;
  name: string;
  email: string;
  username: string;
  document: string;
  storeName?: string;
};

type ConferenceRead = {
  code: string;
  name: string;
  at: string;
};

type ImeiSuggestion = {
  imei: string;
  productName: string;
  invoiceNumber: string;
  code: string;
};

type ClosedSale = {
  id: string;
  lines: Line[];
  address: Address;
  total: number;
  observacao: string;
  createdAt: string;
  closedAt: string | null;
  client: Buyer | null;
  dispatchStatus: "A ENVIAR" | "EM SEPARAÇÃO" | "ENVIADO";
  conference: {
    reads: ConferenceRead[];
    imeis: string[];
  };
  blockers: string[];
  devices?: { imei: string; code: string; name: string }[];
  estornada?: boolean;
};

function money(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function when(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("pt-BR");
}

function orderCode(id: string) {
  return id.slice(0, 8).toUpperCase();
}

function diaDoPedido(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  const mes = String(date.getMonth() + 1).padStart(2, "0");
  const dia = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mes}-${dia}`;
}

function pedidoNoFiltro(order: ClosedSale, filters: SaleFilters) {
  const cod = filters.cod.trim().toLowerCase();
  const nome = filters.nome.trim().toLowerCase();
  const code = orderCode(order.id).toLowerCase();
  if (cod && !code.includes(cod) && !order.id.toLowerCase().includes(cod)) return false;
  const cliente = [order.client?.name, order.client?.storeName, order.address?.nome].join(" ").toLowerCase();
  if (nome && !cliente.includes(nome)) return false;
  const dia = diaDoPedido(order.closedAt || order.createdAt);
  if ((filters.inicio || filters.fim) && !dia) return false;
  if (filters.inicio && dia < filters.inicio) return false;
  if (filters.fim && dia > filters.fim) return false;
  return true;
}

function notinhaOf(order: ClosedSale) {
  return {
    code: orderCode(order.id),
    issuedAt: when(order.closedAt || order.createdAt),
    seller: "Black Rabbit",
    clientName: order.client?.name || order.address?.nome || "Cliente",
    lines: order.lines.map((line) => ({
      code: line.code || "",
      name: line.name || "",
      qty: `${line.qty} un`,
      amount: money(Number(line.price || 0) * Number(line.qty || 0)),
    })),
    total: "",
    printedAt: "",
  };
}

function readsOf(order: ClosedSale, line: Line) {
  const code = (line.code || "").trim().toUpperCase();
  return (order.conference?.reads || []).filter((read) => (read.code || "").trim().toUpperCase() === code).length;
}

function serialKey(serial: string) {
  return (serial || "").trim().toUpperCase().replace(/\s/g, "");
}

function serialsOf(order: ClosedSale, line: Line) {
  const code = (line.code || "").trim().toUpperCase();
  const linked = (order.devices || [])
    .filter((device) => (device.code || "").trim().toUpperCase() === code)
    .map((device) => device.imei)
    .filter(Boolean);
  const seen = new Set<string>();
  const all: string[] = [];
  for (const serial of [...linked, ...(line.imeis || [])]) {
    const key = serialKey(serial);
    if (key.length < 8 || seen.has(key)) continue;
    seen.add(key);
    all.push(serial.trim());
  }
  return all;
}

function lineKey(line: Line) {
  return line.id || `${line.code}-${line.name}`;
}

/** Seriais gravados na conferência, inclusive os que não existem no estoque. */
function registeredSerials(order: ClosedSale) {
  const seen = new Set<string>();
  const all: string[] = [];
  for (const serial of order.conference?.imeis || []) {
    const key = serialKey(serial);
    if (key.length < 8 || seen.has(key)) continue;
    seen.add(key);
    all.push(serial.trim());
  }
  return all;
}

function serialsByLine(order: ClosedSale) {
  const groups = new Map<string, string[]>();
  const taken = new Set<string>();
  for (const line of order.lines) {
    const own = serialsOf(order, line).filter((serial) => {
      const key = serialKey(serial);
      if (taken.has(key)) return false;
      taken.add(key);
      return true;
    });
    const room = Math.max(0, Number(line.qty) || 0);
    groups.set(lineKey(line), own.slice(0, room));
  }
  const loose = registeredSerials(order).filter((serial) => !taken.has(serialKey(serial)));
  for (const line of order.lines) {
    const list = groups.get(lineKey(line)) || [];
    const room = Math.max(0, Number(line.qty) || 0) - list.length;
    if (room <= 0) continue;
    const next = loose.splice(0, room);
    next.forEach((serial) => taken.add(serialKey(serial)));
    groups.set(lineKey(line), [...list, ...next]);
  }
  return groups;
}

function serialList(serials: string[]) {
  return serials;
}

function shown(value?: string | null) {
  const text = (value || "").trim();
  return text || "—";
}

function beep(ok: boolean) {
  try {
    const context = new AudioContext();
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.value = 0.04;
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start();
    osc.stop(context.currentTime + 0.08);
    window.setTimeout(() => context.close(), 200);
  } catch {
    /* o bip é só um aviso; a mensagem na tela é o que vale */
  }
}

function writtenNote(value: string) {
  return (value || "")
    .replace(/\d{8,}/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .trim();
}

function statusLabel(status?: string, estornada?: boolean) {
  if (estornada) return "Estornada";
  if (status === "ENVIADO" || status === "CONFERIDO") return "Concluído";
  return "Em separação";
}

function isSent(status?: string) {
  return status === "ENVIADO" || status === "CONFERIDO";
}

function StatusBadge({ status, estornada }: { status: string; estornada?: boolean }) {
  const tone = estornada ? "bg-red-700 text-white" : isSent(status) ? "bg-green-700 text-white" : "bg-yellow-400 text-yellow-950";
  return <span className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-semibold leading-none ${tone}`}>{statusLabel(status, estornada)}</span>;
}

function addressLine(address?: Address) {
  if (!address) return "—";
  const street = [address.rua, address.numero, address.bairro].filter(Boolean).join(", ");
  const city = [address.cidade, address.cep].filter(Boolean).join(" · ");
  return [address.titulo, address.nome, street, city].filter(Boolean).join(" — ") || "—";
}

export default function GestorVendasConcluidas() {
  const salvas = (lerVendas("") || []) as ClosedSale[];
  const [orders, setOrders] = useState<ClosedSale[]>(salvas);
  const [lane, setLane] = useState<"separacao" | "concluidas" | "estornadas">("separacao");
  const [draft, setDraft] = useState<SaleFilters>(ALL_SALE_FILTERS);
  const [filters, setFilters] = useState<SaleFilters>(ALL_SALE_FILTERS);
  const [selectedId, setSelectedId] = useState("");
  const [conferenceId, setConferenceId] = useState("");
  const [vistaId, setVistaId] = useState("");
  const [imeiCode, setImeiCode] = useState("");
  const [obsDraft, setObsDraft] = useState("");
  const [imeiSuggestions, setImeiSuggestions] = useState<ImeiSuggestion[]>([]);
  const [imeiMenuOpen, setImeiMenuOpen] = useState(false);
  const imeiBoxRef = useRef<HTMLDivElement>(null);
  const ordersTableRef = useRef<HTMLDivElement>(null);
  const orderDetailRef = useRef<HTMLElement>(null);
  const obsFocused = useRef(false);
  const [notice, setNotice] = useState("");
  const [concludedNotice, setConcludedNotice] = useState("");
  const [acting, setActing] = useState(false);
  const [openSerials, setOpenSerials] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(salvas.length === 0);
  const [error, setError] = useState("");
  const [zebraNotice, setZebraNotice] = useState("");
  const imeiRef = useRef<HTMLInputElement>(null);
  const resumeImei = useRef(false);
  useEffect(() => {
    if (!selectedId) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (ordersTableRef.current?.contains(target)) return;
      if (orderDetailRef.current?.contains(target)) return;
      if (target.closest("[role='dialog'], .swal2-container")) return;
      setSelectedId("");
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [selectedId]);

  async function load(term = "", fresco = false) {
    const cached = lerVendas(term.trim()) as ClosedSale[] | null;
    if (cached) {
      setOrders(cached);
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
    try {
      const next = (await carregarVendas(term.trim(), fresco)) as ClosedSale[];
      setOrders(next);
      setSelectedId((current) => (next.some((order) => order.id === current) ? current : ""));
      setConferenceId((current) => (next.some((order) => order.id === current) ? current : ""));
      setError("");
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível carregar as vendas concluídas.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const seen = new Set<string>();
    let armed = false;
    let stop = false;
    let chain = Promise.resolve();
    let timer = 0;

    function armar(next: ClosedSale[]) {
      if (armed || stop) return;
      next.forEach((order) => seen.add(order.id));
      armed = true;
    }

    async function watch() {
      try {
        const next = (await carregarVendas("", true)) as ClosedSale[];
        if (stop) return;
        if (!armed) {
          armar(next);
          return;
        }
        const fresh = next
          .filter((order) => !order.estornada && !seen.has(order.id))
          .sort((a, b) => new Date(a.closedAt || a.createdAt).getTime() - new Date(b.closedAt || b.createdAt).getTime());
        fresh.forEach((order) => seen.add(order.id));
        if (fresh.length) setOrders(next);
        fresh.forEach((order) => {
          chain = chain.then(() =>
            printNotinha(notinhaOf(order), "auto").catch((err: Error) => {
              setZebraNotice(err.message || "Não foi para a impressora.");
            }),
          );
        });
      } catch {
        /* tenta de novo no próximo ciclo */
      }
    }

    void carregarVendas("")
      .then((next) => armar(next as ClosedSale[]))
      .catch(() => undefined)
      .finally(() => {
        if (!stop) timer = window.setInterval(watch, 8000);
      });
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  function aplicarFiltro(next: SaleFilters) {
    setFilters(next);
    void load("", true);
  }

  const conference = useMemo(
    () => orders.find((order) => order.id === conferenceId) || null,
    [orders, conferenceId],
  );

  useEffect(() => {
    if (conferenceId) imeiRef.current?.focus();
  }, [conferenceId]);

  useEffect(() => {
    if (acting || !resumeImei.current) return;
    resumeImei.current = false;
    const timer = window.setTimeout(() => {
      const field = imeiRef.current;
      if (!field || field.disabled) return;
      field.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [acting]);

  useEffect(() => {
    if (!conferenceId) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [conferenceId]);

  useEffect(() => {
    if (!conference || obsFocused.current) return;
    setObsDraft(writtenNote(conference.observacao || ""));
  }, [conference]);

  useEffect(() => {
    if (!conferenceId) return;
    const q = imeiCode.replace(/[^a-z0-9]/gi, "");
    const handle = window.setTimeout(() => {
      void loadImeiSuggestions(conferenceId, q.length >= 3 ? q : undefined);
    }, 200);
    return () => window.clearTimeout(handle);
  }, [conferenceId, imeiCode]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (imeiBoxRef.current && !imeiBoxRef.current.contains(event.target as Node)) {
        setImeiMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  function openConference(id: string) {
    setSelectedId(id);
    setConferenceId(id);
    setNotice("");
    setConcludedNotice("");
    setImeiCode("");
    setImeiMenuOpen(false);
    api
      .get(`/backoffice/vendas-concluidas/${id}`)
      .then(({ data }) => {
        const order = data?.order as ClosedSale | undefined;
        if (!order) return;
        setOrders((prev) => prev.map((item) => (item.id === order.id ? order : item)));
      })
      .catch(() => undefined);
  }

  async function loadImeiSuggestions(id: string, q?: string) {
    try {
      const { data } = await api.get(`/backoffice/vendas-concluidas/${id}/imeis`, {
        params: q ? { q } : undefined,
      });
      setImeiSuggestions((data?.imeis || []) as ImeiSuggestion[]);
    } catch {
      setImeiSuggestions([]);
    }
  }

  function pickImei(imei: string) {
    setImeiCode(imei);
    setImeiMenuOpen(false);
    act("imei", imei);
  }

  function saveObs() {
    if (!conference) return;
    const note = writtenNote(obsDraft);
    if (writtenNote(conference.observacao || "") === note) return;
    act("obs", note);
  }

  async function act(
    action: "scan" | "imei" | "reset" | "conclude" | "obs" | "autofill" | "trocar",
    value?: string,
    orderId?: string,
    confirmUnknown = false,
  ) {
    const id = orderId || conferenceId;
    if (!id || acting) return;
    setActing(true);
    setNotice("");
    try {
      const { data } = await api.post(`/backoffice/vendas-concluidas/${id}/conferencia`, {
        action,
        value,
        confirmUnknown,
      });
      if (data?.confirmUnknown && action === "imei") {
        beep(false);
        const sure = await Swal.fire({
          icon: "warning",
          title: "IMEI não cadastrado",
          text: "Esse IMEI não está na base. Confirmar mesmo assim?",
          showCancelButton: true,
          confirmButtonText: "Sim, confirmar",
          cancelButtonText: "Cancelar",
          buttonsStyling: false,
          customClass: {
            confirmButton: "bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-semibold mr-2",
            cancelButton: "bg-gray-300 text-gray-800 hover:bg-gray-400 px-4 py-2 rounded font-semibold",
          },
        });
        if (!sure.isConfirmed) {
          setNotice("Confirmação cancelada. O IMEI não foi registrado.");
          return;
        }
        const again = await api.post(`/backoffice/vendas-concluidas/${id}/conferencia`, {
          action,
          value,
          confirmUnknown: true,
        });
        const saved = again.data.order as ClosedSale;
        setOrders((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
        setImeiCode("");
        if (typeof again.data.notice === "string" && again.data.notice) setNotice(again.data.notice);
        void loadImeiSuggestions(id);
        beep(true);
        return;
      }
      const order = data.order as ClosedSale;
      setOrders((prev) => prev.map((item) => (item.id === order.id ? order : item)));
      if (action === "scan" || action === "imei") setImeiCode("");
      if (action === "conclude") {
        setConferenceId("");
        setImeiMenuOpen(false);
        setConcludedNotice("Conferência concluída. O pedido voltou para Vendas concluídas.");
      } else if (typeof data.notice === "string" && data.notice) setNotice(data.notice);
      if (action === "imei" || action === "reset" || action === "autofill") void loadImeiSuggestions(id);
      if (action !== "reset" && action !== "obs" && action !== "autofill") beep(true);
    } catch (err) {
      const parsed = parseError(err);
      setNotice(parsed.friend || parsed.message || "Não foi possível atualizar a conferência.");
      beep(false);
    } finally {
      setActing(false);
      if (action === "scan" || action === "imei" || action === "reset") resumeImei.current = true;
    }
  }

  async function estornar(id: string) {
    const sure = await Swal.fire({
      icon: "warning",
      title: "Estornar este pedido?",
      text: "O crédito volta para o lojista e o estoque volta para o backoffice.",
      showCancelButton: true,
      confirmButtonText: "Estornar",
      cancelButtonText: "Cancelar",
      buttonsStyling: false,
      customClass: {
        confirmButton: "bg-red-700 text-white hover:bg-red-800 px-4 py-2 rounded font-semibold mr-2",
        cancelButton: "bg-gray-300 text-gray-800 hover:bg-gray-400 px-4 py-2 rounded font-semibold",
      },
    });
    if (!sure.isConfirmed || acting) return;
    setActing(true);
    setNotice("");
    try {
      const { data } = await api.post(`/backoffice/vendas-concluidas/${id}/estornar`);
      const order = data.order as ClosedSale;
      setOrders((prev) => prev.map((item) => (item.id === order.id ? order : item)));
      if (conferenceId === id) setConferenceId("");
      if (selectedId === id) setSelectedId("");
      setNotice(typeof data.notice === "string" && data.notice ? data.notice : "Pedido estornado.");
    } catch (err) {
      const parsed = parseError(err);
      setNotice(parsed.friend || parsed.message || "Não foi possível estornar o pedido.");
    } finally {
      setActing(false);
    }
  }

  function confirmLookup(raw: string) {
    const typed = raw.trim();
    if (!typed || !conference) return;
    const key = typed.toUpperCase();
    const byCode = conference.lines.some((line) => (line.code || "").trim().toUpperCase() === key);
    setImeiMenuOpen(false);
    if (byCode) act("scan", typed);
    else act("imei", typed);
  }

  const imeiQuery = imeiCode.replace(/[^a-z0-9]/gi, "").toUpperCase();
  const takenImeis = new Set((conference?.conference.imeis || []).map((item) => item.trim().toUpperCase()));
  const imeiMatches = imeiQuery
    ? imeiSuggestions
        .filter((item) => {
          if (takenImeis.has(item.imei.trim().toUpperCase())) return false;
          const serial = item.imei.replace(/[^a-z0-9]/gi, "").toUpperCase();
          if (serial.includes(imeiQuery)) return true;
          return `${item.productName} ${item.invoiceNumber}`.toUpperCase().includes(imeiQuery);
        })
        .slice(0, 12)
    : [];
  const codeMatches = imeiQuery && conference
    ? conference.lines.filter((line) => {
        const code = (line.code || "").trim().toUpperCase();
        const name = (line.name || "").toUpperCase();
        return code.includes(imeiQuery) || name.includes(imeiQuery);
      })
    : [];

  const lanes = {
    separacao: orders.filter((order) => !order.estornada && !isSent(order.dispatchStatus)),
    concluidas: orders.filter((order) => !order.estornada && isSent(order.dispatchStatus)),
    estornadas: orders.filter((order) => order.estornada),
  };
  const filtroAtivo = Boolean(filters.inicio || filters.fim || filters.cod.trim() || filters.nome.trim());
  const visible = lanes[lane].filter((order) => pedidoNoFiltro(order, filters));
  const total = visible.reduce((sum, order) => sum + Number(order.total || 0), 0);

  return (
    <GestaoShell
      title="Vendas concluídas"
      subtitle="Pedidos fechados pelos lojistas. A etiqueta sai sozinha nesta tela quando um pedido novo entra."
      badge="Despacho"
    >
      {concludedNotice ? (
        <div className="mb-4 rounded border border-green-300 bg-green-50 px-4 py-3 text-green-800" role="status">
          {concludedNotice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 rounded border border-red-300 bg-red-50 px-4 py-3 text-red-700" role="alert">
          {error}
        </div>
      ) : null}

      <div className="pdv-compra-cards">
        <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${lane === "separacao" ? " is-on" : ""}`} onClick={() => setLane("separacao")}>
          <span>Em separação</span>
          <strong>{lanes.separacao.length}</strong>
          <em>Falta conferir</em>
        </button>
        <button type="button" className={`pdv-compra-card pdv-compra-card-concluidas${lane === "concluidas" ? " is-on" : ""}`} onClick={() => setLane("concluidas")}>
          <span>Concluídas</span>
          <strong>{lanes.concluidas.length}</strong>
          <em>Já enviadas</em>
        </button>
        <button type="button" className={`pdv-compra-card pdv-compra-card-estornadas${lane === "estornadas" ? " is-on" : ""}`} onClick={() => setLane("estornadas")}>
          <span>Estornadas</span>
          <strong>{lanes.estornadas.length}</strong>
          <em>Vendas estornadas</em>
        </button>
        <div className="pdv-compra-card pdv-compra-card-nova">
          <span>Valor</span>
          <strong>{money(total)}</strong>
          <em>Desta lista</em>
        </div>
      </div>

      <div className="pdv-cli-page">
        <SaleFilterBar
          draft={draft}
          onDraft={setDraft}
          onApply={aplicarFiltro}
          onClear={() => {
            setDraft(ALL_SALE_FILTERS);
            setFilters(ALL_SALE_FILTERS);
            void load("", true);
          }}
        />
      </div>

      <div ref={ordersTableRef} className="overflow-visible rounded-lg border border-gray-200 bg-white shadow-sm">
        {isLoading && orders.length === 0 ? (
          <p className="flex items-center gap-2 p-6 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" /> Carregando vendas...
          </p>
        ) : visible.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <Truck size={32} className="mx-auto mb-2 opacity-50" />
            <p className="font-medium">{filtroAtivo ? "Nenhuma venda para o filtro atual." : "Nenhum pedido neste status."}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-600">
                <tr>
                  <th className="px-3 py-3 text-center font-semibold">Pedido</th>
                  <th className="px-3 py-3 text-center font-semibold">Fechado em</th>
                  <th className="px-3 py-3 text-center font-semibold">Lojista / Loja</th>
                  <th className="px-3 py-3 text-center font-semibold">Documento</th>
                  <th className="px-3 py-3 text-center font-semibold">Itens</th>
                  <th className="px-3 py-3 text-center font-semibold">Total</th>
                  <th className="px-3 py-3 text-center font-semibold">Status</th>
                  <th className="px-3 py-3 text-center font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.map((order) => {
                  const active = order.id === selectedId;
                  const units = order.lines.reduce((sum, line) => sum + Number(line.qty || 0), 0);
                  return (
                    <tr
                      key={order.id}
                      className={active ? "cursor-pointer bg-blue-50" : "cursor-pointer hover:bg-gray-50"}
                      onClick={() => {
                        if (selectedId === order.id) {
                          setSelectedId("");
                          setConferenceId("");
                          return;
                        }
                        setSelectedId(order.id);
                        if (conferenceId !== order.id) setConferenceId("");
                      }}
                    >
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle font-mono font-semibold text-gray-900">{orderCode(order.id)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle text-gray-700">{when(order.closedAt || order.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle font-medium text-gray-900">
                        {[order.client?.name, order.client?.storeName].map((item) => (item || "").trim().toLocaleUpperCase("pt-BR")).filter(Boolean).join(" / ") || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle text-gray-700">{shown(order.client?.document)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle text-gray-700">{units}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle font-semibold text-gray-900">{money(order.total)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-center align-middle">
                        <StatusBadge status={order.dispatchStatus || "A ENVIAR"} estornada={order.estornada} />
                      </td>
                      <td className="px-3 py-3 text-center align-middle">
                        <div className="flex flex-nowrap items-center justify-center gap-2">
                          <button
                            type="button"
                            className="venda-lupa"
                            aria-label={`Ver pedido ${orderCode(order.id)}`}
                            title="Ver pedido"
                            onClick={(event) => {
                              event.stopPropagation();
                              setVistaId(order.id);
                            }}
                          >
                            <Search size={15} />
                          </button>
                          {isSent(order.dispatchStatus) || order.estornada ? null : (
                            <button
                              type="button"
                              className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                              style={{ color: "#ffffff", backgroundColor: "#2563eb" }}
                              onClick={(event) => {
                                event.stopPropagation();
                                openConference(order.id);
                              }}
                            >
                              Conferência
                            </button>
                          )}
                          {order.estornada ? (
                            <span className="text-xs font-semibold text-red-700">Estornada</span>
                          ) : (
                            <button
                              type="button"
                              className="rounded border border-red-700 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                              disabled={acting}
                              onClick={(event) => {
                                event.stopPropagation();
                                void estornar(order.id);
                              }}
                            >
                              Estornar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {orders.filter((order) => order.id === vistaId).map((order) => (
        <div
          key={order.id}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Pedido ${orderCode(order.id)}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setVistaId("");
          }}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-xl">
            <section className="max-h-[90vh] overflow-y-auto overscroll-contain p-6">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">Pedido {orderCode(order.id)}</h2>
                  <p className="text-sm text-gray-600">
                    {(order.client?.name || "").trim().toLocaleUpperCase("pt-BR") || "—"}
                    {order.client?.storeName ? ` / ${(order.client.storeName || "").trim().toLocaleUpperCase("pt-BR")}` : ""}
                  </p>
                  <p className="text-sm text-gray-600">Fechado {when(order.closedAt || order.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={order.dispatchStatus || "A ENVIAR"} estornada={order.estornada} />
                  <button type="button" className="text-gray-500 hover:text-gray-800" aria-label="Fechar" onClick={() => setVistaId("")}>
                    <X size={22} />
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Código</th>
                      <th className="px-3 py-2 font-semibold">Produto</th>
                      <th className="px-3 py-2 text-right font-semibold">Qtd</th>
                      <th className="px-3 py-2 text-right font-semibold">Valor unit.</th>
                      <th className="px-3 py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {order.lines.map((line) => (
                      <tr key={line.id || `${line.code}-${line.name}`}>
                        <td className="px-3 py-2 font-mono text-gray-700">{shown(line.code)}</td>
                        <td className="px-3 py-2 font-medium text-gray-900">{shown(line.name)}</td>
                        <td className="px-3 py-2 text-right">{line.qty}</td>
                        <td className="px-3 py-2 text-right">{money(Number(line.price || 0))}</td>
                        <td className="px-3 py-2 text-right font-semibold">{money(Number(line.price || 0) * Number(line.qty || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-right text-lg font-bold text-gray-900">{money(order.total)}</p>
            </section>
          </div>
        </div>
      ))}

      {conference ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
        <div className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-xl">
        <section className="max-h-[90vh] overflow-y-auto overscroll-contain p-6 [scrollbar-gutter:stable]">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Conferência</h2>
              <p className="text-sm text-gray-600">
                Pedido {orderCode(conference.id)} · {shown(conference.client?.name)} · {shown(conference.client?.storeName)}
              </p>
              <p className="text-sm text-gray-600">Fechado {when(conference.closedAt || conference.createdAt)}</p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={conference.dispatchStatus || "A ENVIAR"} estornada={conference.estornada} />
              <button type="button" className="text-gray-500 hover:text-gray-800" aria-label="Fechar" onClick={() => setConferenceId("")}>
                <X size={22} />
              </button>
            </div>
          </div>
          <h3 className="mb-2 border-b pb-2 font-medium text-blue-700">Produtos a separar</h3>
          {(() => {
            const unitTotal = conference.lines.reduce((sum, line) => sum + Math.max(0, Number(line.qty || 0)), 0);
            const serialDone = registeredSerials(conference).length;
            const serialGroups = serialsByLine(conference);
            const canFinish = unitTotal > 0 && serialDone >= unitTotal;
            return (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-md">
              <p className="text-sm text-gray-600">
                Cliente: <span className="font-semibold text-gray-900">{shown(conference.client?.name)}</span>
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Cód.</th>
                      <th className="px-3 py-2 font-semibold">Referência</th>
                      <th className="whitespace-nowrap px-3 py-2 font-semibold text-right">A separar</th>
                      <th className="px-3 py-2 font-semibold text-right">Itens</th>
                      <th className="px-3 py-2 font-semibold text-right">Restante</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {conference.lines.map((line) => {
                      const qty = Math.max(0, Number(line.qty || 0));
                      const serials = (serialGroups.get(lineKey(line)) || []).slice(0, qty);
                      const lidos = Math.min(qty, Math.max(readsOf(conference, line), serials.length));
                      const restante = Math.max(0, qty - lidos);
                      return (
                        <tr
                          key={line.id || `${line.code}-${line.name}`}
                          style={restante === 0 && lidos > 0 ? { backgroundColor: "#bbf7d0" } : undefined}
                        >
                          <td className="px-3 py-2 font-mono font-semibold">{shown(line.code)}</td>
                          <td className="px-3 py-2">
                            <div>{shown(line.name)}</div>
                            {serials.length ? (
                              <div className="mt-1 max-h-40 overflow-y-auto font-mono text-xs font-normal leading-4 text-gray-700">
                                {serials.map((serial) => {
                                  const code = (line.code || "").trim().toUpperCase();
                                  const opcoes = [...new Set([
                                    serial,
                                    ...imeiSuggestions
                                      .filter((item) => (item.code || "").trim().toUpperCase() === code)
                                      .map((item) => item.imei),
                                  ].filter(Boolean))];
                                  if (!isSent(conference.dispatchStatus)) {
                                    return <div key={serial} className="break-all">{serial}</div>;
                                  }
                                  return (
                                    <select
                                      key={serial}
                                      className="mb-1 block w-full rounded border border-gray-300 bg-white px-1 py-0.5 font-mono text-xs"
                                      value={serial}
                                      disabled={acting}
                                      aria-label={`Trocar IMEI de ${line.name || line.code}`}
                                      onChange={(event) => {
                                        const novo = event.target.value;
                                        if (novo && novo !== serial) void act("trocar", `${serial}|${novo}`);
                                      }}
                                    >
                                      {opcoes.map((imei) => <option key={imei} value={imei}>{imei}</option>)}
                                    </select>
                                  );
                                })}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-right">{line.qty}</td>
                          <td className="px-3 py-2 text-right font-semibold">{lidos}</td>
                          <td className="px-3 py-2 text-right">{restante}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-sm font-semibold text-gray-800">
                Itens: {conference.lines.reduce((sum, line) => {
                  const qty = Math.max(0, Number(line.qty || 0));
                  const serials = serialsOf(conference, line).slice(0, qty);
                  return sum + Math.min(qty, Math.max(readsOf(conference, line), serials.length));
                }, 0)}/
                {conference.lines.reduce((sum, line) => sum + Number(line.qty || 0), 0)}
              </p>
              <p className="mt-1 text-sm font-semibold text-gray-800">
                imeis/serial: {Math.min(serialDone, unitTotal)}/{unitTotal}
              </p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-md">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  confirmLookup(imeiCode);
                }}
              >
                <label className="block text-sm font-semibold text-gray-800" htmlFor="imei-code">
                  Pesquisar IMEI, serial ou código
                </label>
                <div className="relative mt-1" ref={imeiBoxRef}>
                  <div className="flex gap-2">
                    <input
                      id="imei-code"
                      ref={imeiRef}
                      className="min-w-0 flex-1 rounded border border-gray-300 px-3 py-2 font-mono"
                      placeholder="IMEI, serial ou código do produto"
                      value={imeiCode}
                      disabled={acting || isSent(conference.dispatchStatus)}
                      onChange={(event) => {
                        setImeiCode(event.target.value);
                        setImeiMenuOpen(true);
                      }}
                      onFocus={() => {
                        if (imeiCode.trim()) setImeiMenuOpen(true);
                      }}
                      autoComplete="off"
                    />
                    <button
                      type="submit"
                      className="rounded border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50"
                      disabled={acting || isSent(conference.dispatchStatus)}
                    >
                      Identificar
                    </button>
                  </div>
                  {imeiMenuOpen && imeiQuery ? (
                    <div className="absolute left-0 right-0 top-full z-20 mt-1 h-48 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
                      {imeiMatches.length === 0 && codeMatches.length === 0 ? (
                        <p className="p-4 text-center text-sm text-gray-500">
                          {imeiQuery.length >= 8
                            ? "Esse número não está na lista de estoque. Identificar registra mesmo assim."
                            : "Nenhum IMEI, serial ou código encontrado"}
                        </p>
                      ) : (
                        <ul>
                          {codeMatches.map((line) => (
                            <li key={`code-${line.id || line.code}`}>
                              <button
                                type="button"
                                className="flex h-16 w-full flex-col justify-center overflow-hidden border-b border-gray-100 px-4 text-left last:border-b-0 hover:bg-blue-50"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => confirmLookup(line.code)}
                              >
                                <div className="truncate font-mono text-sm font-semibold text-black">Código {line.code}</div>
                                <div className="mt-0.5 truncate text-xs text-gray-700">{line.name}</div>
                              </button>
                            </li>
                          ))}
                          {imeiMatches.map((item) => (
                            <li key={item.imei}>
                              <button
                                type="button"
                                className="flex h-16 w-full flex-col justify-center overflow-hidden border-b border-gray-100 px-4 text-left last:border-b-0 hover:bg-blue-50"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => pickImei(item.imei)}
                              >
                                <div className="truncate font-mono text-sm font-semibold text-black">{item.imei}</div>
                                <div className="mt-0.5 truncate text-xs text-gray-700">
                                  {item.productName}
                                  {item.invoiceNumber ? ` • Invoice #${item.invoiceNumber}` : ""}
                                </div>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </div>
              </form>
              {notice ? <p className="mt-3 text-sm font-semibold text-gray-800">{notice}</p> : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  disabled={acting || isSent(conference.dispatchStatus)}
                  onClick={() => act("reset")}
                >
                  Reiniciar
                </button>
                <button
                  type="button"
                  className="rounded bg-green-700 px-3 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
                  style={canFinish ? { color: "#ffffff", backgroundColor: "#15803d" } : { color: "#6b7280", backgroundColor: "#d1d5db" }}
                  disabled={acting || isSent(conference.dispatchStatus) || !canFinish}
                  onClick={() => act("conclude")}
                >
                  Concluir conferência
                </button>
              </div>
              {!canFinish ? (
                <p className="mt-3 text-sm font-semibold text-amber-800">
                  Faltam {Math.max(0, unitTotal - serialDone)} {unitTotal - serialDone === 1 ? "serial" : "seriais"}. O botão só libera em {unitTotal}/{unitTotal}.
                </p>
              ) : null}
              {conference.blockers.length ? (
                <ul className="mt-3 space-y-1 text-sm text-amber-800">
                  {conference.blockers.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
            );
          })()}
          <label className="mt-4 block text-sm font-semibold text-gray-800" htmlFor="order-obs">
            Obs do pedido
          </label>
          <textarea
            id="order-obs"
            rows={3}
            className="mt-1 w-full resize-y rounded border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
            placeholder="Anote aqui. A mensagem fica salva neste pedido."
            value={writtenNote(obsDraft)}
            onChange={(event) => setObsDraft(event.target.value)}
            onFocus={() => {
              obsFocused.current = true;
            }}
            onBlur={() => {
              obsFocused.current = false;
              saveObs();
            }}
          />
        </section>
        </div>
        </div>
      ) : null}

      {orders.filter((order) => order.id === selectedId).map((order) => (
        <section ref={orderDetailRef} key={order.id} className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Despacho</p>
              <h2 className="text-xl font-bold text-gray-900">Pedido {orderCode(order.id)}</h2>
              <p className="text-sm text-gray-500">
                Aberto {when(order.createdAt)} · Fechado {when(order.closedAt)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-gray-900">{money(order.total)}</p>
              <button
                type="button"
                className="mt-2 rounded px-3 py-1.5 text-xs font-semibold text-white"
                style={{ color: "#ffffff", backgroundColor: "#111111" }}
                onClick={() => {
                  setZebraNotice("");
                  printNotinha(notinhaOf(order)).catch((err: Error) => setZebraNotice(err.message || "Não foi para a impressora."));
                }}
              >
                Imprimir notinha
              </button>
              {zebraNotice ? <p className="mt-1 text-xs text-gray-600">{zebraNotice}</p> : null}
            </div>
          </div>

          <div className="mb-4 grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Lojista</p>
              <p className="mt-1 font-semibold text-gray-900">{(order.client?.name || "").trim().toLocaleUpperCase("pt-BR") || "—"}</p>
              <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Loja</p>
              <p className="font-semibold text-gray-900">{(order.client?.storeName || "").trim().toLocaleUpperCase("pt-BR") || "—"}</p>
              <p className="text-sm text-gray-700">CPF/CNPJ: {shown(order.client?.document)}</p>
              <p className="text-sm text-gray-700">E-mail: {shown(order.client?.email)}</p>
              <p className="text-sm text-gray-700">Usuário: {shown(order.client?.username)}</p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Endereço do pedido</p>
              <p className="mt-1 text-sm text-gray-800">{addressLine(order.address)}</p>
              {order.address?.obs ? (
                <p className="mt-2 text-sm text-gray-700">Obs. do endereço: {order.address.obs}</p>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Código</th>
                  <th className="px-3 py-2 font-semibold">Produto</th>
                  <th className="px-3 py-2 font-semibold text-right">Qtd</th>
                  <th className="px-3 py-2 font-semibold text-right">Valor unit.</th>
                  <th className="px-3 py-2 font-semibold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {order.lines.map((line) => {
                  const lineKey = `${order.id}:${line.id || `${line.code}-${line.name}`}`;
                  const serials = serialsOf(order, line);
                  const open = !!openSerials[lineKey];
                  return (
                  <tr
                    key={lineKey}
                    className={serials.length ? "cursor-pointer" : ""}
                    onClick={() => {
                      if (!serials.length) return;
                      setOpenSerials((current) => ({ ...current, [lineKey]: !current[lineKey] }));
                    }}
                  >
                    <td className="px-3 py-2 font-mono text-gray-700">{shown(line.code)}</td>
                    <td className="px-3 py-2 font-medium text-gray-900">
                      <div>{shown(line.name)}</div>
                      {open && serials.length ? (
                        <ul className="mt-1 space-y-0.5 font-mono text-xs font-normal text-gray-600">
                          {serialList(serials).map((serial) => (
                            <li key={serial} className="break-all">{serial}</li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right">{line.qty}</td>
                    <td className="px-3 py-2 text-right">{money(Number(line.price || 0))}</td>
                    <td className="px-3 py-2 text-right font-semibold">
                      {money(Number(line.price || 0) * Number(line.qty || 0))}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {writtenNote(order.observacao || "") ? (
            <p className="mt-4 text-sm text-gray-700">
              <span className="font-semibold text-gray-900">Obs: </span>
              {writtenNote(order.observacao || "")}
            </p>
          ) : null}
        </section>
      ))}

    </GestaoShell>
  );
}
