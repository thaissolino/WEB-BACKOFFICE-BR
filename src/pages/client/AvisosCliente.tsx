import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useLocation } from "react-router-dom"
import { api } from "../../services/api"
import "../backoffice/Avisos/avisos.css"

const jaVistos = new Set<string>()

type Aviso = {
  id: string
  template: "informativo" | "sucesso" | "alerta" | "promocao"
  title: string
  body: string
  minSeconds: number
}

const ICONE = {
  informativo: "i",
  sucesso: "✓",
  alerta: "!",
  promocao: "★",
}

export default function AvisosCliente() {
  const location = useLocation()
  const [fila, setFila] = useState<Aviso[]>([])
  const [resta, setResta] = useState(0)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState("")
  const atual = fila[0]
  const aberto = useRef(false)
  aberto.current = fila.length > 0

  useEffect(() => {
    let vivo = true
    function carregar() {
      if (aberto.current) return
      api.get("/clients/avisos")
        .then(({ data }) => {
          if (!vivo || aberto.current) return
          const avisos = ((data?.avisos || []) as Aviso[]).filter((aviso) => !jaVistos.has(aviso.id))
          if (!avisos.length) return
          setFila(avisos)
          setResta(Math.max(0, Number(avisos[0]?.minSeconds) || 0))
        })
        .catch(() => undefined)
    }
    carregar()
    window.addEventListener("focus", carregar)
    return () => {
      vivo = false
      window.removeEventListener("focus", carregar)
    }
  }, [location.pathname])

  useEffect(() => {
    if (!atual || resta <= 0) return
    const timer = window.setTimeout(() => setResta((valor) => Math.max(0, valor - 1)), 1000)
    return () => window.clearTimeout(timer)
  }, [atual, resta])

  async function liberar() {
    if (!atual || resta > 0 || enviando) return
    setEnviando(true)
    setErro("")
    try {
      await api.post(`/clients/avisos/${atual.id}/visto`)
      jaVistos.add(atual.id)
      const proximos = fila.slice(1)
      setFila(proximos)
      setResta(Math.max(0, Number(proximos[0]?.minSeconds) || 0))
    } catch {
      setErro("Não foi possível liberar agora. Tenta de novo.")
    } finally {
      setEnviando(false)
    }
  }

  if (!atual) return null

  return createPortal(
    <div className="aviso-trava" role="dialog" aria-modal="true" aria-labelledby="aviso-trava-titulo">
      <div className="aviso-trava-card">
        <span className="aviso-icone" data-tipo={atual.template}>{ICONE[atual.template] || "i"}</span>
        <h2 id="aviso-trava-titulo">{atual.title}</h2>
        <p>{atual.body}</p>
        {erro ? <p className="aviso-erro">{erro}</p> : null}
        <button type="button" disabled={resta > 0 || enviando} onClick={() => void liberar()}>
          {resta > 0 ? `Liberar em ${resta}s` : enviando ? "Liberando..." : "Continuar"}
        </button>
      </div>
    </div>,
    document.body,
  )
}
