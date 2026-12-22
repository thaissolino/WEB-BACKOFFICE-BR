import { sessaoGet } from "../../../services/sessaoAba";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { CheckCircle2, Clock, Plus, Printer, RotateCcw, Search, Trash2, UserRound, X } from "lucide-react"
import { api, parseError } from "../../../services/api"
import { CadastroFrame } from "../cadastros/CadastroShell"
import { lojaAberta } from "../lojaAberta"
import { usePodeEstornarCompra, useVerCusto } from "../cadastros/usuarios/useVerCusto"
import PdvOverlayModal from "../dashboard/PdvOverlayModal"
import { usePdvSession } from "../dashboard/PdvShell"
import { imprimirEtiquetasPadrao, type EtiquetaOpcoes } from "../../gestao-invoices/components/utils/etiquetaPadrao"
import { buscarPadraoEtiqueta } from "../relatorios/etiquetaCliente"
import { EMPTY_FORNECEDOR, FornecedorFields, nomeDoFornecedor, type FornecedorPayload } from "../cadastros/fornecedores/FornecedorForm"
import type { PdvSupplier } from "../cadastros/fornecedores/types"

import { NovaCompra, garantirCompra } from "./LojaCompraPdv"

export { NovaCompra, garantirCompra }

type CompraLinha = {
  productId?: string
  code?: string
  name?: string
  qty?: number
  price?: number
  discount?: number
  surcharge?: number
  saleSuggest?: number
  saleCurrent?: number
  stock?: number
  serials?: string[]
}
type CompraMeta = {
  invoiceDate?: string
  invoiceNumber?: string
  notes?: string
  paymentMethod?: string
  userName?: string
  caixa?: string
  profitCalc?: string
  accessory?: boolean
  accessoryValue?: number
  anexo?: string
  origem?: string
  saleId?: string
}
export type Compra = {
  id: string
  code: string
  supplier?: string
  status: "aberta" | "concluida" | "estornada"
  lines: CompraLinha[]
  meta?: CompraMeta
  total: number
  createdAt: string
  concluidaAt?: string | null
  estornadaAt?: string | null
}
type Fornecedor = { code: number; razao: string; fantasia: string; document?: string }
type ClienteCompra = { code: number | string; name: string; document?: string }
type AbaCompra = "fornecedor" | "cliente"
type Faixa = "abertas" | "concluidas" | "estornadas"

type NotaXml = {
  numero: string
  emitente: string
  data: string
  linhas: Array<{ code: string; name: string; qty: string; price: string }>
}

function porcentagem(value: unknown) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 100) return null
  return Math.round(n)
}

async function bateriasDaCompra(ids: string[]) {
  const unicos = [...new Set(ids.filter(Boolean))]
  const pares = await Promise.all(unicos.map(async (id) => {
    try {
      const { data } = await api.get(`/clients/products/${id}/imeis`, { params: { etiqueta: "1" } })
      const imeis = Array.isArray(data?.imeis) ? data.imeis.map((item: unknown) => String(item || "")) : []
      const mapa = data?.baterias && typeof data.baterias === "object" ? data.baterias as Record<string, unknown> : {}
      return [id, imeis.map((imei) => porcentagem(mapa[imei] ?? mapa[imei.replace(/\D/g, "")]))] as const
    } catch {
      return [id, [] as Array<number | null>] as const
    }
  }))
  const mapa: Record<string, Array<number | null>> = {}
  for (const [id, lista] of pares) mapa[id] = lista
  return mapa
}

function reais(value?: number) {
  return (Number(value) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function momento(compra: Compra) {
  if (!compra) return ""
  if (compra.status === "estornada") return compra.estornadaAt || compra.createdAt
  if (compra.status === "concluida") return compra.concluidaAt || compra.createdAt
  return compra.createdAt
}

function porRecente(a: Compra, b: Compra) {
  return new Date(momento(b)).getTime() - new Date(momento(a)).getTime()
}

function quando(value?: string | null) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })
}

function tag(root: Document | Element, name: string) {
  return root.getElementsByTagNameNS("*", name)[0]?.textContent?.trim() || ""
}

function nomeFornecedor(item: Fornecedor) {
  return nomeDoFornecedor(item)
}

function semAcento(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

function casaFornecedor(item: Fornecedor, bruto: string) {
  const q = semAcento(bruto.trim().toLocaleLowerCase("pt-BR"))
  if (!q) return false
  const nome = semAcento(`${item.code} ${nomeFornecedor(item)} ${item.razao || ""} ${item.fantasia || ""}`.toLocaleLowerCase("pt-BR"))
  const partes = q.split(/\s+/).filter(Boolean)
  if (partes.every((parte) => nome.includes(parte))) return true
  const doc = (item.document || "").replace(/\D/g, "")
  const qDoc = bruto.replace(/\D/g, "")
  return qDoc.length >= 3 && doc.includes(qDoc)
}

function statusTexto(status: Compra["status"]) {
  if (status === "estornada") return "Estornada"
  if (status === "aberta") return "Em aberto"
  return "Concluída"
}

function rotuloPedido(code?: unknown) {
  return typeof code === "string" || typeof code === "number" ? String(code) : "—"
}

function fornecedorTela(nome?: unknown) {
  return typeof nome === "string" ? nome.trim().toLocaleUpperCase("pt-BR") : ""
}

function trocaDeCliente(compra: Compra) {
  const notes = String(compra.meta?.notes || "").trim()
  return compra.meta?.origem === "troca" || /^Troca da venda\s+\S+/i.test(notes)
}

function textoTrocaDeCliente(compra: Compra) {
  const notes = String(compra.meta?.notes || "").trim()
  const venda = notes.match(/^Troca da venda\s+(\S+)/i)?.[1] || ""
  return venda ? `Troca de cliente · venda ${venda}` : "Troca de cliente"
}

function faixaDaRota(pathname: string): Faixa {
  if (pathname.endsWith("/estornadas")) return "estornadas"
  if (pathname.endsWith("/concluidas")) return "concluidas"
  return "abertas"
}

let comprasCache: Compra[] | null = null
let comprasCacheLoja = ""
let comprasPedido: Promise<Compra[]> | null = null
let comprasPedidoLoja = ""
const COMPRAS_DISCO = "gv-compras-loja"

function lojaDaTela(storeId?: string) {
  return String(storeId || lojaAberta() || "").trim()
}

function paramsDaLoja(storeId?: string) {
  const loja = lojaDaTela(storeId)
  return loja ? { storeId: loja } : undefined
}

function lerMapaComprasDisco() {
  try {
    const raw = sessionStorage.getItem(COMPRAS_DISCO)
    if (!raw) return {} as Record<string, Compra[]>
    const tudo = JSON.parse(raw) as Record<string, Compra[]>
    return tudo && typeof tudo === "object" ? tudo : {}
  } catch {
    return {} as Record<string, Compra[]>
  }
}

function lerComprasDisco(loja: string) {
  if (!loja) return null
  const rows = lerMapaComprasDisco()[loja]
  return Array.isArray(rows) ? rows : null
}

function gravarComprasDisco(loja: string, rows: Compra[]) {
  if (!loja) return
  try {
    const tudo = lerMapaComprasDisco()
    tudo[loja] = rows
    sessionStorage.setItem(COMPRAS_DISCO, JSON.stringify(tudo))
  } catch {
    /* a sessão encheu; a lista segue na memória */
  }
}

function cacheDaLojaAtual(loja: string) {
  if (comprasCache && comprasCacheLoja === loja) return comprasCache
  const disco = lerComprasDisco(loja)
  if (!disco) return null
  comprasCache = disco
  comprasCacheLoja = loja
  return disco
}

function pedirCompras(storeId?: string) {
  const loja = lojaDaTela(storeId)
  if (comprasPedido && comprasPedidoLoja === loja) return comprasPedido
  const pedido = api
    .get("/clients/compras", { params: paramsDaLoja(loja) })
    .then(({ data }) => {
      const rows = (data?.compras || []) as Compra[]
      if (lojaDaTela() !== loja) return rows
      comprasCache = rows
      comprasCacheLoja = loja
      gravarComprasDisco(loja, rows)
      return rows
    })
  comprasPedido = pedido
  comprasPedidoLoja = loja
  pedido.finally(() => {
    if (comprasPedido === pedido) {
      comprasPedido = null
      comprasPedidoLoja = ""
    }
  })
  return pedido
}

export function limparCacheComprasDaLoja(loja: string) {
  if (!loja) return
  if (comprasCacheLoja === loja) {
    comprasCache = null
    comprasCacheLoja = ""
  }
  if (comprasPedidoLoja === loja) {
    comprasPedido = null
    comprasPedidoLoja = ""
  }
  try {
    const tudo = lerMapaComprasDisco()
    delete tudo[loja]
    sessionStorage.setItem(COMPRAS_DISCO, JSON.stringify(tudo))
  } catch {
    /* a sessão segue sem o cache da loja anterior */
  }
}

export function aquecerCompras(storeId?: string) {
  const loja = lojaDaTela(storeId)
  if (!loja) return
  cacheDaLojaAtual(loja)
  if (comprasPedido && comprasPedidoLoja === loja) return
  if (!sessaoGet("@client:token")) return
  void pedirCompras(loja).catch(() => undefined)
}

export function NovasCompras() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const faixa = faixaDaRota(pathname)
  const { storeId: lojaSessao } = usePdvSession()
  const cacheDaLoja = cacheDaLojaAtual(lojaSessao)
  const [compras, setCompras] = useState<Compra[]>(() => cacheDaLoja ?? [])
  const [aviso, setAviso] = useState(() => (cacheDaLoja ? "" : "Carregando..."))
  const lojaAnterior = useRef(lojaSessao)
  const [modal, setModal] = useState(false)
  const [imprimindo, setImprimindo] = useState("")
  const [vista, setVista] = useState<Compra | null>(null)
  const [vistaCarregando, setVistaCarregando] = useState(false)
  const podeEstornar = usePodeEstornarCompra()
  const podeCusto = useVerCusto()
  const podeMarcar = faixa === "concluidas" && podeEstornar === true
  // Sem o evento 50 a coluna Estornar nem aparece (nem o aviso do evento).
  const mostrarAcao = faixa === "abertas" || podeMarcar

  function aplicar(rows: Compra[]) {
    setCompras(rows)
    setAviso("")
  }

  function carregar() {
    const loja = lojaDaTela(lojaSessao)
    const pronto = cacheDaLojaAtual(loja)
    if (pronto?.length) aplicar(pronto)
    const pedido = (comprasPedido && comprasPedidoLoja === loja ? comprasPedido : null) || pedirCompras(loja)
    pedido
      .then((rows) => {
        if (lojaDaTela() !== loja) return
        aplicar(rows)
      })
      .catch(() => {
        if (lojaDaTela() !== loja) return
        if (cacheDaLojaAtual(loja)?.length) return
        setCompras([])
        setAviso("Não foi possível carregar as compras.")
      })
  }

  useEffect(() => {
    if (lojaAnterior.current && lojaAnterior.current !== lojaSessao) {
      limparCacheComprasDaLoja(lojaAnterior.current)
      setCompras([])
      setAviso("Carregando...")
    }
    lojaAnterior.current = lojaSessao
    const pronto = cacheDaLojaAtual(lojaSessao)
    if (pronto?.length) {
      setCompras(pronto)
      setAviso("")
    } else {
      setCompras([])
      setAviso("Carregando...")
    }
    carregar()
  }, [lojaSessao])

  const grupos = useMemo(() => {
    const lista = Array.isArray(compras) ? compras.filter((compra) => compra && compra.id) : []
    return {
      abertas: lista.filter((compra) => compra.status === "aberta").sort(porRecente),
      concluidas: lista.filter((compra) => compra.status === "concluida").sort(porRecente),
      estornadas: lista.filter((compra) => compra.status === "estornada").sort(porRecente),
    }
  }, [compras])
  const visiveis = grupos[faixa] || []

  function abrirCompra(compraId: string) {
    void garantirCompra(compraId)
      .catch(() => undefined)
      .finally(() => navigate(`/client/movimentacoes/compras/nova?id=${compraId}&faixa=${faixa}`))
  }

  function verCompra(compra: Compra) {
    setVista(compra)
    const temProdutos = (compra.lines || []).some((linha) => String(linha.name || "").trim() || String(linha.code || "").trim())
    if (temProdutos) {
      setVistaCarregando(false)
      return
    }
    setVistaCarregando(true)
    void api.get(`/clients/compras/${compra.id}`, { params: paramsDaLoja(lojaSessao) })
      .then(({ data }) => {
        setVista((atual) => (atual?.id === compra.id ? ((data?.compra || compra) as Compra) : atual))
      })
      .catch((err) => {
        setVista((atual) => (atual?.id === compra.id ? null : atual))
        setAviso(parseError(err).friend || "Não foi possível abrir a compra.")
      })
      .finally(() => setVistaCarregando(false))
  }

  async function excluir(compra: Compra) {
    if (compra.status !== "aberta") return
    if (!window.confirm(`Excluir a compra ${rotuloPedido(compra.code)}?`)) return
    try {
      await api.delete(`/clients/compras/${compra.id}`, { params: paramsDaLoja(lojaSessao) })
      comprasCache = null
      comprasCacheLoja = ""
      comprasPedido = null
      try {
        const tudo = lerMapaComprasDisco()
        delete tudo[lojaDaTela(lojaSessao)]
        sessionStorage.setItem(COMPRAS_DISCO, JSON.stringify(tudo))
      } catch {
        /* segue sem o disco */
      }
      carregar()
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível excluir.")
    }
  }

  async function etiquetas(compra: Compra) {
    setImprimindo(compra.id)
    setAviso("")
    try {
      const { data } = await api.get(`/clients/compras/${compra.id}`, { params: paramsDaLoja(lojaSessao) })
      const cheia = (data?.compra || compra) as Compra
      const linhas = (cheia.lines || []).filter((linha) => String(linha.name || "").trim() || String(linha.code || "").trim())
      if (!linhas.length) {
        setAviso("Essa compra não tem produto para etiquetar.")
        return
      }
      const salvo = await buscarPadraoEtiqueta()
      const opcoes: EtiquetaOpcoes = salvo || { barras: true, codigo: false, valor: "nenhum", bateria: false, tamanho: "42x25" }
      const baterias = opcoes.bateria ? await bateriasDaCompra(linhas.map((linha) => linha.productId || "")) : {}
      const itens = linhas.map((linha) => {
        const quantity = Math.max(1, Math.round(Number(linha.qty) || 1))
        const lista = baterias[linha.productId || ""] || []
        return {
          code: String(linha.code || "").trim() || "0",
          name: String(linha.name || "").trim() || "Produto",
          quantity,
          venda: Number(linha.saleSuggest) || Number(linha.saleCurrent) || 0,
          custo: Number(linha.price) || 0,
          baterias: Array.from({ length: quantity }, (_, index) => lista[index] ?? null),
        }
      })
      await imprimirEtiquetasPadrao(itens, opcoes)
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível imprimir a etiqueta.")
    } finally {
      setImprimindo("")
    }
  }

  async function estornar(compra: Compra) {
    if (podeEstornar !== true) return
    if (!window.confirm(`Estornar a compra ${rotuloPedido(compra.code)}?`)) return
    try {
      await api.post(`/clients/compras/${compra.id}/estornar`, null, { params: paramsDaLoja(lojaSessao) })
      comprasCache = null
      comprasCacheLoja = ""
      comprasPedido = null
      try {
        const tudo = lerMapaComprasDisco()
        delete tudo[lojaDaTela(lojaSessao)]
        sessionStorage.setItem(COMPRAS_DISCO, JSON.stringify(tudo))
      } catch {
        /* segue sem o disco */
      }
      carregar()
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível estornar.")
    }
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="pdv-compras-title">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-compras-title">NOVAS COMPRAS</h1>
          <div className="pdv-compra-cards">
            <button type="button" className="pdv-compra-card pdv-compra-card-nova" onClick={() => setModal(true)}>
              <Plus size={22} strokeWidth={2.4} aria-hidden="true" />
              <span>Novas compras</span>
            </button>
            <button
              type="button"
              className={`pdv-compra-card pdv-compra-card-abertas${faixa === "abertas" ? " is-on" : ""}`}
              onClick={() => navigate("/client/movimentacoes/compras/abertas")}
            >
              <Clock size={22} strokeWidth={2.4} aria-hidden="true" />
              <span>Abertas</span>
              <strong>{aviso ? "" : grupos.abertas.length}</strong>
            </button>
            <button
              type="button"
              className={`pdv-compra-card pdv-compra-card-concluidas${faixa === "concluidas" ? " is-on" : ""}`}
              onClick={() => navigate("/client/movimentacoes/compras/concluidas")}
            >
              <CheckCircle2 size={22} strokeWidth={2.4} aria-hidden="true" />
              <span>Concluídas</span>
              <strong>{aviso ? "" : grupos.concluidas.length}</strong>
            </button>
            <button
              type="button"
              className={`pdv-compra-card pdv-compra-card-estornadas${faixa === "estornadas" ? " is-on" : ""}`}
              onClick={() => navigate("/client/movimentacoes/compras/estornadas")}
            >
              <RotateCcw size={22} strokeWidth={2.4} aria-hidden="true" />
              <span>Estornadas</span>
              <strong>{aviso ? "" : grupos.estornadas.length}</strong>
            </button>
          </div>
          {aviso ? <p className="pdv-compra-aviso">{aviso}</p> : null}
          {!aviso && visiveis.length === 0 ? <p className="pdv-compra-aviso">Nenhuma compra nesta lista.</p> : null}
          {visiveis.length > 0 ? (
            <div className="pdv-cad-table-wrap">
              <table className="pdv-cad-table">
                <thead>
                  <tr>
                    {faixa !== "abertas" ? <th className="pdv-col-centro">Visualizar</th> : null}
                    <th>Código</th>
                    <th>Fornecedor</th>
                    <th>Feito em</th>
                    <th>Valor</th>
                    <th>Status</th>
                    {faixa === "concluidas" ? <th className="pdv-col-num">Etiqueta</th> : null}
                    {mostrarAcao ? (
                      <th className="pdv-col-num">{faixa === "abertas" ? "Excluir" : "Estornar"}</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((compra) => (
                      <tr
                        key={compra.id}
                        className="pdv-compra-linha"
                        tabIndex={0}
                        onClick={() => {
                          if (faixa === "abertas") abrirCompra(compra.id)
                          else void verCompra(compra)
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return
                          event.preventDefault()
                          if (faixa === "abertas") abrirCompra(compra.id)
                          else void verCompra(compra)
                        }}
                      >
                        {faixa !== "abertas" ? (
                          <td className="pdv-col-centro">
                            <button
                              type="button"
                              className="venda-lupa"
                              title="Visualizar compra"
                              aria-label={`Visualizar compra ${rotuloPedido(compra.code)}`}
                              disabled={vistaCarregando && vista?.id === compra.id}
                              onClick={(event) => {
                                event.stopPropagation()
                                void verCompra(compra)
                              }}
                            >
                              <Search size={15} strokeWidth={2.2} aria-hidden="true" />
                            </button>
                          </td>
                        ) : null}
                        <td>
                          <span className="pdv-compra-pedido">{rotuloPedido(compra.code)}</span>
                        </td>
                        <td>
                          {fornecedorTela(compra.supplier)}
                          {trocaDeCliente(compra) ? <div>{textoTrocaDeCliente(compra)}</div> : null}
                        </td>
                        <td>{quando(momento(compra))}</td>
                        <td>{reais(compra.total)}</td>
                        <td>{statusTexto(compra.status)}</td>
                        {faixa === "concluidas" ? (
                          <td className="pdv-col-num">
                            <button
                              type="button"
                              className="pdv-prod-gear"
                              title="Imprimir etiqueta"
                              aria-label={`Imprimir etiqueta da compra ${rotuloPedido(compra.code)}`}
                              disabled={imprimindo === compra.id}
                              onClick={(event) => {
                                event.stopPropagation()
                                void etiquetas(compra)
                              }}
                            >
                              <Printer size={15} aria-hidden="true" />
                            </button>
                          </td>
                        ) : null}
                        {mostrarAcao ? (
                        <td className="pdv-col-num">
                          {compra.status === "aberta" ? (
                            <button
                              type="button"
                              className="pdv-prod-off"
                              title="Excluir"
                              aria-label={`Excluir compra ${rotuloPedido(compra.code)}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                void excluir(compra)
                              }}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          ) : null}
                          {podeMarcar && compra.status === "concluida" ? (
                            <button
                              type="button"
                              className="pdv-prod-off"
                              title="Estornar"
                              aria-label={`Estornar compra ${rotuloPedido(compra.code)}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                void estornar(compra)
                              }}
                            >
                              <RotateCcw size={15} aria-hidden="true" />
                            </button>
                          ) : null}
                        </td>
                        ) : null}
                      </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>
      <FornecedorModal
        open={modal}
        onClose={() => setModal(false)}
        onEscolhido={(id) => {
          setModal(false)
          navigate(`/client/movimentacoes/compras/nova?id=${id}`)
        }}
      />
      <CompraVista
        compra={vista}
        carregando={vistaCarregando}
        podeCusto={podeCusto}
        onClose={() => setVista(null)}
        onAbrir={(id) => {
          setVista(null)
          abrirCompra(id)
        }}
      />
    </CadastroFrame>
  )
}

function linhasDaCompra(compra: Compra) {
  return (compra.lines || []).filter((linha) => String(linha.name || "").trim() || String(linha.code || "").trim())
}

function subtotalLinha(linha: CompraLinha) {
  const qty = Number(linha.qty) || 0
  const price = Number(linha.price) || 0
  const discount = Number(linha.discount) || 0
  const surcharge = Number(linha.surcharge) || 0
  return qty * price - discount + surcharge
}

function imeisDaLinha(linha: CompraLinha) {
  return (linha.serials || []).map((item) => String(item || "").trim()).filter(Boolean)
}

export function CompraVista({
  compra,
  carregando,
  podeCusto,
  onClose,
  onAbrir,
}: {
  compra: Compra | null
  carregando: boolean
  podeCusto: boolean
  onClose: () => void
  onAbrir: (id: string) => void
}) {
  const linhas = compra ? linhasDaCompra(compra) : []
  const pagamento = String(compra?.meta?.paymentMethod || "").trim()
  const nota = String(compra?.meta?.invoiceNumber || "").trim()
  const usuario = String(compra?.meta?.userName || "").trim()
  const observacao = String(compra?.meta?.notes || "").trim()
  const qtd = linhas.reduce((soma, linha) => soma + (Number(linha.qty) || 0), 0)

  useEffect(() => {
    if (!compra) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [compra, onClose])

  if (!compra) return null

  return (
    <div className="pdv-caixa-confirm venda-popup-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) event.preventDefault() }}>
      <div
        className="pdv-caixa-confirm-card venda-popup compra-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="loja-compra-detail-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="venda-popup-head">
          <h2 id="loja-compra-detail-title">COMPRA Nº {rotuloPedido(compra.code)}</h2>
          <p>FEITO EM: {quando(momento(compra)) || "—"}</p>
          <p>{statusTexto(compra.status).toLocaleUpperCase("pt-BR")}</p>
          <button className="venda-popup-ico" type="button" aria-label="Fechar" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <section className="venda-popup-cliente">
          <p className="largo"><span>Fornecedor</span><b>{fornecedorTela(compra.supplier) || "—"}</b></p>
          {trocaDeCliente(compra) ? <p className="largo"><span>Origem</span><b>{textoTrocaDeCliente(compra)}</b></p> : null}
          <p><span>Pagamento</span><b>{pagamento || "—"}</b></p>
          <p><span>Nota</span><b>{nota || "—"}</b></p>
          <p className="largo"><span>Usuário</span><b>{usuario || "—"}</b></p>
          <p><span>Status</span><b>{statusTexto(compra.status)}</b></p>
          <p><span>Total</span><b>{reais(compra.total)}</b></p>
        </section>

        {carregando && linhas.length === 0 ? <p className="venda-popup-obs">Carregando...</p> : null}
        {!carregando && linhas.length === 0 ? <p className="venda-popup-obs">Essa compra não tem produto.</p> : null}
        {linhas.length > 0 ? (
          <div className="venda-popup-grade">
            <table className="venda-popup-itens">
              <thead>
                <tr>
                  <th>Cód.</th>
                  <th>Produto</th>
                  <th className="num">Qtd</th>
                  {podeCusto ? <th className="num">Custo</th> : null}
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((linha, index) => {
                  const imeis = imeisDaLinha(linha)
                  return (
                    <tr key={`${linha.productId || linha.code || "linha"}-${index}`}>
                      <td className="cod">{linha.code || ""}</td>
                      <td className="prod">
                        {linha.name || "—"}
                        {imeis.length ? (
                          <div className="venda-popup-imeis">
                            {imeis.map((imei) => (
                              <span key={imei} className="venda-popup-imei"><span>IMEI</span>{imei}</span>
                            ))}
                          </div>
                        ) : null}
                      </td>
                      <td className="num">{Number(linha.qty) || 0}</td>
                      {podeCusto ? <td className="num">{reais(linha.price)}</td> : null}
                      <td className="num">{reais(subtotalLinha(linha))}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="num">{qtd}</td>
                  {podeCusto ? <td /> : null}
                  <td className="num">{reais(compra.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : null}

        <section className="venda-popup-totais">
          <h3>TOTAIS</h3>
          <div>
            <p><span>Total itens</span><strong>{qtd}</strong></p>
            <p><span>Pagamento</span><strong>{pagamento || "—"}</strong></p>
            <p className="venda-popup-grande"><span>Total da compra</span><strong>{reais(compra.total)}</strong></p>
          </div>
        </section>
        {observacao ? <p className="venda-popup-obs"><b>Observação.</b> {observacao}</p> : null}
        <div className="compra-popup-acoes">
          <button className="pdv-cad-btn" type="button" onClick={() => onAbrir(compra.id)}>
            Abrir compra
          </button>
        </div>
      </div>
    </div>
  )
}

function FornecedorModal({
  open,
  onClose,
  onEscolhido,
}: {
  open: boolean
  onClose: () => void
  onEscolhido: (id: string) => void
}) {
  const [aba, setAba] = useState<AbaCompra>("fornecedor")
  const [lista, setLista] = useState<Fornecedor[]>([])
  const [clientes, setClientes] = useState<ClienteCompra[]>([])
  const [filtro, setFiltro] = useState("")
  const [aviso, setAviso] = useState("")
  const [cadastro, setCadastro] = useState(false)
  const [cadastroCliente, setCadastroCliente] = useState(false)
  const [novo, setNovo] = useState<FornecedorPayload>(EMPTY_FORNECEDOR)
  const [novoCliente, setNovoCliente] = useState({ name: "", phone: "", document: "" })
  const [busy, setBusy] = useState(false)
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    if (!open) return
    setAba("fornecedor")
    setFiltro("")
    setClientes([])
    setCadastro(false)
    setCadastroCliente(false)
    setNovo(EMPTY_FORNECEDOR)
    setNovoCliente({ name: "", phone: "", document: "" })
    setAviso("")
    setBusy(false)
    setCarregando(true)
    api
      .get("/clients/suppliers", { params: { ativo: "1" } })
      .then(({ data }) => setLista((data?.suppliers || []) as Fornecedor[]))
      .catch(() => setAviso("Não foi possível carregar os fornecedores."))
      .finally(() => setCarregando(false))
  }, [open])

  const visiveis = useMemo(() => {
    if (!filtro.trim()) return []
    return lista
      .filter((item) => casaFornecedor(item, filtro))
      .sort((a, b) => nomeFornecedor(a).localeCompare(nomeFornecedor(b), "pt-BR"))
  }, [filtro, lista])

  async function abrir(supplier: string) {
    setBusy(true)
    setAviso("")
    try {
      const { data } = await api.post("/clients/compras/aberta", { supplier, storeId: lojaAberta() || undefined })
      const id = String(data?.compra?.id || "")
      if (!id) throw new Error("sem id")
      onEscolhido(id)
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível abrir a compra.")
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!open || aba !== "cliente" || cadastroCliente) return
    const termo = filtro.trim()
    if (termo.length < 2) {
      setClientes([])
      return
    }
    let ativo = true
    const timer = window.setTimeout(() => {
      setCarregando(true)
      setAviso("")
      api
        .get("/clients/customers", { params: { ativo: "1", search: termo, storeId: lojaAberta() } })
        .then(({ data }) => {
          if (!ativo) return
          setClientes((data?.customers || []) as ClienteCompra[])
        })
        .catch(() => {
          if (!ativo) return
          setClientes([])
          setAviso("Não foi possível buscar os clientes.")
        })
        .finally(() => {
          if (ativo) setCarregando(false)
        })
    }, 250)
    return () => {
      ativo = false
      window.clearTimeout(timer)
    }
  }, [open, aba, cadastroCliente, filtro])

  async function cadastrarCliente(event: FormEvent) {
    event.preventDefault()
    const name = novoCliente.name.trim()
    if (!name) {
      setAviso("Informe o nome do cliente.")
      return
    }
    setBusy(true)
    setAviso("")
    try {
      const { data } = await api.post("/clients/customers", {
        name,
        responsible: name,
        portfolio: "Compra",
        phone: novoCliente.phone.trim() || "—",
        classification: "Consumidor",
        city: "—",
        state: "ES",
        cep: "00000-000",
        document: novoCliente.document.trim() || "—",
        financialCode: "0",
      }, { params: { storeId: lojaAberta() } })
      const salvo = data?.customer as ClienteCompra | undefined
      await abrir(salvo?.name || name)
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível cadastrar o cliente.")
      setBusy(false)
    }
  }

  async function cadastrar(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setAviso("")
    try {
      const { data } = await api.post("/clients/suppliers", novo)
      const salvo = data?.supplier as PdvSupplier | undefined
      await abrir(nomeDoFornecedor(salvo || novo))
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível cadastrar o fornecedor.")
      setBusy(false)
    }
  }

  const titulo = cadastro ? "Cadastrar fornecedor" : cadastroCliente ? "Cadastrar cliente" : "Nova Compra"
  const clienteCurto = filtro.trim().length < 2

  return (
    <PdvOverlayModal open={open} title={titulo} size={cadastro ? "wide" : "form"} icon={<UserRound size={18} />} lock onClose={onClose}>
      <div className="pdv-forn-modal">
        {cadastro ? (
          <>
            <button className="pdv-cad-btn pdv-forn-voltar" type="button" disabled={busy} onClick={() => setCadastro(false)}>Voltar à busca</button>
            <div className="cli-edit">
              <FornecedorFields layout="page" form={novo} onChange={setNovo} saving={busy} submitLabel="Cadastrar e abrir" onSubmit={cadastrar} />
            </div>
          </>
        ) : cadastroCliente ? (
          <form className="pdv-forn-novo" onSubmit={cadastrarCliente}>
            <button className="pdv-cad-btn pdv-forn-voltar" type="button" disabled={busy} onClick={() => setCadastroCliente(false)}>Voltar à busca</button>
            <label>
              Nome
              <input value={novoCliente.name} onChange={(event) => setNovoCliente({ ...novoCliente, name: event.target.value })} autoComplete="off" />
            </label>
            <label>
              Telefone
              <input value={novoCliente.phone} onChange={(event) => setNovoCliente({ ...novoCliente, phone: event.target.value })} autoComplete="off" />
            </label>
            <label>
              CPF/CNPJ
              <input value={novoCliente.document} onChange={(event) => setNovoCliente({ ...novoCliente, document: event.target.value })} autoComplete="off" />
            </label>
            <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={busy}>Cadastrar e abrir</button>
          </form>
        ) : (
          <>
            <div className="pdv-forn-abas" role="tablist">
              <button type="button" role="tab" aria-selected={aba === "fornecedor"} className={aba === "fornecedor" ? "is-on" : ""} onClick={() => { setAba("fornecedor"); setFiltro(""); setAviso("") }}>
                Fornecedor
              </button>
              <button type="button" role="tab" aria-selected={aba === "cliente"} className={aba === "cliente" ? "is-on" : ""} onClick={() => { setAba("cliente"); setFiltro(""); setClientes([]); setAviso("") }}>
                Cliente
              </button>
            </div>
            <form className="pdv-forn-search" onSubmit={(event) => event.preventDefault()}>
              <Search size={16} aria-hidden="true" />
              <input
                value={filtro}
                onChange={(event) => setFiltro(event.target.value)}
                placeholder={aba === "cliente" ? "Nome, CPF ou código" : "Nome, CNPJ ou código"}
                autoComplete="off"
                aria-label={aba === "cliente" ? "Buscar cliente" : "Buscar fornecedor"}
              />
              <button className="pdv-cad-btn pdv-cad-btn-green" type="submit">Buscar</button>
            </form>
            {aba === "fornecedor" ? (
              !filtro.trim() ? (
                <p className="pdv-forn-empty">
                  {aviso || (carregando ? "Carregando fornecedores..." : "Pesquise por nome, CNPJ ou código para listar o fornecedor.")}
                </p>
              ) : carregando ? (
                <p className="pdv-forn-empty">Buscando...</p>
              ) : visiveis.length === 0 ? (
                <p className="pdv-forn-empty">{aviso || "Nenhum fornecedor com essa busca."}</p>
              ) : (
                <ul className="pdv-forn-lista" aria-label="Fornecedores">
                  {visiveis.map((item) => (
                    <li key={item.code}>
                      <button type="button" disabled={busy} onClick={() => void abrir(nomeFornecedor(item))}>
                        <strong>{nomeFornecedor(item)}</strong>
                        <span>{item.document || `Cód. ${item.code}`}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : clienteCurto ? (
              <p className="pdv-forn-empty">
                {aviso || "Pesquise por nome, CPF ou código para listar o cliente."}
              </p>
            ) : carregando ? (
              <p className="pdv-forn-empty">Buscando...</p>
            ) : clientes.length === 0 ? (
              <p className="pdv-forn-empty">{aviso || "Nenhum cliente com essa busca."}</p>
            ) : (
              <ul className="pdv-forn-lista" aria-label="Clientes">
                {clientes.map((item) => (
                  <li key={item.code}>
                    <button type="button" disabled={busy} onClick={() => void abrir(item.name)}>
                      <strong>{item.name}</strong>
                      <span>{item.document && item.document !== "—" ? item.document : `Cód. ${item.code}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {aba === "fornecedor" ? (
              <button className="pdv-cad-btn pdv-forn-cad" type="button" onClick={() => setCadastro(true)}>
                <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
                Cadastrar fornecedor
              </button>
            ) : (
              <button className="pdv-cad-btn pdv-forn-cad" type="button" onClick={() => { setCadastroCliente(true); setAviso("") }}>
                <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
                Cadastrar cliente
              </button>
            )}
          </>
        )}
        {aviso && (cadastro || cadastroCliente || visiveis.length > 0 || clientes.length > 0) ? <p className="pdv-forn-aviso">{aviso}</p> : null}
      </div>
    </PdvOverlayModal>
  )
}

export function BuscarImeiCompra() {
  const [termo, setTermo] = useState("")
  const [aviso, setAviso] = useState("")
  const [pedido, setPedido] = useState<{
    number?: string
    date?: string
    observacao?: string
    origem?: "compra" | "troca"
    cliente?: string
    venda?: string
    lines?: Array<CompraLinha & { imei?: string }>
  } | null>(null)

  async function buscar(event: FormEvent) {
    event.preventDefault()
    setPedido(null)
    setAviso("")
    if (termo.trim().length < 8) {
      setAviso("Digite pelo menos 8 caracteres do IMEI.")
      return
    }
    try {
      const { data } = await api.get("/clients/pre-vendas/imei", { params: { imei: termo.trim() } })
      if (!data?.order) {
        setAviso("Nenhuma compra ou troca desta loja com esse IMEI.")
        return
      }
      setPedido(data.order)
    } catch {
      setAviso("Nenhuma compra ou troca desta loja com esse IMEI.")
    }
  }

  const troca = pedido?.origem === "troca"

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page" aria-labelledby="pdv-imei-title">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-imei-title">BUSCAR IMEI</h1>
          <form className="pdv-cad-filters" onSubmit={buscar}>
            <label>
              IMEI
              <input value={termo} onChange={(event) => setTermo(event.target.value)} autoComplete="off" />
            </label>
            <div className="pdv-cad-filters-go">
              <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">Buscar</button>
            </div>
          </form>
          {aviso ? <p className="pdv-compra-aviso">{aviso}</p> : null}
          {pedido ? (
            <>
              <p className="pdv-compra-aviso">
                {troca
                  ? `Troca · Venda ${pedido.venda || pedido.number || ""}`
                  : pedido.number ? `Pedido ${pedido.number}` : "Pedido"}
                {pedido.date ? ` · ${new Date(pedido.date).toLocaleDateString("pt-BR")}` : ""}
                {troca && pedido.cliente ? ` · Cliente ${pedido.cliente}` : ""}
                {pedido.observacao ? ` · ${pedido.observacao}` : ""}
              </p>
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Produto</th>
                      <th>IMEI</th>
                      <th>Qtd</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(pedido.lines || []).map((linha, index) => (
                      <tr key={`${linha.code}-${index}`}>
                        <td>{linha.code || ""}</td>
                        <td>{linha.name || ""}</td>
                        <td>{linha.imei || ""}</td>
                        <td>{linha.qty ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      </section>
    </CadastroFrame>
  )
}

export function ImportarXmlCompra() {
  const [nota, setNota] = useState<NotaXml | null>(null)
  const [aviso, setAviso] = useState("A nota lida aparece aqui. Ela ainda não entra no estoque.")

  function lerArquivo(arquivo: File) {
    setNota(null)
    const leitor = new FileReader()
    leitor.onload = () => {
      const xml = new DOMParser().parseFromString(String(leitor.result || ""), "application/xml")
      if (xml.querySelector("parsererror")) {
        setAviso("Esse arquivo não é um XML de nota.")
        return
      }
      const detalhes = [...xml.getElementsByTagNameNS("*", "det")]
      if (detalhes.length === 0) {
        setAviso("Não achei produtos nesse XML.")
        return
      }
      const ide = xml.getElementsByTagNameNS("*", "ide")[0]
      const emit = xml.getElementsByTagNameNS("*", "emit")[0]
      setNota({
        numero: ide ? tag(ide, "nNF") : "",
        emitente: emit ? tag(emit, "xNome") : "",
        data: ide ? tag(ide, "dhEmi").slice(0, 10) : "",
        linhas: detalhes.map((detalhe) => {
          const prod = detalhe.getElementsByTagNameNS("*", "prod")[0]
          return {
            code: prod ? tag(prod, "cProd") : "",
            name: prod ? tag(prod, "xProd") : "",
            qty: prod ? tag(prod, "qCom") : "",
            price: prod ? tag(prod, "vUnCom") : "",
          }
        }),
      })
      setAviso("Leitura desta tela. A nota ainda não entra no estoque.")
    }
    leitor.readAsText(arquivo)
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page" aria-labelledby="pdv-xml-title">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-xml-title">IMPORTAR XML</h1>
          <form className="pdv-cad-filters" onSubmit={(event) => event.preventDefault()}>
            <label>
              Arquivo XML
              <input
                type="file"
                accept=".xml,text/xml,application/xml"
                onChange={(event) => {
                  const arquivo = event.target.files?.[0]
                  if (arquivo) lerArquivo(arquivo)
                }}
              />
            </label>
          </form>
          {aviso ? <p className="pdv-compra-aviso">{aviso}</p> : null}
          {nota ? (
            <>
              <p className="pdv-compra-aviso">
                {[nota.emitente, nota.numero ? `Nota ${nota.numero}` : "", nota.data].filter(Boolean).join(" · ")}
              </p>
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Produto</th>
                      <th>Qtd</th>
                      <th>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nota.linhas.map((linha, index) => (
                      <tr key={`${linha.code}-${index}`}>
                        <td>{linha.code}</td>
                        <td>{linha.name}</td>
                        <td>{linha.qty}</td>
                        <td>{linha.price}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      </section>
    </CadastroFrame>
  )
}
