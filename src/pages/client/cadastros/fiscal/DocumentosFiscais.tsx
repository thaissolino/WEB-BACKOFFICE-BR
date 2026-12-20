import { FormEvent, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileKey2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react"
import CadastroShell from "../CadastroShell"
import {
  formatFiscalError,
  getFiscalConfig,
  removeFiscalCertificate,
  saveFiscalConfig,
  testarSefaz,
  uploadFiscalCertificate,
  type FiscalConfig,
  type SefazStatusResult,
} from "../../../../services/fiscalApi"

const UFS_BRASIL = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA",
  "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN",
  "RO", "RR", "RS", "SC", "SE", "SP", "TO",
]

export function ParametrosFiscais() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [showCsc, setShowCsc] = useState(false)
  const [config, setConfig] = useState<FiscalConfig | null>(null)

  const [form, setForm] = useState({
    ambiente: "2" as "1" | "2",
    uf: "SP",
    cMun: "",
    xMun: "",
    cnpj: "",
    razaoSocial: "",
    nomeFantasia: "",
    ie: "",
    crt: "1" as "1" | "2" | "3",
    xLgr: "",
    nro: "",
    xCpl: "",
    xBairro: "",
    cep: "",
    fone: "",
    serieNfe: 1,
    proximoNumeroNfe: 1,
    serieNfce: 1,
    proximoNumeroNfce: 1,
    cscId: "",
    cscToken: "",
    ncmPadrao: "85171300",
    cfopPadrao: "5102",
    csosnPadrao: "102",
    natOpPadrao: "VENDA DE MERCADORIA",
  })

  useEffect(() => {
    let active = true
    setLoading(true)
    getFiscalConfig()
      .then((cfg) => {
        if (!active) return
        setConfig(cfg)
        setForm({
          ambiente: cfg.ambiente,
          uf: cfg.uf,
          cMun: cfg.cMun,
          xMun: cfg.xMun,
          cnpj: cfg.cnpj,
          razaoSocial: cfg.razaoSocial,
          nomeFantasia: cfg.nomeFantasia,
          ie: cfg.ie,
          crt: cfg.crt,
          xLgr: cfg.xLgr,
          nro: cfg.nro,
          xCpl: cfg.xCpl,
          xBairro: cfg.xBairro,
          cep: cfg.cep,
          fone: cfg.fone,
          serieNfe: cfg.serieNfe,
          proximoNumeroNfe: cfg.proximoNumeroNfe,
          serieNfce: cfg.serieNfce,
          proximoNumeroNfce: cfg.proximoNumeroNfce,
          cscId: cfg.cscId,
          cscToken: "",
          ncmPadrao: cfg.ncmPadrao,
          cfopPadrao: cfg.cfopPadrao,
          csosnPadrao: cfg.csosnPadrao,
          natOpPadrao: cfg.natOpPadrao,
        })
      })
      .catch((err) => {
        if (active) setError(formatFiscalError(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function handleSave(event: FormEvent) {
    event.preventDefault()
    setError("")
    setSuccess("")
    setSaving(true)
    try {
      const updated = await saveFiscalConfig({
        ...form,
        cscToken: form.cscToken.trim() || undefined,
      })
      setConfig(updated)
      setForm((prev) => ({ ...prev, cscToken: "" }))
      setSuccess("Parâmetros fiscais salvos com sucesso para emissão direta na SEFAZ.")
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page" aria-labelledby="pdv-nfe-param">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-nfe-param">PARÂMETROS FISCAIS — SEFAZ (NF-e 55 &amp; NFC-e 65)</h1>
          <div className="pdv-cad-actions">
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
              onClick={() => navigate("/client/movimentacoes/documentos-fiscais/nfe")}
            >
              Notas Emitidas (NF-e / NFC-e)
            </button>
            <button
              className="pdv-cad-btn"
              type="button"
              onClick={() => navigate("/client/produtos/ncm")}
            >
              Tabela NCM
            </button>
          </div>

          {config ? (
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: 8,
                padding: "10px 14px",
                marginBottom: 14,
                fontSize: 12,
                display: "flex",
                flexWrap: "wrap",
                gap: 16,
                justifyContent: "space-between",
              }}
            >
              <div>
                <strong>Autorizador NF-e (55) para {config.uf}:</strong> {config.sefazInfo.nfeAuthorizer}
              </div>
              <div>
                <strong>Autorizador NFC-e (65) para {config.uf}:</strong> {config.sefazInfo.nfceAuthorizer}
              </div>
              <div>
                <strong>Prontidão desta loja:</strong>{" "}
                {config.prontidao?.nfcePodeEmitir ? (
                  <span style={{ color: "#059669", fontWeight: 700 }}>
                    NF-e e NFC-e prontas{config.prontidao.producao ? "" : " (homologação)"}
                  </span>
                ) : (
                  <span style={{ color: "#b45309", fontWeight: 700 }}>
                    Pendente: {(config.prontidao?.pendenciasNfce || []).join(", ") || "configurar"}
                  </span>
                )}
                {config.herdada ? <span> · usando a configuração geral do lojista</span> : null}
              </div>
              <div>
                <strong>Certificado A1:</strong>{" "}
                {config.certificado.installed ? (
                  config.certificado.expired ? (
                    <span style={{ color: "#dc2626", fontWeight: 700 }}>Vencido</span>
                  ) : (
                    <span style={{ color: "#059669", fontWeight: 700 }}>Ativo</span>
                  )
                ) : (
                  <span style={{ color: "#b45309", fontWeight: 700 }}>Não enviado</span>
                )}
              </div>
            </div>
          ) : null}

          {loading ? (
            <p style={{ padding: 16 }}>Carregando configuração fiscal...</p>
          ) : (
            <form onSubmit={handleSave} style={{ display: "grid", gap: 16 }}>
              <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
                <legend style={{ fontWeight: 700, fontSize: 13, padding: "0 6px" }}>
                  1. Ambiente SEFAZ e Dados do Emitente
                </legend>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Ambiente SEFAZ *</span>
                    <select
                      value={form.ambiente}
                      onChange={(e) => setForm({ ...form, ambiente: e.target.value as "1" | "2" })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    >
                      <option value="2">Homologação (Testes — sem valor fiscal)</option>
                      <option value="1">Produção (Validade fiscal oficial)</option>
                    </select>
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>UF do Emitente (27 estados) *</span>
                    <select
                      value={form.uf}
                      onChange={(e) => setForm({ ...form, uf: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    >
                      {UFS_BRASIL.map((uf) => (
                        <option key={uf} value={uf}>{uf}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Regime Tributário (CRT) *</span>
                    <select
                      value={form.crt}
                      onChange={(e) => setForm({ ...form, crt: e.target.value as "1" | "2" | "3" })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    >
                      <option value="1">1 — Simples Nacional</option>
                      <option value="2">2 — Simples Nacional (Excesso)</option>
                      <option value="3">3 — Regime Normal (Lucro Presumido/Real)</option>
                    </select>
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>CNPJ da Loja *</span>
                    <input
                      value={form.cnpj}
                      onChange={(e) => setForm({ ...form, cnpj: e.target.value })}
                      placeholder="00.000.000/0001-00"
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Inscrição Estadual (IE) *</span>
                    <input
                      value={form.ie}
                      onChange={(e) => setForm({ ...form, ie: e.target.value })}
                      placeholder="Somente números"
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Razão Social *</span>
                    <input
                      value={form.razaoSocial}
                      onChange={(e) => setForm({ ...form, razaoSocial: e.target.value })}
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Nome Fantasia</span>
                    <input
                      value={form.nomeFantasia}
                      onChange={(e) => setForm({ ...form, nomeFantasia: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Telefone</span>
                    <input
                      value={form.fone}
                      onChange={(e) => setForm({ ...form, fone: e.target.value })}
                      placeholder="DDD + número"
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                </div>
              </fieldset>

              <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
                <legend style={{ fontWeight: 700, fontSize: 13, padding: "0 6px" }}>
                  2. Endereço do Emitente
                </legend>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>CEP *</span>
                    <input
                      value={form.cep}
                      onChange={(e) => setForm({ ...form, cep: e.target.value })}
                      placeholder="00000-000"
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Logradouro *</span>
                    <input
                      value={form.xLgr}
                      onChange={(e) => setForm({ ...form, xLgr: e.target.value })}
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Número *</span>
                    <input
                      value={form.nro}
                      onChange={(e) => setForm({ ...form, nro: e.target.value })}
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Complemento</span>
                    <input
                      value={form.xCpl}
                      onChange={(e) => setForm({ ...form, xCpl: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Bairro *</span>
                    <input
                      value={form.xBairro}
                      onChange={(e) => setForm({ ...form, xBairro: e.target.value })}
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Cidade (Município) *</span>
                    <input
                      value={form.xMun}
                      onChange={(e) => setForm({ ...form, xMun: e.target.value })}
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Código IBGE do Município (7 dígitos) *</span>
                    <input
                      value={form.cMun}
                      onChange={(e) => setForm({ ...form, cMun: e.target.value })}
                      placeholder="Ex.: 3550308 (São Paulo)"
                      required
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                </div>
              </fieldset>

              <fieldset style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
                <legend style={{ fontWeight: 700, fontSize: 13, padding: "0 6px" }}>
                  3. Séries, Numeração, CSC (NFC-e) e Tributação Padrão
                </legend>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Série NF-e (55)</span>
                    <input
                      type="number"
                      min={1}
                      value={form.serieNfe}
                      onChange={(e) => setForm({ ...form, serieNfe: Number(e.target.value) })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Próximo nº NF-e</span>
                    <input
                      type="number"
                      min={1}
                      value={form.proximoNumeroNfe}
                      onChange={(e) => setForm({ ...form, proximoNumeroNfe: Number(e.target.value) })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Série NFC-e (65)</span>
                    <input
                      type="number"
                      min={1}
                      value={form.serieNfce}
                      onChange={(e) => setForm({ ...form, serieNfce: Number(e.target.value) })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Próximo nº NFC-e</span>
                    <input
                      type="number"
                      min={1}
                      value={form.proximoNumeroNfce}
                      onChange={(e) => setForm({ ...form, proximoNumeroNfce: Number(e.target.value) })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>ID do CSC (NFC-e)</span>
                    <input
                      value={form.cscId}
                      onChange={(e) => setForm({ ...form, cscId: e.target.value })}
                      placeholder="Ex.: 000001"
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>
                      Código CSC (SEFAZ){" "}
                      {config?.hasCscToken ? (
                        <span style={{ color: "#059669" }}>(já cadastrado)</span>
                      ) : null}
                    </span>
                    <div style={{ position: "relative" }}>
                      <input
                        type={showCsc ? "text" : "password"}
                        value={form.cscToken}
                        onChange={(e) => setForm({ ...form, cscToken: e.target.value })}
                        placeholder={config?.hasCscToken ? "Deixe vazio para manter o atual" : "Token CSC da SEFAZ"}
                        autoComplete="off"
                        style={{ width: "100%", padding: "8px 34px 8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowCsc((v) => !v)}
                        aria-label="Mostrar ou ocultar CSC"
                        style={{
                          position: "absolute",
                          right: 6,
                          top: "50%",
                          transform: "translateY(-50%)",
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "#475569",
                        }}
                      >
                        {showCsc ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>NCM Padrão (8 dígitos)</span>
                    <input
                      value={form.ncmPadrao}
                      onChange={(e) => setForm({ ...form, ncmPadrao: e.target.value })}
                      placeholder="85171300"
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>CFOP Padrão</span>
                    <input
                      value={form.cfopPadrao}
                      onChange={(e) => setForm({ ...form, cfopPadrao: e.target.value })}
                      placeholder="5102"
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>CSOSN Padrão (Simples)</span>
                    <input
                      value={form.csosnPadrao}
                      onChange={(e) => setForm({ ...form, csosnPadrao: e.target.value })}
                      placeholder="102"
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                    <span>Natureza da Operação</span>
                    <input
                      value={form.natOpPadrao}
                      onChange={(e) => setForm({ ...form, natOpPadrao: e.target.value })}
                      style={{ padding: "8px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                    />
                  </label>
                </div>
              </fieldset>

              {typeof error === "string" && error ? (
                <div style={{ padding: "10px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 13 }}>
                  {error}
                </div>
              ) : null}
              {success ? (
                <div style={{ padding: "10px 12px", borderRadius: 8, background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", fontSize: 13 }}>
                  {success}
                </div>
              ) : null}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={saving}>
                  {saving ? "Salvando..." : "Salvar Parâmetros Fiscais"}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </CadastroShell>
  )
}

export function CertificadoDigital() {
  const navigate = useNavigate()
  const [config, setConfig] = useState<FiscalConfig | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [password, setPassword] = useState("")
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState<"55" | "65" | null>(null)
  const [sefazStatus, setSefazStatus] = useState<SefazStatusResult | null>(null)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  async function refresh() {
    setLoading(true)
    try {
      setConfig(await getFiscalConfig())
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  async function handleUpload(event: FormEvent) {
    event.preventDefault()
    if (!file) {
      setError("Selecione o arquivo .pfx ou .p12 do certificado A1.")
      return
    }
    if (!password) {
      setError("Informe a senha do certificado A1.")
      return
    }
    setError("")
    setSuccess("")
    setBusy(true)
    try {
      const updated = await uploadFiscalCertificate(file, password)
      setConfig(updated)
      setFile(null)
      setPassword("")
      setSuccess("Certificado digital A1 validado, criptografado (AES-256-GCM) e salvo com sucesso!")
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove() {
    if (!window.confirm("Remover o certificado digital A1 desta loja?")) return
    setError("")
    setSuccess("")
    setBusy(true)
    try {
      const updated = await removeFiscalCertificate()
      setConfig(updated)
      setSefazStatus(null)
      setSuccess("Certificado digital removido.")
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleTestar(modelo: "55" | "65") {
    setError("")
    setSefazStatus(null)
    setTesting(modelo)
    try {
      const res = await testarSefaz(modelo)
      setSefazStatus(res)
    } catch (err) {
      setError(formatFiscalError(err))
    } finally {
      setTesting(null)
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page" aria-labelledby="pdv-cert-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-cert-title">CERTIFICADO DIGITAL A1 (ICP-BRASIL / SEFAZ)</h1>
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-blue"
              type="button"
              onClick={() => navigate("/client/documentos-fiscais/parametros")}
            >
              Parâmetros Fiscais (UF / CSC / CNPJ)
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-green"
              type="button"
              onClick={() => navigate("/client/movimentacoes/documentos-fiscais/nfe")}
            >
              Notas Emitidas
            </button>
          </div>
          <p className="pdv-cad-kicker">
            Comunicação direta via SOAP 1.2 + mTLS com a SEFAZ dos 27 estados do Brasil. O arquivo .pfx/.p12 e a senha são armazenados criptografados com AES-256-GCM.
          </p>

          {loading ? (
            <p style={{ padding: 12 }}>Carregando status do certificado...</p>
          ) : (
            <div style={{ display: "grid", gap: 16 }}>
              {config?.certificado.installed ? (
                <div
                  style={{
                    borderRadius: 10,
                    padding: 14,
                    border: `1px solid ${config.certificado.expired ? "#ef4444" : "#10b981"}`,
                    background: config.certificado.expired ? "#fef2f2" : "#ecfdf5",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 }}>
                      {config.certificado.expired ? (
                        <AlertTriangle size={18} color="#dc2626" />
                      ) : (
                        <ShieldCheck size={18} color="#059669" />
                      )}
                      <span>
                        {config.certificado.expired ? "Certificado A1 Vencido" : "Certificado A1 Instalado e Válido"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="pdv-cad-btn"
                      onClick={() => void handleRemove()}
                      disabled={busy}
                      style={{ color: "#b91c1c" }}
                    >
                      <Trash2 size={14} style={{ marginRight: 4 }} />
                      Remover
                    </button>
                  </div>
                  <div style={{ fontSize: 12, display: "grid", gap: 3 }}>
                    <div><strong>Titular:</strong> {config.certificado.subject || "—"}</div>
                    <div><strong>Autoridade Emissora:</strong> {config.certificado.issuer || "—"}</div>
                    <div><strong>CNPJ no Certificado:</strong> {config.certificado.cnpj || "—"}</div>
                    <div>
                      <strong>Validade:</strong>{" "}
                      {config.certificado.validFrom ? new Date(config.certificado.validFrom).toLocaleDateString("pt-BR") : "—"}{" "}
                      até{" "}
                      {config.certificado.validTo ? new Date(config.certificado.validTo).toLocaleDateString("pt-BR") : "—"}
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    <button
                      type="button"
                      className="pdv-cad-btn pdv-cad-btn-blue"
                      disabled={testing !== null}
                      onClick={() => void handleTestar("65")}
                    >
                      <RefreshCw size={14} style={{ marginRight: 6 }} />
                      {testing === "65" ? "Consultando SEFAZ..." : `Testar SEFAZ NFC-e (65) — ${config.uf}`}
                    </button>
                    <button
                      type="button"
                      className="pdv-cad-btn pdv-cad-btn-blue"
                      disabled={testing !== null}
                      onClick={() => void handleTestar("55")}
                    >
                      <RefreshCw size={14} style={{ marginRight: 6 }} />
                      {testing === "55" ? "Consultando SEFAZ..." : `Testar SEFAZ NF-e (55) — ${config.uf}`}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    borderRadius: 10,
                    padding: 14,
                    border: "1px dashed #94a3b8",
                    background: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    fontSize: 13,
                  }}
                >
                  <FileKey2 size={20} color="#475569" />
                  <span>Nenhum certificado A1 (.pfx / .p12) cadastrado ainda para esta loja.</span>
                </div>
              )}

              {sefazStatus ? (
                <div
                  style={{
                    borderRadius: 10,
                    padding: 12,
                    border: `1px solid ${sefazStatus.ok ? "#10b981" : "#f59e0b"}`,
                    background: sefazStatus.ok ? "#ecfdf5" : "#fffbeb",
                    fontSize: 12,
                    display: "grid",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={16} color={sefazStatus.ok ? "#059669" : "#d97706"} />
                    <span>
                      SEFAZ {sefazStatus.authorizerName} ({sefazStatus.uf} •{" "}
                      {sefazStatus.ambiente === "1" ? "Produção" : "Homologação"} • Mod {sefazStatus.modelo}):{" "}
                      cStat {sefazStatus.cStat} — {sefazStatus.xMotivo}
                    </span>
                  </div>
                  <div style={{ color: "#475569", fontFamily: "monospace", fontSize: 11, wordBreak: "break-all" }}>
                    WebService SOAP: {sefazStatus.endpointUrl}
                  </div>
                </div>
              ) : null}

              <form onSubmit={handleUpload} className="pdv-cad-form" style={{ display: "grid", gap: 12 }}>
                <div className="pdv-cad-form-row">
                  <span className="pdv-cad-form-label">Arquivo (.pfx / .p12)</span>
                  <input
                    type="file"
                    accept=".pfx,.p12,application/x-pkcs12"
                    aria-label="Arquivo do certificado"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div className="pdv-cad-form-row">
                  <span className="pdv-cad-form-label">Senha do Certificado</span>
                  <div style={{ position: "relative", maxWidth: 320, width: "100%" }}>
                    <input
                      type={showPass ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="off"
                      placeholder="Digite a senha do .pfx"
                      style={{ width: "100%", paddingRight: 34 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label="Mostrar ou ocultar senha"
                      style={{
                        position: "absolute",
                        right: 6,
                        top: "50%",
                        transform: "translateY(-50%)",
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "#475569",
                      }}
                    >
                      {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {typeof error === "string" && error ? (
                  <div style={{ padding: "10px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 13 }}>
                    {error}
                  </div>
                ) : null}
                {success ? (
                  <div style={{ padding: "10px 12px", borderRadius: 8, background: "#ecfdf5", border: "1px solid #a7f3d0", color: "#065f46", fontSize: 13 }}>
                    {success}
                  </div>
                ) : null}

                <div>
                  <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={busy}>
                    <Upload size={14} style={{ marginRight: 6 }} />
                    {busy ? "Validando certificado..." : "Enviar e Validar Certificado A1"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </section>
    </CadastroShell>
  )
}
