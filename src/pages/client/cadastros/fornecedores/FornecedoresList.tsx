import { FormEvent, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Calendar, Plus, RefreshCw, Search, Trash2, UserRound, X } from "lucide-react";
import { api, parseError } from "../../../../services/api";
import { avisarSalvo } from "../../avisoSalvo";
import { formatCnpj } from "../../../../utils/brMasks";
import CadastroShell from "../CadastroShell";
import type { PdvSupplier } from "./types";

function cityLabel(item: PdvSupplier) {
  if (item.city && item.uf) return `${item.city} - ${item.uf}`;
  return item.city || "";
}

export default function FornecedoresList({ inactive = false }: { inactive?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isInactive = inactive || location.pathname.endsWith("/inativos");
  const [rows, setRows] = useState<PdvSupplier[]>([]);
  const [draft, setDraft] = useState({ type: "Todos", name: "", document: "" });
  const [applied, setApplied] = useState(draft);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [error, setError] = useState("");
  const [acting, setActing] = useState(false);

  function load() {
    api
      .get("/clients/suppliers", { params: { ativo: isInactive ? "0" : "1" } })
      .then(({ data }) => {
        setRows((data.suppliers as PdvSupplier[]) ?? []);
        setError("");
      })
      .catch((err) => {
        const parsed = parseError(err);
        setError(parsed.friend || parsed.message || "Não foi possível carregar os fornecedores.");
      });
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInactive]);

  const visible = useMemo(() => {
    const q = applied.name.trim().toLowerCase();
    const doc = applied.document.replace(/\D/g, "");
    return rows.filter((item) => {
      if (applied.type !== "Todos" && item.type !== applied.type) return false;
      if (q) {
        const blob = `${item.code} ${item.fantasia} ${item.razao}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      if (doc && !item.document.replace(/\D/g, "").includes(doc)) return false;
      return true;
    });
  }, [applied, rows]);

  const allSelected = visible.length > 0 && visible.every((item) => selected[item.code]);
  const picked = rows.filter((item) => selected[item.code]);

  function onFilter(event: FormEvent) {
    event.preventDefault();
    setApplied(draft);
  }

  function toggleAll(checked: boolean) {
    const next: Record<number, boolean> = { ...selected };
    visible.forEach((item) => {
      next[item.code] = checked;
    });
    setSelected(next);
  }

  async function runOnPicked(action: "inativar" | "reativar") {
    if (!picked.length || acting) return;
    const label = action === "reativar" ? "Reativar" : "Inativar";
    if (!window.confirm(`${label} ${picked.length} fornecedor(es)?`)) return;
    setActing(true);
    setError("");
    try {
      await Promise.all(
        picked.map((item) => api.put(`/clients/suppliers/${item.code}`, { active: action === "reativar" })),
      );
      const gone = new Set(picked.map((item) => item.code));
      setRows((atual) => atual.filter((item) => !gone.has(item.code)));
      setSelected({});
      avisarSalvo(action === "reativar" ? "Fornecedor reativado." : "Fornecedor inativado.");
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível concluir.");
    } finally {
      setActing(false);
    }
  }

  async function runOnOne(action: "inativar" | "reativar" | "excluir", item: PdvSupplier) {
    if (acting) return;
    const nome = item.fantasia || item.razao || String(item.code);
    const pergunta =
      action === "excluir"
        ? `Excluir de vez o fornecedor ${nome} (código ${item.code})?`
        : `${action === "reativar" ? "Reativar" : "Inativar"} o fornecedor ${nome}?`;
    if (!window.confirm(pergunta)) return;
    setActing(true);
    setError("");
    try {
      if (action === "excluir") {
        await api.delete(`/clients/suppliers/${item.code}`);
      } else {
        await api.put(`/clients/suppliers/${item.code}`, { active: action === "reativar" });
      }
      setRows((atual) => atual.filter((row) => row.code !== item.code));
      setSelected((atual) => {
        const next = { ...atual };
        delete next[item.code];
        return next;
      });
      avisarSalvo(
        action === "excluir"
          ? "Fornecedor excluído."
          : action === "reativar"
            ? "Fornecedor reativado."
            : "Fornecedor inativado.",
      );
    } catch (err) {
      const parsed = parseError(err);
      setError(parsed.friend || parsed.message || "Não foi possível concluir.");
    } finally {
      setActing(false);
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-cli-list pdv-padrao-lista" aria-labelledby="pdv-cad-forn-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-cad-forn-title">{isInactive ? "FORNECEDORES INATIVOS" : "FORNECEDORES"}</h1>
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-green"
              type="button"
              onClick={() => navigate("/client/fornecedores/cadastrar")}
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              Cadastrar Fornecedor
            </button>
            {isInactive ? (
              <button className="pdv-cad-btn pdv-cad-btn-green" type="button" onClick={() => navigate("/client/fornecedores")}>
                <UserRound size={16} strokeWidth={2.2} aria-hidden="true" />
                Fornecedores Ativos
              </button>
            ) : (
              <button
                className="pdv-cad-btn pdv-cad-btn-red"
                type="button"
                onClick={() => navigate("/client/fornecedores/inativos")}
              >
                <X size={16} strokeWidth={2.4} aria-hidden="true" />
                Fornecedores Inativos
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
          </div>

          <form className="pdv-cad-filters pdv-cad-filters-forn" onSubmit={onFilter}>
            <label>
              Tipo
              <select value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
                <option>Todos</option>
                <option>Geral</option>
              </select>
            </label>
            <label>
              Fantasia/Razão/Código
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                autoComplete="off"
              />
            </label>
            <label>
              CNPJ
              <input
                value={draft.document}
                onChange={(event) => setDraft({ ...draft, document: formatCnpj(event.target.value) })}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <div className="pdv-cad-filters-go">
              <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">
                <Search size={16} strokeWidth={2.2} aria-hidden="true" />
                Filtrar
              </button>
            </div>
          </form>

          {error ? (
            <p className="pdv-cad-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="pdv-cad-table-wrap pdv-cli-scroll">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-num">Código</th>
                  <th className="pdv-col-texto">Fantasia</th>
                  <th className="pdv-col-texto">Razão</th>
                  <th className="pdv-col-texto">CNPJ</th>
                  <th className="pdv-col-texto">Telefone</th>
                  <th className="pdv-col-texto">Cidade</th>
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
                  <th className="pdv-col-num">{isInactive ? "Reativar" : "Inativar"}</th>
                  <th className="pdv-col-num">Excluir</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.code}>
                    <td className="pdv-col-num">{item.code}</td>
                    <td className="pdv-col-texto">{item.fantasia}</td>
                    <td className="pdv-col-texto">{item.razao}</td>
                    <td className="pdv-col-texto">{item.document}</td>
                    <td className="pdv-col-texto">{item.phone}</td>
                    <td className="pdv-col-texto">{cityLabel(item)}</td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-senha"
                        type="button"
                        title="Atividade"
                        aria-label={`Atividade ${item.fantasia || item.razao}`}
                        onClick={() => navigate(`/client/atividades?fornecedor=${item.code}`)}
                      >
                        <Calendar size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-gear"
                        type="button"
                        title="Atualizar"
                        aria-label={`Atualizar ${item.fantasia || item.razao}`}
                        onClick={() => navigate(`/client/fornecedores/${item.code}/atualizar`)}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-mark">
                      <input
                        type="checkbox"
                        checked={Boolean(selected[item.code])}
                        onChange={(event) => setSelected({ ...selected, [item.code]: event.target.checked })}
                        aria-label={`Selecionar ${item.fantasia || item.razao}`}
                      />
                    </td>
                    <td className="pdv-col-num">
                      <button
                        className={isInactive ? "pdv-cad-btn pdv-cad-btn-green" : "pdv-cad-btn pdv-cad-btn-red"}
                        type="button"
                        disabled={acting}
                        onClick={() => void runOnOne(isInactive ? "reativar" : "inativar", item)}
                      >
                        {isInactive ? "Reativar" : "Inativar"}
                      </button>
                    </td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-cad-btn pdv-cad-btn-red"
                        type="button"
                        disabled={acting}
                        title="Excluir"
                        aria-label={`Excluir ${item.fantasia || item.razao}`}
                        onClick={() => void runOnOne("excluir", item)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </CadastroShell>
  );
}
