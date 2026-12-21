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
  const [confirmando, setConfirmando] = useState<{
    action: "inativar" | "reativar" | "excluir";
    items: PdvSupplier[];
  } | null>(null);
  const [erroModal, setErroModal] = useState("");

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

  function pedirConfirmacao(action: "inativar" | "reativar" | "excluir", items: PdvSupplier[]) {
    if (!items.length || acting) return;
    setErroModal("");
    setError("");
    setConfirmando({ action, items });
  }

  async function confirmarAcao() {
    if (!confirmando || acting) return;
    const { action, items } = confirmando;
    setActing(true);
    setErroModal("");
    setError("");
    const resultados = await Promise.allSettled(
      items.map((item) =>
        action === "excluir"
          ? api.delete(`/clients/suppliers/${item.code}`)
          : api.put(`/clients/suppliers/${item.code}`, { active: action === "reativar" }),
      ),
    );
    const ok = new Set<number>();
    const falhas: string[] = [];
    resultados.forEach((resultado, indice) => {
      const item = items[indice];
      if (resultado.status === "fulfilled") {
        ok.add(item.code);
      } else {
        const parsed = parseError(resultado.reason);
        falhas.push(
          `${item.fantasia || item.razao || item.code}: ${parsed.friend || parsed.message || "não foi possível concluir"}`,
        );
      }
    });
    if (ok.size) {
      setRows((atual) => atual.filter((row) => !ok.has(row.code)));
      setSelected((atual) => {
        const next = { ...atual };
        ok.forEach((code) => delete next[code]);
        return next;
      });
    }
    setActing(false);
    if (falhas.length) {
      const mensagem = `Não deu certo em ${falhas.length} fornecedor(es). ${falhas.join(" ")}`;
      setErroModal(mensagem);
      setError(mensagem);
      // Mantém o modal aberto só com quem falhou, para tentar de novo.
      setConfirmando({ action, items: items.filter((item) => !ok.has(item.code)) });
      return;
    }
    setConfirmando(null);
    avisarSalvo(
      action === "excluir"
        ? items.length > 1
          ? "Fornecedores excluídos."
          : "Fornecedor excluído."
        : action === "reativar"
          ? "Fornecedor reativado."
          : "Fornecedor inativado.",
    );
  }

  const rotuloAcao = confirmando
    ? confirmando.action === "excluir"
      ? "Excluir"
      : confirmando.action === "reativar"
        ? "Reativar"
        : "Inativar"
    : "";

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-cli-list pdv-padrao-lista pdv-forn-page" aria-labelledby="pdv-cad-forn-title">
        <style>{`
          .pdv-forn-page .pdv-cad-sheet{background:#fffdf8;border:1px solid #cfc6b8;border-radius:16px;color:#1a1511}
          .pdv-forn-page h1{color:#1a1511;font-weight:800}
          .pdv-forn-page .pdv-cad-btn,.pdv-forn-modal .pdv-cad-btn{background:#fffdf8!important;background-color:#fffdf8!important;border:1px solid #cfc6b8!important;border-radius:999px!important;color:#1a1511!important;-webkit-text-fill-color:#1a1511!important;box-shadow:none}
          .pdv-forn-page .pdv-cad-btn svg,.pdv-forn-modal .pdv-cad-btn svg{color:#8a6d1f!important}
          .pdv-forn-page .pdv-cad-btn-green,.pdv-forn-modal .pdv-cad-btn-green{background:#f4f1ea!important;background-color:#f4f1ea!important;border-color:#8a6d1f!important}
          .pdv-forn-page .pdv-cad-btn-red,.pdv-forn-modal .pdv-cad-btn-red{color:#9b2c1f!important;-webkit-text-fill-color:#9b2c1f!important;border-color:#d8a49b!important}
          .pdv-forn-page .pdv-cad-btn-red svg,.pdv-forn-modal .pdv-cad-btn-red svg{color:#9b2c1f!important}
          .pdv-forn-page .pdv-cad-filters{background:#f4f1ea;border:1px solid #cfc6b8;border-radius:14px}
          .pdv-forn-page .pdv-cad-filters input,.pdv-forn-page .pdv-cad-filters select{background:#fffdf8;border:1px solid #cfc6b8;border-radius:999px;color:#1a1511;min-height:38px;padding:0 12px}
          .pdv-forn-page .pdv-cad-table{min-width:980px}
          .pdv-forn-page .pdv-cad-table th{background:#f4f1ea;color:#8a6d1f;border-bottom:1px solid #cfc6b8}
          .pdv-forn-page .pdv-cad-table td{border-bottom:1px solid #ece6db;color:#1a1511}
          .pdv-forn-page .pdv-forn-excluir{position:sticky;right:0;z-index:2;background:#fffdf8!important;box-shadow:-8px 0 12px -10px rgba(26,21,17,.45);text-align:center;white-space:nowrap}
          .pdv-forn-page thead .pdv-forn-excluir{background:#f4f1ea!important;z-index:3}
          .pdv-forn-page .pdv-forn-excluir .pdv-cad-btn{min-height:36px;padding:0 14px;font-weight:800}
          @media (max-width:820px){.pdv-forn-page .pdv-cad-sheet{padding:14px 12px}.pdv-forn-page .pdv-cad-actions .pdv-cad-btn{flex:1 1 auto}}
        `}</style>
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
              onClick={() => pedirConfirmacao(isInactive ? "reativar" : "inativar", picked)}
            >
              {isInactive ? "Reativar" : "Inativar"}
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-red"
              type="button"
              disabled={!picked.length || acting}
              onClick={() => pedirConfirmacao("excluir", picked)}
            >
              <Trash2 size={16} strokeWidth={2.2} aria-hidden="true" />
              Excluir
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
                  <th className="pdv-col-num pdv-forn-excluir">Excluir</th>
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
                        onClick={() => pedirConfirmacao(isInactive ? "reativar" : "inativar", [item])}
                      >
                        {isInactive ? "Reativar" : "Inativar"}
                      </button>
                    </td>
                    <td className="pdv-col-num pdv-forn-excluir">
                      <button
                        className="pdv-cad-btn pdv-cad-btn-red"
                        type="button"
                        disabled={acting}
                        title="Excluir"
                        aria-label={`Excluir ${item.fantasia || item.razao}`}
                        onClick={() => pedirConfirmacao("excluir", [item])}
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
      {confirmando ? (
        <div
          className="pdv-forn-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`${rotuloAcao} fornecedor`}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(26,21,17,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            boxSizing: "border-box",
          }}
          onClick={() => {
            if (!acting) setConfirmando(null);
          }}
        >
          <div
            style={{
              background: "#fffdf8",
              color: "#1a1511",
              border: "1px solid #cfc6b8",
              borderRadius: 16,
              padding: 20,
              width: "100%",
              maxWidth: 460,
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 18px 50px rgba(0,0,0,0.35)",
              boxSizing: "border-box",
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <h2 style={{ margin: "0 0 10px", fontSize: 20 }}>
              {rotuloAcao}{" "}
              {confirmando.items.length === 1
                ? `o fornecedor ${confirmando.items[0].fantasia || confirmando.items[0].razao || confirmando.items[0].code}?`
                : `${confirmando.items.length} fornecedores?`}
            </h2>
            {confirmando.action === "excluir" ? (
              <p style={{ margin: "0 0 10px" }}>Excluir de vez, sem voltar.</p>
            ) : null}
            <ul style={{ margin: "0 0 14px", paddingLeft: 18, maxHeight: 180, overflowY: "auto" }}>
              {confirmando.items.map((item) => (
                <li key={item.code}>
                  {item.code} — {item.fantasia || item.razao}
                </li>
              ))}
            </ul>
            {erroModal ? (
              <p
                role="alert"
                style={{
                  margin: "0 0 14px",
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "#fdecec",
                  border: "1px solid #d9534f",
                  color: "#7a1712",
                  fontWeight: 600,
                }}
              >
                {erroModal}
              </p>
            ) : null}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button
                className="pdv-cad-btn"
                type="button"
                disabled={acting}
                onClick={() => setConfirmando(null)}
              >
                Cancelar
              </button>
              <button
                className={confirmando.action === "reativar" ? "pdv-cad-btn pdv-cad-btn-green" : "pdv-cad-btn pdv-cad-btn-red"}
                type="button"
                disabled={acting}
                onClick={() => void confirmarAcao()}
              >
                {acting ? "Processando..." : `Sim, ${rotuloAcao.toLowerCase()}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </CadastroShell>
  );
}
