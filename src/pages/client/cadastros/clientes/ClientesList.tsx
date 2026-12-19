import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Calendar, Plus, RefreshCw, Search, UserRound, X } from "lucide-react";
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

function matchesSearch(haystack: string, needle: string, type: string) {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (!n) return true;
  if (type === "Início") return h.startsWith(n);
  return h.includes(n);
}

export default function ClientesList({ inactive = false }: { inactive?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnedCode = String((location.state as { returnedCustomerCode?: string } | null)?.returnedCustomerCode || "");
  const [onlyCode, setOnlyCode] = useState(returnedCode);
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

  useEffect(() => {
    setCustomers([]);
    setSelected({});
    setBuscou(false);
  }, [isInactive]);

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

  const rows = useMemo(() => {
    if (onlyCode) return customers.filter((item) => item.code === onlyCode);
    const limit = Number(applied.pageSize) || 500;
    return customers
      .filter((item) => {
        if (applied.name && !matchesSearch(item.name, applied.name, applied.searchType)) return false;
        if (applied.document && !item.document.includes(applied.document.replace(/\D/g, ""))) return false;
        if (applied.cep && !item.cep.replace(/\D/g, "").includes(applied.cep.replace(/\D/g, ""))) return false;
        if (applied.state && item.state !== applied.state) return false;
        if (applied.city && item.city !== applied.city) return false;
        if (applied.phone && !item.phone.replace(/\D/g, "").includes(applied.phone.replace(/\D/g, ""))) return false;
        if (applied.mobile && !item.phone.replace(/\D/g, "").includes(applied.mobile.replace(/\D/g, ""))) return false;
        if (applied.code && !item.code.includes(applied.code.trim())) return false;
        if (applied.portfolio !== "Todas" && item.portfolio !== applied.portfolio) return false;
        if (classApplied.length > 0) {
          const none = classApplied.includes("NENHUM") && !item.classification;
          const named = classApplied.some((label) => {
            if (label === "NENHUM") return false;
            return item.classification && label.startsWith(item.classification);
          });
          if (!none && !named) return false;
        }
        return true;
      })
      .slice(0, limit);
  }, [applied, classApplied, customers, onlyCode]);

  const allSelected = rows.length > 0 && rows.every((item) => selected[item.id]);
  const cities = draft.state ? CITIES_BY_UF[draft.state] ?? [] : [];

  async function onFilter(event: FormEvent) {
    event.preventDefault();
    setOnlyCode("");
    setApplied(draft);
    setClassApplied(classDraft);
    setBuscando(true);
    setError("");
    try {
      const storeId = sessionStorage.getItem("pdv-store-id") || "";
      const { data } = await api.get("/clients/customers", { params: { ativo: isInactive ? "0" : "1", storeId } });
      setCustomers((data.customers as StoreCustomer[]) ?? []);
      setBuscou(true);
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível carregar os clientes.");
    } finally {
      setBuscando(false);
    }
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
      const gone = new Set(picked.map((item) => item.id));
      setCustomers((current) => current.filter((item) => !gone.has(item.id)));
      setSelected({});
      avisarSalvo(action === "excluir" ? "Cliente excluído." : action === "reativar" ? "Cliente reativado." : "Cliente inativado.");
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível concluir.");
    } finally {
      setActing(false);
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-cli-list pdv-padrao-lista" aria-labelledby="pdv-cad-clientes-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-cad-clientes-title">CLIENTES</h1>
          {buscou ? <p className="pdv-cad-hint">Total de clientes: <b>{customers.length}</b></p> : null}
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-green"
              type="button"
              onClick={() => navigate("/client/clientes/cadastrar")}
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              Cadastrar Cliente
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
