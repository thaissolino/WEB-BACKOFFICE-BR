import { useEffect, useRef, useState } from "react"
import { parseError } from "../../../services/api"
import type { StoreFiscal } from "./types"
import {
  getFiscalConfig,
  saveFiscalConfig,
  testarSefaz,
  uploadFiscalCertificate,
  type FiscalConfig,
  type FiscalModelo,
  type SaveFiscalConfigPayload,
} from "../../../services/fiscalApi"

function textoErro(err: unknown) {
  const parsed = parseError(err)
  return parsed.friend || parsed.message || "Não foi possível concluir."
}

function dataBr(iso: string | null) {
  if (!iso) return "—"
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return "—"
  return data.toLocaleDateString("pt-BR")
}

function payloadProducao(cfg: FiscalConfig): SaveFiscalConfigPayload {
  return {
    ambiente: "1",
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
    ncmPadrao: cfg.ncmPadrao,
    cfopPadrao: cfg.cfopPadrao,
    csosnPadrao: cfg.csosnPadrao,
    natOpPadrao: cfg.natOpPadrao,
  }
}

export default function CertificadoA1({
  value,
  onChange,
  storeId,
}: {
  value: StoreFiscal
  onChange: (next: StoreFiscal) => void
  storeId?: string
}) {
  const arquivoRef = useRef<HTMLInputElement>(null)
  const logoRef = useRef<HTMLInputElement>(null)
  const c = value.certificado
  const [config, setConfig] = useState<FiscalConfig | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [senha, setSenha] = useState("")
  const [busy, setBusy] = useState(false)
  const [teste, setTeste] = useState<FiscalModelo | null>(null)
  const [aviso, setAviso] = useState("")
  const [erro, setErro] = useState("")

  useEffect(() => {
    let ativo = true
    getFiscalConfig(storeId)
      .then((cfg) => {
        if (ativo) setConfig(cfg)
      })
      .catch((err) => {
        if (ativo) setErro(textoErro(err))
      })
    return () => {
      ativo = false
    }
  }, [storeId])

  function escolherArquivo(file: File | null) {
    setAviso("")
    setErro("")
    if (!file) return
    if (!/\.(pfx|p12)$/i.test(file.name)) {
      setArquivo(null)
      setErro("O certificado precisa ser um arquivo .pfx ou .p12.")
      return
    }
    setArquivo(file)
    setAviso(`${file.name} selecionado. Digite a senha e clique em Enviar certificado.`)
  }

  function carregarLogo(file: File | null) {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result || "")
      onChange({ ...value, certificado: { ...c, logoNfe: url, logoNfce: url } })
      setAviso("Logo carregada. Salve os dados fiscais para guardar.")
      setErro("")
    }
    reader.onerror = () => setErro("Não foi possível ler a logo.")
    reader.readAsDataURL(file)
  }

  async function enviar() {
    if (!arquivo) {
      arquivoRef.current?.click()
      return
    }
    if (!senha) {
      setErro("Informe a senha do certificado.")
      return
    }
    setBusy(true)
    setErro("")
    setAviso("")
    try {
      let cfg = await uploadFiscalCertificate(arquivo, senha, storeId)
      setSenha("")
      setArquivo(null)
      if (arquivoRef.current) arquivoRef.current.value = ""
      if (cfg.ambiente !== "1") {
        try {
          cfg = await saveFiscalConfig(payloadProducao(cfg), storeId)
          setAviso("Certificado enviado. A emissão ficou em produção.")
        } catch (err) {
          setAviso("Certificado enviado.")
          setErro(`A produção não ligou. ${textoErro(err)}`)
        }
      } else {
        setAviso("Certificado enviado. A emissão já está em produção.")
      }
      setConfig(cfg)
    } catch (err) {
      setErro(textoErro(err))
    } finally {
      setBusy(false)
    }
  }

  async function testar(modelo: FiscalModelo) {
    setTeste(modelo)
    setErro("")
    setAviso("")
    try {
      const res = await testarSefaz(modelo, storeId)
      const ambiente = res.ambiente === "1" ? "produção" : "homologação"
      setAviso(
        `SEFAZ ${res.authorizerName} (${res.uf}, ${ambiente}, ${modelo === "55" ? "NF-e" : "NFC-e"}): ${res.cStat} — ${res.xMotivo}`,
      )
    } catch (err) {
      setErro(textoErro(err))
    } finally {
      setTeste(null)
    }
  }

  const cert = config?.certificado
  const instalado = Boolean(cert?.installed)
  const producao = config?.ambiente === "1"

  const linhas = instalado && cert
    ? [{ cod: cert.cnpj || cert.serial || "—", modelo: cert.expired ? "A1 vencido" : "A1", cadastro: dataBr(cert.validFrom), vencimento: dataBr(cert.validTo) }]
    : c.certificados

  return (
    <>
      <div className="pdv-cad-actions">
        <input
          ref={arquivoRef}
          className="loja-file"
          type="file"
          accept=".pfx,.p12,application/x-pkcs12"
          aria-label="Arquivo do certificado A1"
          onChange={(event) => {
            escolherArquivo(event.target.files?.[0] || null)
            event.target.value = ""
          }}
        />
        <input
          ref={logoRef}
          className="loja-file"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Logo da nota"
          onChange={(event) => {
            carregarLogo(event.target.files?.[0] || null)
            event.target.value = ""
          }}
        />
        <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={busy} onClick={() => void enviar()}>
          {busy ? "Enviando..." : arquivo ? "Enviar certificado" : "+ Novo Certificado"}
        </button>
        <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" onClick={() => logoRef.current?.click()}>
          Carregar Logo
        </button>
        <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={teste !== null} onClick={() => void testar("55")}>
          {teste === "55" ? "Testando..." : "Testar NF-e"}
        </button>
        <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={teste !== null} onClick={() => void testar("65")}>
          {teste === "65" ? "Testando..." : "Testar NFC-e"}
        </button>
      </div>
      {aviso ? (
        <p className="loja-status" data-tone="ok" role="status">
          {aviso}
        </p>
      ) : null}
      {erro ? (
        <p className="loja-status" data-tone="err" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="loja-grid">
        <label className="loja-field" htmlFor="cod-interno">
          <span>Código Interno</span>
          <input id="cod-interno" value={c.codigoInterno} onChange={(event) => onChange({ ...value, certificado: { ...c, codigoInterno: event.target.value } })} />
        </label>
        <label className="loja-field" htmlFor="cert-nome">
          <span>Nome</span>
          <input id="cert-nome" value={c.nome || cert?.subject || ""} onChange={(event) => onChange({ ...value, certificado: { ...c, nome: event.target.value } })} />
        </label>
        <label className="loja-field" htmlFor="cert-email">
          <span>E-mail</span>
          <input id="cert-email" value={c.email} onChange={(event) => onChange({ ...value, certificado: { ...c, email: event.target.value } })} />
        </label>
        <label className="loja-field" htmlFor="token-prod">
          <span>ID/Token Produção</span>
          <input id="token-prod" value={c.tokenProducao} onChange={(event) => onChange({ ...value, certificado: { ...c, tokenProducao: event.target.value } })} />
        </label>
        <label className="loja-field" htmlFor="cert-senha">
          <span>Senha do certificado</span>
          <input id="cert-senha" type="password" autoComplete="off" value={senha} onChange={(event) => setSenha(event.target.value)} />
        </label>
        <label className="loja-field" htmlFor="token-hom">
          <span>ID/Token Homologação</span>
          <input id="token-hom" value={c.tokenHomologacao} onChange={(event) => onChange({ ...value, certificado: { ...c, tokenHomologacao: event.target.value } })} />
        </label>
        <label className="loja-field" htmlFor="cert-ambiente">
          <span>Ambiente</span>
          <input id="cert-ambiente" readOnly value={config ? (producao ? "Produção" : "Homologação") : ""} />
        </label>
      </div>
      <div className="loja-logos">
        <div className="loja-logo-box">{c.logoNfe ? <img src={c.logoNfe} alt="Logo NF-e" /> : "Logo NF-e"}</div>
        <div className="loja-logo-box">{c.logoNfce ? <img src={c.logoNfce} alt="Logo NFC-e" /> : "Logo NFC-e"}</div>
      </div>
      <p className="loja-help">Ao subir um novo certificado, automaticamente o antigo será inativado. A senha não fica gravada nesta tela.</p>
      <div className="pdv-cad-table-wrap">
        <table className="pdv-cad-table">
          <thead>
            <tr>
              <th className="pdv-col-num">Cod</th>
              <th className="pdv-col-texto">Modelo</th>
              <th className="pdv-col-texto">Cadastro</th>
              <th className="pdv-col-texto">Vencimento</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 ? (
              <tr>
                <td className="pdv-cad-vazio" colSpan={4}>Nenhum certificado cadastrado.</td>
              </tr>
            ) : (
              linhas.map((row) => (
                <tr key={`${row.cod}-${row.vencimento}`}>
                  <td className="pdv-col-num">{row.cod}</td>
                  <td className="pdv-col-texto">{row.modelo}</td>
                  <td className="pdv-col-texto">{row.cadastro}</td>
                  <td className="pdv-col-texto">{row.vencimento}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
