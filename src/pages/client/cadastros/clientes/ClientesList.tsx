import { FormEvent, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Calendar, Plus, RefreshCw, Search, Upload, UserRound, X } from "lucide-react";
import { api, parseError } from "../../../../services/api";
import { avisarSalvo } from "../../avisoSalvo";
import { formatCep, formatCpfCnpj, formatPhoneBr, PHONE_BR_MAX_LENGTH } from "../../../../utils/brMasks";
import CadastroShell from "../CadastroShell";
import GerenciarClienteModal from "./GerenciarClienteModal";
import HistoricoClienteModal from "./HistoricoClienteModal";
import { aquecerHistorico } from "./ClienteArea";
import MultiSelectClassificacao from "./MultiSelectClassificacao";
import {
  CITIES_BY_UF,
  UFS,
  classificationFilterLabel,
  type ClassificationRow,
  type PortfolioRow,
  type StoreCustomer,
} from "./types";

const EMPTY_FILTERS = {
  searchType: "Qualquer Parte",
  name: "",
  document: "",
  cep: "",
  state: "",
  city: "",
  phone: "",
  mobile: "",
  code: "",
  portfolio: "Todas",
  pageSize: "500",
};

export default function ClientesList({ inactive = false }: { inactive?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnedCode = String((location.state as { returnedCustomerCode?: string } | null)?.returnedCustomerCode || "");
  const returnedRef = useRef<HTMLTableRowElement>(null);
  const isInactive = inactive || location.pathname.endsWith("/inativos");
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [classifications, setClassifications] = useState<string[]>([]);
  const [classDraft, setClassDraft] = useState<string[]>([]);
  const [classApplied, setClassApplied] = useState<string[]>([]);
  const [portfolios, setPortfolios] = useState<string[]>(["Todas"]);
  const [customers, setCustomers] = useState<StoreCustomer[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [manage, setManage] = useState<StoreCustomer | null>(null);
  const [historico, setHistorico] = useState<{ code: string; name: string } | null>(null);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [acting, setActing] = useState(false);
  const [buscou, setBuscou] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [importAberto, setImportAberto] = useState(false);
  const [importArquivo, setImportArquivo] = useState("");
  const [importPayload, setImportPayload] = useState<{ batchId?: string; customers: unknown[] } | null>(null);
  const [importBatchId, setImportBatchId] = useState("");
  const [importDryRun, setImportDryRun] = useState(true);
  const [importando, setImportando] = useState(false);
  const [importErro, setImportErro] = useState("");
  const [importRelatorio, setImportRelatorio] = useState<Record<string, unknown> | null>(null);
  const [importConfirmando, setImportConfirmando] = useState(false);

  useEffect(() => {
    setCustomers([]);
    setSelected({});
    setBuscou(false);
    setTotal(0);
    setPage(1);
    setTotalPages(1);
  }, [isInactive]);

  // Voltando do cadastro/edição, busca só aquele código no servidor
  // em vez de baixar a base para filtrar no navegador.
  useEffect(() => {
    if (!returnedCode) return;
    let ativo = true;
    const storeId = sessionStorage.getItem("pdv-store-id") || "";
    api
      .get("/clients/customers", {
        params: { ativo: isInactive ? "0" : "1", storeId, search: returnedCode, page: 1, pageSize: 20 },
      })
      .then(({ data }) => {
        if (!ativo) return;
        const encontrados = ((data.customers as StoreCustomer[]) ?? []).filter(
          (item) => item.code === returnedCode,
        );
        setCustomers(encontrados);
        setTotal(encontrados.length);
        setPage(1);
        setTotalPages(1);
        setBuscou(true);
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnedCode]);

  useEffect(() => {
    if (!returnedCode || !customers.length) return;
    returnedRef.current?.scrollIntoView({ block: "center" });
  }, [returnedCode, customers]);

  useEffect(() => {
    api
      .get("/clients/classifications")
      .then(({ data }) => {
        const rows = (data.classifications as ClassificationRow[]) ?? [];
        setClassifications(rows.map(classificationFilterLabel));
      })
      .catch(() => {
        setClassifications(["NENHUM", "Clube 1Desconto por Categoria"]);
      });

    api
      .get("/clients/portfolios")
      .then(({ data }) => {
        const names = ((data.portfolios as PortfolioRow[]) ?? []).map((item) => item.name).filter(Boolean);
        setPortfolios(["Todas", ...names]);
      })
      .catch(() => {
        setPortfolios(["Todas", "testes"]);
      });
  }, []);

  // Filtro e paginação são do servidor: aqui só entra a página recebida.
  const rows = customers;

  const allSelected = rows.length > 0 && rows.every((item) => selected[item.id]);
  const cities = draft.state ? CITIES_BY_UF[draft.state] ?? [] : [];

  async function buscarPagina(
    pagina: number,
    filtros = applied,
    classes = classApplied,
  ) {
    setBuscando(true);
    setError("");
    try {
      const storeId = sessionStorage.getItem("pdv-store-id") || "";
      const pageSize = Math.min(500, Math.max(1, Number(filtros.pageSize) || 500));
      const classification = classes
        .map((label) => label.replace(/Desconto por Categoria$/, ""))
        .join(",");
      const params: Record<string, string | number> = {
        ativo: isInactive ? "0" : "1",
        storeId,
        page: pagina,
        pageSize,
      };
      if (filtros.name) {
        params.name = filtros.name;
        params.searchType = filtros.searchType;
      }
      if (filtros.document) params.document = filtros.document.replace(/\D/g, "");
      if (filtros.cep) params.cep = filtros.cep.replace(/\D/g, "");
      if (filtros.state) params.state = filtros.state;
      if (filtros.city) params.city = filtros.city;
      if (filtros.phone) params.phone = filtros.phone.replace(/\D/g, "");
      if (filtros.mobile) params.mobile = filtros.mobile.replace(/\D/g, "");
      if (filtros.code) params.code = filtros.code.trim();
      if (filtros.portfolio !== "Todas") params.portfolio = filtros.portfolio;
      if (classification) params.classification = classification;
      const { data } = await api.get("/clients/customers", { params });
      setCustomers((data.customers as StoreCustomer[]) ?? []);
      setTotal(Number(data.total) || 0);
      setPage(Number(data.page) || pagina);
      setTotalPages(Number(data.totalPages) || 1);
      setSelected({});
      setBuscou(true);
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível carregar os clientes.");
    } finally {
      setBuscando(false);
    }
  }

  async function onFilter(event: FormEvent) {
    event.preventDefault();
    setApplied(draft);
    setClassApplied(classDraft);
    await buscarPagina(1, draft, classDraft);
  }

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = { ...selected };
    rows.forEach((item) => {
      next[item.id] = checked;
    });
    setSelected(next);
  }

  const picked = customers.filter((item) => selected[item.id]);

  async function runOnPicked(action: "inativar" | "reativar" | "excluir") {
    if (!picked.length || acting) return;
    const label = action === "excluir" ? "Excluir" : action === "reativar" ? "Reativar" : "Inativar";
    if (!window.confirm(`${label} ${picked.length} cliente(s)?`)) return;
    setActing(true);
    setError("");
    try {
      await Promise.all(picked.map((item) => (
        action === "excluir"
          ? api.delete(`/clients/customers/${item.code}`, { params: { storeId: sessionStorage.getItem("pdv-store-id") || "" } })
          : api.put(`/clients/customers/${item.code}`, { active: action === "reativar" }, { params: { storeId: sessionStorage.getItem("pdv-store-id") || "" } })
      )));
      setSelected({});
      await buscarPagina(page);
      avisarSalvo(action === "excluir" ? "Cliente excluído." : action === "reativar" ? "Cliente reativado." : "Cliente inativado.");
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível concluir.");
    } finally {
      setActing(false);
    }
  }

  async function escolherArquivoImportacao(file: File | undefined) {
    setImportErro("");
    setImportRelatorio(null);
    setImportPayload(null);
    setImportArquivo(file?.name || "");
    if (!file) return;
    try {
      let customers: unknown[] = [];
      let batchIdArquivo = "";
      if (/\.json$/i.test(file.name)) {
        const parsed = JSON.parse(await file.text()) as unknown;
        const obj = (Array.isArray(parsed) ? { customers: parsed } : parsed) as { batchId?: unknown; customers?: unknown };
        if (!obj || !Array.isArray(obj.customers)) throw new Error("Arquivo sem lista de clientes (customers).");
        customers = obj.customers;
        if (typeof obj.batchId === "string") batchIdArquivo = obj.batchId;
      } else {
        // Planilha única (Excel/CSV): lê aqui e manda tudo de uma vez;
        // o servidor processa em pedaços internos idempotentes.
        const XLSX = await import("xlsx");
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const pick = (row: Record<string, unknown>, nomes: string[]) => {
          for (const [k, v] of Object.entries(row)) if (nomes.includes(norm(k))) return String(v ?? "").trim();
          return "";
        };
        customers = rows.map((row) => ({
          name: pick(row, ["nome", "cliente", "name"]),
          document: pick(row, ["cpf", "cnpj", "cpfcnpj", "documento", "document"]),
          mobile: pick(row, ["celular", "mobile", "whatsapp"]),
          phone: pick(row, ["telefone", "phone", "fone"]),
          email: pick(row, ["email", "mail"]),
          birthDate: pick(row, ["nascimento", "datanascimento", "birthdate"]),
          address: pick(row, ["endereco", "address", "logradouro"]),
          neighborhood: pick(row, ["bairro", "neighborhood"]),
          city: pick(row, ["cidade", "city"]),
          state: pick(row, ["uf", "estado", "state"]),
          cep: pick(row, ["cep"]),
        })).filter((c) => c.name || c.document);
      }
      if (!customers.length) throw new Error("Arquivo sem clientes.");
      // Linha sequencial única: chave de idempotência do lote inteiro.
      customers = customers.map((c, i) => ({ ...(c as Record<string, unknown>), line: i + 1 }));
      setImportPayload({ batchId: batchIdArquivo || undefined, customers });
      setImportBatchId(batchIdArquivo || `wm10-unico-${new Date().toISOString().slice(0, 10)}`);
      setImportDryRun(true);
      setImportConfirmando(false);
      setImportRelatorio(null);
    } catch (err) {
      setImportErro(err instanceof Error ? err.message : "Não foi possível ler o arquivo.");
    }
  }

  async function executarImportacao(dryRunForcado?: boolean, confirmado = false) {
    if (!importPayload || importando) return;
    const dryRun = dryRunForcado ?? importDryRun;
    const batchId = importBatchId.trim();
    if (!batchId) { setImportErro("Informe o identificador do lote."); return; }
    if (!dryRun && !confirmado) { setImportConfirmando(true); return; }
    setImportConfirmando(false);
    setImportDryRun(dryRun);
    setImportando(true);
    setImportErro("");
    setImportRelatorio(null);
    try {
      // storeId igual ao da listagem: sem ele a API não sabe de qual
      // lojista é a base e os importados somem da tela.
      const { data } = await api.post("/clients/customers/import", {
        batchId,
        dryRun,
        resumo: true,
        customers: importPayload.customers,
      }, { params: { storeId: sessionStorage.getItem("pdv-store-id") || "" }, timeout: 30 * 60 * 1000 });
      setImportRelatorio(data as Record<string, unknown>);
      if (!dryRun) avisarSalvo("Importação de clientes concluída.");
    } catch (err) {
      const parsed = parseError(err);
      setImportErro(parsed.friend || parsed.message || "Não foi possível importar os clientes.");
    } finally {
      setImportando(false);
    }
  }

  const importItens = Array.isArray(importRelatorio?.itens) ? (importRelatorio.itens as Array<Record<string, unknown>>) : [];
  const importMotivos = (importRelatorio?.motivos && typeof importRelatorio.motivos === "object")
    ? importRelatorio.motivos as Record<string, number>
    : importItens.reduce<Record<string, number>>((acc, item) => {
        const motivo = String(item.motivo || item.status || "sem_motivo");
        acc[motivo] = (acc[motivo] || 0) + 1;
        return acc;
      }, {});

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-cli-list pdv-padrao-lista" aria-labelledby="pdv-cad-clientes-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-cad-clientes-title">CLIENTES</h1>
          {buscou ? <p className="pdv-cad-hint">Total de clientes: <b>{total}</b></p> : null}
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-green"
              type="button"
              onClick={() => navigate("/client/clientes/cadastrar")}
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              Cadastrar Cliente
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-blue"
              type="button"
              onClick={() => setImportAberto((v) => !v)}
            >
              <Upload size={16} strokeWidth={2.4} aria-hidden="true" />
              Importar clientes
            </button>
            {isInactive ? (
              <button
                className="pdv-cad-btn pdv-cad-btn-green"
                type="button"
                onClick={() => navigate("/client/clientes")}
              >
                <UserRound size={16} strokeWidth={2.2} aria-hidden="true" />
                Clientes Ativos
              </button>
            ) : (
              <button
                className="pdv-cad-btn pdv-cad-btn-red"
                type="button"
                onClick={() => navigate("/client/clientes/inativos")}
              >
                <X size={16} strokeWidth={2.4} aria-hidden="true" />
                Clientes Inativos
              </button>
            )}
            <button
              className={isInactive ? "pdv-cad-btn pdv-cad-btn-green" : "pdv-cad-btn pdv-cad-btn-red"}
              type="button"
              disabled={!picked.length || acting}
              onClick={() => void runOnPicked(isInactive ? "reativar" : "inativar")}
            >
              {isInactive ? "Reativar" : "Inativar"}
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-red"
              type="button"
              disabled={!picked.length || acting}
              onClick={() => void runOnPicked("excluir")}
            >
              Excluir
            </button>
          </div>

          {importAberto ? (
            <div style={{ width: "100%", boxSizing: "border-box", border: "1px solid #d8cbb8", borderRadius: 16, padding: "clamp(12px, 3vw, 20px)", margin: "12px 0", display: "grid", gap: 12, background: "#fffdf8" }}>
              <strong>Importar clientes (planilha única)</strong>
              <span style={{ fontSize: 14 }}>Escolha a planilha Excel (ou JSON) com todos os clientes de uma vez. Primeiro simule para ver quantos são novos e quantos já existem; depois um clique importa tudo, sem duplicar quem já está na base.</span>
              <label style={{ display: "grid", gap: 6 }}>
                Arquivo Excel ou JSON
                <input type="file" accept=".xlsx,.xls,.csv,.json" style={{ width: "100%", minHeight: 44 }} onChange={(e) => void escolherArquivoImportacao(e.target.files?.[0])} />
              </label>
              {importArquivo ? <span style={{ fontSize: 14, overflowWrap: "anywhere" }}>{importArquivo}{importPayload ? ` — ${importPayload.customers.length} cliente(s)` : ""}</span> : null}
              <label style={{ display: "grid", gap: 6 }}>
                Identificador do lote (automático)
                <input value={importBatchId} onChange={(e) => setImportBatchId(e.target.value)} autoComplete="off" style={{ width: "100%", minHeight: 44, boxSizing: "border-box" }} />
              </label>
              <label style={{ display: "flex", gap: 10, alignItems: "center", minHeight: 44 }}>
                <input type="checkbox" checked={importDryRun} onChange={(e) => setImportDryRun(e.target.checked)} />
                Simulação (dry-run) — não grava nada
              </label>
              <button className="pdv-cad-btn pdv-cad-btn-blue" type="button" disabled={!importPayload || importando} onClick={() => void executarImportacao()} style={{ minHeight: 48, width: "100%" }}>
                {importando ? "Processando no servidor, pode demorar alguns minutos..." : importDryRun ? "Simular importação" : "Importar de verdade"}
              </button>
              {importConfirmando && importPayload ? (
                <div role="dialog" aria-modal="true" aria-label="Confirmar importação de clientes" style={{ position: "fixed", inset: 0, zIndex: 9999, display: "grid", placeItems: "center", padding: 16, boxSizing: "border-box", background: "rgba(26,21,17,.55)" }}>
                  <div style={{ width: "100%", maxWidth: 440, boxSizing: "border-box", border: "1px solid #cfc6b8", borderRadius: 18, padding: "clamp(16px, 4vw, 24px)", display: "grid", gap: 14, background: "#fffdf8", color: "#1a1511", boxShadow: "0 18px 50px rgba(26,21,17,.28)" }}>
                    <strong style={{ fontSize: 19 }}>Importar de verdade?</strong>
                    <span style={{ fontSize: 15, lineHeight: 1.45 }}>Importar {importPayload.customers.length} cliente(s) de uma vez? Quem já existe é mantido, sem duplicar.</span>
                    <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={importando} onClick={() => void executarImportacao(false, true)} style={{ minHeight: 52, width: "100%", fontSize: 17 }}>
                      Confirmar importação
                    </button>
                    <button className="pdv-cad-btn" type="button" disabled={importando} onClick={() => setImportConfirmando(false)} style={{ minHeight: 48, width: "100%" }}>
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : null}
              {importErro ? <p role="alert" style={{ color: "#b3261e", margin: 0 }}>{importErro}</p> : null}
              {importRelatorio ? (
                <div style={{ display: "grid", gap: 6, fontSize: 15 }}>
                  <strong>{importDryRun ? "Resultado da simulação" : "Resultado da importação"}</strong>
                  <span>Total: <b>{String(importRelatorio.total ?? importItens.length)}</b></span>
                  <span>{importDryRun ? "Importaria" : "Importados"}: <b>{String(importRelatorio.importados ?? importItens.filter((i) => i.status === "importaria" || i.status === "importado").length)}</b></span>
                  <span>Duplicados/ignorados: <b>{String(importRelatorio.ignorados ?? 0)}</b></span>
                  <span>Rejeitados: <b>{String(importRelatorio.rejeitados ?? 0)}</b></span>
                  {importRelatorio.jaProcessados != null ? <span>Já processados neste lote: <b>{String(importRelatorio.jaProcessados)}</b></span> : null}
                  {Object.entries(importMotivos).map(([motivo, qtd]) => (
                    <span key={motivo} style={{ overflowWrap: "anywhere" }}>{motivo}: <b>{qtd}</b></span>
                  ))}
                  {importDryRun && !importando ? (
                    <button className="pdv-cad-btn pdv-cad-btn-green" type="button" onClick={() => void executarImportacao(false)} style={{ minHeight: 52, width: "100%", fontSize: 17 }}>
                      Importar todos de uma vez
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <form className="pdv-cad-filters" onSubmit={onFilter}>
            <label>
              Tipo de Pesquisa
              <select
                value={draft.searchType}
                onChange={(event) => setDraft({ ...draft, searchType: event.target.value })}
              >
                <option>Qualquer Parte</option>
                <option>Início</option>
              </select>
            </label>
            <label>
              Nome/Fantasia/Razao
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                autoComplete="off"
              />
            </label>
            <label>
              CPF/CNPJ/Doc. Estrangeiro
              <input
                value={draft.document}
                onChange={(event) => setDraft({ ...draft, document: formatCpfCnpj(event.target.value) })}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <label>
              CEP
              <input
                value={draft.cep}
                onChange={(event) => setDraft({ ...draft, cep: formatCep(event.target.value) })}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <label>
              Estado
              <select
                value={draft.state}
                onChange={(event) => setDraft({ ...draft, state: event.target.value, city: "" })}
              >
                <option value="">Selecione...</option>
                {UFS.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cidade
              <select
                value={draft.city}
                onChange={(event) => setDraft({ ...draft, city: event.target.value })}
                disabled={!draft.state}
              >
                <option value="">{draft.state ? "Selecione..." : "Selecione primeiro o UF"}</option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Telefone
              <input
                value={draft.phone}
                onChange={(event) => setDraft({ ...draft, phone: formatPhoneBr(event.target.value) })}
                maxLength={PHONE_BR_MAX_LENGTH}
                inputMode="tel"
                autoComplete="off"
              />
            </label>
            <label>
              Celular
              <input
                value={draft.mobile}
                onChange={(event) => setDraft({ ...draft, mobile: formatPhoneBr(event.target.value) })}
                maxLength={PHONE_BR_MAX_LENGTH}
                inputMode="tel"
                autoComplete="off"
              />
            </label>
            <label>
              Código do cliente
              <input
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <label>
              Classificação
              <MultiSelectClassificacao options={classifications} selected={classDraft} onChange={setClassDraft} />
            </label>
            <label>
              Carteira de Clientes
              <select
                value={draft.portfolio}
                onChange={(event) => setDraft({ ...draft, portfolio: event.target.value })}
              >
                {portfolios.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantidade cliente por pagina
              <input
                value={draft.pageSize}
                onChange={(event) => setDraft({ ...draft, pageSize: event.target.value.replace(/\D/g, "").slice(0, 4) })}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <div className="pdv-cad-filters-go">
              <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit" disabled={buscando}>
                <Search size={16} strokeWidth={2.2} aria-hidden="true" />
                {buscando ? "Buscando..." : "Buscar"}
              </button>
            </div>
          </form>

          {error ? (
            <p className="pdv-cad-error" role="alert">
              {error}
            </p>
          ) : null}

          {buscou ? <div className="pdv-cad-table-wrap pdv-cli-scroll">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-num">Gerenciar</th>
                  <th className="pdv-col-num">Código</th>
                  <th className="pdv-col-texto">Nome</th>
                  <th className="pdv-col-texto">Responsável</th>
                  <th className="pdv-col-texto">Carteira de Clientes</th>
                  <th className="pdv-col-texto">Telefone</th>
                  <th className="pdv-col-texto">Data de Cadastro</th>
                  <th className="pdv-col-num">Atividade</th>
                  <th className="pdv-col-num">Atualizar</th>
                  <th className="pdv-col-mark">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(event) => toggleAll(event.target.checked)}
                      aria-label="Selecionar todos"
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {!rows.length ? (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={10}>
                      {buscando ? "Buscando..." : "Nenhum cliente encontrado."}
                    </td>
                  </tr>
                ) : null}
                {rows.map((item) => (
                  <tr
                    key={item.id}
                    ref={item.code === returnedCode ? returnedRef : undefined}
                    className={item.code === returnedCode ? "pdv-cli-returned" : undefined}
                  >
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-mais"
                        type="button"
                        title="Gerenciar"
                        aria-label={`Gerenciar ${item.name}`}
                        onClick={() => {
                          aquecerHistorico(item.code);
                          setManage(item);
                        }}
                      >
                        <Plus size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-num">{item.code}</td>
                    <td className="pdv-col-texto">{item.name}</td>
                    <td className="pdv-col-texto">{item.responsible || (isInactive ? "-" : "")}</td>
                    <td className="pdv-col-texto">{item.portfolio}</td>
                    <td className="pdv-col-texto">{item.phone}</td>
                    <td className="pdv-col-texto">{item.registeredAt}</td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-senha"
                        type="button"
                        title="Atividade"
                        aria-label={`Atividade ${item.name}`}
                        onClick={() => navigate(`/client/atividades?cliente=${item.code}`)}
                      >
                        <Calendar size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-gear"
                        type="button"
                        title="Atualizar"
                        aria-label={`Atualizar ${item.name}`}
                        onClick={() => navigate(`/client/clientes/${item.code}/atualizar`, { state: { customer: item } })}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-mark">
                      <input
                        type="checkbox"
                        checked={Boolean(selected[item.id])}
                        onChange={(event) => setSelected({ ...selected, [item.id]: event.target.checked })}
                        aria-label={`Selecionar ${item.name}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div> : null}
          {buscou && totalPages > 1 ? (
            <div
              className="pdv-cad-actions"
              style={{ flexWrap: "wrap", alignItems: "center", gap: 8 }}
            >
              <button
                className="pdv-cad-btn"
                type="button"
                disabled={buscando || page <= 1}
                onClick={() => void buscarPagina(page - 1)}
              >
                Anterior
              </button>
              <span>
                Página <b>{page}</b> de <b>{totalPages}</b>
              </span>
              <button
                className="pdv-cad-btn"
                type="button"
                disabled={buscando || page >= totalPages}
                onClick={() => void buscarPagina(page + 1)}
              >
                Próxima
              </button>
            </div>
          ) : null}
          <p className="pdv-sr" aria-live="polite">
            {toast}
          </p>
        </div>
      </section>
      {manage ? (
        <GerenciarClienteModal
          name={manage.name}
          onClose={() => setManage(null)}
          onPick={(actionId, label) => {
            const code = manage.code;
            const nome = manage.name;
            setManage(null);
            if (actionId === "historico") {
              setHistorico({ code, name: nome });
              return;
            }
            if (actionId === "agendar") {
              navigate(`/client/atividades?cliente=${code}`);
              return;
            }
            navigate(`/client/clientes/${code}/${actionId}`, {
              state: {
                title: label,
                name: manage.name,
                phone: manage.phone,
                document: manage.document,
                email: manage.email,
                lastProduct: manage.lastProduct,
              },
            });
          }}
        />
      ) : null}
      {historico ? (
        <HistoricoClienteModal
          code={historico.code}
          name={historico.name}
          onClose={() => setHistorico(null)}
        />
      ) : null}
    </CadastroShell>
  );
}
