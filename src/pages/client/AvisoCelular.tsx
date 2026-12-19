import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { clienteSoCompras, useClientAuth } from "../../hooks/clientAuth"
import { api } from "../../services/api"
import "../backoffice/Avisos/avisos.css"

const GRAVADO = "gv-notificacao"
const SILENCIO = "gv-notificacao-silencio"
const SILENCIO_MS = 7 * 24 * 60 * 60 * 1000

function emSilencio() {
  try {
    const ate = Number(localStorage.getItem(SILENCIO) || 0)
    return Number.isFinite(ate) && ate > Date.now()
  } catch {
    return false
  }
}

function jaGravado() {
  try {
    return localStorage.getItem(GRAVADO) === "ok"
  } catch {
    return false
  }
}

function noIphone() {
  if (typeof navigator === "undefined") return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
}

function noComputador() {
  if (typeof window === "undefined") return true
  const largo = window.matchMedia("(min-width: 800px)").matches
  const mouse = window.matchMedia("(pointer: fine)").matches
  return largo || mouse || !noIphone()
}

function naTelaDeInicio() {
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true
}

function bytesDaChave(chave: string) {
  const padding = "=".repeat((4 - (chave.length % 4)) % 4)
  const base64 = (chave + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = window.atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}

function textoDaChave(buffer: ArrayBuffer | null) {
  if (!buffer) return ""
  const bytes = new Uint8Array(buffer)
  let raw = ""
  for (let i = 0; i < bytes.length; i += 1) raw += String.fromCharCode(bytes[i])
  return window.btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

type Pronto = { registro: ServiceWorkerRegistration; chave: Uint8Array }

async function preparar(): Promise<Pronto | null> {
  const registro = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
  await navigator.serviceWorker.ready
  const { data } = await api.get("/clients/avisos/aparelho/chave")
  const chave = String(data?.chave || "")
  if (!chave) return null
  return { registro, chave: bytesDaChave(chave) }
}

async function guardar(aparelho: PushSubscription) {
  const json = aparelho.toJSON()
  const endpoint = json.endpoint || aparelho.endpoint
  const p256dh = json.keys?.p256dh || textoDaChave(aparelho.getKey("p256dh"))
  const auth = json.keys?.auth || textoDaChave(aparelho.getKey("auth"))
  if (!endpoint || !p256dh || !auth) return false
  await api.post("/clients/avisos/aparelho", { endpoint, keys: { p256dh, auth } })
  return true
}

export default function AvisoCelular() {
  const { client } = useClientAuth()
  const pronto = useRef<Pronto | null>(null)
  const [modo, setModo] = useState<"oculto" | "pedir" | "receber" | "instalar" | "falhou">("oculto")
  const aguardandoLiberacao = clienteSoCompras(client)
  const iphone = noIphone()
  const computador = noComputador()

  useEffect(() => {
    if (computador) {
      setModo("oculto")
      try {
        localStorage.setItem(GRAVADO, "ok")
      } catch {
        /* computador: aviso não bloqueia a tela */
      }
      return
    }
    if (aguardandoLiberacao) {
      setModo("oculto")
      return
    }
    if (window.self !== window.top) return
    if (emSilencio()) {
      setModo("oculto")
      return
    }
    if (!naTelaDeInicio()) {
      setModo("instalar")
      return
    }
    const pode = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window
    if (!pode) {
      if (iphone) setModo("instalar")
      return
    }
    if (Notification.permission !== "granted") {
      localStorage.removeItem(GRAVADO)
      setModo("pedir")
    } else if (iphone && !jaGravado()) {
      // Só pede "Receber na central" se este aparelho ainda não concluiu a
      // inscrição; quem já aceitou não vê o aviso de novo a cada abertura.
      setModo("receber")
    }
    let vivo = true
    void preparar()
      .then(async (base) => {
        if (!vivo || !base) return
        pronto.current = base
        const atual = await base.registro.pushManager.getSubscription()
        if (atual && (await guardar(atual).catch(() => false))) {
          localStorage.setItem(GRAVADO, "ok")
          setModo("oculto")
        } else if (iphone && Notification.permission === "granted" && !emSilencio()) {
          localStorage.removeItem(GRAVADO)
          setModo("receber")
        }
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [aguardandoLiberacao, computador])

  async function concluir(aparelho: PushSubscription) {
    const ok = await guardar(aparelho).catch(() => false)
    if (!ok) {
      setModo("falhou")
      return
    }
    localStorage.setItem(GRAVADO, "ok")
    try {
      localStorage.removeItem(SILENCIO)
    } catch {
      /* ok */
    }
    setModo("oculto")
  }

  async function permitir() {
    if (noComputador()) {
      setModo("oculto")
      return
    }
    const perm = await Notification.requestPermission()
    if (perm !== "granted") {
      setModo("pedir")
      return
    }
    setModo("receber")
  }

  async function inscrever() {
    const base = pronto.current ?? (await preparar().catch(() => null))
    if (!base) {
      setModo("falhou")
      return
    }
    pronto.current = base
    void base.registro.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: base.chave })
      .then((aparelho) => concluir(aparelho))
      .catch(async () => {
        const atual = await base.registro.pushManager.getSubscription().catch(() => null)
        if (atual) {
          await concluir(atual)
          return
        }
        setModo("falhou")
      })
  }

  if (computador || aguardandoLiberacao || modo === "oculto") return null

  const titulo =
    modo === "instalar"
      ? "No iPhone, abre o GestorVix pelo ícone da Tela de Início. Só assim o aviso entra na central."
      : modo === "falhou"
        ? "Ainda não entrou neste iPhone. Toca em Receber na central outra vez."
        : modo === "receber"
          ? "Autorizado. Toca em Receber na central para este iPhone passar a receber os avisos."
          : "Permite as notificações para o GestorVix voltar para a central do iPhone."

  const rotulo = modo === "instalar" ? "Entendi" : modo === "pedir" ? "Permitir" : "Receber na central"

  return createPortal(
    <div className="aviso-celular" role="dialog" aria-labelledby="aviso-celular-titulo">
      <p id="aviso-celular-titulo">{titulo}</p>
      <div className="aviso-celular-acoes">
        <button
          type="button"
          onClick={() => {
            if (modo === "instalar") setModo("oculto")
            else if (modo === "pedir") void permitir()
            else void inscrever()
          }}
        >
          {rotulo}
        </button>
        {modo === "instalar" ? null : (
          <button
            type="button"
            className="aviso-celular-depois"
            onClick={() => {
              try {
                localStorage.setItem(SILENCIO, String(Date.now() + SILENCIO_MS))
              } catch {
                /* sem armazenamento: esconde só nesta sessão */
              }
              setModo("oculto")
            }}
          >
            Agora não
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
