import { FormEvent, useState } from "react"
import { CheckCircle2, Download, FileText, Printer, X, XCircle } from "lucide-react"
import {
  abrirDanfe,
  baixarNotaXml,
  emitirNotaFiscal,
  formatFiscalError,
  type FiscalModelo,
  type NotaFiscalItem,
} from "../../../../services/fiscalApi"

type Props = {
  saleId: string
  saleCode: string
  customerName?: string
  total: number
  onClose: () => void
  onIssued?: (nota: NotaFiscalItem) => void
}

export default function ModalEmitirNota({
  saleId,
  saleCode,
  customerName,
  total,
  onClose,
  onIssued,
}: Props) {
  const [modelo, setModelo] = useState<FiscalModelo>("65")
  const [documento, setDocumento] = useState("")
  const [nome, setNome] = useState(customerName && customerName !== "CONSUMIDOR FINAL" ? customerName : "")
  const [email, setEmail] = useState("")
  const [xLgr, setXLgr] = useState("")
  const [nro, setNro] = useState("")
  const [xBairro, setXBairro] = useState("")
  const [xMun, setXMun] = useState("")
  const [uf, setUf] = useState("")
  const [cep, setCep] = useState("")
  const [observacao, setObservacao] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [nota, setNota] = useState<NotaFiscalItem | null>(null)

  async function handleEmitir(event: FormEvent) {
    event.preventDefault()
    setError("")
    setLoading(true)
    try {
      const result = await emitirNotaFiscal({
        modelo,
        saleId,
        observacao: observacao.trim() || undefined,
        destinatario: {
          documento: documento.trim() || undefined,
          nome: nome.trim() || undefined,
          email: email.trim() || undefined,
          xLgr: modelo === "55" ? xLgr.trim() || undefined : undefined,
          nro: modelo === "55" ? nro.trim() || undefined : undefined,
          xBairro: modelo === "55" ? xBairro.trim() || undefined : undefined,
          xMun: modelo === "55" ? xMun.trim() || undefined : undefined,
          uf: modelo === "55" && uf.trim().length === 2 ? uf.trim().toUpperCase() : undefined,
          cep: modelo === "55" ? cep.trim() || undefined : undefined,
        },
      })
      setNota(result)
      onIssued?.(result)
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setLoading(false)
    }
  }

  const autorizada = nota?.status === "AUTORIZADA"

  return (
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
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-nfe-title"
    >
      <div
        style={{
          background: "#fff",
          borderRadius: 12,
          width: "100%",
          maxWidth: 560,
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 20px 50px rgba(0,0,0,0.28)",
          color: "#0f172a",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileText size={18} color="#2563eb" />
            <strong id="modal-nfe-title" style={{ fontSize: 15 }}>
              Emitir Nota Fiscal (SEFAZ) — Venda #{saleCode}
            </strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            style={{ background: "none", border: "none", cursor: "pointer", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 18 }}>
          {nota ? (
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: 14,
                  borderRadius: 10,
                  background: autorizada ? "#ecfdf5" : "#fef2f2",
                  border: `1px solid ${autorizada ? "#10b981" : "#ef4444"}`,
                  marginBottom: 14,
                }}
              >
                {autorizada ? (
                  <CheckCircle2 size={22} color="#059669" style={{ flexShrink: 0 }} />
                ) : (
                  <XCircle size={22} color="#dc2626" style={{ flexShrink: 0 }} />
                )}
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    {nota.modelo === "65" ? "NFC-e" : "NF-e"} nº {nota.numero} (Série {nota.serie}) — {nota.status}
                  </div>
                  <div>
                    Retorno SEFAZ ({nota.cStat || "—"}): {nota.xMotivo || "Sem mensagem"}
                  </div>
                  {nota.protocolo ? (
                    <div style={{ marginTop: 4 }}>
                      Protocolo: <strong>{nota.protocolo}</strong>
                    </div>
                  ) : null}
                  <div style={{ marginTop: 4, fontSize: 11, fontFamily: "monospace", wordBreak: "break-all" }}>
                    Chave: {nota.chaveAcesso}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="pdv-cad-btn pdv-cad-btn-blue"
                  onClick={() => void abrirDanfe(nota.id).catch((e) => setError(formatFiscalError(e)))}
                >
                  <Printer size={14} style={{ marginRight: 6 }} />
                  Imprimir DANFE
                </button>
                <button
                  type="button"
                  className="pdv-cad-btn"
                  onClick={() => void baixarNotaXml(nota).catch((e) => setError(formatFiscalError(e)))}
                >
                  <Download size={14} style={{ marginRight: 6 }} />
                  Baixar XML
                </button>
                <button type="button" className="pdv-cad-btn pdv-cad-btn-green" onClick={onClose}>
                  Concluir
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleEmitir} style={{ display: "grid", gap: 12 }}>
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 8,
                  padding: "10px 12px",
                  fontSize: 13,
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <span>Total da Venda #{saleCode}</span>
                <strong>R$ {Number(total || 0).toFixed(2)}</strong>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Modelo do Documento Fiscal
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setModelo("65")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: `2px solid ${modelo === "65" ? "#2563eb" : "#cbd5e1"}`,
                      background: modelo === "65" ? "#eff6ff" : "#fff",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>NFC-e (Modelo 65)</div>
                    <div style={{ fontSize: 11, color: "#475569" }}>Cupom fiscal eletrônico de balcão (80mm + QR Code)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModelo("55")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: `2px solid ${modelo === "55" ? "#2563eb" : "#cbd5e1"}`,
                      background: modelo === "55" ? "#eff6ff" : "#fff",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>NF-e (Modelo 55)</div>
                    <div style={{ fontSize: 11, color: "#475569" }}>Nota fiscal completa A4 (exige CPF/CNPJ do cliente)</div>
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>CPF / CNPJ do Cliente {modelo === "55" ? "*" : "(opcional)"}</span>
                  <input
                    value={documento}
                    onChange={(e) => setDocumento(e.target.value)}
                    placeholder="Somente números ou formatado"
                    required={modelo === "55"}
                    style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                  />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>Nome / Razão Social</span>
                  <input
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Consumidor Final"
                    style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                  />
                </label>
              </div>

              {modelo === "55" ? (
                <div style={{ display: "grid", gap: 8, padding: 10, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>Endereço do Destinatário (NF-e 55)</div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 8 }}>
                    <input
                      value={xLgr}
                      onChange={(e) => setXLgr(e.target.value)}
                      placeholder="Logradouro"
                      style={{ padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                    />
                    <input
                      value={nro}
                      onChange={(e) => setNro(e.target.value)}
                      placeholder="Número"
                      style={{ padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                    />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1.3fr 0.6fr 1fr", gap: 8 }}>
                    <input
                      value={xBairro}
                      onChange={(e) => setXBairro(e.target.value)}
                      placeholder="Bairro"
                      style={{ padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                    />
                    <input
                      value={xMun}
                      onChange={(e) => setXMun(e.target.value)}
                      placeholder="Cidade"
                      style={{ padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                    />
                    <input
                      value={uf}
                      onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))}
                      placeholder="UF"
                      maxLength={2}
                      style={{ padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                    />
                    <input
                      value={cep}
                      onChange={(e) => setCep(e.target.value)}
                      placeholder="CEP"
                      style={{ padding: "7px 9px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 12 }}
                    />
                  </div>
                </div>
              ) : null}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>E-mail (opcional)</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                  />
                </label>
                <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                  <span>Observação na nota (opcional)</span>
                  <input
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                    placeholder={`Ref. Venda #${saleCode}`}
                    style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                  />
                </label>
              </div>

              {error ? (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#b91c1c",
                    fontSize: 12,
                  }}
                >
                  {error}
                </div>
              ) : null}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <button type="button" className="pdv-cad-btn" onClick={onClose} disabled={loading}>
                  Cancelar
                </button>
                <button type="submit" className="pdv-cad-btn pdv-cad-btn-green" disabled={loading}>
                  {loading ? "Transmitindo para SEFAZ..." : `Emitir ${modelo === "65" ? "NFC-e" : "NF-e"} agora`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
