import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { FileText, Mail, Printer, RotateCcw, Search, Settings, Trash2, X } from "lucide-react"
import ModalEmitirNota from "../cadastros/fiscal/ModalEmitirNota"
import { useClientAuth } from "../../../hooks/clientAuth"
import { usePdvSession } from "../dashboard/PdvShell"
import { STORE_STORAGE_KEY } from "../dashboard/mockData"
import FilterPage, { type FilterPageProps } from "../pdv/FilterPage"
import { api, parseError } from "../../../services/api"
import { listarNotasFiscais, type NotaFiscalItem } from "../../../services/fiscalApi"
import { formatMoneyRs, produtoRotulo } from "../cadastros/produtos/types"
import { carregarTextosRecibo, destinatarioAtual, destinatarioPronto, ReciboNota, type ReciboDestinatario, type TextoImpressao } from "../pdv/ReciboNota"
import { arquivoDoRecibo, baixarRecibo, pdfDoRecibo } from "../pdv/pdfRecibo"
import { emitenteDaLoja, emitenteDoRecibo } from "../pdv/emitenteLoja"
import { filterLojaSales, filtroVendaAtivo, mesAtualSaleFilters, type SaleFilters } from "./lojaSalesFilters"
import { listCatalog } from "../cadastros/catalog/catalogApi"
import { categoryFromCatalog } from "../cadastros/produtos/categoryModel"
import { DatePreset } from "../cadastros/catalog/FormBits"
import PdvOverlayModal from "../dashboard/PdvOverlayModal"
import { AVISO_ESTORNAR_VENDA } from "../cadastros/usuarios/groupEvents"
import { usePodeAlterarImeiVenda, usePodeAlterarPagamentoVenda, usePodeEstornarVenda } from "../cadastros/usuarios/useVerCusto"

const notasPorVenda = new Map<string, NotaFiscalItem[]>()
const notasPorCodigo = new Map<string, NotaFiscalItem[]>()
const ouvintesNota = new Set<() => void>()
let notasCarregadas = false
let notasEmCurso: Promise<void> | null = null

function notasAutorizadasDaVenda(sale: { id: string; code: string }) {
  const juntas = [...(notasPorVenda.get(sale.id) || []), ...(notasPorCodigo.get(sale.code) || [])]
  const mapa = new Map<string, NotaFiscalItem>()
  for (const nota of juntas) {
    if (nota.status !== "AUTORIZADA") continue
    if (nota.saleId && nota.saleId !== sale.id && nota.saleCode !== sale.code) continue
    if (!mapa.has(nota.modelo)) mapa.set(nota.modelo, nota)
  }
  return [...mapa.values()]
}

function notaDaVenda(sale: { id: string; code: string }) {
  return notasAutorizadasDaVenda(sale)[0] || null
}

function guardarNota(nota: NotaFiscalItem) {
  if (nota.status !== "AUTORIZADA") return
  const colocar = (lista: NotaFiscalItem[] | undefined) => {
    const resto = (lista || []).filter((item) => item.id !== nota.id && item.modelo !== nota.modelo)
    return [...resto, nota]
  }
  if (nota.saleId) notasPorVenda.set(nota.saleId, colocar(notasPorVenda.get(nota.saleId)))
  if (nota.saleCode) notasPorCodigo.set(nota.saleCode, colocar(notasPorCodigo.get(nota.saleCode)))
}

function avisarNotas() {
  ouvintesNota.forEach((ouvir) => ouvir())
}

function carregarNotasDasVendas() {
  if (notasCarregadas) return Promise.resolve()
  if (notasEmCurso) return notasEmCurso
  notasEmCurso = listarNotasFiscais()
    .then((notas) => {
      for (const nota of notas) guardarNota(nota)
      notasCarregadas = true
      avisarNotas()
    })
    .catch(() => {
      notasEmCurso = null
    })
  return notasEmCurso
}

// Notas fiscais não seguram a lista nem o menu: carrega quando a tela respira.
function carregarNotasDepois() {
  const rodar = () => void carregarNotasDasVendas()
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(rodar, { timeout: 2000 })
  else window.setTimeout(rodar, 800)
}

export type LojaPdvLine = {
  productId: string
  code: string
  name: string
  qty: number
  price: number
  discount: number
  serials?: string[]
  category?: string
  categoryId?: string
  seller?: string
}

export type LojaPdvPayment = {
  method: string
  amount: number
  parcelas?: number
  troca?: {
    code?: string
    name?: string
    imei?: string
    bateria?: number | null
    recolherDepois?: boolean
    recolhidoEm?: string | null
    documentoNome?: string
    documentoArquivo?: string
    documentoTipo?: string
    observacao?: string
  }
}

export type LojaPdvSale = {
  id: string
  code: string
  caixaCode: number
  caixaName: string
  status: "espera" | "finalizada" | "estornada"
  customerName: string
  sellerName: string
  notes?: string
  storeId?: string
  lojaNome?: string
  /** Pedido fechado do estoque (gestão): o detalhe vem de /backoffice/vendas-concluidas, não de pdv-vendas. */
  estoquePedido?: boolean
  lines: LojaPdvLine[]
  payments: LojaPdvPayment[]
  total: number
  received: number
  changeAmount: number
  taxaEntrega?: number
  stockPosted: boolean
  createdAt: string
  finalizedAt: string | null
}

export async function listPainelVendas() {
  const { data } = await api.get("/clients/pdv-vendas", {
    params: { painel: "1", _: Date.now() },
  })
  return {
    sales: (data.sales || []) as LojaPdvSale[],
    lojas: (data.lojas || []) as Array<{ id: string; name: string }>,
  }
}

export async function listLojaSales(status?: "espera" | "finalizada" | "estornada", storeId?: string, resumo = false) {
  const loja = (storeId || "").trim()
  const { data } = await api.get("/clients/pdv-vendas", {
    params: { ...(status ? { status } : {}), ...(loja ? { storeId: loja } : {}), ...(resumo ? { resumo: "1" } : {}), _t: Date.now() },
  })
  const rows = (data.sales || []) as LojaPdvSale[]
  if (!loja) return rows
  return rows.filter((sale) => {
    const marcada = (sale.storeId || "").trim()
    return !marcada || marcada === loja
  })
}

type PedidoEstoque = {
  id?: string
  lines?: unknown
  address?: { nome?: string }
  total?: number
  observacao?: string
  createdAt?: string
  closedAt?: string | null
  estornada?: boolean
  dispatchStatus?: string
  conference?: { imeis?: string[] }
  client?: { name?: string; storeName?: string } | null
}

function pedidoEnviado(status?: string) {
  return status === "ENVIADO" || status === "CONFERIDO"
}

function textoPedido(value: unknown) {
  return String(value ?? "").trim()
}

function linhasDoPedido(value: unknown): LojaPdvLine[] {
  const lista = Array.isArray(value) ? value : []
  return lista.map((item, index) => {
    const line = (item || {}) as { id?: string; code?: string; name?: string; qty?: number; price?: number; discount?: number; category?: string; imeis?: string[]; serials?: string[] }
    const serials = [...(line.serials || []), ...(line.imeis || [])].map((serial) => textoPedido(serial)).filter(Boolean)
    return {
      productId: textoPedido(line.id) || `${textoPedido(line.code)}-${index}`,
      code: textoPedido(line.code),
      name: textoPedido(line.name) || "—",
      qty: Number(line.qty) || 0,
      price: Number(line.price) || 0,
      discount: Number(line.discount) || 0,
      category: textoPedido(line.category),
      serials: [...new Set(serials)],
    }
  })
}

function vendaDoEstoque(order: PedidoEstoque): LojaPdvSale | null {
  const id = textoPedido(order.id)
  if (!id) return null
  const lines = linhasDoPedido(order.lines)
  const imeisConferencia = (order.conference?.imeis || []).map((imei) => textoPedido(imei)).filter(Boolean)
  if (imeisConferencia.length && lines.every((line) => !(line.serials || []).length)) {
    let pos = 0
    for (const line of lines) {
      const vagas = Math.max(0, Math.floor(Number(line.qty) || 0))
      line.serials = imeisConferencia.slice(pos, pos + vagas)
      pos += vagas
    }
  }
  const total = Number(order.total) || lines.reduce((soma, line) => soma + line.qty * Math.max(0, line.price - line.discount), 0)
  const lojista = textoPedido(order.client?.storeName) || textoPedido(order.client?.name) || textoPedido(order.address?.nome)
  return {
    id,
    code: id.slice(0, 8).toUpperCase() || "—",
    caixaCode: 0,
    caixaName: "Estoque",
    status: order.estornada ? "estornada" : pedidoEnviado(order.dispatchStatus) ? "finalizada" : "espera",
    customerName: lojista || "Consumidor final",
    sellerName: textoPedido(order.client?.name),
    lojaNome: "Estoque",
    estoquePedido: true,
    notes: textoPedido(order.observacao),
    lines,
    payments: [],
    total,
    received: total,
    changeAmount: 0,
    stockPosted: true,
    createdAt: textoPedido(order.createdAt),
    finalizedAt: textoPedido(order.closedAt) || null,
  }
}

function ehPedidoEstoque(sale: LojaPdvSale) {
  // Cache antigo da sessão pode não ter a marca; caixa/loja "Estoque" só vem do pedido da gestão.
  return sale.estoquePedido === true || (sale.caixaName === "Estoque" && sale.lojaNome === "Estoque")
}

export async function listVendasGestao(status?: "espera" | "finalizada" | "estornada") {
  const { data } = await api.get("/backoffice/vendas-concluidas", { params: { _t: Date.now() } })
  const estoque = ((data.orders || []) as PedidoEstoque[]).map(vendaDoEstoque).filter((sale): sale is LojaPdvSale => Boolean(sale))
  const doEstoque = estoque.filter((sale) => !status || sale.status === status)
  return doEstoque.sort((a, b) => {
    const da = new Date(a.finalizedAt || a.createdAt).getTime()
    const db = new Date(b.finalizedAt || b.createdAt).getTime()
    return db - da
  })
}

function when(value?: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  const dia = date.toLocaleDateString("pt-BR")
  const hora = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
  return `${dia} ${hora}`
}

function aparelhoDaTroca(pay: LojaPdvPayment) {
  const troca = pay.troca
  if (!troca) return ""
  const nome = [troca.code, troca.name].filter(Boolean).join(" ").trim()
  const imei = troca.imei ? `IMEI ${troca.imei}` : ""
  const pendente = troca.recolherDepois && !troca.recolhidoEm ? "a recolher" : ""
  return [nome, imei, pendente].filter(Boolean).join(" · ")
}

function payText(sale: LojaPdvSale) {
  if (!sale.payments.length) return "—"
  return sale.payments.map((pay) => {
    const label = pay.parcelas && pay.parcelas > 1 ? `${pay.method} ${pay.parcelas}x` : pay.method
    const aparelho = aparelhoDaTroca(pay)
    return aparelho ? `${label} ${formatMoneyRs(pay.amount)} (${aparelho})` : `${label} ${formatMoneyRs(pay.amount)}`
  }).join(" · ")
}

export function SaleDetailPanel({ sale, onClose }: { sale: LojaPdvSale; emitente?: Emitente; onClose: () => void }) {
  const [atual, setAtual] = useState(sale)
  const [cliente, setCliente] = useState<ReciboDestinatario>({ nome: sale.customerName || "Consumidor final" })
  const [docUrl, setDocUrl] = useState("")
  const [docTipo, setDocTipo] = useState("")
  const [docErro, setDocErro] = useState("")
  const [imeiErro, setImeiErro] = useState("")
  const [salvandoImei, setSalvandoImei] = useState("")
  const [imeisLivres, setImeisLivres] = useState<Record<string, string[]>>({})
  const [pagErro, setPagErro] = useState("")
  const [salvandoPag, setSalvandoPag] = useState(-1)
  const podePagamento = usePodeAlterarPagamentoVenda()
  const podeImei = usePodeAlterarImeiVenda()
  const concluida = atual.status === "finalizada"
  const editaPagamento = concluida && podePagamento === true
  const editaImei = !ehPedidoEstoque(atual) && (!concluida || podeImei === true)
  const docsTroca = atual.payments.filter((pay) => pay.troca?.documentoArquivo)

  useEffect(() => {
    setAtual(sale)
    setImeiErro("")
    if (!sale.id || ehPedidoEstoque(sale)) return
    let vivo = true
    api.get(`/clients/pdv-vendas/${sale.id}`)
      .then(({ data }) => {
        if (vivo && data?.sale) setAtual(data.sale)
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [sale])

  useEffect(() => {
    const ids = [...new Set(atual.lines.map((line) => line.productId).filter(Boolean))]
    if (!atual.id || !ids.length || atual.status === "estornada" || ehPedidoEstoque(atual)) return
    let vivo = true
    Promise.all(ids.map(async (id) => {
      try {
        const { data } = await api.get(`/clients/products/${id}/imeis`, { params: { exceto: atual.id } })
        const lista = Array.isArray(data?.imeis) ? data.imeis.map((item: unknown) => String(item || "").trim()).filter((item: string) => item.length >= 8) : []
        return [id, lista] as const
      } catch {
        return [id, [] as string[]] as const
      }
    })).then((pares) => {
      if (!vivo) return
      const mapa: Record<string, string[]> = {}
      for (const [id, lista] of pares) mapa[id] = lista
      setImeisLivres(mapa)
    })
    return () => { vivo = false }
  }, [atual.id, atual.status, atual.lines])

  async function gravarImei(lineIndex: number, serialIndex: number, valor: string, anterior: string) {
    const imei = valor.trim().toUpperCase().replace(/\s+/g, "")
    const antes = (anterior || "").trim().toUpperCase().replace(/\s+/g, "")
    if (!imei || imei === antes) return
    const chave = `${lineIndex}:${serialIndex}`
    setSalvandoImei(chave)
    setImeiErro("")
    try {
      const { data } = await api.put(`/clients/pdv-vendas/${atual.id}/imei`, { lineIndex, serialIndex, imei })
      if (data.sale) setAtual(data.sale)
    } catch (err) {
      setImeiErro(parseError(err).friend || "Não foi possível trocar o IMEI.")
    } finally {
      setSalvandoImei("")
    }
  }

  async function gravarPagamento(index: number, method: string, parcelas: number) {
    setSalvandoPag(index)
    setPagErro("")
    try {
      const payments = atual.payments.map((pay, pos) => pos === index
        ? { method, parcelas }
        : { method: pay.method, parcelas: pay.parcelas || 1 })
      const { data } = await api.put(`/clients/pdv-vendas/${atual.id}/pagamento`, { payments })
      if (data.sale) setAtual(data.sale)
    } catch (err) {
      setPagErro(parseError(err).friend || "Não foi possível alterar a forma de pagamento.")
    } finally {
      setSalvandoPag(-1)
    }
  }

  useEffect(() => {
    return () => {
      if (docUrl) URL.revokeObjectURL(docUrl)
    }
  }, [docUrl])

  async function abrirDocumento(arquivo: string) {
    setDocErro("")
    try {
      const { data } = await api.get(`/clients/pdv-vendas/troca-documento/${arquivo}`, { responseType: "blob" })
      const blob = data as Blob
      const url = URL.createObjectURL(blob)
      setDocUrl((atual) => {
        if (atual) URL.revokeObjectURL(atual)
        return url
      })
      setDocTipo(blob.type || "")
    } catch (err) {
      setDocErro(parseError(err).friend || "Não foi possível abrir o documento.")
    }
  }

  useEffect(() => {
    let vivo = true
    destinatarioAtual(atual.customerName || "").then((achou) => {
      if (vivo) setCliente(achou)
    })
    return () => {
      vivo = false
    }
  }, [atual.id, atual.customerName])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const qtd = atual.lines.reduce((soma, line) => soma + line.qty, 0)
  const bruto = atual.lines.reduce((soma, line) => soma + line.qty * line.price, 0)
  const desconto = atual.lines.reduce((soma, line) => soma + Math.max(0, line.discount) * line.qty, 0)
  const cidade = [cliente.cidade, cliente.uf].filter(Boolean).join(" - ")

  return (
    <div className="pdv-caixa-confirm venda-popup-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) event.preventDefault() }}>
      <div
        className="pdv-caixa-confirm-card venda-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="loja-venda-detail-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="venda-popup-head">
          <button className="venda-popup-ico" type="button" aria-label="Imprimir" onClick={() => window.print()}>
            <Printer size={16} />
          </button>
          <h2 id="loja-venda-detail-title">VENDA Nº {atual.code}</h2>
          <p>ABERTURA: {when(atual.createdAt)}</p>
          <p>ATUALIZOU: {when(atual.finalizedAt || atual.createdAt)}</p>
          <button className="venda-popup-ico" type="button" aria-label="Fechar" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <section className="venda-popup-cliente">
          <p className="largo"><span>Nome</span><b>{cliente.nome || atual.customerName || ""}</b></p>
          <p><span>CPF</span><b>{cliente.documento || ""}</b></p>
          <p><span>RG</span><b></b></p>
          <p className="largo"><span>Endereço</span><b>{cliente.endereco || ""}</b></p>
          <p><span>CEP</span><b>{cliente.cep || ""}</b></p>
          <p className="venda-popup-vazio" aria-hidden="true" />
          <p className="largo"><span>Cidade</span><b>{cidade}</b></p>
          <p><span>Fone</span><b>{cliente.telefone || ""}</b></p>
          <p><span>E-mail</span><b>{cliente.email || ""}</b></p>
        </section>

        <div className="venda-popup-grade">
          <table className="venda-popup-itens">
            <thead>
              <tr>
                <th>Cód.</th>
                <th>Produto</th>
                <th>Vend.</th>
                <th className="num">Valor orig.</th>
                <th className="num">Valor unit.</th>
                <th className="num">Qtd</th>
                <th className="num">Valor</th>
                <th className="num">Desc.</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {atual.lines.map((line, index) => {
                const unitario = Math.max(0, line.price - Math.max(0, line.discount))
                const brutoLinha = line.qty * line.price
                const descLinha = Math.max(0, line.discount) * line.qty
                const total = line.qty * unitario
                return (
                  <tr key={`${line.productId}-${index}`}>
                    <td className="cod">{line.code || ""}</td>
                    <td className="prod">
                      {line.name}
                      <div className="venda-popup-imeis">
                        {Array.from({ length: Math.max(1, Math.floor(Number(line.qty) || 1)) }, (_, serialIndex) => {
                          const anterior = ((line.serials || [])[serialIndex] || "").trim()
                          const chave = `${index}:${serialIndex}`
                          const ocupados = new Set(
                            atual.lines.flatMap((item, linha) => (item.serials || []).map((serial, pos) => (
                              linha === index && pos === serialIndex ? "" : serial.trim()
                            ))).filter(Boolean),
                          )
                          const opcoes = [...new Set([anterior, ...(imeisLivres[line.productId] || [])].filter((item) => item && !ocupados.has(item)))]
                          return (
                            <label key={chave} className="venda-popup-imei">
                              <span>IMEI</span>
                              <select
                                value={anterior}
                                disabled={atual.status === "estornada" || !editaImei || salvandoImei === chave || (!anterior && !opcoes.length)}
                                onChange={(event) => void gravarImei(index, serialIndex, event.target.value, anterior)}
                              >
                                <option value="">{opcoes.length || anterior ? "Selecione" : "Nenhum no estoque"}</option>
                                {opcoes.map((imei) => <option key={imei} value={imei}>{imei}</option>)}
                              </select>
                            </label>
                          )
                        })}
                      </div>
                    </td>
                    <td>{atual.sellerName || ""}</td>
                    <td className="num">{formatMoneyRs(line.price)}</td>
                    <td className="num">{formatMoneyRs(unitario)}</td>
                    <td className="num">{line.qty}</td>
                    <td className="num">{formatMoneyRs(brutoLinha)}</td>
                    <td className="num">{line.discount < 0 ? `+ ${formatMoneyRs(-line.discount)}` : formatMoneyRs(descLinha)}</td>
                    <td className="num">{formatMoneyRs(total)}</td>
                  </tr>
                )
              })}
              {atual.taxaEntrega && atual.taxaEntrega > 0 ? (
                <tr>
                  <td />
                  <td className="prod">Taxa de entrega</td>
                  <td />
                  <td />
                  <td className="num">{formatMoneyRs(atual.taxaEntrega)}</td>
                  <td className="num">1</td>
                  <td className="num">{formatMoneyRs(atual.taxaEntrega)}</td>
                  <td className="num">{formatMoneyRs(0)}</td>
                  <td className="num">{formatMoneyRs(atual.taxaEntrega)}</td>
                </tr>
              ) : null}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Total</td>
                <td className="num">{qtd}</td>
                <td className="num">{formatMoneyRs(bruto)}</td>
                <td className="num">{formatMoneyRs(desconto)}</td>
                <td className="num">{formatMoneyRs(atual.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {imeiErro ? <p className="venda-popup-imei-erro">{imeiErro}</p> : null}

        <section className="venda-popup-totais">
          <h3>TOTAIS</h3>
          <div>
            <p><span>Total sem desconto</span><strong>{formatMoneyRs(bruto)}</strong></p>
            <p><span>Total descontos</span><strong>{formatMoneyRs(desconto)}</strong></p>
            <p><span>Total outras despesas</span><strong>{formatMoneyRs(0)}</strong></p>
            <p><span>Taxa de entrega</span><strong>{formatMoneyRs(atual.taxaEntrega || 0)}</strong></p>
            <p><span>Total seguro</span><strong>{formatMoneyRs(0)}</strong></p>
            <p><span>Total itens</span><strong>{qtd}</strong></p>
            <p><span>Total desconto tabela de preço</span><strong>{formatMoneyRs(0)}</strong></p>
            <p className="venda-popup-grande"><span>Total da Venda</span><strong>{formatMoneyRs(atual.total)}</strong></p>
          </div>
          {atual.payments.some((pay) => /troca/i.test(pay.method) || pay.troca) ? (
            <div className="venda-popup-troca">
              {atual.payments.map((pay, index) => {
                if (!/troca/i.test(pay.method) && !pay.troca) return null
                const aparelho = aparelhoDaTroca(pay)
                const pendente = Boolean(pay.troca?.recolherDepois && !pay.troca?.recolhidoEm)
                return (
                  <p key={`troca-${index}`}>
                    <span>{pendente ? "Troca a recolher" : "Aparelho da troca"}</span>
                    <strong>{aparelho || "Esta troca não tem o aparelho gravado."}</strong>
                    <b>{formatMoneyRs(pay.amount)}</b>
                  </p>
                )
              })}
            </div>
          ) : null}
          {atual.payments.length ? (
            <div className="venda-popup-pag">
              <span>Pagamento</span>
              {editaPagamento ? (
                <span className="venda-popup-pag-formas">
                  {atual.payments.map((pay, index) => {
                    const ehTroca = Boolean(pay.troca) || /troca/i.test(pay.method)
                    const opcoes = [...new Set([pay.method, "Dinheiro", "PIX", "Cartão", "Cartão de crédito", "Cartão de débito", "Transferência", "Boleto"].filter(Boolean))]
                    return (
                      <span key={`pag-${index}`} className="venda-popup-pag-forma">
                        <select
                          aria-label="Forma de pagamento"
                          value={pay.method}
                          disabled={ehTroca || salvandoPag === index}
                          onChange={(event) => void gravarPagamento(index, event.target.value, pay.parcelas || 1)}
                        >
                          {opcoes.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
                        </select>
                        <select
                          aria-label="Parcelas"
                          value={pay.parcelas || 1}
                          disabled={ehTroca || salvandoPag === index}
                          onChange={(event) => void gravarPagamento(index, pay.method, Number(event.target.value) || 1)}
                        >
                          {Array.from({ length: 24 }, (_, pos) => pos + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
                        </select>
                        <strong>{formatMoneyRs(pay.amount)}</strong>
                      </span>
                    )
                  })}
                </span>
              ) : <strong>{payText(atual)}</strong>}
              {atual.changeAmount > 0 ? <span>Troco {formatMoneyRs(atual.changeAmount)}</span> : null}
              {pagErro ? <small className="venda-popup-imei-erro">{pagErro}</small> : null}
            </div>
          ) : null}
          {docsTroca.length ? (
            <div className="venda-popup-doc">
              {docsTroca.map((pay, index) => (
                <p key={`${pay.troca?.documentoArquivo}-${index}`}>
                  <span>Documento da troca</span>
                  {pay.troca?.documentoArquivo ? (
                    <button type="button" onClick={() => void abrirDocumento(pay.troca?.documentoArquivo || "")}>Ver documento</button>
                  ) : null}
                </p>
              ))}
              {docErro ? <small>{docErro}</small> : null}
              {docUrl && docTipo.startsWith("image/") ? <img src={docUrl} alt="Documento de quem entregou a troca" /> : null}
              {docUrl && !docTipo.startsWith("image/") ? <a href={docUrl} target="_blank" rel="noreferrer">Abrir documento</a> : null}
            </div>
          ) : null}
        </section>
        {atual.notes?.trim() ? <p className="venda-popup-obs"><b>Observação.</b> {atual.notes}</p> : null}
      </div>
    </div>
  )
}

type Emitente = {
  name: string
  document: string
  phone: string
  address: string
  city: string
}

type GearAnchor = {
  top: number
  bottom: number
  right: number
  up: boolean
}

const EMITENTE_VAZIO: Emitente = { name: "", document: "", phone: "", address: "", city: "" }

export function gearAnchor(button: HTMLButtonElement | null): GearAnchor {
  const rect = button?.getBoundingClientRect()
  if (!rect) return { top: 80, bottom: 80, right: 16, up: false }
  const menuHeight = 228
  const up = rect.bottom + 8 + menuHeight > window.innerHeight && rect.top > menuHeight
  return {
    top: rect.bottom + 6,
    bottom: window.innerHeight - rect.top + 6,
    right: Math.max(8, window.innerWidth - rect.right),
    up,
  }
}

function textoDaVenda(sale: LojaPdvSale) {
  const itens = sale.lines.map((line) => {
    const total = line.qty * Math.max(0, line.price - line.discount)
    return `${line.qty}x ${produtoRotulo(line.code, line.name)}  ${formatMoneyRs(total)}`
  }).join("\n")
  const pags = sale.payments.map((pay) => {
    const label = pay.parcelas && pay.parcelas > 1 ? `${pay.method} ${pay.parcelas}x` : pay.method
    const troca = pay.troca ? `  ${pay.troca.code ? `Cód. ${pay.troca.code} ` : ""}${pay.troca.name || ""}${pay.troca.imei ? `  IMEI ${pay.troca.imei}` : ""}` : ""
    return `${label}  ${formatMoneyRs(pay.amount)}${troca}`
  }).join("\n")
  return [
    `Venda ${sale.code}`,
    `Cliente: ${sale.customerName}`,
    `Data: ${when(sale.finalizedAt || sale.createdAt)}`,
    sale.sellerName ? `Vendedor: ${sale.sellerName}` : null,
    "",
    "Itens",
    itens || "—",
    sale.taxaEntrega && sale.taxaEntrega > 0 ? `Taxa de entrega  ${formatMoneyRs(sale.taxaEntrega)}` : null,
    "",
    "Pagamento",
    pags || "—",
    "",
    `Total: ${formatMoneyRs(sale.total)}`,
    sale.notes?.trim() ? `Obs.: ${sale.notes.trim()}` : null,
  ].filter((line): line is string => line != null).join("\n")
}

function FolhaVenda({ sale, emitente, recibo, cupom, lines, destinatario, textos }: { sale: LojaPdvSale; emitente: Emitente; recibo?: Emitente; cupom: boolean; lines: LojaPdvLine[]; destinatario: ReciboDestinatario; textos: TextoImpressao[] }) {
  const data = when(sale.finalizedAt || sale.createdAt)
  const loja = emitente.name || "Loja"
  const daNota = recibo?.name || recibo?.document ? recibo : emitente
  if (cupom) {
    return (
      <article className="nf-cupom-body">
        <strong className="nf-cupom-loja">{loja}</strong>
        <p className="nf-cupom-meta">Cupom {sale.code}</p>
        <p className="nf-cupom-meta">{data}{sale.sellerName ? ` · ${sale.sellerName}` : ""}</p>
        <p className="nf-cupom-cli">Cliente: {sale.customerName || "Consumidor final"}</p>
        <ul>
          {lines.map((line, index) => (
            <li key={`${line.productId}-${index}`}>
              <span>{line.qty}x {produtoRotulo(line.code, line.name)}</span>
              <span>{formatMoneyRs(line.qty * Math.max(0, line.price - line.discount))}</span>
            </li>
          ))}
          {sale.taxaEntrega && sale.taxaEntrega > 0 ? (
            <li>
              <span>Taxa de entrega</span>
              <span>{formatMoneyRs(sale.taxaEntrega)}</span>
            </li>
          ) : null}
        </ul>
        <ul className="nf-cupom-pag">
          {sale.payments.map((pay, index) => (
            <li key={`${pay.method}-${index}`}>
              <span>
                {pay.parcelas && pay.parcelas > 1 ? `${pay.method} ${pay.parcelas}x` : pay.method}
                {pay.troca ? ` · ${[pay.troca.name, pay.troca.imei ? `IMEI ${pay.troca.imei}` : ""].filter(Boolean).join(" · ")}` : ""}
              </span>
              <span>{formatMoneyRs(pay.amount)}</span>
            </li>
          ))}
        </ul>
        <p className="nf-cupom-total"><span>Total</span><span>{formatMoneyRs(sale.total)}</span></p>
        {sale.changeAmount > 0 ? <p className="nf-cupom-total"><span>Troco</span><span>{formatMoneyRs(sale.changeAmount)}</span></p> : null}
        <em>Obrigado pela preferência.</em>
      </article>
    )
  }
  return (
    <ReciboNota
      codigo={sale.code}
      data={data}
      emitente={daNota}
      destinatario={destinatario}
      vendedor={sale.sellerName}
      notas={sale.notes || ""}
      lines={lines}
      payments={sale.payments}
      total={sale.total}
      received={sale.received}
      changeAmount={sale.changeAmount}
      taxaEntrega={sale.taxaEntrega || 0}
      textos={textos}
    />
  )
}

export function SaleActionsMenu({
  sale,
  anchor,
  emitente,
  emitentePronto,
  onClose,
  onNotice,
  onChanged,
}: {
  sale: LojaPdvSale
  anchor: GearAnchor
  emitente: Emitente
  emitentePronto: boolean
  onClose: () => void
  onNotice: (text: string) => void
  onChanged?: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const gestao = useLocation().pathname.startsWith("/gestao")
  const podeEstornar = usePodeEstornarVenda()
  const [busy, setBusy] = useState(false)
  const [modalNota, setModalNota] = useState(false)
  const [clienteNota, setClienteNota] = useState<ReciboDestinatario | null>(() => destinatarioPronto(sale.customerName) || null)
  const [abrindoNota, setAbrindoNota] = useState(false)
  const [notaPronta, setNotaPronta] = useState<NotaFiscalItem | null>(() => notaDaVenda(sale))
  const [slip, setSlip] = useState<null | "recibo" | "cupom">(null)
  const [reciboMontado, setReciboMontado] = useState(true)
  const reciboArquivo = useRef<File | null>(null)
  const reciboEspera = useRef<Promise<File | null> | null>(null)
  const [destinatario, setDestinatario] = useState<ReciboDestinatario>(() => destinatarioPronto(sale.customerName) || { nome: sale.customerName })
  const [textosNota, setTextosNota] = useState<TextoImpressao[]>([])
  const [linhasNota, setLinhasNota] = useState(sale.lines)
  const [emitenteNota, setEmitenteNota] = useState(emitente)
  const [reciboNota, setReciboNota] = useState(emitente)
  const fecharRef = useRef(onClose)
  fecharRef.current = onClose

  async function abrirImpressao(kind: "recibo" | "cupom") {
    const venda = sale.lines.length ? sale : await api.get(`/clients/pdv-vendas/${sale.id}`).then(({ data }) => (data?.sale || sale) as LojaPdvSale).catch(() => sale)
    const [linhas, loja] = await Promise.all([
      Promise.all(venda.lines.map(async (line) => {
        if (line.category?.trim()) return line
        try {
          const { data } = await api.get(`/clients/products/${line.productId}`)
          const category = String((data.product as { category?: string } | undefined)?.category || "")
          return category ? { ...line, category } : line
        } catch {
          return line
        }
      })),
      buscarEmitente("").catch(() => ({ emitente: emitentePronto ? emitente : EMITENTE_VAZIO, recibo: emitente, nome: emitente.name })),
    ])
    setLinhasNota(linhas)
    setEmitenteNota(loja.emitente.name ? loja.emitente : emitente)
    setReciboNota(loja.recibo?.name || loja.recibo?.document || loja.recibo?.address || loja.recibo?.phone ? loja.recibo : (loja.emitente.name ? loja.emitente : emitente))
    setDestinatario(await destinatarioAtual(sale.customerName, "", sale.storeId || ""))
    setTextosNota(await carregarTextosRecibo().catch(() => []))
    setSlip(kind)
  }

  useEffect(() => {
    if (gestao || sale.status !== "finalizada") {
      setNotaPronta(null)
      return
    }
    const aplicar = () => setNotaPronta(notaDaVenda(sale))
    aplicar()
    ouvintesNota.add(aplicar)
    carregarNotasDepois()
    return () => {
      ouvintesNota.delete(aplicar)
    }
  }, [gestao, sale.id, sale.code, sale.status])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  useEffect(() => {
    let vivo = true
    void Promise.all([
      Promise.all(sale.lines.map(async (line) => {
        if (line.category?.trim()) return line
        try {
          const { data } = await api.get(`/clients/products/${line.productId}`)
          const category = String((data.product as { category?: string } | undefined)?.category || "")
          return category ? { ...line, category } : line
        } catch {
          return line
        }
      })),
      buscarEmitente("").catch(() => ({ emitente: emitentePronto ? emitente : EMITENTE_VAZIO, recibo: emitente, nome: emitente.name })),
      destinatarioAtual(sale.customerName, "", sale.storeId || ""),
      carregarTextosRecibo().catch(() => [] as TextoImpressao[]),
    ]).then(([linhas, loja, pessoa, textos]) => {
      if (!vivo) return
      setLinhasNota(linhas)
      setEmitenteNota(loja.emitente.name ? loja.emitente : emitente)
      setReciboNota(loja.recibo?.name || loja.recibo?.document || loja.recibo?.address || loja.recibo?.phone ? loja.recibo : (loja.emitente.name ? loja.emitente : emitente))
      setDestinatario(pessoa)
      setTextosNota(textos)
      setReciboMontado(true)
    })
    return () => { vivo = false }
  }, [sale.id, sale.code, sale.customerName, sale.storeId, sale.lines, emitente, emitentePronto])

  useEffect(() => {
    if (!reciboMontado || slip || !linhasNota.length) return
    let vivo = true
    let espera: Promise<File | null> | null = null
    const gerar = () => {
      if (!vivo) return
      espera = pdfDoRecibo().then((blob) => {
        if (!vivo || !blob) return reciboArquivo.current
        const file = arquivoDoRecibo(blob, sale.code)
        reciboArquivo.current = file
        return file
      }).catch(() => reciboArquivo.current)
      reciboEspera.current = espera
    }
    // O menu abre primeiro; o PDF do recibo gera depois, sem travar a tela.
    const timer = window.setTimeout(gerar, 350)
    return () => { vivo = false; window.clearTimeout(timer) }
  }, [reciboMontado, slip, sale.code, destinatario, linhasNota, emitenteNota, textosNota])

  useEffect(() => {
    if (slip !== "recibo") return
    const node = document.querySelector(".nf-print")
    if (!node) return
    const frame = document.createElement("iframe")
    frame.setAttribute("aria-hidden", "true")
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0"
    document.body.appendChild(frame)
    const doc = frame.contentDocument
    const win = frame.contentWindow
    if (!doc || !win) {
      frame.remove()
      return
    }
    const folhas = [...document.querySelectorAll("link[rel='stylesheet']")].map((folha) => (folha as HTMLLinkElement).href).filter(Boolean)
    const estilos = [...document.querySelectorAll("style")].map((folha) => folha.textContent || "").join("\n")
    const ajuste = `@page { size: A4; margin: 6mm; }
      html, body { margin: 0; padding: 0; background: #fff; color: #000; height: auto; }
      body * { visibility: visible !important; }
      .cx-print, .nf-print, .nf-print:not(.nf-cupom) {
        display: block !important; position: static !important; top: auto !important; left: auto !important;
        width: auto !important; height: auto !important; margin: 0 !important; padding: 0 !important; overflow: visible !important;
      }
      .nf-canhoto { padding: 2px 4px 2px !important; margin: 0 0 3px !important; }
      .nf-canhoto > p { margin: 0 0 2.5mm !important; font-size: 7.5px !important; line-height: 1.15 !important; }`
    doc.open()
    doc.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title></title>${folhas.map((href) => `<link rel="stylesheet" href="${href}">`).join("")}<style>${estilos}</style><style>${ajuste}</style></head><body>${node.outerHTML}</body></html>`)
    doc.close()
    const done = () => {
      frame.remove()
      setSlip(null)
      fecharRef.current()
    }
    win.addEventListener("afterprint", done)
    const timer = window.setTimeout(() => win.print(), 280)
    return () => {
      window.clearTimeout(timer)
      win.removeEventListener("afterprint", done)
      frame.remove()
    }
  }, [slip])

  useEffect(() => {
    if (slip !== "cupom") return
    const node = document.querySelector(".nf-print")
    if (!node) return
    const frame = document.createElement("iframe")
    frame.setAttribute("aria-hidden", "true")
    frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0"
    document.body.appendChild(frame)
    const doc = frame.contentDocument
    const win = frame.contentWindow
    if (!doc || !win) {
      frame.remove()
      return
    }
    const page = `@page { size: 80mm auto; margin: 2mm; }
      html, body { margin: 0; padding: 0; background: #fff; color: #111; }
      .nf-print { display: block; position: static; width: 72mm; margin: 0 auto; padding: 0; color: #111; background: #fff; }
      .nf-cupom-body { width: 72mm; margin: 0 auto; font-family: Arial, sans-serif; font-size: 12px; line-height: 1.35; color: #111; }
      .nf-cupom-loja { display: block; margin: 0 0 2px; text-align: center; font-size: 13px; font-weight: 800; text-transform: uppercase; }
      .nf-cupom-meta, .nf-cupom-cli { display: block; margin: 0; text-align: center; }
      .nf-cupom-body ul { list-style: none; margin: 6px 0; padding: 6px 0; border-top: 1px dashed #111; border-bottom: 1px dashed #111; }
      .nf-cupom-body li, .nf-cupom-total { display: flex; justify-content: space-between; gap: 8px; margin: 0 0 3px; }
      .nf-cupom-pag { border-bottom: 0; margin-bottom: 0; padding-bottom: 0; }
      .nf-cupom-total { margin-top: 4px; font-size: 14px; font-weight: 800; }
      .nf-cupom-body em { display: block; margin: 10px 0 0; text-align: center; font-style: normal; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
      @media print {
        @page { size: 80mm auto; margin: 2mm; }
        html, body { width: 76mm; margin: 0; }
        .nf-print, .nf-print.nf-cupom { position: static !important; top: auto !important; left: auto !important; width: 72mm !important; margin: 0 auto !important; }
      }`
    doc.open()
    doc.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title></title><style>${page}</style></head><body>${node.outerHTML}</body></html>`)
    doc.close()
    const done = () => {
      frame.remove()
      setSlip(null)
      fecharRef.current()
    }
    win.addEventListener("afterprint", done)
    const timer = window.setTimeout(() => win.print(), 180)
    return () => {
      window.clearTimeout(timer)
      win.removeEventListener("afterprint", done)
      frame.remove()
    }
  }, [slip])

  const [enviandoWhats, setEnviandoWhats] = useState(false)

  async function whatsapp() {
    if (enviandoWhats) return
    const numeroDe = (telefone?: string) => {
      const digitos = (telefone || "").replace(/\D/g, "")
      if (digitos.startsWith("55") && digitos.length >= 12) return digitos
      if (digitos.length >= 10 && digitos.length <= 11) return `55${digitos}`
      return ""
    }
    // Telefone já conhecido e inválido: avisa sem abrir nada.
    if (destinatario.telefone && !numeroDe(destinatario.telefone)) {
      onNotice("Esse cliente não tem telefone válido no cadastro. Confira o cadastro para enviar o recibo pelo WhatsApp.")
      return
    }
    // Abre a janela já no clique para o navegador não bloquear; o destino
    // final é a conversa do cliente, nunca a escolha de contato.
    const janela = window.open("", "_blank")
    setEnviandoWhats(true)
    try {
      const pessoa = destinatario.telefone
        ? destinatario
        : await destinatarioAtual(sale.customerName, "", sale.storeId || "").catch(() => destinatario)
      if (pessoa !== destinatario) setDestinatario(pessoa)
      const numero = numeroDe(pessoa.telefone)
      if (!numero) {
        janela?.close()
        onNotice("Esse cliente não tem telefone cadastrado. Cadastre o telefone para enviar o recibo pelo WhatsApp.")
        return
      }
      const file = reciboArquivo.current || (await Promise.resolve(reciboEspera.current).catch(() => null)) || reciboArquivo.current
      if (!file) {
        janela?.close()
        onNotice("O PDF do recibo ainda está sendo gerado. Clique de novo.")
        return
      }
      const pdf = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "")
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      const { data } = await api.post("/clients/pdv-vendas/recibo-link", { codigo: sale.code, pdf })
      const nome = (pessoa.nome || sale.customerName || "").trim()
      const loja = reciboNota.name || emitenteNota.name || emitente.name
      const texto = [
        nome && nome.toLocaleUpperCase("pt-BR") !== "CONSUMIDOR FINAL" ? `Olá, ${nome}!` : "Olá!",
        `Segue o recibo da sua compra${loja ? ` na ${loja}` : ""}.`,
        `Venda ${sale.code} · Total ${formatMoneyRs(sale.total)}`,
        `Recibo em PDF: ${data.url}`,
      ].join("\n")
      const destino = `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`
      if (janela) janela.location.href = destino
      else window.location.href = destino
      onClose()
    } catch {
      janela?.close()
      onNotice("Não consegui gerar o link do recibo. Tente de novo.")
    } finally {
      setEnviandoWhats(false)
    }
  }

  async function estornar() {
    if (podeEstornar !== true) return
    if (!window.confirm(`Estornar a venda ${sale.code}? O estoque volta para a loja.`)) return
    setBusy(true)
    try {
      await api.delete(`/clients/pdv-vendas/${sale.id}`)
      onNotice(`Venda ${sale.code} estornada. O estoque voltou para a loja.`)
      onChanged?.()
      onClose()
    } catch (err) {
      onNotice(parseError(err).friend || AVISO_ESTORNAR_VENDA)
    } finally {
      setBusy(false)
    }
  }

  function abrirNota() {
    if (abrindoNota) return
    setAbrindoNota(true)
    void Promise.all([carregarNotasDasVendas(), destinatarioAtual(sale.customerName)])
      .then(([, pessoa]) => {
        setClienteNota(pessoa)
        setModalNota(true)
      })
      .finally(() => setAbrindoNota(false))
  }

  async function email() {
    const pessoa = reciboMontado || destinatario.email
      ? destinatario
      : await destinatarioAtual(sale.customerName, "", sale.storeId || "").catch(() => destinatario)
    const para = (pessoa.email || "").trim()
    if (!para) {
      onNotice("Esse cliente não tem e-mail no cadastro.")
      return
    }
    const file = reciboArquivo.current
    if (!file) {
      onNotice("O PDF do recibo ainda está sendo gerado. Clique de novo.")
      return
    }
    try {
      const pdf = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "")
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
      })
      await api.post("/clients/pdv-vendas/recibo-email", {
        email: para,
        nome: sale.customerName,
        codigo: sale.code,
        pdf,
      })
      onNotice(`Recibo em PDF enviado para ${para}.`)
      onClose()
    } catch (err) {
      baixarRecibo(file)
      onNotice(parseError(err).friend || "Não foi possível enviar. O PDF do recibo foi baixado.")
    }
  }

  return (
    <>
      <button className="venda-gear-backdrop" type="button" aria-label="Fechar menu" onClick={onClose} />
      <div
        ref={box}
        className="venda-gear-menu"
        role="menu"
        aria-label={`Ações da venda ${sale.code}`}
        style={anchor.up ? { bottom: anchor.bottom, right: anchor.right } : { top: anchor.top, right: anchor.right }}
      >
        <button className="venda-gear-item" type="button" role="menuitem" onClick={() => void abrirImpressao("cupom")}>
          <Printer size={15} /> Imprimir cupom
        </button>
        <button className="venda-gear-item" type="button" role="menuitem" onClick={() => void abrirImpressao("recibo")}>
          <Printer size={15} /> Imprimir recibo
        </button>
        {!gestao && sale.status === "finalizada" ? (
          <button className={`venda-gear-item${notaPronta ? " venda-gear-nota" : ""}`} type="button" role="menuitem" disabled={abrindoNota} onClick={abrirNota}>
            <FileText size={15} /> {notaPronta ? "NFC-e / NF-e" : "Emitir NFC-e / NF-e (SEFAZ)"}
          </button>
        ) : null}
        {!gestao && sale.status === "finalizada" ? (
          <span className="venda-gear-tip">
            <button className="venda-gear-item" type="button" role="menuitem" disabled={busy} onClick={() => void estornar()}>
              <RotateCcw size={15} /> Estornar
            </button>
            {podeEstornar === false ? <span className="venda-gear-tip-box" role="tooltip">{AVISO_ESTORNAR_VENDA}</span> : null}
          </span>
        ) : null}
        <button className="venda-gear-item" type="button" role="menuitem" disabled={enviandoWhats} onClick={() => void whatsapp()}>
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
          </svg>
          WhatsApp
        </button>
        <button className="venda-gear-item" type="button" role="menuitem" onClick={() => void email()}>
          <Mail size={15} /> Enviar e-mail
        </button>
      </div>
      {slip || reciboMontado ? (
        <div className={`cx-print nf-print${slip === "cupom" ? " nf-cupom" : ""}`} aria-hidden="true">
          <FolhaVenda sale={sale} emitente={emitenteNota.name ? emitenteNota : emitente} recibo={reciboNota} cupom={slip === "cupom"} lines={linhasNota} destinatario={destinatario} textos={textosNota} />
        </div>
      ) : null}
      {modalNota && clienteNota ? (
        <ModalEmitirNota
          saleId={sale.id}
          saleCode={sale.code}
          customerName={sale.customerName}
          total={sale.total}
          notasIniciais={notasAutorizadasDaVenda(sale)}
          destinatarioInicial={clienteNota || undefined}
          onClose={() => {
            setModalNota(false)
            onClose()
          }}
          onIssued={(nota) => {
            guardarNota(nota)
            setNotaPronta(notaDaVenda(sale))
            avisarNotas()
            onNotice(
              `${nota.modelo === "65" ? "NFC-e" : "NF-e"} #${nota.numero} (${nota.status})${nota.xMotivo ? ` — ${nota.xMotivo}` : ""}`,
            )
          }}
        />
      ) : null}
    </>
  )
}

export function SaleFilterBar({
  draft,
  onDraft,
  onApply,
  onClear,
  comVendedor = false,
}: {
  draft: SaleFilters
  onDraft: (next: SaleFilters) => void
  onApply: (next: SaleFilters) => void
  onClear: () => void
  comVendedor?: boolean
}) {
  function escolherPeriodo(inicio: string, fim: string) {
    onDraft({ ...draft, inicio, fim })
  }

  function aplicar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const next = {
      ...draft,
      inicio: String(data.get("inicio") || ""),
      fim: String(data.get("fim") || ""),
      cod: String(data.get("cod") || ""),
      nome: String(data.get("nome") || ""),
      vendedor: comVendedor ? String(data.get("vendedor") || "") : draft.vendedor || "",
    }
    onDraft(next)
    onApply(next)
  }

  return (
    <form className="pdv-cad-filters pdv-cad-filters-vendas" onSubmit={aplicar}>
      <label>
        Data início
        <span className="pdv-date-field">
          <input name="inicio" type="date" value={draft.inicio} onChange={(event) => onDraft({ ...draft, inicio: event.target.value })} />
          <DatePreset onPick={escolherPeriodo} />
        </span>
      </label>
      <label>
        Data fim
        <span className="pdv-date-field">
          <input name="fim" type="date" value={draft.fim} onChange={(event) => onDraft({ ...draft, fim: event.target.value })} />
          <DatePreset onPick={escolherPeriodo} />
        </span>
      </label>
      <label>
        Cod. venda
        <input name="cod" value={draft.cod} onChange={(event) => onDraft({ ...draft, cod: event.target.value })} autoComplete="off" />
      </label>
      <label>
        Cliente
        <input name="nome" value={draft.nome} onChange={(event) => onDraft({ ...draft, nome: event.target.value })} autoComplete="off" />
      </label>
      {comVendedor ? (
        <label>
          Usuário
          <input name="vendedor" value={draft.vendedor || ""} onChange={(event) => onDraft({ ...draft, vendedor: event.target.value })} autoComplete="off" />
        </label>
      ) : null}
      <div className="pdv-cad-filters-go">
        <button className="pdv-cad-btn" type="button" onClick={onClear}>Limpar</button>
        <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">Buscar</button>
      </div>
    </form>
  )
}

function idLojaSalvo() {
  if (typeof sessionStorage === "undefined") return ""
  return sessionStorage.getItem(STORE_STORAGE_KEY) || ""
}

async function buscarEmitente(fallbackName: string) {
  let id = idLojaSalvo()
  let nome = fallbackName
  if (!id) {
    const { data } = await api.get("/clients/stores")
    const rows = (data.stores || []) as Array<{ id: string; name: string }>
    const atual = rows.find((item) => item.name === fallbackName) || rows[0]
    id = atual?.id || ""
    nome = atual?.name || nome
  }
  if (!id) return { emitente: EMITENTE_VAZIO, nome: nome || "Loja" }
  const loja = await api.get(`/clients/stores/${id}/loja`)
  const emitente = emitenteDaLoja(loja.data.store)
  return { emitente, recibo: emitenteDoRecibo(loja.data.store), nome: emitente.name || nome || "Loja" }
}

function useEmitenteLoja(fallbackName: string) {
  const [lojaNome, setLojaNome] = useState("")
  const [emitente, setEmitente] = useState<Emitente>(EMITENTE_VAZIO)
  const [emitentePronto, setEmitentePronto] = useState(false)

  useEffect(() => {
    let vivo = true
    function carregar() {
      buscarEmitente(fallbackName)
        .then((achado) => {
          if (!vivo) return
          setLojaNome(achado.nome)
          setEmitente(achado.emitente)
          setEmitentePronto(true)
        })
        .catch(() => {
          if (!vivo) return
          setLojaNome(fallbackName || "Loja")
          setEmitentePronto(true)
        })
    }
    carregar()
    const timer = window.setTimeout(carregar, 400)
    return () => {
      vivo = false
      window.clearTimeout(timer)
    }
  }, [fallbackName])

  return { lojaNome, emitente, emitentePronto }
}

function rotuloStatus(status: LojaPdvSale["status"]) {
  if (status === "espera") return "Em aberto"
  if (status === "estornada") return "Estornada"
  return "Concluída"
}

type VendaTotais = { abertas: number; concluidas: number; estornadas: number }

type VendaPainelCache = {
  totais: VendaTotais
  listas: Partial<Record<LojaPdvSale["status"] | "todas", LojaPdvSale[]>>
}

const vendaPainelCaches = new Map<string, VendaPainelCache>()

function contarVendas(rows: LojaPdvSale[]): VendaTotais {
  return {
    abertas: rows.filter((sale) => sale.status === "espera").length,
    concluidas: rows.filter((sale) => sale.status === "finalizada").length,
    estornadas: rows.filter((sale) => sale.status === "estornada").length,
  }
}

const VENDAS_GESTAO_DISCO = "gv-vendas-gestao"
const VENDAS_LOJA_DISCO = "gv-vendas-loja"
let vendasGestaoVoo: Promise<LojaPdvSale[]> | null = null
const vendasLojaVoos = new Map<string, Promise<LojaPdvSale[]>>()

function cacheDasVendas(rows: LojaPdvSale[]): VendaPainelCache {
  const cache: VendaPainelCache = { totais: { abertas: 0, concluidas: 0, estornadas: 0 }, listas: {} }
  guardarVendas(cache, rows)
  return cache
}

function lerVendasGestaoDisco() {
  try {
    const raw = sessionStorage.getItem(VENDAS_GESTAO_DISCO)
    if (!raw) return null
    const rows = JSON.parse(raw) as LojaPdvSale[]
    if (!Array.isArray(rows)) return null
    return cacheDasVendas(rows)
  } catch {
    return null
  }
}

function lerMapaLojaDisco() {
  try {
    const raw = sessionStorage.getItem(VENDAS_LOJA_DISCO)
    if (!raw) return {} as Record<string, LojaPdvSale[]>
    const tudo = JSON.parse(raw) as Record<string, LojaPdvSale[]>
    return tudo && typeof tudo === "object" ? tudo : {}
  } catch {
    return {} as Record<string, LojaPdvSale[]>
  }
}

function lerVendasLojaDisco(storeId: string) {
  const rows = lerMapaLojaDisco()[storeId]
  return Array.isArray(rows) ? cacheDasVendas(rows) : null
}

function gravarVendasLojaDisco(storeId: string, rows: LojaPdvSale[]) {
  try {
    const tudo = lerMapaLojaDisco()
    tudo[storeId] = rows
    sessionStorage.setItem(VENDAS_LOJA_DISCO, JSON.stringify(tudo))
  } catch {
    /* a sessão encheu; a lista segue na memória */
  }
}

function vendaPainelCache(chave: string) {
  let atual = vendaPainelCaches.get(chave)
  if (!atual) {
    atual = (chave === "gestao" ? lerVendasGestaoDisco() : chave === "loja" ? null : lerVendasLojaDisco(chave))
      || { totais: { abertas: 0, concluidas: 0, estornadas: 0 }, listas: {} }
    vendaPainelCaches.set(chave, atual)
  }
  return atual
}

export function aquecerVendasLoja(storeId?: string) {
  const loja = (storeId || "").trim()
  if (!loja) return Promise.resolve([] as LojaPdvSale[])
  const voo = vendasLojaVoos.get(loja)
  if (voo) return voo
  const novo = listLojaSales(undefined, loja, true)
    .then((rows) => {
      guardarVendas(vendaPainelCache(loja), rows)
      gravarVendasLojaDisco(loja, rows)
      return rows
    })
    .finally(() => {
      vendasLojaVoos.delete(loja)
    })
  vendasLojaVoos.set(loja, novo)
  return novo
}

export function aquecerVendasGestao() {
  if (vendasGestaoVoo) return vendasGestaoVoo
  vendasGestaoVoo = listVendasGestao()
    .then((rows) => {
      const cache = vendaPainelCache("gestao")
      guardarVendas(cache, rows)
      try {
        sessionStorage.setItem(VENDAS_GESTAO_DISCO, JSON.stringify(rows))
      } catch {
        /* a sessão encheu; a lista segue na memória */
      }
      return rows
    })
    .finally(() => {
      vendasGestaoVoo = null
    })
  return vendasGestaoVoo
}

function guardarVendas(cache: VendaPainelCache, rows: LojaPdvSale[]) {
  cache.listas.todas = rows
  cache.listas.espera = rows.filter((sale) => sale.status === "espera")
  cache.listas.finalizada = rows.filter((sale) => sale.status === "finalizada")
  cache.listas.estornada = rows.filter((sale) => sale.status === "estornada")
  cache.totais = contarVendas(rows)
}

const vendasCheias = new Map<string, LojaPdvSale>()
const vendasCheiasEmCurso = new Map<string, Promise<LojaPdvSale>>()

function buscarVendaCheia(sale: LojaPdvSale) {
  const pronta = vendasCheias.get(sale.id)
  if (pronta) return Promise.resolve(pronta)
  const emCurso = vendasCheiasEmCurso.get(sale.id)
  if (emCurso) return emCurso
  const pedido = (ehPedidoEstoque(sale)
    ? api.get(`/backoffice/vendas-concluidas/${sale.id}`)
      .then(({ data }) => (data?.order ? vendaDoEstoque(data.order as PedidoEstoque) : null) || sale)
      .catch(() => sale)
    : api.get(`/clients/pdv-vendas/${sale.id}`)
      .then(({ data }) => (data?.sale || sale) as LojaPdvSale))
    .then((cheia) => {
      vendasCheias.set(sale.id, cheia)
      return cheia
    })
    .finally(() => vendasCheiasEmCurso.delete(sale.id))
  vendasCheiasEmCurso.set(sale.id, pedido)
  return pedido
}

export function VendasMovimento({ status }: { status: "espera" | "finalizada" | "estornada" | "todas" }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const gestao = pathname.startsWith("/gestao")
  const podeEstornar = usePodeEstornarVenda()
  const { client } = useClientAuth()
  const { storeId } = usePdvSession()
  const { lojaNome, emitente, emitentePronto } = useEmitenteLoja(client?.name || "")
  const cacheChave = gestao ? "gestao" : (storeId || "loja")
  const cache = vendaPainelCache(cacheChave)
  const [sales, setSales] = useState<LojaPdvSale[]>(() => cache.listas[status] || [])
  const [lojaDaLista, setLojaDaLista] = useState(storeId)
  const [detail, setDetail] = useState<LojaPdvSale | null>(null)
  const [actions, setActions] = useState<{ sale: LojaPdvSale; anchor: GearAnchor } | null>(null)
  const [aviso, setAviso] = useState("")
  const [hint, setHint] = useState(() => (cache.listas[status] || cache.listas.todas ? "" : "Carregando..."))
  const filtrosIniciais = mesAtualSaleFilters()
  const [draft, setDraft] = useState<SaleFilters>(filtrosIniciais)
  const [filters, setFilters] = useState<SaleFilters>(filtrosIniciais)
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [pedirExcluir, setPedirExcluir] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [erroExcluir, setErroExcluir] = useState("")
  const todas = status === "todas"
  const concluida = status !== "espera"
  const titulo = todas ? "VENDAS" : status === "espera" ? "VENDAS ABERTAS" : status === "estornada" ? "VENDAS ESTORNADAS" : "VENDAS CONCLUÍDAS"
  const vazio = todas ? "Nenhuma venda." : status === "espera" ? (gestao ? "Nenhuma venda em separação." : "Nenhuma venda em aberto.") : status === "estornada" ? "Nenhuma venda estornada." : "Nenhuma venda concluída."
  const statusLabel = status === "espera" ? (gestao ? "Em separação" : "Em aberto") : status === "estornada" ? "Estornada" : "Concluída"
  const [totais, setTotais] = useState<VendaTotais>(() => cache.totais)
  if (!gestao && lojaDaLista !== storeId) {
    const proxima = vendaPainelCache(storeId || "loja")
    const lista = proxima.listas[status] || []
    setLojaDaLista(storeId)
    setSales(lista)
    setTotais(proxima.totais)
    setHint(proxima.listas[status] || proxima.listas.todas ? (lista.length ? "" : vazio) : "Carregando...")
    setDetail(null)
    setActions(null)
  }
  const abertas = sales.filter((sale) => sale.status === "espera").length
  const concluidas = sales.filter((sale) => sale.status === "finalizada").length
  const estornadas = sales.filter((sale) => sale.status === "estornada").length
  const numeros = todas ? { abertas, concluidas, estornadas } : totais
  const faixaCard = status === "espera" ? "abertas" : status === "finalizada" ? "concluidas" : status === "estornada" ? "estornadas" : ""
  const raizVendas = gestao ? "/gestao/movimentacoes/vendas" : "/client/movimentacoes/vendas"

  const carga = useRef(0)
  async function vendaCheia(sale: LojaPdvSale) {
    return buscarVendaCheia(sale)
  }
  function recarregar() {
    const ticket = ++carga.current
    if (!gestao && !storeId) {
      setSales([])
      setHint(vazio)
      return
    }
    if (gestao) {
      const atual = vendaPainelCache("gestao")
      const ja = todas ? atual.listas.todas : atual.listas[status]
      if (ja) {
        setSales(ja)
        setTotais(atual.totais)
        setHint(ja.length ? "" : vazio)
      }
      aquecerVendasGestao()
        .then((rows) => {
          if (carga.current !== ticket) return
          const lista = todas ? rows : rows.filter((sale) => sale.status === status)
          setSales(lista)
          setTotais(vendaPainelCache("gestao").totais)
          setHint(lista.length ? "" : vazio)
        })
        .catch((err) => {
          if (carga.current === ticket) setHint(parseError(err).friend || "Não foi possível carregar as vendas.")
        })
      return
    }
    const atual = vendaPainelCache(cacheChave)
    const ja = todas ? atual.listas.todas : atual.listas[status]
    if (ja) {
      setSales(ja)
      setTotais(atual.totais)
      setHint(ja.length ? "" : vazio)
    }
    aquecerVendasLoja(storeId)
      .then((rows) => {
        if (carga.current !== ticket) return
        const lista = todas ? rows : rows.filter((sale) => sale.status === status)
        setSales(lista)
        setTotais(vendaPainelCache(cacheChave).totais)
        setHint(lista.length ? "" : vazio)
      })
      .catch((err) => {
        if (carga.current === ticket && !ja) setHint(parseError(err).friend || "Não foi possível carregar as vendas.")
      })
  }

  useEffect(() => {
    recarregar()
    if (!gestao) carregarNotasDepois()
  }, [status, gestao, storeId])

  const visible = useMemo(() => filterLojaSales(sales, filters), [sales, filters])
  const mostraMarca = !gestao && status === "finalizada" && podeEstornar !== false
  const podeMarcar = mostraMarca && podeEstornar === true
  const idsVisiveis = visible.map((sale) => sale.id)
  const todasMarcadas = idsVisiveis.length > 0 && idsVisiveis.every((id) => marcadas.includes(id))
  const filtroAtivo = filtroVendaAtivo(filters)

  function alternarMarca(id: string) {
    setMarcadas((atual) => atual.includes(id) ? atual.filter((item) => item !== id) : [...atual, id])
  }

  function alternarTodas() {
    setMarcadas((atual) => todasMarcadas
      ? atual.filter((id) => !idsVisiveis.includes(id))
      : [...new Set([...atual, ...idsVisiveis])])
  }

  async function excluirMarcadas() {
    if (excluindo || !marcadas.length) return
    setExcluindo(true)
    setErroExcluir("")
    const ok: string[] = []
    let falha = ""
    for (const id of marcadas) {
      try {
        await api.delete(`/clients/pdv-vendas/${id}`)
        ok.push(id)
      } catch (err) {
        falha = parseError(err).friend || "Não foi possível excluir."
        break
      }
    }
    if (ok.length) {
      setSales((atual) => atual.filter((sale) => !ok.includes(sale.id)))
      setMarcadas((atual) => atual.filter((id) => !ok.includes(id)))
      setDetail((atual) => (atual && ok.includes(atual.id) ? null : atual))
      setTotais((atual) => {
        const next = {
          ...atual,
          concluidas: Math.max(0, atual.concluidas - ok.length),
          estornadas: atual.estornadas + ok.length,
        }
        cache.totais = next
        if (cache.listas.finalizada) cache.listas.finalizada = cache.listas.finalizada.filter((sale) => !ok.includes(sale.id))
        return next
      })
    }
    if (falha) setErroExcluir(falha)
    else {
      setPedirExcluir(false)
      setAviso(ok.length === 1 ? "Venda estornada. O estoque voltou para a loja." : `${ok.length} vendas estornadas. O estoque voltou para a loja.`)
    }
    setExcluindo(false)
  }

  useEffect(() => {
    if (!aviso) return
    const timer = window.setTimeout(() => setAviso(""), 5000)
    return () => window.clearTimeout(timer)
  }, [aviso])

  return (
    <div className="pdv-venda-round">
      <FilterPage
        title={titulo}
        pageClass="pdv-cli-page pdv-padrao-lista"
        fields={[]}
        actions={podeMarcar && marcadas.length ? [{
          label: `Excluir marcados (${marcadas.length})`,
          tone: "red",
          onClick: () => {
            setErroExcluir("")
            setPedirExcluir(true)
          },
        }] : undefined}
        lead={(
          <div className="pdv-compra-cards pdv-compra-cards-3">
            <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${faixaCard === "abertas" ? " is-on" : ""}`} onClick={() => navigate(`${raizVendas}/abertas`)}>
              <span>{gestao ? "Em separação" : "Abertas"}</span>
              <strong>{numeros.abertas}</strong>
              <em>{gestao ? "Falta conferir" : "Em aberto"}</em>
            </button>
            <button type="button" className={`pdv-compra-card pdv-compra-card-concluidas${faixaCard === "concluidas" ? " is-on" : ""}`} onClick={() => navigate(`${raizVendas}/concluidas`)}>
              <span>Concluídas</span>
              <strong>{numeros.concluidas}</strong>
              <em>{gestao ? "Já enviadas" : "Vendas fechadas"}</em>
            </button>
            <button type="button" className={`pdv-compra-card pdv-compra-card-estornadas${faixaCard === "estornadas" ? " is-on" : ""}`} onClick={() => navigate(`${raizVendas}/estornadas`)}>
              <span>Estornadas</span>
              <strong>{numeros.estornadas}</strong>
              <em>Vendas estornadas</em>
            </button>
          </div>
        )}
        extra={(
          <>
            {aviso ? <p className="venda-gear-aviso">{aviso}</p> : null}
            <SaleFilterBar
            draft={draft}
            onDraft={setDraft}
            onApply={(next) => { setFilters(next); recarregar() }}
            onClear={() => {
              const limpo = mesAtualSaleFilters()
              setDraft(limpo)
              setFilters(limpo)
              recarregar()
            }}
          />
          </>
        )}
        columns={concluida
          ? ["Cod. Vendas", "Loja", "Caixa", "Identificação", "Cliente", "Usuário", "Data Abertura", "Data Conclusão", "Total", "Frete", "Status"]
          : ["Código", "Caixa", "Cliente", "Vendedor", "Abertura", "Conclusão", "Total", "Pagamento", "Status"]}
        rows={visible.map((sale) => concluida ? [
          sale.code,
          sale.lojaNome || (gestao ? lojaNome : "—"),
          sale.caixaName || "—",
          sale.sellerName || sale.caixaName || "—",
          sale.customerName,
          sale.sellerName || "—",
          when(sale.createdAt),
          when(sale.finalizedAt),
          formatMoneyRs(sale.total),
          "—",
          todas ? rotuloStatus(sale.status) : statusLabel,
        ] : [
          sale.code,
          sale.caixaName || "—",
          sale.customerName,
          sale.sellerName || "—",
          when(sale.createdAt),
          when(sale.finalizedAt),
          formatMoneyRs(sale.total),
          payText(sale),
          statusLabel,
        ])}
        hint={visible.length
          ? (filtroAtivo ? `${visible.length} ${visible.length === 1 ? "venda neste filtro." : "vendas neste filtro."}` : hint || undefined)
          : filtroAtivo ? "Nenhuma venda para o filtro atual." : hint || vazio}
        markAll={mostraMarca ? (
          <input type="checkbox" aria-label="Marcar todas" checked={todasMarcadas} disabled={!podeMarcar} onChange={alternarTodas} />
        ) : undefined}
        rowMark={mostraMarca ? (index) => {
          const sale = visible[index]
          if (!sale) return null
          return (
            <input
              type="checkbox"
              aria-label={`Marcar venda ${sale.code}`}
              checked={marcadas.includes(sale.id)}
              disabled={!podeMarcar}
              onClick={(event) => event.stopPropagation()}
              onChange={() => alternarMarca(sale.id)}
            />
          )
        } : undefined}
        rowLead={concluida ? (index) => (
          <button
            className="venda-lupa"
            type="button"
            aria-label={`Abrir venda ${visible[index]?.code || ""}`}
            onClick={(event) => {
              event.stopPropagation()
              const sale = visible[index]
              if (sale) void vendaCheia(sale).then(setDetail).catch((err) => setHint(parseError(err).friend || "Não foi possível abrir a venda."))
            }}
          >
            <Search size={15} />
          </button>
        ) : undefined}
        rowLeadLabel={concluida ? "Visualizar" : undefined}
        onRowClick={(index) => {
          const sale = visible[index]
          if (sale) void vendaCheia(sale).then(setDetail).catch((err) => setHint(parseError(err).friend || "Não foi possível abrir a venda."))
        }}
        closedLabel={concluida ? "Gerenciar" : undefined}
        closedAction={(index) => (
          <button
            className="pdv-cad-icon-btn"
            type="button"
            aria-label={`Ações da venda ${visible[index]?.code || ""}`}
            onPointerEnter={() => { const sale = visible[index]; if (sale) void buscarVendaCheia(sale).catch(() => undefined) }}
            onFocus={() => { const sale = visible[index]; if (sale) void buscarVendaCheia(sale).catch(() => undefined) }}
            onClick={(event) => {
              event.stopPropagation()
              const sale = visible[index]
              if (!sale) return
              const anchor = gearAnchor(event.currentTarget)
              if (actions?.sale.id === sale.id) {
                setActions(null)
                return
              }
              // Menu abre na hora com o resumo; a venda cheia troca atrás.
              setActions({ sale: vendasCheias.get(sale.id) || sale, anchor })
              void vendaCheia(sale)
                .then((cheia) => setActions((atual) => (atual?.sale.id === sale.id ? { sale: cheia, anchor: atual.anchor } : atual)))
                .catch(() => undefined)
            }}
          >
            <Settings size={16} aria-hidden="true" />
          </button>
        )}
      />
      <PdvOverlayModal
        open={pedirExcluir}
        title="Excluir vendas"
        size="form"
        icon={<Trash2 size={18} strokeWidth={2.2} />}
        onClose={() => {
          if (excluindo) return
          setPedirExcluir(false)
          setErroExcluir("")
        }}
        footer={
          <>
            {erroExcluir ? <p className="pdv-logo-msg" role="alert">{erroExcluir}</p> : null}
            <div className="pdv-modal-actions">
              <button className="pdv-cad-btn" type="button" disabled={excluindo} onClick={() => { setPedirExcluir(false); setErroExcluir("") }}>
                Cancelar
              </button>
              <button className="pdv-cad-btn pdv-cad-btn-red" type="button" disabled={excluindo} onClick={() => void excluirMarcadas()}>
                {excluindo ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </>
        }
      >
        <p>
          {marcadas.length === 1
            ? "Excluir a venda marcada? O estoque dos produtos volta para a loja."
            : `Excluir ${marcadas.length} vendas marcadas? O estoque dos produtos volta para a loja.`}
        </p>
      </PdvOverlayModal>
      {detail ? <SaleDetailPanel sale={detail} emitente={emitente} onClose={() => setDetail(null)} /> : null}
      {actions ? (
        <SaleActionsMenu
          sale={actions.sale}
          anchor={actions.anchor}
          emitente={emitente}
          emitentePronto={emitentePronto}
          onClose={() => setActions(null)}
          onNotice={setAviso}
          onChanged={recarregar}
        />
      ) : null}
    </div>
  )
}

function percentualComissao(value: string) {
  const clean = value.trim().replace("%", "").replace(/\s/g, "")
  if (!clean) return 0
  const number = Number(clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean)
  return Number.isFinite(number) ? number : 0
}

function comissaoDaVenda(sale: LojaPdvSale, taxas: Map<string, number>) {
  return sale.lines.reduce((sum, line) => {
    const base = line.qty * Math.max(0, line.price - line.discount)
    const taxa = taxas.get((line.category || "").trim().toLowerCase()) || 0
    return sum + (base * taxa) / 100
  }, 0)
}

function reportView(path: string, sales: LojaPdvSale[], taxas: Map<string, number> = new Map()) {
  if (path.endsWith("forma-pagamento")) {
    const map = new Map<string, { count: number; total: number }>()
    sales.forEach((sale) => {
      sale.payments.forEach((pay) => {
        const row = map.get(pay.method) || { count: 0, total: 0 }
        row.count += 1
        row.total += pay.amount
        map.set(pay.method, row)
      })
    })
    return {
      columns: ["Forma", "Quantidade", "Total"],
      rows: [...map.entries()].map(([method, row]) => [method, String(row.count), formatMoneyRs(row.total)]),
      linked: false,
    }
  }
  if (path.endsWith("/itens")) {
    return {
      columns: ["Venda", "Produto", "Qtd", "Total"],
      rows: sales.flatMap((sale) => sale.lines.map((line) => [
        sale.code,
        produtoRotulo(line.code, line.name),
        String(line.qty),
        formatMoneyRs(line.qty * Math.max(0, line.price - line.discount)),
      ])),
      linked: true,
    }
  }
  if (path.endsWith("produto-mais-vendido") || path.endsWith("/giro") || path.endsWith("giro-grade")) {
    const map = new Map<string, { qty: number; total: number }>()
    sales.forEach((sale) => {
      sale.lines.forEach((line) => {
        const rotulo = produtoRotulo(line.code, line.name)
        const row = map.get(rotulo) || { qty: 0, total: 0 }
        row.qty += line.qty
        row.total += line.qty * Math.max(0, line.price - line.discount)
        map.set(rotulo, row)
      })
    })
    return {
      columns: ["Produto", "Quantidade", "Total"],
      rows: [...map.entries()]
        .sort((a, b) => b[1].qty - a[1].qty)
        .map(([name, row]) => [name, String(row.qty), formatMoneyRs(row.total)]),
      linked: false,
    }
  }
  if (path.endsWith("comissao")) {
    return {
      columns: ["Usuário", "Venda", "Total", "Comissão"],
      rows: sales.map((sale) => [
        sale.sellerName || "Sem vendedor",
        sale.code,
        formatMoneyRs(sale.total),
        formatMoneyRs(comissaoDaVenda(sale, taxas)),
      ]),
      linked: true,
    }
  }
  if (path.endsWith("vendedores-mes")) {
    const map = new Map<string, number>()
    sales.forEach((sale) => {
      const key = sale.sellerName || "Sem vendedor"
      map.set(key, (map.get(key) || 0) + sale.total)
    })
    return {
      columns: ["Vendedor", "Total"],
      rows: [...map.entries()].map(([name, total]) => [name, formatMoneyRs(total)]),
      linked: false,
    }
  }
  if (path.endsWith("cliente-mes") || path.endsWith("cliente-loja")) {
    const map = new Map<string, number>()
    sales.forEach((sale) => map.set(sale.customerName, (map.get(sale.customerName) || 0) + sale.total))
    return {
      columns: ["Cliente", "Total"],
      rows: [...map.entries()].map(([name, total]) => [name, formatMoneyRs(total)]),
      linked: false,
    }
  }
  if (path.includes("faturamento")) {
    const total = sales.reduce((sum, sale) => sum + sale.total, 0)
    return {
      columns: ["Período", "Total"],
      rows: [["Vendas da loja", formatMoneyRs(total)]],
      linked: false,
    }
  }
  if (path.endsWith("descontos")) {
    return {
      columns: ["Venda", "Produto", "Desconto"],
      rows: sales.flatMap((sale) => sale.lines
        .filter((line) => line.discount > 0)
        .map((line) => [sale.code, produtoRotulo(line.code, line.name), formatMoneyRs(line.discount)])),
      linked: true,
    }
  }
  return {
    columns: ["Venda", "Cliente", "Caixa", "Vendedor", "Total", "Pagamento"],
    rows: sales.map((sale) => [
      sale.code,
      sale.customerName,
      sale.caixaName || "—",
      sale.sellerName || "—",
      formatMoneyRs(sale.total),
      payText(sale),
    ]),
    linked: true,
  }
}

export function VendasRelatorio({ def }: { def: FilterPageProps & { path: string } }) {
  const gestao = useLocation().pathname.startsWith("/gestao")
  const { storeId } = usePdvSession()
  const comissao = def.path.endsWith("comissao")
  const { emitente, emitentePronto } = useEmitenteLoja("")
  const [sales, setSales] = useState<LojaPdvSale[]>([])
  const [lojaDaLista, setLojaDaLista] = useState(storeId)
  const [pronto, setPronto] = useState(false)
  const [detail, setDetail] = useState<LojaPdvSale | null>(null)
  const [actions, setActions] = useState<{ sale: LojaPdvSale; anchor: GearAnchor } | null>(null)
  if (!gestao && lojaDaLista !== storeId) {
    setLojaDaLista(storeId)
    setSales([])
    setPronto(false)
    setDetail(null)
    setActions(null)
  }
  const [aviso, setAviso] = useState("")
  const [erro, setErro] = useState("")
  const [taxas, setTaxas] = useState<Map<string, number>>(() => new Map())
  const filtrosIniciais = () => mesAtualSaleFilters()
  const [draft, setDraft] = useState<SaleFilters>(filtrosIniciais)
  const [filters, setFilters] = useState<SaleFilters>(filtrosIniciais)

  const cargaRelatorio = useRef(0)
  function carregar() {
    const ticket = ++cargaRelatorio.current
    const pedido = gestao ? listVendasGestao() : storeId ? listLojaSales("finalizada", storeId) : Promise.resolve([] as LojaPdvSale[])
    pedido
      .then((list) => {
        if (cargaRelatorio.current !== ticket) return
        setSales(gestao ? list.filter((sale) => sale.status !== "estornada") : list)
        setErro("")
        setPronto(true)
      })
      .catch((err) => {
        if (cargaRelatorio.current !== ticket) return
        setErro(parseError(err).friend || "Não foi possível carregar o relatório.")
        setPronto(true)
      })
  }

  useEffect(() => {
    carregar()
    if (!gestao) carregarNotasDepois()
  }, [def.path, gestao, storeId])

  useEffect(() => {
    if (!comissao) return
    let vivo = true
    listCatalog("product_category")
      .then((items) => {
        if (!vivo) return
        const map = new Map<string, number>()
        for (const item of items) {
          const categoria = categoryFromCatalog(item)
          const nome = categoria.name.trim().toLowerCase()
          if (nome) map.set(nome, percentualComissao(categoria.commission))
        }
        setTaxas(map)
      })
      .catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [comissao])

  const filtered = useMemo(() => filterLojaSales(sales, filters), [sales, filters])
  const view = useMemo(() => reportView(def.path, filtered, taxas), [def.path, filtered, taxas])
  const saleByCode = useMemo(() => new Map(filtered.map((sale) => [sale.code, sale])), [filtered])

  function vendaDaLinha(index: number) {
    const colunas = view.columns.map((coluna) => coluna.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase())
    const coluna = colunas.indexOf("venda")
    const code = view.rows[index]?.[coluna >= 0 ? coluna : 0]
    return code ? saleByCode.get(code) : undefined
  }

  useEffect(() => {
    if (!aviso) return
    const timer = window.setTimeout(() => setAviso(""), 5000)
    return () => window.clearTimeout(timer)
  }, [aviso])

  return (
    <>
      <FilterPage
        {...def}
        pageClass={comissao ? "pdv-cli-page" : ""}
        fields={[]}
        extra={(
          <>
            {aviso ? <p className="venda-gear-aviso">{aviso}</p> : null}
            <SaleFilterBar
            draft={draft}
            onDraft={setDraft}
            comVendedor={comissao}
            onApply={(next) => { setFilters(next); carregar() }}
            onClear={() => {
              const limpo = mesAtualSaleFilters()
              setDraft(limpo)
              setFilters(limpo)
              carregar()
            }}
          />
          </>
        )}
        columns={view.columns}
        rows={view.rows}
        hint={view.rows.length ? undefined : erro || (pronto ? (comissao ? "Nenhuma comissão para o filtro atual." : "Nenhuma venda para o filtro atual.") : " ")}
        saleLink={view.linked ? (index) => {
          const sale = vendaDaLinha(index)
          if (sale) void buscarVendaCheia(sale).then(setDetail).catch(() => setDetail(sale))
        } : undefined}
        closedAction={view.linked ? (index) => {
          const sale = vendaDaLinha(index)
          if (!sale) return null
          return (
            <button
              className="pdv-cad-icon-btn"
              type="button"
              aria-label={`Ações da venda ${sale.code}`}
              onClick={(event) => {
                event.stopPropagation()
                const anchor = gearAnchor(event.currentTarget)
                setActions((current) => (current?.sale.id === sale.id ? null : { sale, anchor }))
              }}
            >
              <Settings size={16} aria-hidden="true" />
            </button>
          )
        } : undefined}
      />
      {detail ? <SaleDetailPanel sale={detail} emitente={emitente} onClose={() => setDetail(null)} /> : null}
      {actions ? (
        <SaleActionsMenu
          sale={actions.sale}
          anchor={actions.anchor}
          emitente={emitente}
          emitentePronto={emitentePronto}
          onClose={() => setActions(null)}
          onNotice={setAviso}
          onChanged={carregar}
        />
      ) : null}
    </>
  )
}
