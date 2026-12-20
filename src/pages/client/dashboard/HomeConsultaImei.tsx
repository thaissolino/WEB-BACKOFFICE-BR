import { FormEvent, useState } from "react"
import { Smartphone } from "lucide-react"
import { consultarImeiCompleto, type SickwConsulta } from "../../../services/sickwApi"
import { linhaImpedeSeguir, linhasDoTexto, motivosDeBloqueio } from "../../../services/sickwTexto"

function destaqueDaLinha(line: string, linhas: string[]) {
  if (linhaImpedeSeguir(line, linhas)) return "ruim"
  const u = line.toUpperCase()
  if (/ICLOUD|BUSCAR IPHONE/.test(u) && /DESLIGADO/.test(u)) return "ok"
  if (/^BLACKLIST\s*:/.test(u) && /LIMPO/.test(u)) return "ok"
  if (/BLOQUEIO DE CHIP/.test(u) && /DESBLOQUEADO/.test(u)) return "ok"
  if (/APARELHO DE DEMONSTRAÇÃO/.test(u)) return "demo"
  return ""
}

function LinhaResultado({ line, linhas }: { line: string; linhas: string[] }) {
  const tipo = destaqueDaLinha(line, linhas)
  const corte = line.indexOf(":")
  const rotulo = corte > 0 ? line.slice(0, corte).trim() : ""
  const modelo = rotulo === "Descrição do modelo" || rotulo === "Modelo"
  return (
    <p className={`pdv-imei-line${tipo ? ` pdv-imei-line--${tipo}` : ""}`}>
      {modelo ? (
        <>
          {rotulo}: <strong>{line.slice(corte + 1).trim()}</strong>
        </>
      ) : (
        line
      )}
    </p>
  )
}

export default function HomeConsultaImei({ compacto = false }: { compacto?: boolean }) {
  const [imei, setImei] = useState("")
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState("")
  const [resultado, setResultado] = useState<SickwConsulta | null>(null)

  async function consultar(event: FormEvent) {
    event.preventDefault()
    setErro("")
    setResultado(null)
    const serial = imei.replace(/\s+/g, "").trim()
    if (serial.length < 8) {
      setErro("Informe um IMEI ou número de série válido.")
      return
    }
    setBusy(true)
    try {
      const res = await consultarImeiCompleto(serial)
      setResultado(res)
    } catch (msg) {
      setErro(typeof msg === "string" ? msg : "Não foi possível consultar.")
    } finally {
      setBusy(false)
    }
  }

  const linhas = resultado ? linhasDoTexto(resultado.texto) : []
  const motivos = motivosDeBloqueio(linhas, resultado?.imei)

  return (
    <section className="pdv-imei-check" aria-labelledby="pdv-imei-check-title">
      <span className="pdv-imei-check-ico" aria-hidden="true">
        <Smartphone size={20} strokeWidth={1.75} />
      </span>
      <div className="pdv-imei-check-body">
        {compacto ? null : (
          <>
            <h2 id="pdv-imei-check-title" className="pdv-imei-check-title">
              Consulta de IMEI
            </h2>
            <p className="pdv-imei-check-sub">iCloud, blacklist e operadora.</p>
          </>
        )}
        <form className="pdv-imei-form" onSubmit={consultar}>
          <label className="pdv-imei-field">
            <span>IMEI ou serial</span>
            <div className="pdv-imei-form-row">
              <input
                value={imei}
                onChange={(e) => setImei(e.target.value)}
                placeholder="Ex.: 353232105884557"
                autoComplete="off"
                inputMode="numeric"
                maxLength={40}
              />
              <button className="pdv-cad-btn pdv-cad-btn-blue pdv-imei-btn" type="submit" disabled={busy}>
                {busy ? "Consultando…" : "Consultar"}
              </button>
            </div>
          </label>
        </form>
        {erro ? (
          <p className="pdv-imei-erro" role="alert">
            {erro}
          </p>
        ) : null}
        {resultado && linhas.length ? (
          <div className={`pdv-imei-result${motivos.length ? " pdv-imei-result--bloqueio" : ""}`} role="status">
            <p className="pdv-imei-result-meta">IMEI {resultado.imei}</p>
            {motivos.length ? (
              <p className="pdv-imei-alerta">Não dá para seguir. {motivos.join(" · ")}</p>
            ) : null}
            <div className="pdv-imei-result-body">
              {linhas.map((line, i) => (
                <LinhaResultado key={`${i}-${line.slice(0, 24)}`} line={line} linhas={linhas} />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}