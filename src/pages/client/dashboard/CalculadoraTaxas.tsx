import { useEffect, useMemo, useRef, useState } from "react"
import { useClientAuth } from "../../../hooks/clientAuth"
import { api, parseError } from "../../../services/api"
import { avisarSalvo } from "../avisoSalvo"
import { carregarEventos, observarEventos, permissaoDaSessao } from "../cadastros/usuarios/acessoEvento"
import { EVENTO_CONFIGURAR_TAXAS, eventoPermitido } from "../cadastros/usuarios/groupEvents"
import { usePdvSession } from "./PdvShell"

type Taxa = { nome: string; taxa: number; tipo: "debito" | "pix" | "credito"; parcelas: number }

const PADRAO: Taxa[] = [
  { nome: "Débito", taxa: 1, tipo: "debito", parcelas: 1 },
  { nome: "Pix maquininha", taxa: 6, tipo: "pix", parcelas: 1 },
  { nome: "1x", taxa: 3, tipo: "credito", parcelas: 1 },
  { nome: "2x", taxa: 4.53, tipo: "credito", parcelas: 2 },
  { nome: "3x", taxa: 5.22, tipo: "credito", parcelas: 3 },
  { nome: "4x", taxa: 5.99, tipo: "credito", parcelas: 4 },
  { nome: "5x", taxa: 6.99, tipo: "credito", parcelas: 5 },
  { nome: "6x", taxa: 7.7, tipo: "credito", parcelas: 6 },
  { nome: "7x", taxa: 8.4, tipo: "credito", parcelas: 7 },
  { nome: "8x", taxa: 9.05, tipo: "credito", parcelas: 8 },
  { nome: "9x", taxa: 9.7, tipo: "credito", parcelas: 9 },
  { nome: "10x", taxa: 10.5, tipo: "credito", parcelas: 10 },
  { nome: "11x", taxa: 11, tipo: "credito", parcelas: 11 },
  { nome: "12x", taxa: 11.7, tipo: "credito", parcelas: 12 },
  { nome: "13x", taxa: 12.5, tipo: "credito", parcelas: 13 },
  { nome: "14x", taxa: 13, tipo: "credito", parcelas: 14 },
  { nome: "15x", taxa: 13.5, tipo: "credito", parcelas: 15 },
  { nome: "16x", taxa: 14.5, tipo: "credito", parcelas: 16 },
  { nome: "17x", taxa: 15, tipo: "credito", parcelas: 17 },
  { nome: "18x", taxa: 15.5, tipo: "credito", parcelas: 18 },
]

const ACRESCIMO_LINK = 5

type PagBankConfig = { configurado: boolean; ambiente: "producao" | "sandbox"; final: string | null }
type LinkGerado = { link: string; valor: number; parcelas: number; expiraEm?: string }

const PAGBANK_VAZIO: PagBankConfig = { configurado: false, ambiente: "producao", final: null }

function brl(valor: number) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function numero(valor: string) {
  const texto = valor.trim()
  if (!texto) return 0
  if (texto.includes(",")) return Number(texto.replace(/\./g, "").replace(",", ".")) || 0
  return Number(texto) || 0
}

function textoDaTaxa(taxa: number) {
  return String(taxa).replace(".", ",")
}

function taxaDoTexto(texto: string, aceitarVirgula = false) {
  const cru = texto.trim()
  const limpo = aceitarVirgula ? cru.replace(/,$/, "") : cru
  if (!limpo || limpo.endsWith(",")) return null
  const taxa = numero(limpo)
  if (!Number.isFinite(taxa) || taxa < 0 || taxa >= 100) return null
  return Math.round(taxa * 100) / 100
}

function taxasDaLoja(valor: unknown) {
  if (!Array.isArray(valor) || valor.length !== PADRAO.length) return null
  const taxas = PADRAO.map((base, indice) => {
    const taxa = Math.round(Number(valor[indice]) * 100) / 100
    return Number.isFinite(taxa) && taxa >= 0 && taxa < 100 ? { ...base, taxa } : null
  })
  return taxas.every((item) => item) ? (taxas as Taxa[]) : null
}

function cobrar(valor: number, taxa: number, parcelas: number) {
  if (!(valor > 0) || taxa >= 100) return null
  const total = valor / (1 - taxa / 100)
  return { total, parcela: total / Math.max(1, parcelas) }
}

function realDeCima(valor: number) {
  const cents = Math.round((Number(valor) || 0) * 100)
  if (!(cents > 0)) return 0
  const resto = cents % 100
  return resto === 0 ? cents / 100 : (cents - resto + 100) / 100
}

function cobrarArredondado(linha: { total: number; parcela: number } | null, parcelas: number, arredondar: boolean) {
  if (!linha || !arredondar) return linha
  if (parcelas > 1) {
    const parcela = realDeCima(linha.parcela)
    return { parcela, total: Math.round(parcela * parcelas * 100) / 100 }
  }
  const total = realDeCima(linha.total)
  return { total, parcela: total }
}

function arredondarGuardado() {
  try {
    return localStorage.getItem("gv-taxa-arredondar") !== "0"
  } catch {
    return true
  }
}

function textoDaVez(linha: { total: number; parcela: number } | null) {
  if (!linha) return "—"
  return brl(linha.total)
}

export default function CalculadoraTaxas({
  valorInicial = "",
  onEscolher,
}: {
  valorInicial?: string
  onEscolher?: (escolha: { tipo: "debito" | "pix" | "credito"; parcelas: number; total: number; acrescimo: number }) => void
}) {
  const { storeId } = usePdvSession()
  const { client } = useClientAuth()
  const [podeConfigurar, setPodeConfigurar] = useState(() =>
    client ? permissaoDaSessao(client.email, client.username, EVENTO_CONFIGURAR_TAXAS) === true : false,
  )
  const [valorTexto, setValorTexto] = useState(valorInicial)
  const [arredondar, setArredondar] = useState(arredondarGuardado)
  const [canal, setCanal] = useState<"maquina" | "link">("maquina")
  const [taxas, setTaxas] = useState<Taxa[]>(PADRAO)
  const [editando, setEditando] = useState(false)
  const [editandoLink, setEditandoLink] = useState(false)
  const [rascunho, setRascunho] = useState<Record<number, string>>({})
  const [aviso, setAviso] = useState("")
  const [link, setLink] = useState("")
  const [linkTexto, setLinkTexto] = useState("")
  const [avisoLink, setAvisoLink] = useState("")
  const [pagbank, setPagbank] = useState<PagBankConfig>(PAGBANK_VAZIO)
  const [tokenTexto, setTokenTexto] = useState("")
  const [ambienteTexto, setAmbienteTexto] = useState<"producao" | "sandbox">("producao")
  const [gravandoPagbank, setGravandoPagbank] = useState(false)
  const [gerando, setGerando] = useState<string | null>(null)
  const [gerado, setGerado] = useState<LinkGerado | null>(null)
  const [avisoGerar, setAvisoGerar] = useState("")
  const [parcelaNome, setParcelaNome] = useState("")
  const [clienteBusca, setClienteBusca] = useState("")
  const [clienteNome, setClienteNome] = useState("")
  const [clienteFone, setClienteFone] = useState("")
  const [clientes, setClientes] = useState<Array<{ code: string; name: string; phone: string }>>([])
  const antes = useRef<Record<number, number>>({})
  const linkAntes = useRef("")
  const valor = numero(valorTexto)

  const formas = useMemo(() => {
    if (canal === "maquina") return taxas
    return taxas
      .filter((item) => item.tipo === "credito" && item.parcelas <= 12)
      .map((item) => ({
        ...item,
        taxa: Math.round((item.taxa + ACRESCIMO_LINK) * 100) / 100,
      }))
  }, [canal, taxas])

  useEffect(() => {
    if (!client) {
      setPodeConfigurar(false)
      return
    }
    const aplicar = () => {
      const pronto = permissaoDaSessao(client.email, client.username, EVENTO_CONFIGURAR_TAXAS)
      if (pronto !== null) setPodeConfigurar(pronto)
    }
    aplicar()
    const parar = observarEventos(aplicar)
    let vivo = true
    carregarEventos(client.email, client.username)
      .then((sessao) => {
        if (!vivo) return
        setPodeConfigurar(!sessao.catalogo || eventoPermitido(sessao.eventos, EVENTO_CONFIGURAR_TAXAS))
      })
      .catch(() => {
        if (vivo && permissaoDaSessao(client.email, client.username, EVENTO_CONFIGURAR_TAXAS) !== true) {
          setPodeConfigurar(false)
        }
      })
    return () => {
      vivo = false
      parar()
    }
  }, [client])

  useEffect(() => {
    const popup = document.querySelector<HTMLElement>(".cx-taxa-popup")
    if (!popup) return
    let quadro = 0
    const encaixar = () => {
      cancelAnimationFrame(quadro)
      quadro = requestAnimationFrame(() => {
        const zoomAtual = Number(popup.style.zoom || "1") || 1
        const natural = popup.getBoundingClientRect().height / zoomAtual
        const folga = window.innerHeight - 16
        const proximo = natural > folga ? Math.max(0.72, folga / natural) : 1
        const texto = proximo === 1 ? "" : proximo.toFixed(3)
        if (popup.style.zoom !== texto) popup.style.zoom = texto
      })
    }
    encaixar()
    const obs = new ResizeObserver(encaixar)
    obs.observe(popup)
    window.addEventListener("resize", encaixar)
    return () => {
      cancelAnimationFrame(quadro)
      obs.disconnect()
      window.removeEventListener("resize", encaixar)
      popup.style.zoom = ""
    }
  }, [editando, editandoLink, canal])

  useEffect(() => {
    if (!storeId) {
      setTaxas(PADRAO)
      setLink("")
      setLinkTexto("")
      setPagbank(PAGBANK_VAZIO)
      return
    }
    let vivo = true
    api.get(`/clients/stores/${storeId}/taxas-cartao`)
      .then(({ data }) => {
        if (!vivo) return
        setTaxas(taxasDaLoja(data?.taxas) || PADRAO)
        setRascunho({})
      })
      .catch(() => {
        if (vivo) setTaxas(PADRAO)
      })
    api.get(`/clients/stores/${storeId}/link-pagamento`)
      .then(({ data }) => {
        if (!vivo) return
        const salvo = typeof data?.link === "string" ? data.link : ""
        setLink(salvo)
        setLinkTexto(salvo)
      })
      .catch(() => {
        if (!vivo) return
        setLink("")
        setLinkTexto("")
      })
    api.get(`/clients/stores/${storeId}/pagbank`)
      .then(({ data }) => {
        if (!vivo) return
        const config: PagBankConfig = {
          configurado: !!data?.configurado,
          ambiente: data?.ambiente === "sandbox" ? "sandbox" : "producao",
          final: typeof data?.final === "string" ? data.final : null,
        }
        setPagbank(config)
        setAmbienteTexto(config.ambiente)
      })
      .catch(() => {
        if (vivo) setPagbank(PAGBANK_VAZIO)
      })
    setGerado(null)
    setAvisoGerar("")
    return () => {
      vivo = false
    }
  }, [storeId])

  useEffect(() => {
    setGerado(null)
    setAvisoGerar("")
  }, [valorTexto, canal, arredondar])

  useEffect(() => {
    if (canal !== "link") return
    const termo = clienteBusca.trim()
    if (clienteNome || termo.length < 2) {
      setClientes([])
      return
    }
    let vivo = true
    const timer = window.setTimeout(() => {
      api
        .get("/clients/customers", { params: { ativo: "1", search: termo, storeId } })
        .then(({ data }) => {
          if (!vivo) return
          const lista = ((data?.customers || []) as Array<{ code?: string | number; name?: string; phone?: string }>)
            .map((item) => ({
              code: String(item.code ?? ""),
              name: String(item.name || "").trim(),
              phone: String(item.phone || "").trim(),
            }))
            .filter((item) => item.name)
            .slice(0, 6)
          setClientes(lista)
        })
        .catch(() => {
          if (vivo) setClientes([])
        })
    }, 250)
    return () => {
      vivo = false
      window.clearTimeout(timer)
    }
  }, [canal, clienteBusca, clienteNome, storeId])

  async function gravarLista(proxima: Taxa[], mensagem: string) {
    setTaxas(proxima)
    if (!storeId) {
      const falha = "Escolha a loja para gravar a taxa."
      setAviso(falha)
      avisarSalvo(falha)
      return
    }
    try {
      await api.put(`/clients/stores/${storeId}/taxas-cartao`, { taxas: proxima.map((item) => item.taxa) })
      setAviso(mensagem)
      avisarSalvo(mensagem)
    } catch (err) {
      const parsed = parseError(err)
      const falha = parsed.friend || "A taxa não gravou."
      setAviso(falha)
      avisarSalvo(falha)
    }
  }

  function aoDigitar(indice: number, texto: string) {
    const limpo = texto.replace(/[^\d,]/g, "").replace(/(,.*),/, "$1")
    setRascunho((atual) => ({ ...atual, [indice]: limpo }))
    const taxa = taxaDoTexto(limpo)
    if (taxa == null || taxa === taxas[indice].taxa) return
    setTaxas(taxas.map((item, i) => (i === indice ? { ...item, taxa } : item)))
  }

  function aoSair(indice: number) {
    const nome = taxas[indice].nome
    const texto = rascunho[indice]
    setRascunho((atual) => {
      const proximo = { ...atual }
      delete proximo[indice]
      return proximo
    })
    if (texto === undefined) return
    const taxa = taxaDoTexto(texto, true)
    const anterior = antes.current[indice]
    if (taxa == null) {
      const mensagem = texto.trim()
        ? `${nome}: a taxa precisa ser menor que 100. Não alterou.`
        : `${nome}: informe a taxa. Não alterou.`
      setAviso(mensagem)
      avisarSalvo(mensagem)
      return
    }
    if (taxa === anterior) return
    const mensagem = `Taxa de ${nome} alterada para ${textoDaTaxa(taxa)}%.`
    void gravarLista(taxas.map((item, i) => (i === indice ? { ...item, taxa } : item)), mensagem)
  }

  function restaurar() {
    setRascunho({})
    void gravarLista(PADRAO, "Taxas padrão desta loja restauradas.")
  }

  async function gravarLink(proximo: string, mensagem: string) {
    if (!storeId) {
      const falha = "Escolha a loja para gravar o link."
      setAvisoLink(falha)
      avisarSalvo(falha)
      return
    }
    try {
      const { data } = await api.put(`/clients/stores/${storeId}/link-pagamento`, { link: proximo })
      const salvo = typeof data?.link === "string" ? data.link : ""
      setLink(salvo)
      setLinkTexto(salvo)
      setAvisoLink(mensagem)
      avisarSalvo(mensagem)
    } catch (err) {
      const parsed = parseError(err)
      const falha = parsed.friend || parsed.message || "O link não gravou."
      setLinkTexto(link)
      setAvisoLink(falha)
      avisarSalvo(falha)
    }
  }

  function aoSairLink() {
    const texto = linkTexto.trim()
    if (texto === linkAntes.current.trim() || texto === link) return
    if (!texto) {
      void gravarLink("", "Link da empresa removido desta loja.")
      return
    }
    void gravarLink(texto, "Link da empresa gravado nesta loja.")
  }

  async function gravarPagbank(token: string | undefined, mensagem: string) {
    if (!storeId) {
      const falha = "Escolha a loja para gravar o PagBank."
      setAvisoLink(falha)
      avisarSalvo(falha)
      return
    }
    setGravandoPagbank(true)
    try {
      const corpo: { token?: string; ambiente: "producao" | "sandbox" } = { ambiente: ambienteTexto }
      if (token !== undefined) corpo.token = token
      const { data } = await api.put(`/clients/stores/${storeId}/pagbank`, corpo)
      setPagbank({
        configurado: !!data?.configurado,
        ambiente: data?.ambiente === "sandbox" ? "sandbox" : "producao",
        final: typeof data?.final === "string" ? data.final : null,
      })
      setTokenTexto("")
      setAvisoLink(mensagem)
      avisarSalvo(mensagem)
    } catch (err) {
      const parsed = parseError(err)
      const falha = parsed.friend || parsed.message || "O PagBank não gravou."
      setAvisoLink(falha)
      avisarSalvo(falha)
    } finally {
      setGravandoPagbank(false)
    }
  }

  function numeroWhatsApp(telefone: string) {
    const digitos = telefone.replace(/\D/g, "")
    if (digitos.startsWith("55") && digitos.length >= 12) return digitos
    if (digitos.length >= 10 && digitos.length <= 11) return `55${digitos}`
    return ""
  }

  async function gerarLink(nome: string, total: number, parcelas: number) {
    if (!storeId || gerando) return null
    setGerando(nome)
    setGerado(null)
    setAvisoGerar("")
    try {
      const corpo = {
        valor: Math.round(total * 100) / 100,
        parcelas,
      }
      let data: any
      try {
        data = (await api.post(`/clients/stores/${storeId}/pagbank/link`, corpo)).data
      } catch (err: any) {
        // 502/504 do proxy ou queda de rede: uma nova tentativa resolve o
        // tropeço passageiro. Recusa do PagBank (422/429) não repete.
        const status = err?.response?.status
        if (err?.response && status !== 502 && status !== 503 && status !== 504) throw err
        await new Promise((resolve) => setTimeout(resolve, 800))
        data = (await api.post(`/clients/stores/${storeId}/pagbank/link`, corpo)).data
      }
      if (typeof data?.link !== "string") throw new Error("sem link")
      const pronto: LinkGerado = {
        link: data.link,
        valor: Number(data.valor) || total,
        parcelas: Number(data.parcelas) || parcelas,
        expiraEm: typeof data?.expiraEm === "string" ? data.expiraEm : undefined,
      }
      setGerado(pronto)
      return pronto
    } catch (err) {
      const parsed = parseError(err)
      setAvisoGerar(parsed.friend || parsed.message || "O PagBank não gerou o link.")
      return null
    } finally {
      setGerando(null)
    }
  }

  function textoParaCliente(item: LinkGerado, nome = "") {
    const forma = item.parcelas > 1
      ? `${item.parcelas}x de ${brl(item.valor / item.parcelas)} (total ${brl(item.valor)})`
      : brl(item.valor)
    const ola = nome.trim() ? `Olá, ${nome.trim()}!` : "Olá!"
    return `${ola}\nSegue o link para pagamento: ${forma}\n${item.link}`
  }

  async function enviarLink() {
    const item = formas.find((forma) => forma.nome === parcelaNome)
    if (!(valor > 0)) {
      setAvisoGerar("Informe o valor à vista.")
      return
    }
    if (!item) {
      setAvisoGerar("Escolha a parcela para enviar.")
      return
    }
    const linha = cobrarArredondado(cobrar(valor, item.taxa, item.parcelas), item.parcelas, arredondar)
    if (!linha) {
      setAvisoGerar("Informe o valor à vista.")
      return
    }
    if (!pagbank.configurado) {
      setAvisoGerar("Conecte o PagBank em Configurar link para gerar o link desta loja.")
      return
    }
    const pronto = await gerarLink(item.nome, linha.total, item.parcelas)
    if (!pronto) return
    const fone = clienteFone || clienteBusca
    const numero = numeroWhatsApp(fone)
    const destino = `https://wa.me/${numero}?text=${encodeURIComponent(textoParaCliente(pronto, clienteNome))}`
    window.open(destino, "_blank", "noopener")
  }

  async function copiarGerado() {
    if (!gerado) return
    try {
      await navigator.clipboard.writeText(gerado.link)
      avisarSalvo("Link copiado.")
    } catch {
      avisarSalvo("Não consegui copiar. Selecione o link e copie.")
    }
  }

  return (
    <div className="pdv-up pdv-taxa-calc">
      <section className="pdv-bi-card">
        <label className="pdv-up-campo">
          Valor à vista
          <input value={valorTexto} inputMode="decimal" placeholder="0,00" onChange={(event) => setValorTexto(event.target.value)} />
        </label>
        <label className="pdv-taxa-arredondar">
          <input
            type="checkbox"
            checked={arredondar}
            onChange={(event) => {
              const marcado = event.target.checked
              setArredondar(marcado)
              try {
                localStorage.setItem("gv-taxa-arredondar", marcado ? "1" : "0")
              } catch {
                /* a escolha fica só nesta abertura */
              }
            }}
          />
          Arredondar preço
        </label>
        <div className="pdv-bi-chips">
          <button type="button" className={canal === "maquina" ? "on" : ""} onClick={() => { setCanal("maquina"); setEditandoLink(false) }}>Maquininha</button>
          <button type="button" className={canal === "link" ? "on" : ""} onClick={() => setCanal("link")}>Link de pagamento</button>
        </div>
        <div className="pdv-taxa-lista">
          {formas.map((item) => {
            const linha = cobrarArredondado(cobrar(valor, item.taxa, item.parcelas), item.parcelas, arredondar)
            const escolher = !!onEscolher && canal === "maquina" && !!linha
            const clicavel = (canal === "link" && !!linha) || escolher
            const base = item.tipo === "credito" ? `eh-credito vez-${item.parcelas}` : `eh-${item.tipo}`
            const aoClicar = escolher
              ? () => {
                  const total = Math.round(linha.total * 100) / 100
                  const baseVista = Math.round(valor * 100) / 100
                  onEscolher({ tipo: item.tipo, parcelas: item.parcelas, total, acrescimo: Math.round((total - baseVista) * 100) / 100 })
                }
              : clicavel
                ? () => { setParcelaNome(item.nome); setAvisoGerar("") }
                : undefined
            return (
              <p
                key={item.nome}
                className={`${base}${clicavel ? " pdv-taxa-gera" : ""}${clicavel && parcelaNome === item.nome ? " escolhida" : ""}${gerando === item.nome ? " gerando" : ""}`}
                role={clicavel ? "button" : undefined}
                tabIndex={clicavel ? 0 : undefined}
                title={escolher ? `Lançar ${item.nome}` : clicavel ? `Enviar o link em ${item.nome}` : undefined}
                onClick={aoClicar}
                onKeyDown={
                  clicavel
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          aoClicar?.()
                        }
                      }
                    : undefined
                }
              >
                <span>{item.nome}</span>
                <b>{gerando === item.nome ? "Gerando…" : textoDaVez(linha)}</b>
                {linha && item.parcelas > 1 ? <small>{item.parcelas}x de {brl(linha.parcela)}</small> : <small>{item.tipo === "pix" ? "na hora" : item.tipo === "debito" ? "na hora" : "à vista"}</small>}
              </p>
            )
          })}
        </div>
        {canal === "link" ? (
          <div className="pdv-taxa-enviar-box">
            <label>
              Cliente
              <input
                value={clienteBusca}
                placeholder="Nome ou telefone"
                autoComplete="off"
                aria-label="Cliente para enviar o link"
                onChange={(event) => {
                  setClienteBusca(event.target.value)
                  setClienteNome("")
                  setClienteFone("")
                }}
              />
            </label>
            {clientes.length ? (
              <ul className="pdv-taxa-clientes">
                {clientes.map((item) => (
                  <li key={item.code || item.name}>
                    <button
                      type="button"
                      onClick={() => {
                        setClienteBusca(item.name)
                        setClienteNome(item.name)
                        setClienteFone(item.phone)
                        setClientes([])
                      }}
                    >
                      {item.name}{item.phone ? ` · ${item.phone}` : ""}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <button type="button" className="pdv-taxa-enviar" disabled={!!gerando} onClick={() => void enviarLink()}>
              {gerando ? "Gerando…" : "Enviar link de pagamento"}
            </button>
          </div>
        ) : null}
        {canal === "link" && avisoGerar ? <p className="pdv-taxa-erro" role="alert">{avisoGerar}</p> : null}
        {canal === "link" && gerado ? (
          <div className="pdv-taxa-gerado">
            <p>
              Link PagBank: {gerado.parcelas > 1 ? `${gerado.parcelas}x de ${brl(gerado.valor / gerado.parcelas)}` : "à vista"} · total {brl(gerado.valor)}
            </p>
            <input readOnly value={gerado.link} aria-label="Link gerado" onFocus={(event) => event.target.select()} />
            <div className="pdv-taxa-acoes">
              <button type="button" className="pdv-taxa-abrir" onClick={() => void copiarGerado()}>Copiar link</button>
              <a
                className="pdv-taxa-abrir"
                href={`https://wa.me/?text=${encodeURIComponent(textoParaCliente(gerado))}`}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
              <a className="pdv-taxa-abrir" href={gerado.link} target="_blank" rel="noreferrer">Abrir</a>
            </div>
          </div>
        ) : null}
        {canal === "link" && link && !pagbank.configurado ? (
          <p className="pdv-taxa-salvo">
            Link da empresa: <a href={link} target="_blank" rel="noreferrer">{link}</a>
          </p>
        ) : null}
      </section>
      <section className="pdv-taxa-config">
        <div className="pdv-taxa-acoes">
          <button
            type="button"
            className="pdv-taxa-abrir"
            disabled={!podeConfigurar}
            title={podeConfigurar ? undefined : "Só supervisor e diretor configuram as taxas."}
            onClick={() => {
              if (!podeConfigurar) return
              setEditandoLink(false)
              setEditando((aberto) => !aberto)
            }}
          >
            {editando ? "Fechar configuração" : "Configurar taxas"}
          </button>
          {canal === "link" ? (
            <button
              type="button"
              className="pdv-taxa-abrir"
              disabled={!podeConfigurar}
              title={podeConfigurar ? undefined : "Só supervisor e diretor configuram o link."}
              onClick={() => {
                if (!podeConfigurar) return
                setEditando(false)
                setEditandoLink((aberto) => !aberto)
              }}
            >
              {editandoLink ? "Fechar link" : "Configurar link"}
            </button>
          ) : null}
        </div>
        {editando && podeConfigurar ? (
          <div className="pdv-taxa-editar">
            {aviso ? <p className="pdv-taxa-ok" role="status">{aviso}</p> : null}
            {taxas.map((item, indice) => (
              <label key={item.nome} className={`eh-${item.tipo}`}>
                <span>{item.nome}</span>
                <span className="pdv-taxa-campo">
                  <input
                    value={rascunho[indice] ?? textoDaTaxa(item.taxa)}
                    inputMode="decimal"
                    aria-label={`Taxa de ${item.nome}`}
                    onFocus={() => {
                      antes.current[indice] = item.taxa
                    }}
                    onChange={(event) => aoDigitar(indice, event.target.value)}
                    onBlur={() => aoSair(indice)}
                  />
                  <i>%</i>
                </span>
              </label>
            ))}
            <button type="button" className="pdv-taxa-abrir" onClick={restaurar}>Restaurar taxas atuais</button>
          </div>
        ) : null}
        {editandoLink && podeConfigurar && canal === "link" ? (
          <div className="pdv-taxa-link">
            {avisoLink ? <p className="pdv-taxa-ok" role="status">{avisoLink}</p> : null}
            <div className="pdv-taxa-pagbank">
              <strong>PagBank (gera o link pela API)</strong>
              <small>
                {pagbank.configurado
                  ? `Conectado${pagbank.ambiente === "sandbox" ? " em teste (sandbox)" : ""} · token final ${pagbank.final ?? "****"}`
                  : "Não conectado. No PagBank, em Vendas > Integrações > Gerar Token, gere o token e cole aqui."}
              </small>
              <label>
                Token PagBank
                <input
                  type="text"
                  className="pdv-taxa-segredo"
                  name="gv-pagbank-chave"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={tokenTexto}
                  placeholder={pagbank.configurado ? "Cole um token novo para trocar" : "Cole o token"}
                  aria-label="Token PagBank"
                  onChange={(event) => setTokenTexto(event.target.value)}
                />
              </label>
              <label>
                Ambiente
                <select
                  value={ambienteTexto}
                  aria-label="Ambiente PagBank"
                  onChange={(event) => setAmbienteTexto(event.target.value === "sandbox" ? "sandbox" : "producao")}
                >
                  <option value="producao">Produção</option>
                  <option value="sandbox">Teste (sandbox)</option>
                </select>
              </label>
              <div className="pdv-taxa-acoes">
                <button
                  type="button"
                  className="pdv-taxa-abrir"
                  disabled={gravandoPagbank || (!tokenTexto.trim() && (!pagbank.configurado || ambienteTexto === pagbank.ambiente))}
                  onClick={() =>
                    void gravarPagbank(
                      tokenTexto.trim() ? tokenTexto.trim() : undefined,
                      tokenTexto.trim() ? "PagBank conectado nesta loja." : "Ambiente do PagBank alterado.",
                    )
                  }
                >
                  {gravandoPagbank ? "Gravando…" : "Salvar PagBank"}
                </button>
                {pagbank.configurado ? (
                  <button
                    type="button"
                    className="pdv-taxa-abrir"
                    disabled={gravandoPagbank}
                    onClick={() => void gravarPagbank("", "PagBank desconectado desta loja.")}
                  >
                    Desconectar
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}
