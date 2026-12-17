import { FormEvent, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Download, Printer, RefreshCw, Search, XCircle } from "lucide-react"
import CadastroShell from "../CadastroShell"
import {
  abrirDanfe,
  baixarNotaXml,
  cancelarNotaFiscal,
  consultarNotaFiscal,
  formatFiscalError,
  listarNotasFiscais,
  type FiscalModelo,
  type NotaFiscalItem,
} from "../../../../services/fiscalApi"

function statusBadgeStyle(status: string) {
  if (status === "AUTORIZADA") return { bg: "#dcfce7", color: "#166534", border: "#86efac" }
  if (status === "CANCELADA") return { bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" }
  if (status === "PROCESSANDO") return { bg: "#fef9c3", color: "#854d0e", border: "#fde047" }
  return { bg: "#fee2e2", color: "#991b1b", border: "#fca5a5" }
}

export default function NfeListPainel() {
  const navigate = useNavigate()
  const [notas, setNotas] = useState<NotaFiscalItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [modelo, setModelo] = useState<"" | FiscalModelo>("")
  const [status, setStatus] = useState("TODAS")
  const [search, setSearch] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<NotaFiscalItem | null>(null)
  const [justificativa, setJustificativa] = useState("")

  async function carregar() {
    setLoading(true)
    setError("")
    try {
      const list = await listarNotasFiscais({
        modelo: modelo || undefined,
        status: status !== "TODAS" ? status : undefined,
        search: search.trim() || undefined,
      })
      setNotas(list)
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function handleFilter(event: FormEvent) {
    event.preventDefault()
    void carregar()
  }

  async function handleConsultar(nota: NotaFiscalItem) {
    setBusyId(nota.id)
    setError("")
    try {
      const updated = await consultarNotaFiscal(nota.id)
      setNotas((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setBusyId(null)
    }
  }

  async function handleCancelar(event: FormEvent) {
    event.preventDefault()
    if (!cancelTarget) return
    setBusyId(cancelTarget.id)
    setError("")
    try {
      const updated = await cancelarNotaFiscal(cancelTarget.id, justificativa)
      setNotas((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      setCancelTarget(null)
      setJustificativa("")
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page" aria-labelledby="pdv-nfe-list">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-nfe-list">NF-E (55) / NFC-E (65) — SEFAZ</h1>
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-blue"
              type="button"
              onClick={() => navigate("/client/documentos-fiscais/parametros")}
            >
              Parâmetros Fiscais
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-blue"
              type="button"
              onClick={() => navigate("/client/documentos-fiscais/certificado")}
            >
              Certificado Digital A1
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-green"
              type="button"
              onClick={() => navigate("/client/movimentacoes/vendas/concluidas")}
            >
              Emitir a partir de uma Venda PDV
            </button>
          </div>

          <form className="pdv-cad-filters" onSubmit={handleFilter}>
            <label>
              Buscar (Nº / Chave / Cliente / Venda)
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Digite número, chave ou cliente"
                autoComplete="off"
              />
            </label>
            <label>
              Modelo
              <select value={modelo} onChange={(e) => setModelo(e.target.value as "" | FiscalModelo)}>
                <option value="">Todos</option>
                <option value="65">NFC-e (65)</option>
                <option value="55">NF-e (55)</option>
              </select>
            </label>
            <label>
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="TODAS">Todos</option>
                <option value="AUTORIZADA">Autorizada</option>
                <option value="REJEITADA">Rejeitada</option>
                <option value="CANCELADA">Cancelada</option>
                <option value="PROCESSANDO">Processando</option>
              </select>
            </label>
            <div className="pdv-cad-filters-go">
              <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit" disabled={loading}>
                <Search size={14} style={{ marginRight: 5 }} />
                Filtrar
              </button>
            </div>
          </form>

          {typeof error === "string" && error ? (
            <div style={{ padding: "10px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 13, marginBottom: 12 }}>
              {error}
            </div>
          ) : null}

          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th>Modelo</th>
                  <th>Número / Série</th>
                  <th>Venda PDV</th>
                  <th>Destinatário</th>
                  <th>Emissão</th>
                  <th>Valor</th>
                  <th>Status SEFAZ</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 18 }}>
                      Carregando notas fiscais...
                    </td>
                  </tr>
                ) : notas.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 20, color: "#64748b" }}>
                      Nenhuma nota fiscal encontrada. Configure seu Certificado A1 e emita direto em Movimentações → Vendas.
                    </td>
                  </tr>
                ) : (
                  notas.map((nota) => {
                    const badge = statusBadgeStyle(nota.status)
                    return (
                      <tr key={nota.id}>
                        <td>
                          <strong>{nota.modelo === "65" ? "NFC-e" : "NF-e"}</strong>
                          <div style={{ fontSize: 11, color: "#64748b" }}>
                            {nota.uf} • {nota.ambiente === "1" ? "Prod" : "Hom"}
                          </div>
                        </td>
                        <td>
                          <strong>#{nota.numero}</strong> / S.{nota.serie}
                          <div style={{ fontSize: 10, fontFamily: "monospace", color: "#64748b" }}>
                            {(nota.chaveAcesso || "").slice(0, 16)}…
                          </div>
                        </td>
                        <td>{nota.saleCode ? `#${nota.saleCode}` : "—"}</td>
                        <td>
                          {nota.destNome || "CONSUMIDOR FINAL"}
                          {nota.destDocumento ? (
                            <div style={{ fontSize: 11, color: "#64748b" }}>{nota.destDocumento}</div>
                          ) : null}
                        </td>
                        <td>{new Date(nota.emitidaEm).toLocaleString("pt-BR")}</td>
                        <td>
                          <strong>R$ {Number(nota.valorTotal).toFixed(2)}</strong>
                        </td>
                        <td>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "2px 8px",
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                            }}
                          >
                            {nota.status}
                          </span>
                          {nota.xMotivo ? (
                            <div style={{ fontSize: 11, color: "#475569", marginTop: 2, maxWidth: 240 }}>
                              {nota.cStat ? `${nota.cStat} — ` : ""}
                              {nota.xMotivo}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="pdv-cad-btn pdv-cad-btn-blue"
                              title="Imprimir DANFE"
                              onClick={() => void abrirDanfe(nota.id).catch((e) => setError(formatFiscalError(e)))}
                            >
                              <Printer size={13} />
                            </button>
                            {nota.hasXml ? (
                              <button
                                type="button"
                                className="pdv-cad-btn"
                                title="Baixar XML"
                                onClick={() => void baixarNotaXml(nota).catch((e) => setError(formatFiscalError(e)))}
                              >
                                <Download size={13} />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="pdv-cad-btn"
                              title="Consultar situação na SEFAZ"
                              disabled={busyId === nota.id}
                              onClick={() => void handleConsultar(nota)}
                            >
                              <RefreshCw size={13} />
                            </button>
                            {nota.status === "AUTORIZADA" ? (
                              <button
                                type="button"
                                className="pdv-cad-btn"
                                title="Cancelar nota na SEFAZ"
                                style={{ color: "#b91c1c" }}
                                disabled={busyId === nota.id}
                                onClick={() => {
                                  setCancelTarget(nota)
                                  setJustificativa("")
                                }}
                              >
                                <XCircle size={13} />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {cancelTarget ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(15, 23, 42, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <form
            onSubmit={handleCancelar}
            style={{
              background: "#fff",
              borderRadius: 12,
              padding: 18,
              width: "100%",
              maxWidth: 460,
              display: "grid",
              gap: 12,
            }}
          >
            <strong style={{ fontSize: 15 }}>
              Cancelar {cancelTarget.modelo === "65" ? "NFC-e" : "NF-e"} #{cancelTarget.numero} na SEFAZ
            </strong>
            <p style={{ fontSize: 12, color: "#475569", margin: 0 }}>
              Informe a justificativa do cancelamento (mínimo de 15 caracteres exigido pela SEFAZ).
            </p>
            <textarea
              rows={3}
              required
              minLength={15}
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              placeholder="Ex.: Erro nos dados do cliente ou desistência da compra no balcão"
              style={{ padding: 10, border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 13 }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="pdv-cad-btn" onClick={() => setCancelTarget(null)}>
                Voltar
              </button>
              <button
                type="submit"
                className="pdv-cad-btn"
                style={{ background: "#dc2626", color: "#fff" }}
                disabled={busyId === cancelTarget.id || justificativa.trim().length < 15}
              >
                {busyId === cancelTarget.id ? "Enviando evento..." : "Confirmar Cancelamento"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </CadastroShell>
  )
}
