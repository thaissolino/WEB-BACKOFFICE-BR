import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Search } from "lucide-react"
import { api, parseError } from "../../../services/api"
import { sessaoGet } from "../../../services/sessaoAba"
import { formatMoneyRs } from "../cadastros/produtos/types"
import { useVerCusto } from "../cadastros/usuarios/useVerCusto"
import { usePdvSession } from "../dashboard/PdvShell"
import { lojaAberta } from "../lojaAberta"
import FilterPage from "../pdv/FilterPage"
import { CompraVista, type Compra } from "../movimentacoes/LojaCompras"
import { SaleFilterBar } from "../movimentacoes/LojaVendasPainel"
import { mesAtualSaleFilters, type SaleFilters } from "../movimentacoes/lojaSalesFilters"

type Linha = {
  saleId: string
  code: string
  caixa: string
  identificacao: string
  cliente: string
  usuario: string
  abertura: string
  conclusao: string
  dia: string
  total: number
  frete: number
  produtoCodigo: string
  produto: string
  imei: string
  indice: number
  pendente: boolean
  compraId?: string
  compraCodigo?: string
  compraDeCliente?: boolean
}

function textoCompra(linha: Linha) {
  const codigo = String(linha.compraCodigo || "").trim()
  if (!codigo) return "Compra não gerada"
  return `Compra ${codigo} · veio de cliente`
}

function when(value?: string) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
}

const TROCAS_DISCO = "gv-trocas-loja"
let trocasCache: Linha[] | null = null
let trocasCacheLoja = ""
let trocasPedido: Promise<Linha[]> | null = null
let trocasPedidoLoja = ""

function lerMapaTrocas() {
  try {
    const raw = sessionStorage.getItem(TROCAS_DISCO)
    if (!raw) return {} as Record<string, Linha[]>
    const tudo = JSON.parse(raw) as Record<string, Linha[]>
    return tudo && typeof tudo === "object" ? tudo : {}
  } catch {
    return {} as Record<string, Linha[]>
  }
}

function lerTrocasDisco(loja: string) {
  if (!loja) return null
  const rows = lerMapaTrocas()[loja]
  return Array.isArray(rows) ? rows : null
}

function gravarTrocasDisco(loja: string, rows: Linha[]) {
  if (!loja) return
  try {
    const tudo = lerMapaTrocas()
    tudo[loja] = rows
    sessionStorage.setItem(TROCAS_DISCO, JSON.stringify(tudo))
  } catch {
    /* a sessão encheu; a lista segue na memória */
  }
}

function cacheDasTrocas(loja: string) {
  if (trocasCache && trocasCacheLoja === loja) return trocasCache
  const disco = lerTrocasDisco(loja)
  if (!disco) return null
  trocasCache = disco
  trocasCacheLoja = loja
  return disco
}

function guardarTrocas(loja: string, rows: Linha[]) {
  trocasCache = rows
  trocasCacheLoja = loja
  gravarTrocasDisco(loja, rows)
}

function pedirTrocas(loja: string) {
  if (trocasPedido && trocasPedidoLoja === loja) return trocasPedido
  const pedido = api
    .get("/clients/pdv-vendas/trocas-recolher", { params: { storeId: loja } })
    .then((res) => {
      const rows = (res.data.rows || []) as Linha[]
      guardarTrocas(loja, rows)
      return rows
    })
  trocasPedido = pedido
  trocasPedidoLoja = loja
  pedido.finally(() => {
    if (trocasPedido === pedido) {
      trocasPedido = null
      trocasPedidoLoja = ""
    }
  })
  return pedido
}

export function aquecerTrocas(storeId?: string) {
  const loja = String(storeId || "").trim()
  if (!loja) return
  cacheDasTrocas(loja)
  if (trocasPedido && trocasPedidoLoja === loja) return
  if (!sessaoGet("@client:token")) return
  void pedirTrocas(loja).catch(() => undefined)
}

function passa(linha: Linha, filtros: SaleFilters) {
  if (filtros.inicio && linha.dia && linha.dia < filtros.inicio) return false
  if (filtros.fim && linha.dia && linha.dia > filtros.fim) return false
  if (filtros.cod.trim() && !linha.code.toLowerCase().includes(filtros.cod.trim().toLowerCase())) return false
  if (filtros.nome.trim() && !linha.cliente.toLowerCase().includes(filtros.nome.trim().toLowerCase())) return false
  return true
}

export function TrocasRecolher() {
  const navigate = useNavigate()
  const { storeId, storeName } = usePdvSession()
  const podeCusto = useVerCusto() === true
  const inicial = mesAtualSaleFilters()
  const [draft, setDraft] = useState<SaleFilters>(inicial)
  const [filtros, setFiltros] = useState<SaleFilters>(inicial)
  const [aba, setAba] = useState<"pendente" | "concluida">("pendente")
  const cacheInicial = cacheDasTrocas(storeId)
  const [linhas, setLinhas] = useState<Linha[]>(() => cacheInicial ?? [])
  const [hint, setHint] = useState(() => (cacheInicial ? "" : "Carregando..."))
  const [ocupado, setOcupado] = useState("")
  const [imeis, setImeis] = useState<Record<string, string>>({})
  const [compraVista, setCompraVista] = useState<Compra | null>(null)
  const [compraCarregando, setCompraCarregando] = useState(false)

  function carregar() {
    if (!storeId) {
      setLinhas([])
      setHint("Abra a loja para ver as trocas.")
      return
    }
    const pronto = cacheDasTrocas(storeId)
    if (pronto) {
      setLinhas(pronto)
      setHint("")
    } else {
      setLinhas([])
      setHint("Carregando...")
    }
    const pedido = (trocasPedido && trocasPedidoLoja === storeId ? trocasPedido : null) || pedirTrocas(storeId)
    pedido
      .then((rows) => {
        if (lojaAberta() && lojaAberta() !== storeId) return
        setLinhas(rows)
        setHint("")
      })
      .catch((err) => {
        if (lojaAberta() && lojaAberta() !== storeId) return
        if (cacheDasTrocas(storeId)) return
        setHint(parseError(err).friend || "Não foi possível carregar as trocas.")
      })
  }

  useEffect(() => {
    carregar()
  }, [storeId])

  const visiveis = useMemo(
    () => linhas.filter((linha) => linha.pendente === (aba === "pendente") && passa(linha, filtros)),
    [linhas, aba, filtros],
  )
  const pendentes = linhas.filter((linha) => linha.pendente).length
  const concluidas = linhas.length - pendentes

  function chave(linha: Linha) {
    return `${linha.saleId}:${linha.indice}`
  }

  function verCompra(linha: Linha) {
    const id = String(linha.compraId || "").trim()
    if (!id || !storeId) {
      setHint("Esta troca ainda não tem compra para abrir.")
      return
    }
    setCompraVista({
      id,
      code: String(linha.compraCodigo || ""),
      status: "concluida",
      lines: [],
      total: 0,
      createdAt: "",
    })
    setCompraCarregando(true)
    api.get(`/clients/compras/${id}`, { params: { storeId } })
      .then(({ data }) => {
        if (data?.compra) setCompraVista(data.compra as Compra)
      })
      .catch((err) => {
        setCompraVista(null)
        setHint(parseError(err).friend || "Não foi possível abrir a compra.")
      })
      .finally(() => setCompraCarregando(false))
  }

  async function confirmar(linha: Linha) {
    if (!storeId || ocupado) return
    const imei = (linha.imei.trim().length >= 8 ? linha.imei : imeis[chave(linha)] || "").trim().toUpperCase().replace(/\s+/g, "")
    if (imei.length < 8) {
      setHint("Informe o IMEI para receber o aparelho.")
      return
    }
    const id = chave(linha)
    setOcupado(id)
    setHint("")
    try {
      await api.post(`/clients/pdv-vendas/${linha.saleId}/recolher`, { imei, storeId, indice: linha.indice })
      setLinhas((atual) => {
        const proximas = atual.map((item) => chave(item) === id ? { ...item, imei, pendente: false } : item)
        guardarTrocas(storeId, proximas)
        return proximas
      })
    } catch (err) {
      setHint(parseError(err).friend || "Não foi possível confirmar a devolução.")
    } finally {
      setOcupado("")
    }
  }

  return (
    <FilterPage
      title="TROCAS PENDENTES"
      pageClass="pdv-cli-page pdv-padrao-lista"
      fields={[]}
      columns={["Cod. Vendas", "Compra", "Ver", "Loja", "Caixa", "Identificação", "Cliente", "Usuário", "Data Abertura", "Data Conclusão", "Total", "Cód.", "Produto", "IMEI", "Status"]}
      rows={visiveis.map((linha) => [
        linha.code,
        textoCompra(linha),
        "",
        storeName || "—",
        linha.caixa || "—",
        linha.identificacao || "—",
        linha.cliente || "—",
        linha.usuario || "—",
        when(linha.abertura),
        when(linha.conclusao),
        formatMoneyRs(linha.total),
        linha.produtoCodigo || "—",
        linha.produto,
        linha.imei || "—",
        linha.pendente ? "Pendente" : "Recebido",
      ])}
      renderCell={(index, columnIndex) => {
        if (columnIndex !== 2) return null
        const linha = visiveis[index]
        if (!linha?.compraId) return "—"
        return (
          <button
            type="button"
            className="pdv-prod-lupa"
            aria-label={`Ver compra ${linha.compraCodigo || ""} da venda ${linha.code}`}
            onClick={() => verCompra(linha)}
          >
            <Search size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )
      }}
      hint={hint || (visiveis.length ? undefined : (aba === "pendente" ? "Nenhuma troca pendente neste filtro." : "Nenhuma troca recebida neste filtro."))}
      lead={(
        <div className="pdv-compra-cards pdv-compra-cards-2">
          <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${aba === "pendente" ? " is-on" : ""}`} onClick={() => setAba("pendente")}>
            <span>Pendentes</span>
            <strong>{pendentes}</strong>
            <em>No estoque, falta recolher</em>
          </button>
          <button type="button" className={`pdv-compra-card pdv-compra-card-concluidas${aba === "concluida" ? " is-on" : ""}`} onClick={() => setAba("concluida")}>
            <span>Concluídas</span>
            <strong>{concluidas}</strong>
            <em>Aparelho recebido</em>
          </button>
        </div>
      )}
      closedLabel={aba === "pendente" ? "Confirmar" : ""}
      closedAction={aba === "pendente" ? (index) => {
        const linha = visiveis[index]
        if (!linha) return null
        return (
          <span className="pdv-troca-receber">
            {linha.imei.trim().length >= 8 ? null : (
              <input
                value={imeis[chave(linha)] || ""}
                placeholder="IMEI"
                aria-label={`IMEI da troca ${linha.code}`}
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setImeis((atual) => ({ ...atual, [chave(linha)]: event.target.value.toUpperCase() }))}
              />
            )}
            <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={ocupado === chave(linha)} onClick={() => void confirmar(linha)}>
              {ocupado === chave(linha) ? "..." : "Confirmar"}
            </button>
          </span>
        )
      } : undefined}
      extra={(
        <>
          <SaleFilterBar
            draft={draft}
            onDraft={setDraft}
            onApply={setFiltros}
            onClear={() => {
              const limpo = mesAtualSaleFilters()
              setDraft(limpo)
              setFiltros(limpo)
            }}
          />
        </>
      )}
      foot={(
        <CompraVista
          compra={compraVista}
          carregando={compraCarregando}
          podeCusto={podeCusto}
          onClose={() => setCompraVista(null)}
          onAbrir={(id) => {
            setCompraVista(null)
            navigate(`/client/movimentacoes/compras/nova?id=${id}&faixa=concluidas`)
          }}
        />
      )}
    />
  )
}
