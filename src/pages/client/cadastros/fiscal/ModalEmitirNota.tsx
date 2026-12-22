import { FormEvent, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { CheckCircle2, Download, FileText, X, XCircle } from "lucide-react"
import { destinatarioAtual, type ReciboDestinatario } from "../../pdv/ReciboNota"
import {
  baixarDanfePdf,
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
  documentoInicial?: string
  total: number
  notasIniciais?: NotaFiscalItem[]
  destinatarioInicial?: ReciboDestinatario
  onClose: () => void
  onIssued?: (nota: NotaFiscalItem) => void
}

function mapaEmitidas(notas?: NotaFiscalItem[]) {
  const mapa: Partial<Record<FiscalModelo, NotaFiscalItem>> = {}
  for (const item of notas || []) {
    if (item.status !== "AUTORIZADA") continue
    if (!mapa[item.modelo]) mapa[item.modelo] = item
  }
  return mapa
}

function modeloLivre(notas?: NotaFiscalItem[]): FiscalModelo {
  const mapa = mapaEmitidas(notas)
  if (mapa["55"] && !mapa["65"]) return "65"
  if (mapa["65"] && !mapa["55"]) return "55"
  return "65"
}

export default function ModalEmitirNota({
  saleId,
  saleCode,
  customerName,
  documentoInicial = "",
  total,
  notasIniciais,
  destinatarioInicial,
  onClose,
  onIssued,
}: Props) {
  const pessoa = destinatarioInicial
  const nomeInicial = (pessoa?.nome || customerName || "").trim()
  const [modelo, setModelo] = useState<FiscalModelo>(() => modeloLivre(notasIniciais))
  const [documento, setDocumento] = useState(pessoa?.documento || documentoInicial)
  const [nome, setNome] = useState(nomeInicial && nomeInicial.toLocaleUpperCase("pt-BR") !== "CONSUMIDOR FINAL" ? nomeInicial : "")
  const [email, setEmail] = useState(pessoa?.email || "")
  const [xLgr, setXLgr] = useState(pessoa?.logradouro || "")
  const [nro, setNro] = useState(pessoa?.numero || "")
  const [xBairro, setXBairro] = useState(pessoa?.bairro || "")
  const [xMun, setXMun] = useState(pessoa?.cidade || "")
  const [uf, setUf] = useState((pessoa?.uf || "").slice(0, 2).toUpperCase())
  const [cep, setCep] = useState(pessoa?.cep || "")
  const [observacao, setObservacao] = useState(`Ref. Venda #${saleCode}`)

  useEffect(() => {
    let vivo = true
    const nome = (customerName || pessoa?.nome || "").trim()
    const doc = (documentoInicial || pessoa?.documento || "").trim()
    if (!nome && doc.replace(/\D/g, "").length < 11) return
    void destinatarioAtual(nome, doc).then((achou) => {
      if (!vivo) return
      if (!(achou.logradouro || achou.bairro || achou.cep || achou.cidade || achou.documento)) return
      if (achou.documento) setDocumento(achou.documento)
      if (achou.nome && achou.nome.toLocaleUpperCase("pt-BR") !== "CONSUMIDOR FINAL") setNome(achou.nome)
      setXLgr(achou.logradouro || "")
      setNro(achou.numero || "")
      setXBairro(achou.bairro || "")
      setXMun(achou.cidade || "")
      setUf((achou.uf || "").slice(0, 2).toUpperCase())
      setCep(achou.cep || "")
      if (achou.email) setEmail(achou.email)
    })
    return () => {
      vivo = false
    }
  }, [customerName, documentoInicial, pessoa?.documento, pessoa?.nome])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [nota, setNota] = useState<NotaFiscalItem | null>(null)
  const [emitidas, setEmitidas] = useState<Partial<Record<FiscalModelo, NotaFiscalItem>>>(() => mapaEmitidas(notasIniciais))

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
      if (result.status === "AUTORIZADA") {
        setEmitidas((atual) => ({ ...atual, [result.modelo]: result }))
      }
      onIssued?.(result)
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setLoading(false)
    }
  }

  const autorizada = nota?.status === "AUTORIZADA"
  const jaSelecionada = emitidas[modelo]

  async function reimprimir(item: NotaFiscalItem) {
    setError("")
    setLoading(true)
    try {
      await baixarDanfePdf(item)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível reimprimir a nota.")
    } finally {
      setLoading(false)
    }
  }

  function cartaoModelo(qual: FiscalModelo, titulo: string, texto: string) {
    const ja = emitidas[qual]
    const ativo = modelo === qual
    return (
      <button
        type="button"
        onClick={() => setModelo(qual)}
        style={{
          minWidth: 0,
          padding: "10px 12px",
          borderRadius: 8,
          border: `2px solid ${ja ? "#1b8a3a" : ativo ? "#2563eb" : "#cbd5e1"}`,
          background: ja ? "#e5f6ea" : ativo ? "#eff6ff" : "#fff",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 13, color: ja ? "#1b8a3a" : "#0f172a" }}>{titulo}</div>
        <div style={{ fontSize: 11, color: ja ? "#1b8a3a" : "#475569" }}>
          {ja ? `Já impressa · nº ${ja.numero}. Toque em reimprimir.` : texto}
        </div>
      </button>
    )
  }

  return createPortal(
    <div
      className="nf-emitir-veil"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-nfe-title"
    >
      <div className="nf-emitir">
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
                  className="pdv-cad-btn pdv-cad-btn-blue nf-emitir-pdf"
                  onClick={() => void baixarDanfePdf(nota).catch((e) => setError(formatFiscalError(e)))}
                >
                  <Download size={14} aria-hidden="true" />
                  Baixar PDF
                </button>
                <button
                  type="button"
                  className="pdv-cad-btn"
                  onClick={() => void baixarNotaXml(nota).catch((e) => setError(formatFiscalError(e)))}
                >
                  <Download size={14} style={{ marginRight: 6 }} />
                  Baixar XML
                </button>
                <button type="button" className="pdv-cad-btn pdv-cad-btn-green nf-emitir-ok" onClick={onClose}>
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
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8 }}>
                  {cartaoModelo("65", "NFC-e (Modelo 65)", "Cupom fiscal eletrônico de balcão (80mm + QR Code)")}
                  {cartaoModelo("55", "NF-e (Modelo 55)", "Nota fiscal completa A4 (exige CPF/CNPJ do cliente)")}
                </div>
              </div>

              <div className="nf-emitir-par" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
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
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 8 }}>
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
                  <div className="nf-emitir-endereco" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1.3fr) minmax(0, 0.6fr) minmax(0, 1fr)", gap: 8 }}>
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

              <div className="nf-emitir-par" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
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

              {typeof error === "string" && error ? (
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

              <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                <button type="button" className="pdv-cad-btn" onClick={onClose} disabled={loading}>
                  Cancelar
                </button>
                {jaSelecionada ? (
                  <button type="button" className="pdv-cad-btn pdv-cad-btn-green nf-emitir-ok" disabled={loading} onClick={() => void reimprimir(jaSelecionada)}>
                    {loading ? "Abrindo nota..." : `Reimprimir ${modelo === "65" ? "NFC-e" : "NF-e"}`}
                  </button>
                ) : (
                  <button type="submit" className="pdv-cad-btn pdv-cad-btn-green nf-emitir-ok" disabled={loading}>
                    {loading ? "Transmitindo para SEFAZ..." : `Emitir ${modelo === "65" ? "NFC-e" : "NF-e"} agora`}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
