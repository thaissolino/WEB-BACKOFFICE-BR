import FilterPage from "../pdv/FilterPage"
import SearchableSelect from "../cadastros/produtos/SearchableSelect"
import { CadastroFrame } from "../cadastros/CadastroShell"
import { useLocation, useNavigate } from "react-router-dom"
import { FormEvent, MouseEvent, useRef, useState } from "react"
import { api } from "../../../services/api"
import { useNomeEstoque } from "../../../services/nomeEstoque"
import { FormRow, DatePreset } from "../cadastros/catalog/FormBits"
import { aquecerCatalogo, catalogoPronto, clientIdDoLojista, createCatalog, deleteCatalog, lancamentoDaLoja, lancamentoDoPainel, listCatalog, updateCatalog, type CatalogItem } from "../cadastros/catalog/catalogApi"
import { loadProductCategories, type ProductCategory } from "../cadastros/produtos/categoryModel"
import { listLojaCaixas } from "../cadastros/financeiro/caixaApi"
import { parseError } from "../../../services/api"
import { avisarSalvo } from "../avisoSalvo"
import { ArrowRight, CheckCircle2, ChevronDown, Clock, Paperclip, Pencil, Plus, RotateCcw, Search, Trash2, X } from "lucide-react"
import { useEffect, useMemo } from "react"
import "../vendas/pedidos.css"
import { todayIso } from "../../../utils/todayIso"
import { usePdvSession } from "../dashboard/PdvShell"
import { usePermissionStore } from "../../../store/permissionsStore"
import PdvOverlayModal from "../dashboard/PdvOverlayModal"
import { STORE_STORAGE_KEY } from "../dashboard/mockData"
import { filterLojaSales, EMPTY_SALE_FILTERS, type SaleFilters } from "./lojaSalesFilters"
import { SaleDetailPanel, VendasMovimento, listLojaSales, listVendasGestao, type LojaPdvSale } from "./LojaVendasPainel"
import NfeListPainel from "../cadastros/fiscal/NfeListPainel"
import { formatMoneyRs } from "../cadastros/produtos/types"
import { aquecerTransferencias, desfazerRecebidaLocal, marcarRecebidaLocal, pacoteDaLoja } from "./transferenciasCache"
const VENDA_COLS = [
  "Visualizar",
  "Cod. Vendas",
  "Loja",
  "Caixa",
  "Identificação",
  "Cliente",
  "Usuário",
  "Data Abertura",
  "Data Conclusão",
  "Total",
  "Frete",
  "Status",
  "Gerenciar",
]

const VENDA_FIELDS = [
  { key: "cod", label: "Cod. Vendas" },
  { key: "doc", label: "CNPJ / CPF" },
  { key: "nome", label: "Nome do Cliente" },
  { key: "abertura", label: "Data início da abertura", kind: "date" as const },
]

const VENDA_ACTIONS = [
  { label: "Concluídas", href: "/client/movimentacoes/vendas/concluidas" },
  { label: "Abertas", tone: "blue" as const, href: "/client/movimentacoes/vendas/abertas" },
  { label: "Nova", tone: "green" as const, href: "/client/pdv" },
]

export function VendasTodas() {
  return <VendasMovimento status="todas" />
}
export function VendasAbertas() {
  return <VendasMovimento status="espera" />
}
export function VendasConcluidas() {
  return <VendasMovimento status="finalizada" />
}
export function VendasEstornadas() {
  return <VendasMovimento status="estornada" />
}
export function PreVendas() {
  return <FilterPage title="PRÉ VENDAS" actions={VENDA_ACTIONS} fields={VENDA_FIELDS} columns={VENDA_COLS} emConstrucao />
}

export function PainelEntregas() {
  return (
    <CadastroFrame>
      <section className="pdv-cad-page" aria-labelledby="pdv-entregas">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-entregas">PAINEL DE ENTREGAS</h1>
          <div className="pdv-loc-kanban">
            <p className="pdv-cad-kicker" role="status">Em construção: o painel de entregas ainda não está ligado aos dados da loja, então ele não mostra entregas reais por enquanto.</p>
          </div>
        </div>
      </section>
    </CadastroFrame>
  )
}

function brl(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function useFinalizedSales() {
  const { storeId } = usePdvSession()
  const [sales, setSales] = useState<LojaPdvSale[]>([])
  const [lojaDaLista, setLojaDaLista] = useState(storeId)
  const [hint, setHint] = useState("Carregando...")
  if (lojaDaLista !== storeId) {
    setLojaDaLista(storeId)
    setSales([])
    setHint("Carregando...")
  }
  useEffect(() => {
    let vivo = true
    if (!storeId) {
      setSales([])
      setHint("Nenhuma venda registrada no caixa.")
      return
    }
    listLojaSales("finalizada", storeId)
      .then((rows) => {
        if (!vivo) return
        setSales(rows)
        setHint(rows.length ? "" : "Nenhuma venda registrada no caixa.")
      })
      .catch((err) => {
        if (vivo) setHint(parseError(err).friend || "Não foi possível carregar o caixa.")
      })
    return () => {
      vivo = false
    }
  }, [storeId])
  return { sales, hint }
}

function quandoCaixa(value?: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
}

function dataCaixaBr(iso: string) {
  const [year, month, day] = iso.split("-")
  if (!year || !month || !day) return ""
  return `${day}/${month}/${year}`
}

function periodoCaixa(inicio: string, fim: string) {
  const a = dataCaixaBr(inicio)
  const b = dataCaixaBr(fim)
  if (a && b) return `Período de ${a} a ${b}`
  if (a) return `A partir de ${a}`
  if (b) return `Até ${b}`
  return "Período todo"
}

function resumoFiltrosCaixa(filters: SaleFilters) {
  const partes = [periodoCaixa(filters.inicio, filters.fim), `Caixa: ${filters.caixa || "Todos"}`]
  if (filters.obs?.trim()) partes.push(`Obs: ${filters.obs.trim()}`)
  if (filters.forma?.trim()) partes.push(filters.forma.trim())
  if (filters.cod.trim()) partes.push(`Venda: ${filters.cod.trim()}`)
  if (filters.nome.trim()) partes.push(`Cliente: ${filters.nome.trim()}`)
  if (filters.estornadas === false) partes.push("Sem estornadas")
  return `Filtros: ${partes.join(" · ")}`
}

type CaixaAnexo = {
  id: string
  caixaName: string
  method: string
  receiptDate: string
  fileName: string
  contentType: string
}

function AnexosCaixa({
  caixa,
  method,
  date,
  items,
  onClose,
  onChange,
  gestao = false,
}: {
  caixa: string
  method: string
  date: string
  items: CaixaAnexo[]
  onClose: () => void
  onChange: () => void
  gestao?: boolean
}) {
  const [receiptDate, setReceiptDate] = useState(date)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [enviando, setEnviando] = useState(0)
  const [erro, setErro] = useState("")
  const [preview, setPreview] = useState<{ url: string; name: string; image: boolean } | null>(null)
  const [abrindo, setAbrindo] = useState("")
  const arquivos = useRef(new Map<string, Promise<Blob>>())

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url)
    }
  }, [preview])

  function caminhoDoAnexo(item: CaixaAnexo) {
    return gestao ? `/backoffice/caixas-lojas/anexos/${item.id}/file` : `/clients/caixa-anexos/${item.id}/file`
  }

  function carregarAnexo(item: CaixaAnexo) {
    const atual = arquivos.current.get(item.id)
    if (atual) return atual
    const pedido = api.get(caminhoDoAnexo(item), { responseType: "blob" }).then(({ data }) => data as Blob)
    arquivos.current.set(item.id, pedido)
    pedido.catch(() => arquivos.current.delete(item.id))
    return pedido
  }

  useEffect(() => {
    for (const item of items.slice(0, 8)) void carregarAnexo(item)
  }, [items, gestao])

  async function enviar(event: FormEvent) {
    event.preventDefault()
    if (gestao) return
    if (files.length === 0) {
      setErro("Escolha os comprovantes.")
      return
    }
    setBusy(true)
    setErro("")
    const falharam: File[] = []
    let ultimoErro = ""
    for (const [indice, arquivo] of files.entries()) {
      setEnviando(indice + 1)
      const body = new FormData()
      body.append("file", arquivo)
      try {
        await api.post("/clients/caixa-anexos", body, {
          params: { caixa, method, date: receiptDate },
        })
      } catch (err) {
        falharam.push(arquivo)
        ultimoErro = parseError(err).friend || "Não foi possível enviar o comprovante."
      }
    }
    setFiles(falharam)
    setEnviando(0)
    setBusy(false)
    if (falharam.length > 0) {
      setErro(
        falharam.length === files.length
          ? ultimoErro
          : `${files.length - falharam.length} de ${files.length} enviados. Faltaram: ${falharam.map((f) => f.name).join(", ")}`,
      )
    }
    if (falharam.length < files.length) onChange()
  }

  async function abrir(item: CaixaAnexo) {
    setErro("")
    setAbrindo(item.id)
    try {
      const blob = await carregarAnexo(item)
      const url = URL.createObjectURL(blob)
      setPreview((current) => {
        if (current?.url) URL.revokeObjectURL(current.url)
        return { url, name: item.fileName, image: blob.type.startsWith("image/") }
      })
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível abrir o comprovante.")
    } finally {
      setAbrindo("")
    }
  }

  async function remover(item: CaixaAnexo) {
    setErro("")
    try {
      await api.delete(`/clients/caixa-anexos/${item.id}`)
      if (preview?.name === item.fileName) setPreview(null)
      onChange()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível remover o comprovante.")
    }
  }

  return (
    <PdvOverlayModal open title={`Anexos ${method}`} size="form" icon={<Paperclip size={18} />} onClose={onClose}>
      <form className="pdv-caixa-anexo" onSubmit={enviar}>
        <label>
          Caixa
          <input value={caixa} readOnly />
        </label>
        <label>
          Data comprovante
          <input type="date" value={receiptDate} onChange={(event) => setReceiptDate(event.target.value)} />
        </label>
        {gestao ? null : (
        <div className="pdv-caixa-anexo-file">
          <input
            type="file"
            multiple
            accept="image/*,application/pdf"
            onChange={(event) => {
              const escolhidos = Array.from(event.target.files ?? [])
              setFiles((atuais) => {
                const vistos = new Set(atuais.map((f) => `${f.name}|${f.size}|${f.lastModified}`))
                return [...atuais, ...escolhidos.filter((f) => !vistos.has(`${f.name}|${f.size}|${f.lastModified}`))]
              })
              event.target.value = ""
            }}
          />
          <button className="pdv-cad-btn pdv-cad-btn-ink" type="submit" disabled={busy}>
            {busy ? `Enviando ${enviando} de ${files.length}...` : files.length > 1 ? `Enviar ${files.length}` : "Enviar"}
          </button>
        </div>
        )}
        {files.length > 0 ? (
          <ul>
            {files.map((arquivo) => (
              <li key={`${arquivo.name}|${arquivo.size}|${arquivo.lastModified}`}>
                <span>{arquivo.name}</span>
                <button
                  className="pdv-caixa-anexo-del"
                  type="button"
                  aria-label={`Tirar ${arquivo.name} da seleção`}
                  disabled={busy}
                  onClick={() => setFiles((atuais) => atuais.filter((f) => f !== arquivo))}
                >
                  <X size={15} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {erro ? <p className="pdv-caixa-anexo-erro">{erro}</p> : null}
        <ul>
          {items.length === 0 ? <li>Nenhum comprovante neste período.</li> : null}
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => void abrir(item)}>
                ({dataCaixaBr(item.receiptDate)}) {item.fileName}{abrindo === item.id ? " — abrindo…" : ""}
              </button>
              {gestao ? null : (
              <button className="pdv-caixa-anexo-del" type="button" aria-label="Remover comprovante" onClick={() => void remover(item)}>
                <X size={15} />
              </button>
              )}
            </li>
          ))}
        </ul>
        {preview ? (
          preview.image ? (
            <img src={preview.url} alt={preview.name} />
          ) : (
            <iframe title={preview.name} src={preview.url} />
          )
        ) : null}
      </form>
    </PdvOverlayModal>
  )
}

export function RelatorioCaixa() {
  const lugar = useLocation()
  const gestao = lugar.pathname.startsWith("/gestao/")
  const { storeId } = usePdvSession()
  const { permissions, user } = usePermissionStore()
  const [sales, setSales] = useState<LojaPdvSale[]>([])
  const [lojaDaLista, setLojaDaLista] = useState(storeId)
  const [caixasCad, setCaixasCad] = useState<string[]>([])
  // Caixas Lojas (gestao) NAO busca ao abrir: espera a pessoa fazer o
  // filtro e clicar em Filtrar. Ao abrir so vem a lista leve de caixas
  // do seletor (ativos que finalizam venda, igual as liberacoes).
  const [buscou, setBuscou] = useState(!gestao)
  const buscouRef = useRef(!gestao)
  const [hint, setHint] = useState(gestao ? "Escolha o filtro e clique em Filtrar para buscar." : "Carregando...")
  if (lojaDaLista !== storeId) {
    setLojaDaLista(storeId)
    setSales([])
    setHint(gestao && !buscouRef.current ? "Escolha o filtro e clique em Filtrar para buscar." : "Carregando...")
  }
  const [draft, setDraft] = useState<SaleFilters>(EMPTY_SALE_FILTERS)
  const [filters, setFilters] = useState<SaleFilters>(EMPTY_SALE_FILTERS)
  const [modo, setModo] = useState<"expandido" | "retraido">(gestao ? "retraido" : "expandido")
  const [forcado, setForcado] = useState<Record<string, boolean>>({})
  const [detail, setDetail] = useState<LojaPdvSale | null>(null)
  const [anexos, setAnexos] = useState<CaixaAnexo[]>([])
  const [anexoAlvo, setAnexoAlvo] = useState<{ caixa: string; method: string } | null>(null)

  function carregarGestao(incluirVendas: boolean) {
    return api.get("/backoffice/caixas-lojas", { params: { _t: Date.now(), vendas: incluirVendas ? 1 : 0 } }).then(({ data }) => {
      const rotulo = (loja: string, caixa: string) => `${String(loja || "Loja").trim()} — ${String(caixa || "Sem caixa").trim()}`
      const caixas = Array.isArray(data?.caixas) ? data.caixas : []
      const gestor = user?.role === "MASTER" || user?.role === "ADMIN" || user?.role === "ADMIN_BAG"
      const normalizar = (nome: unknown) => String(nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").replace(/\s*[-–]\s*/g, " — ").trim().toLocaleUpperCase("pt-BR")
      const liberados = gestor ? null : [...(permissions?.GERENCIAR_INVOICES?.CAIXAS_LOJAS_PERMITIDOS || []), ...((permissions?.GERENCIAR_INVOICES as any)?.CAIXAS_LOJAS || [])].map(normalizar).filter((nome: string) => nome && nome !== "JAIR BOLSONARO")
      const validos = [...new Set<string>(caixas.map((c: { lojaNome?: string; name?: string }) => rotulo(c.lojaNome || "", c.name || "")).filter((nome: string) => nome && (!liberados || liberados.some((liberado: string) => liberado === normalizar(nome) || normalizar(nome).endsWith(` — ${liberado}`)))))]
      setCaixasCad(validos)
      if (!incluirVendas) return
      const validosSet = new Set(validos)
      const rows = (Array.isArray(data?.sales) ? data.sales : [])
        .map((sale: LojaPdvSale) => ({ ...sale, caixaName: rotulo(sale.lojaNome || "", sale.caixaName) }))
        .filter((sale: LojaPdvSale) => validosSet.has(sale.caixaName))
      setSales(rows)
      setHint(rows.length ? "" : "Nenhuma movimentação para o filtro atual.")
    })
  }

  useEffect(() => {
    let vivo = true
    if (gestao) {
      carregarGestao(buscouRef.current).catch((err) => {
        if (vivo && buscouRef.current) setHint(parseError(err).friend || "Não foi possível carregar o caixa.")
      })
      return () => { vivo = false }
    }
    const pedido = storeId
      ? Promise.all([listLojaSales("finalizada", storeId), listLojaSales("estornada", storeId)])
      : Promise.resolve([[] as LojaPdvSale[], [] as LojaPdvSale[]] as const)
    pedido
      .then(([fechadas, estornadas]) => {
        if (!vivo) return
        const rows = [...fechadas, ...estornadas]
        setSales(rows)
        setHint(rows.length ? "" : "Nenhuma venda registrada no caixa.")
      })
      .catch((err) => {
        if (vivo) setHint(parseError(err).friend || "Não foi possível carregar o caixa.")
      })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugar.pathname, storeId, permissions, user])

  useEffect(() => {
    if (gestao) return
    if (!storeId) {
      setCaixasCad([])
      return
    }
    listLojaCaixas(true, storeId)
      .then((items) => setCaixasCad(items.map((item) => item.name.trim()).filter(Boolean)))
      .catch(() => setCaixasCad([]))
  }, [gestao, storeId])

  useEffect(() => {
    if (gestao && !buscou) {
      setAnexos([])
      return
    }
    api
      .get(gestao ? "/backoffice/caixas-lojas/anexos" : "/clients/caixa-anexos", { params: { inicio: filters.inicio, fim: filters.fim } })
      .then(({ data }) => setAnexos(data.items || []))
      .catch(() => setAnexos([]))
  }, [gestao, buscou, filters.inicio, filters.fim])

  const nomesCaixa = useMemo(() => {
    const nomes = new Set<string>(caixasCad)
    if (gestao) return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"))
    sales.forEach((sale) => {
      const nome = sale.caixaName.trim()
      if (nome) nomes.add(nome)
    })
    return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"))
  }, [gestao, caixasCad, sales])

  const formas = useMemo(() => {
    const nomes = new Set<string>()
    sales.forEach((sale) => {
      sale.payments.forEach((pay) => {
        const method = pay.method.trim()
        if (method) nomes.add(method)
      })
    })
    return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"))
  }, [sales])

  const grupos = useMemo(() => {
    if (gestao && !buscou) return []
    const filtered = filterLojaSales(sales, filters)
    const map = new Map<string, LojaPdvSale[]>()
    filtered.forEach((sale) => {
      const nome = sale.caixaName.trim() || "Sem caixa"
      const list = map.get(nome) || []
      list.push(sale)
      map.set(nome, list)
    })
    if (filters.caixa && filters.caixa !== "Todos" && !map.has(filters.caixa)) map.set(filters.caixa, [])
    if (!filters.caixa || filters.caixa === "Todos") caixasCad.forEach((nome) => { if (!map.has(nome)) map.set(nome, []) })
    return [...map.entries()]
      .map(([nome, list]) => {
        const pays = new Map<string, number>()
        list.sort((a, b) => new Date(a.finalizedAt || a.createdAt).getTime() - new Date(b.finalizedAt || b.createdAt).getTime())
        const forma = (filters.forma || "").trim().toLowerCase()
        list.forEach((sale) => {
          const linhas = sale.payments.length ? sale.payments : [{ method: "Sem forma", amount: sale.total }]
          linhas.forEach((pay) => {
            const method = pay.method.trim() || "Sem forma"
            if (forma && method.toLowerCase() !== forma) return
            pays.set(method, (pays.get(method) || 0) + pay.amount)
          })
        })
        const fechamento = [...pays.values()].reduce((sum, value) => sum + value, 0)
        return { nome, list, pays, fechamento }
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  }, [gestao, buscou, filters, sales, caixasCad])

  function aberto(nome: string) {
    if (nome in forcado) return forcado[nome]
    return modo === "expandido"
  }

  function escolherModo(next: "expandido" | "retraido") {
    setModo(next)
    setForcado({})
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista pdv-caixa-rel" aria-labelledby="pdv-caixa-rel-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-caixa-rel-title">RELATÓRIO DE CAIXA</h1>
          <form
            className="pdv-caixa-rel-filtros"
            onSubmit={(event) => {
              event.preventDefault()
              setFilters(draft)
              if (gestao) {
                buscouRef.current = true
                setBuscou(true)
                setHint("Buscando...")
                carregarGestao(true).catch((err) => setHint(parseError(err).friend || "Não foi possível carregar o caixa."))
              }
            }}
          >
            <label>
              Data Caixa início
              <span className="pdv-date-field">
                <input type="date" value={draft.inicio} onChange={(event) => setDraft({ ...draft, inicio: event.target.value })} />
                <DatePreset onPick={(inicio, fim) => setDraft({ ...draft, inicio, fim })} />
              </span>
            </label>
            <label>
              Data Caixa fim
              <span className="pdv-date-field">
                <input type="date" value={draft.fim} onChange={(event) => setDraft({ ...draft, fim: event.target.value })} />
                <DatePreset onPick={(inicio, fim) => setDraft({ ...draft, inicio, fim })} />
              </span>
            </label>
            <label>
              Caixa
              <SearchableSelect
                value={draft.caixa === "Todos" ? "" : draft.caixa}
                emptyLabel="Todos"
                options={nomesCaixa}
                onChange={(next) => setDraft({ ...draft, caixa: !next || next === "Todos" ? "Todos" : next })}
              />
            </label>
            <label>
              Observação
              <input type="text" value={draft.obs || ""} onChange={(event) => setDraft({ ...draft, obs: event.target.value })} />
            </label>
            <label>
              Tipo Financeiro
              <SearchableSelect
                value={draft.forma || ""}
                emptyLabel="Todos"
                options={formas}
                onChange={(next) => setDraft({ ...draft, forma: next === "Todos" ? "" : next })}
              />
            </label>
            <label>
              Código Venda
              <input type="text" value={draft.cod} onChange={(event) => setDraft({ ...draft, cod: event.target.value })} />
            </label>
            <label>
              Código do Cliente
              <input type="text" value={draft.nome} onChange={(event) => setDraft({ ...draft, nome: event.target.value })} />
            </label>
            <label>
              Exibir Estornadas
              <SearchableSelect
                hideEmpty
                value={draft.estornadas === false ? "Não" : "Sim"}
                options={["Sim", "Não"]}
                onChange={(next) => setDraft({ ...draft, estornadas: next !== "Não" })}
              />
            </label>
            <div className="pdv-caixa-rel-modos">
              <span>Visualizar relatório</span>
              <button type="button" aria-pressed={modo === "expandido"} onClick={() => escolherModo("expandido")}>Expandido</button>
              <button type="button" aria-pressed={modo === "retraido"} onClick={() => escolherModo("retraido")}>Retraído</button>
            </div>
            <div className="pdv-caixa-rel-go">
              <button className="pdv-cad-btn pdv-caixa-rel-limpar" type="button" onClick={() => { setDraft(EMPTY_SALE_FILTERS); setFilters(EMPTY_SALE_FILTERS); if (gestao) { buscouRef.current = false; setBuscou(false); setSales([]); setHint("Escolha o filtro e clique em Filtrar para buscar.") } }}>Limpar</button>
              <button className="pdv-cad-btn pdv-cad-btn-ink" type="submit">Filtrar</button>
            </div>
          </form>
          <p className="pdv-caixa-rel-filtros-resumo">{gestao && !buscou ? "Aguardando filtro." : resumoFiltrosCaixa(filters)}</p>

          {grupos.length === 0 ? <p className="pdv-caixa-rel-vazio">{hint || "Nenhuma movimentação para o filtro atual."}</p> : null}

          {grupos.map((grupo) => {
            const open = aberto(grupo.nome)
            return (
              <article className="pdv-caixa-rel-caixa" key={grupo.nome} data-open={open ? "true" : undefined}>
                <header>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setForcado((current) => ({ ...current, [grupo.nome]: !open }))}
                  >
                    <ChevronDown size={16} aria-hidden="true" />
                    {grupo.nome}
                  </button>
                  <span>{grupo.list.length} movimentações</span>
                </header>
                {open ? (
                  <table className="pdv-caixa-rel-mov">
                    <thead>
                      <tr>
                        <th className="pdv-col-texto">Pago no dia</th>
                        <th className="pdv-col-num">Código da venda</th>
                        <th className="pdv-col-texto">Obs</th>
                        <th className="pdv-col-texto">Cliente</th>
                        <th className="pdv-col-texto">Usuário</th>
                        <th className="pdv-col-texto">Forma de pagamento</th>
                        <th className="pdv-col-num">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grupo.list.length === 0 ? (
                        <tr><td colSpan={7}>Nenhuma movimentação neste caixa.</td></tr>
                      ) : grupo.list.flatMap((sale) => {
                        const forma = (filters.forma || "").trim().toLowerCase()
                        const linhas = (sale.payments.length
                          ? sale.payments
                          : [{ method: "Sem forma", amount: sale.total }]
                        ).filter((pay) => !forma || (pay.method.trim() || "Sem forma").toLowerCase() === forma)
                        return linhas.map((pay, index) => (
                          <tr key={`${sale.id}-${index}`}>
                            <td className="pdv-col-texto">{quandoCaixa(sale.finalizedAt || sale.createdAt)}</td>
                            <td className="pdv-col-num">
                              <button type="button" onClick={() => setDetail(sale)}>{sale.code}</button>
                            </td>
                            <td className="pdv-col-texto">{sale.notes?.trim() || ""}</td>
                            <td className="pdv-col-texto">{sale.customerName || ""}</td>
                            <td className="pdv-col-texto">{sale.sellerName || ""}</td>
                            <td className="pdv-col-texto">{pay.method}</td>
                            <td className="pdv-col-num">{formatMoneyRs(pay.amount)}</td>
                          </tr>
                        ))
                      })}
                      <tr className="pdv-caixa-rel-fecha">
                        <td className="pdv-col-texto" colSpan={6}>Fechamento</td>
                        <td className="pdv-col-num">{formatMoneyRs(grupo.fechamento)}</td>
                      </tr>
                    </tbody>
              </table>
          ) : null}
                <footer className="pdv-caixa-rel-tots">
                  {[...grupo.pays.entries()].map(([method, total]) => {
                    const qtd = anexos.filter((item) => item.caixaName === grupo.nome && item.method === method).length
                    return (
                      <p key={method}>
                        <span>{method}</span>
                        <strong>
                          {formatMoneyRs(total)}
                          <button
                            type="button"
                            className="pdv-caixa-rel-clip"
                            data-count={qtd ? "true" : undefined}
                            aria-label={`Anexos de ${method}`}
                            onClick={() => setAnexoAlvo({ caixa: grupo.nome, method })}
                          >
                            <Paperclip size={14} aria-hidden="true" />
                            {qtd ? <em>{qtd}</em> : null}
                          </button>
                        </strong>
                      </p>
                    )
                  })}
                  <p className="is-fecha"><span>Fechamento</span><strong>{formatMoneyRs(grupo.fechamento)}</strong></p>
                </footer>
              </article>
            )
          })}
          </div>
      </section>
      {anexoAlvo ? (
        <AnexosCaixa
          caixa={anexoAlvo.caixa}
          method={anexoAlvo.method}
          date={filters.fim || filters.inicio || todayIso()}
          items={anexos.filter((item) => item.caixaName === anexoAlvo.caixa && item.method === anexoAlvo.method)}
          onClose={() => setAnexoAlvo(null)}
          gestao={gestao}
          onChange={() => {
            api
              .get(gestao ? "/backoffice/caixas-lojas/anexos" : "/clients/caixa-anexos", { params: { inicio: filters.inicio, fim: filters.fim } })
              .then(({ data }) => setAnexos(data.items || []))
              .catch(() => undefined)
          }}
        />
      ) : null}
      {detail ? <SaleDetailPanel sale={detail} onClose={() => setDetail(null)} /> : null}
    </CadastroFrame>
  )
}
export function RelatorioContaCorrente() {
  const [rows, setRows] = useState<string[][]>([])
  const [hint, setHint] = useState("Carregando o caixa…")

  useEffect(() => {
    api
      .get("/clients/conta")
      .then(({ data }) => {
        const balance = Number(data?.balance) || 0
        const lines = Array.isArray(data?.lines) ? data.lines : []
        setRows(
          lines.map((line: { date: string; description: string; value: number; balance: number }) => {
            const amount = Number(line.value) || 0
            const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
            return [
              new Date(line.date).toLocaleString("pt-BR"),
              line.description || "—",
              amount < 0 ? money(Math.abs(amount)) : "",
              amount > 0 ? money(amount) : "",
              money(Number(line.balance) || 0),
            ]
          }),
        )
        setHint(
          lines.length
            ? `Saldo ${balance.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}. Valor negativo é o que você deve.`
            : "Nenhum lançamento no caixa.",
        )
      })
      .catch(() => {
        setRows([])
        setHint("Não foi possível abrir o caixa.")
      })
  }, [])

  return (
    <FilterPage
      title="RELATÓRIO DE CONTA CORRENTE"
      fields={[
        { key: "inicio", label: "Data inicio", kind: "date" },
        { key: "fim", label: "Data fim", kind: "date" },
      ]}
      columns={["Data", "Histórico", "Débito", "Crédito", "Saldo"]}
      rows={rows}
      hint={hint}
    />
  )
}
export function RelatorioCaixaDetalhado() {
  const { sales, hint } = useFinalizedSales()
  const rows = sales.flatMap((sale) => {
    const when = new Date(sale.finalizedAt || sale.createdAt).toLocaleString("pt-BR")
    if (!sale.payments.length) {
      return [[when, sale.caixaName || "Sem caixa", "—", brl(sale.total)]]
    }
    return sale.payments.map((pay) => [when, sale.caixaName || "Sem caixa", pay.method, brl(pay.amount)])
  })
  return (
    <FilterPage
      title="RELATÓRIO DE CAIXA DETALHADO"
      fields={[
        { key: "inicio", label: "Data Caixa inicio", kind: "date" },
        { key: "fim", label: "Data Caixa fim", kind: "date" },
      ]}
      columns={["Data", "Caixa", "Forma de Pagamento", "Valor"]}
      rows={rows}
      hint={hint || undefined}
    />
  )
}
export function ConciliacaoBancaria() {
  return (
    <FilterPage
      title="CONCILIAÇÃO BANCÁRIA"
      emConstrucao
      fields={[
        { key: "inicio", label: "Data inicio", kind: "date" },
        { key: "fim", label: "Data fim", kind: "date" },
        { key: "conta", label: "Conta", kind: "select", options: ["Todas"] },
      ]}
      columns={["Data", "Documento", "Histórico", "Valor", "Conciliado"]}
    />
  )
}

export function ContasReceber() {
  return (
    <FilterPage
      title="CONTAS A RECEBER"
      emConstrucao
      fields={[
        { key: "cliente", label: "Cliente" },
        { key: "venc", label: "Vencimento", kind: "date" },
        { key: "pago", label: "Pago", kind: "select", options: ["Todos", "Sim", "Não"] },
        { key: "forma", label: "Forma de Pagamento", kind: "select", options: ["Todos", "Cartão", "Cheque", "Crediário"] },
      ]}
      columns={["Cliente", "Documento", "Vencimento", "Valor", "Pago"]}
    />
  )
}
export function ContasPagar() {
  return (
    <FilterPage
      title="CONTAS A PAGAR"
      emConstrucao
      fields={[
        { key: "fornecedor", label: "Fornecedor" },
        { key: "venc", label: "Vencimento", kind: "date" },
        { key: "pago", label: "Pago", kind: "select", options: ["Todos", "Sim", "Não"] },
      ]}
      columns={["Fornecedor", "Documento", "Vencimento", "Valor", "Pago"]}
    />
  )
}
export function FluxoCaixa() {
  const { sales, hint } = useFinalizedSales()
  const grouped = new Map<string, number>()
  sales.forEach((sale) => {
    const day = new Date(sale.finalizedAt || sale.createdAt).toLocaleDateString("pt-BR")
    grouped.set(day, (grouped.get(day) || 0) + sale.total)
  })
  let balance = 0
  const rows = [...grouped.entries()].map(([day, total]) => {
    balance += total
    return [day, brl(total), "—", brl(balance)]
  })
  return (
    <FilterPage
      title="FLUXO DE CAIXA"
      fields={[
        { key: "inicio", label: "Data inicio", kind: "date" },
        { key: "fim", label: "Data fim", kind: "date" },
      ]}
      columns={["Data", "Entradas", "Saídas", "Saldo"]}
      rows={rows}
      hint={hint || "As saídas ainda não entram neste fluxo: o saldo soma só as entradas das vendas concluídas."}
    />
  )
}
export function PrevisaoFluxo() {
  return (
    <FilterPage
      title="PREVISÃO DE FLUXO DE CAIXA"
      emConstrucao
      fields={[
        { key: "inicio", label: "Data inicio", kind: "date" },
        { key: "fim", label: "Data fim", kind: "date" },
      ]}
      columns={["Data", "Receber", "Pagar", "Saldo previsto"]}
    />
  )
}

type LojaOpcao = { id: string; nome: string; clientId: string; label: string }

const ESTOQUE_GERAL_ID = "geral"

function nomeEhEstoqueGeral(nome: string, atual = "ESTOQUE GERAL") {
  const texto = nome.trim().toLocaleUpperCase("pt-BR")
  return texto === "ESTOQUE GERAL" || texto === atual.trim().toLocaleUpperCase("pt-BR")
}

function lojaDoLancamento(item: CatalogItem, nomeEstoque: string) {
  const payload = item.payload || {}
  const storeId = String(payload.storeId || "")
  const origem = String(payload.origem || "")
  const loja = String(payload.loja || "").trim()
  const central = storeId === ESTOQUE_GERAL_ID || nomeEhEstoqueGeral(loja, nomeEstoque) || (origem === "backoffice" && !payload.clientId && !loja)
  return central ? nomeEstoque : (loja || "—")
}

type PlanoOpcao = { label: string; plano: string; grupo: string; centro: string; codigo: string }

function maiusculo(value: string) {
  return value.trim().toLocaleUpperCase("pt-BR")
}

function contasDoPayload(payload: Record<string, unknown>) {
  const raw = payload.contas
  if (!Array.isArray(raw)) return [] as Array<{ codigo: string; nome: string }>
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const codigo = String((item as { codigo?: unknown }).codigo ?? "").trim()
    const nome = String((item as { nome?: unknown }).nome ?? "").trim()
    if (!nome) return []
    return [{ codigo, nome }]
  })
}

function proximoCodigoPlano(rows: CatalogItem[]) {
  let max = 0
  for (const row of rows) {
    for (const conta of contasDoPayload(row.payload || {})) {
      const numero = Number(conta.codigo)
      if (Number.isInteger(numero) && numero > max) max = numero
    }
  }
  return max + 1
}

function opcoesDePlano(rows: CatalogItem[]): PlanoOpcao[] {
  const out: PlanoOpcao[] = []
  for (const row of rows) {
    const centro = maiusculo(row.name)
    const grupo = maiusculo(String(row.payload.grupo || centro))
    const contas = Array.isArray(row.payload.contas) ? row.payload.contas : []
    const validas = contas.flatMap((conta) => {
      if (!conta || typeof conta !== "object") return []
      const nome = maiusculo(String((conta as { nome?: unknown }).nome || ""))
      const codigo = String((conta as { codigo?: unknown }).codigo || "").trim()
      if (!nome) return []
      return [{ nome, codigo }]
    })
    if (!validas.length) {
      if (centro) out.push({ label: centro, plano: centro, grupo, centro, codigo: "" })
      continue
    }
    for (const conta of validas) {
      out.push({
        label: conta.codigo ? `${conta.codigo} · ${conta.nome} · ${centro}` : `${conta.nome} · ${centro}`,
        plano: conta.nome,
        grupo,
        centro,
        codigo: conta.codigo,
      })
    }
  }
  return out.sort((a, b) => {
    const esquerda = Number(a.codigo)
    const direita = Number(b.codigo)
    const na = Number.isFinite(esquerda) && a.codigo.trim() !== "" ? esquerda : Number.POSITIVE_INFINITY
    const nb = Number.isFinite(direita) && b.codigo.trim() !== "" ? direita : Number.POSITIVE_INFINITY
    return na - nb || a.label.localeCompare(b.label, "pt-BR")
  })
}

function nomesDePlano(rows: CatalogItem[]) {
  const nomes = new Set<string>()
  for (const row of rows) {
    if (row.name.trim()) nomes.add(maiusculo(row.name))
    if (!Array.isArray(row.payload.contas)) continue
    for (const conta of row.payload.contas) {
      if (!conta || typeof conta !== "object") continue
      const nome = maiusculo(String((conta as { nome?: unknown }).nome || ""))
      if (nome) nomes.add(nome)
    }
  }
  return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

function lojaAtualId(sessionId: string) {
  if (sessionId) return sessionId
  try {
    return sessionStorage.getItem(STORE_STORAGE_KEY) || ""
  } catch {
    return ""
  }
}

export function CadastrarDespesa({ receita = false }: { receita?: boolean }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const session = usePdvSession()
  const backofficeTela = pathname.startsWith("/gestao/")
  const nomeEstoque = useNomeEstoque(backofficeTela ? "backoffice" : "loja")
  const listPath = pathname.startsWith("/gestao/")
    ? "/gestao/movimentacoes/financeiro/despesas"
    : "/client/movimentacoes/financeiro/despesas"
  const [caixas, setCaixas] = useState<string[]>([])
  const [caixasProntas, setCaixasProntas] = useState(false)
  const [planos, setPlanos] = useState<PlanoOpcao[]>([])
  const [planosFonte, setPlanosFonte] = useState<CatalogItem[]>([])
  const [planoAberto, setPlanoAberto] = useState(false)
  const [planoCentro, setPlanoCentro] = useState("")
  const [planoNome, setPlanoNome] = useState("")
  const [planoSalvando, setPlanoSalvando] = useState(false)
  const [planoErro, setPlanoErro] = useState("")
  const [lojas, setLojas] = useState<LojaOpcao[]>([])
  const [status, setStatus] = useState("")
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [codigoSalvo, setCodigoSalvo] = useState<number | null>(null)
  const arquivoRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState({ descricao: "", total: "R$ 0,00", data: todayIso(), caixa: "", plano: "", lojaId: "" })

  useEffect(() => {
    listCatalog("account_plan", true)
      .then((rows) => {
        setPlanosFonte(rows)
        setPlanos(opcoesDePlano(rows))
      })
      .catch(() => {
        setPlanosFonte([])
        setPlanos([])
      })
  }, [])

  useEffect(() => {
    let ativo = true
    const loja = lojas.find((item) => item.id === form.lojaId)
    const noEstoque = backofficeTela && (!loja || loja.id === ESTOQUE_GERAL_ID || nomeEhEstoqueGeral(loja.nome, nomeEstoque))
    if (noEstoque) {
      setCaixas([])
      setCaixasProntas(true)
      return
    }
    setCaixas([])
    setCaixasProntas(false)
    const pedido = backofficeTela
      ? api.get("/backoffice/caixas-da-loja", { params: { storeId: form.lojaId } }).then(({ data }) => {
          const lista = Array.isArray(data?.caixas) ? data.caixas : []
          return lista.map((item: unknown) => String(item || "").trim()).filter(Boolean)
        })
      : session.storeId
        ? listLojaCaixas(true, form.lojaId || session.storeId).then((rows) => rows.map((item) => item.name))
        : Promise.resolve([] as string[])
    pedido
      .then((nomes) => {
        if (!ativo) return
        setCaixas(nomes)
        setCaixasProntas(true)
      })
      .catch(() => {
        if (!ativo) return
        setCaixas([])
        setCaixasProntas(true)
      })
    return () => {
      ativo = false
    }
  }, [backofficeTela, form.lojaId, lojas, nomeEstoque, session.storeId])

  useEffect(() => {
    let ativo = true
    const backoffice = pathname.startsWith("/gestao/")
    const pedido = backoffice ? api.get("/backoffice/stores") : api.get("/clients/stores")
    pedido
      .then(({ data }) => {
        if (!ativo) return
        const raw = (data?.stores || []) as Array<{
          id: string
          name: string
          status?: string
          storeCode?: string | null
          clientId?: string | null
          clientName?: string | null
        }>
        const ativas = raw.filter((item) => item.id && String(item.status || "ACTIVE") !== "INACTIVE")
        const variosClientes = new Set(ativas.map((item) => item.clientId || "")).size > 1
        const mapeadas = ativas.map((item) => {
          const code = String(item.storeCode || "").trim()
          const nome = String(item.name || "").trim()
          const base = code && nome ? `${code} - ${nome}` : nome || code || "Loja"
          const label = variosClientes && item.clientName ? `${base} (${item.clientName})` : base
          return { id: item.id, nome, clientId: String(item.clientId || ""), label }
        })
        const preferida = lojaAtualId(session.storeId)
        let linhas = mapeadas
        let padrao = linhas.find((item) => item.id === preferida)?.id || linhas[0]?.id || ""
        if (backoffice) {
          const existente = mapeadas.find((item) => nomeEhEstoqueGeral(item.nome, nomeEstoque))
          const geral: LojaOpcao = existente
            ? { ...existente, nome: nomeEstoque, clientId: "", label: nomeEstoque }
            : { id: ESTOQUE_GERAL_ID, nome: nomeEstoque, clientId: "", label: nomeEstoque }
          linhas = [geral, ...mapeadas.filter((item) => item.id !== geral.id && !nomeEhEstoqueGeral(item.nome, nomeEstoque))]
          padrao = geral.id
        }
        setLojas(linhas)
        setForm((atual) => ({
          ...atual,
          lojaId: atual.lojaId && linhas.some((item) => item.id === atual.lojaId) ? atual.lojaId : padrao,
        }))
      })
      .catch(() => {
        if (!ativo) return
        if (!backoffice) {
          setLojas([])
          return
        }
        const geral: LojaOpcao = { id: ESTOQUE_GERAL_ID, nome: nomeEstoque, clientId: "", label: nomeEstoque }
        setLojas([geral])
        setForm((atual) => ({ ...atual, lojaId: atual.lojaId || geral.id }))
      })
    return () => {
      ativo = false
    }
  }, [pathname, session.storeId, nomeEstoque])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!form.descricao.trim() || !parseMoney(form.total)) {
      setStatus("Informe a descrição e o valor.")
      return
    }
    if (lojas.length && !form.lojaId) {
      setStatus("Selecione a loja.")
      return
    }
    try {
      const backoffice = pathname.startsWith("/gestao/")
      const loja = lojas.find((item) => item.id === form.lojaId)
      const geral = backoffice && Boolean(loja && (loja.id === ESTOQUE_GERAL_ID || nomeEhEstoqueGeral(loja.nome, nomeEstoque)))
      const clientId = backoffice ? "" : loja?.clientId || clientIdDoLojista()
      let code = codigoSalvo
      if (!code) {
        const escolhido = planos.find((item) => item.label === form.plano)
      const item = await createCatalog("expense", {
        name: maiusculo(form.descricao),
        payload: {
          ...form,
            caixa: (geral || caixas.length === 0) ? "" : form.caixa,
            plano: escolhido?.plano || form.plano,
            grupo: escolhido?.grupo || form.plano,
            centro: escolhido?.centro || "",
            planoCodigo: escolhido?.codigo || "",
            storeId: loja?.id || "",
            loja: geral ? nomeEstoque : loja?.nome || "",
          tipo: receita ? "receita" : "despesa",
            origem: geral || backoffice ? "backoffice" : "loja",
            ...(arquivo ? { comprovante: arquivo.name } : {}),
          ...(clientId ? { clientId } : {}),
        },
      })
        code = item.code
        setCodigoSalvo(code)
      }
      if (arquivo && code) {
        const body = new FormData()
        body.append("file", arquivo)
        await api.post(`/clients/catalog/expense/${code}/comprovante`, body)
      }
      avisarSalvo(receita ? "Receita salva." : "Despesa salva.")
      navigate(listPath)
    } catch (err) {
      setStatus(parseError(err).friend || "Não foi possível salvar.")
    }
  }

    function abrirPlano() {
      const escolhido = planos.find((item) => item.label === form.plano)
      setPlanoCentro(escolhido?.centro || "")
      setPlanoNome("")
      setPlanoErro("")
      setPlanoAberto(true)
    }

    async function salvarPlano(event: FormEvent) {
      event.preventDefault()
      if (planoSalvando) return
      const centro = maiusculo(planoCentro)
      const nome = maiusculo(planoNome)
      if (!centro || !nome) {
        setPlanoErro("Informe o centro de custo e o nome da conta.")
        return
      }
      const codigo = String(proximoCodigoPlano(planosFonte))
      const existente = planosFonte.find((row) => maiusculo(row.name) === centro)
      setPlanoSalvando(true)
      setPlanoErro("")
      try {
        if (existente) {
          const contas = contasDoPayload(existente.payload || {})
          await updateCatalog("account_plan", existente.code, {
            name: centro,
            payload: {
              ...existente.payload,
              grupo: maiusculo(String(existente.payload.grupo || centro)),
              contas: [...contas, { codigo, nome }],
            },
          })
        } else {
          await createCatalog("account_plan", {
            name: centro,
            payload: { grupo: centro, contas: [{ codigo, nome }] },
          })
        }
        const rows = await listCatalog("account_plan", true)
        const opcoes = opcoesDePlano(rows)
        setPlanosFonte(rows)
        setPlanos(opcoes)
        const nova = opcoes.find((item) => item.codigo === codigo && item.centro === centro) || opcoes.find((item) => item.label === `${codigo} · ${nome} · ${centro}`)
        setForm((atual) => ({ ...atual, plano: nova?.label || `${codigo} · ${nome} · ${centro}` }))
        setPlanoAberto(false)
        avisarSalvo("Plano de contas incluído.")
      } catch (err) {
        setPlanoErro(parseError(err).friend || "Não foi possível cadastrar o plano de contas.")
      } finally {
        setPlanoSalvando(false)
      }
    }

    const centrosPlano = [...new Set(planosFonte.map((row) => maiusculo(row.name)).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"))
    const lojaDoForm = lojas.find((item) => item.id === form.lojaId)
    const noEstoque = backofficeTela && (!lojaDoForm || lojaDoForm.id === ESTOQUE_GERAL_ID || nomeEhEstoqueGeral(lojaDoForm.nome, nomeEstoque))
    const caixaLivre = noEstoque || (backofficeTela && caixasProntas && caixas.length === 0)

    return (
      <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page" aria-labelledby="pdv-desp-form">
        <div className="pdv-cad-sheet">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate(listPath)}>
              Voltar
            </button>
            <h1 id="pdv-desp-form">{receita ? "CADASTRAR RECEITA" : "CADASTRAR DESPESA"}</h1>
          </div>
          <form className="pdv-cad-form" onSubmit={onSubmit}>
            <FormRow label="Loja">
              <SearchableSelect
                value={lojas.find((item) => item.id === form.lojaId)?.label || ""}
                emptyLabel="Selecione a loja"
                options={lojas.map((item) => item.label)}
                hideEmpty={lojas.length > 0}
                onChange={(next) => {
                  const escolhida = lojas.find((item) => item.label === next)
                  setForm({ ...form, lojaId: escolhida?.id || "", caixa: "" })
                }}
              />
            </FormRow>
            <FormRow label="Descrição">
              <input value={form.descricao} onChange={(event) => setForm({ ...form, descricao: event.target.value.toLocaleUpperCase("pt-BR") })} autoComplete="off" />
            </FormRow>
            <FormRow label="Plano de Conta">
              <div className="pdv-desp-plano">
                <SearchableSelect
                  value={form.plano}
                  emptyLabel="Selecione"
                  options={planos.map((item) => item.label)}
                  onChange={(next) => setForm({ ...form, plano: next === "Selecione" ? "" : next })}
                />
                <button className="pdv-cad-btn" type="button" onClick={abrirPlano}>
                  <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                  Cadastrar plano
                </button>
              </div>
            </FormRow>
            <FormRow label="Valor">
              <input
                value={form.total}
                onFocus={(event) => {
                  if (form.total.replace(/\s/g, "") === "R$0,00") event.currentTarget.select()
                }}
                onKeyDown={(event) => {
                  if (event.key !== "," && event.key !== ".") return
                  event.preventDefault()
                  const atual = form.total.replace(/\s/g, "")
                  if (atual !== "R$0,00" && atual.includes(",")) return
                  const ints = atual === "R$0,00"
                    ? "0"
                    : (atual.replace(/R\$/gi, "").replace(/\D/g, "").replace(/^0+(?=\d)/, "") || "0")
                  setForm({ ...form, total: `R$ ${ints},` })
                }}
                onChange={(event) => setForm({ ...form, total: maskValorReais(form.total, event.target.value) })}
                inputMode="decimal"
                autoComplete="off"
              />
            </FormRow>
            <FormRow label="Data">
              <span className="pdv-date-field">
              <input type="date" value={form.data} onChange={(event) => setForm({ ...form, data: event.target.value })} />
                <DatePreset onPick={(inicio) => setForm({ ...form, data: inicio || todayIso() })} />
              </span>
            </FormRow>
            <FormRow label="Caixa">
              {caixaLivre ? (
                <input className="pdv-desp-caixa-travado" value="Sem caixa" disabled readOnly />
              ) : (
                <SearchableSelect
                  value={form.caixa}
                  emptyLabel="Sem caixa"
                  options={caixas}
                  onChange={(next) => setForm({ ...form, caixa: next === "Sem caixa" ? "" : next })}
                />
              )}
            </FormRow>
            <FormRow label="Comprovante">
              <div className="pdv-desp-comprovante">
                <button className="pdv-cad-btn" type="button" onClick={() => arquivoRef.current?.click()}>
                  <Paperclip size={16} aria-hidden="true" />
                  Anexar
                </button>
                <input
                  ref={arquivoRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.png,.jpg,.jpeg,.webp,.gif,.pdf"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null
                    if (file && file.size > 8 * 1024 * 1024) {
                      setStatus("O comprovante deve ter no máximo 8 MB.")
                      event.target.value = ""
                      setArquivo(null)
                      return
                    }
                    setArquivo(file)
                    setStatus("")
                  }}
                />
                <span>{arquivo ? arquivo.name : "Nenhum arquivo"}</span>
                {arquivo ? (
                  <button
                    className="pdv-cad-icon-btn"
                    type="button"
                    aria-label="Tirar comprovante"
                    onClick={() => {
                      setArquivo(null)
                      if (arquivoRef.current) arquivoRef.current.value = ""
                    }}
                  >
                    <X size={14} />
                  </button>
                ) : null}
              </div>
            </FormRow>
            {status ? <p className="pdv-prod-status" role="status">{status}</p> : null}
            <div className="pdv-cad-form-go">
              <button className="pdv-cad-btn pdv-cad-btn-green" type="submit">
                <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                Salvar
              </button>
            </div>
          </form>
        </div>
      </section>
      <PdvOverlayModal
        open={planoAberto}
        title="Cadastrar plano de contas"
        size="form"
        icon={<Plus size={18} aria-hidden="true" />}
        onClose={() => {
          if (!planoSalvando) setPlanoAberto(false)
        }}
      >
        <form className="pdv-desp-plano-modal" onSubmit={salvarPlano}>
          <label>
            Centro de custo
            <input
              list="pdv-desp-centros"
              value={planoCentro}
              onChange={(event) => setPlanoCentro(event.target.value.toLocaleUpperCase("pt-BR"))}
              autoComplete="off"
              placeholder="Ex.: DESPESAS OPERACIONAIS"
            />
            <datalist id="pdv-desp-centros">
              {centrosPlano.map((centro) => (
                <option key={centro} value={centro} />
              ))}
            </datalist>
          </label>
          <label>
            Nome da conta
            <input
              value={planoNome}
              onChange={(event) => setPlanoNome(event.target.value.toLocaleUpperCase("pt-BR"))}
              autoComplete="off"
              placeholder="Ex.: ALUGUEL"
              data-pdv-modal-initial=""
            />
          </label>
          <p>Código {proximoCodigoPlano(planosFonte)}. A conta entra no plano e já fica selecionada nesta {receita ? "receita" : "despesa"}.</p>
          {planoErro ? <p className="pdv-prod-status" role="status">{planoErro}</p> : null}
          <div className="pdv-desp-plano-acoes">
            <button className="pdv-cad-btn" type="button" disabled={planoSalvando} onClick={() => setPlanoAberto(false)}>
              Cancelar
            </button>
            <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={planoSalvando}>
              {planoSalvando ? "Salvando..." : "Salvar plano"}
            </button>
          </div>
        </form>
      </PdvOverlayModal>
    </CadastroFrame>
  )
}

export function ListarDespesas() {
  const { pathname } = useLocation()
  const { storeId } = usePdvSession()
  const backoffice = pathname.startsWith("/gestao/")
  const nomeEstoque = useNomeEstoque(backoffice ? "backoffice" : "loja")
  const base = backoffice ? "/gestao/movimentacoes/financeiro" : "/client/movimentacoes/financeiro"
  const despesasSalvas = catalogoPronto("expense")
  const planosSalvos = catalogoPronto("account_plan", true)
  const despesasIniciais = despesasSalvas
    ? (backoffice
      ? despesasSalvas.filter(lancamentoDoPainel)
      : despesasSalvas.filter((item) => lancamentoDaLoja(item, clientIdDoLojista(), storeId || lojaAtualId(""))))
    : null
  const [itens, setItens] = useState<CatalogItem[]>(despesasIniciais || [])
  const [planos, setPlanos] = useState<string[]>(planosSalvos ? nomesDePlano(planosSalvos) : [])
  const [busca, setBusca] = useState({ nome: "", plano: "" })
  const [hint, setHint] = useState(despesasIniciais ? (despesasIniciais.length ? "" : "Nenhuma despesa ou receita lançada.") : "Carregando...")
  const [marcados, setMarcados] = useState<number[]>([])
  const [pedirExcluir, setPedirExcluir] = useState(false)
  const [excluindo, setExcluindo] = useState(false)
  const [erroExcluir, setErroExcluir] = useState("")
  const [erroArquivo, setErroArquivo] = useState("")
  const [detalhe, setDetalhe] = useState<CatalogItem | null>(null)
  useEffect(() => {
    function visiveisDe(items: CatalogItem[]) {
      return backoffice
        ? items.filter(lancamentoDoPainel)
        : items.filter((item) => lancamentoDaLoja(item, clientIdDoLojista(), storeId || lojaAtualId("")))
    }
    const despesasProntas = catalogoPronto("expense")
    if (despesasProntas) {
      const visiveis = visiveisDe(despesasProntas)
      setItens(visiveis)
      setHint(visiveis.length ? "" : "Nenhuma despesa ou receita lançada.")
    }
    const planosProntos = catalogoPronto("account_plan", true)
    if (planosProntos) setPlanos(nomesDePlano(planosProntos))
    aquecerCatalogo("account_plan", true)
      .then((rows) => setPlanos(nomesDePlano(rows)))
      .catch(() => setPlanos([]))
    aquecerCatalogo("expense")
      .then((items) => {
        const visiveis = visiveisDe(items)
        setItens(visiveis)
        setHint(visiveis.length ? "" : "Nenhuma despesa ou receita lançada.")
      })
      .catch(() => setHint("Não foi possível carregar."))
  }, [backoffice, storeId])
  const filtrados = useMemo(() => {
    const nome = busca.nome.trim().toLowerCase()
    const plano = busca.plano.trim()
    return itens.filter((item) => {
      if (nome && !item.name.toLowerCase().includes(nome)) return false
      if (plano && plano !== "Todos" && maiusculo(String(item.payload?.plano || "")) !== maiusculo(plano)) return false
      return true
    }).sort((a, b) => {
      const dataA = String(a.payload?.data || "")
      const dataB = String(b.payload?.data || "")
      if (dataA !== dataB) return dataB.localeCompare(dataA)
      return b.code - a.code
    })
  }, [busca.nome, busca.plano, itens])
  const rows = filtrados.map((item) => [
          String(item.code),
          maiusculo(item.name),
    maiusculo(String(item.payload?.plano || "—")) || "—",
          String(item.payload?.tipo || "despesa"),
          String(item.payload?.data || "—"),
          String(item.payload?.caixa || "—"),
    lojaDoLancamento(item, nomeEstoque),
    formatValorLista(item.payload.total, String(item.payload?.tipo || "despesa") !== "receita"),
  ])
  const alvos = filtrados.filter((item) => marcados.includes(item.code))
  const tiposAlvo = new Set(alvos.map((item) => String(item.payload.tipo || "despesa")))
  const tituloExcluir = tiposAlvo.size === 1 && tiposAlvo.has("receita")
    ? "Excluir receitas"
    : tiposAlvo.size === 1
      ? "Excluir despesas"
      : "Excluir lançamentos"
  const todosMarcados = filtrados.length > 0 && filtrados.every((item) => marcados.includes(item.code))

  function alternarMarca(code: number) {
    setMarcados((atual) => atual.includes(code) ? atual.filter((item) => item !== code) : [...atual, code])
  }

  function alternarTodos() {
    const codes = filtrados.map((item) => item.code)
    setMarcados((atual) => todosMarcados ? atual.filter((code) => !codes.includes(code)) : [...new Set([...atual, ...codes])])
  }

  async function abrirComprovante(item: CatalogItem) {
    setErroArquivo("")
    try {
      const { data } = await api.get(`/clients/catalog/expense/${item.code}/comprovante`, { responseType: "blob" })
      const blob = data as Blob
      const url = URL.createObjectURL(blob)
      window.open(url, "_blank", "noopener")
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      setErroArquivo(parseError(err).friend || "Não foi possível abrir o comprovante.")
    }
  }

  async function confirmarExclusao() {
    const codes = alvos.map((item) => item.code)
    if (!codes.length || excluindo) return
    setExcluindo(true)
    setErroExcluir("")
    try {
      await deleteCatalog("expense", codes)
      setItens((atual) => atual.filter((item) => !codes.includes(item.code)))
      setMarcados((atual) => atual.filter((code) => !codes.includes(code)))
      setDetalhe((atual) => (atual && codes.includes(atual.code) ? null : atual))
      setPedirExcluir(false)
      avisarSalvo(codes.length === 1
        ? (tiposAlvo.has("receita") ? "Receita excluída." : "Despesa excluída.")
        : `${codes.length} lançamentos excluídos.`)
    } catch (err) {
      setErroExcluir(parseError(err).friend || "Não foi possível excluir.")
    } finally {
      setExcluindo(false)
    }
  }

  return (
    <>
    <FilterPage
      title="RECEITA / DESPESAS REGISTRADA"
      actions={[
        ...(marcados.length ? [{
          label: `Excluir marcados (${marcados.length})`,
          tone: "red" as const,
          onClick: () => {
            setErroExcluir("")
            setPedirExcluir(true)
          },
        }] : []),
        { label: "Cadastrar Despesa", tone: "green" as const, href: `${base}/despesas/cadastrar` },
        { label: "Cadastrar Receita", tone: "blue" as const, href: `${base}/receitas/cadastrar` },
        {
          label: "Cadastrar Plano de Conta",
          tone: "ink" as const,
          href: backoffice ? "/gestao/cadastro/financeiro/plano-conta/cadastrar" : "/client/financeiro/plano-conta/cadastrar",
        },
      ]}
      fields={[
        { key: "nome", label: "Descrição" },
        { key: "plano", label: "Plano de Conta", kind: "search", options: ["Todos", ...planos] },
      ]}
      columns={["Código", "Descrição", "Plano de Conta", "Tipo", "Data", "Caixa", "Loja", "Valor"]}
      rows={rows}
      renderCell={(index, columnIndex) => {
        if (columnIndex !== 7) return undefined
        const item = filtrados[index]
        if (!item) return undefined
        const receita = String(item.payload?.tipo || "despesa") === "receita"
        return <span className={receita ? "pdv-valor-pos" : "pdv-valor-neg"}>{rows[index]?.[7]}</span>
      }}
      extra={erroArquivo ? <p className="pdv-prod-status" role="alert">{erroArquivo}</p> : undefined}
      rowLeadLabel="Comprovante"
      rowLeadCenter
      closedCenter
      rowLead={(index) => {
        const item = filtrados[index]
        const nome = String(item?.payload?.comprovante || "").trim()
        if (!item || !nome) return "—"
        return (
          <button
            className="pdv-cad-icon-btn"
            type="button"
            aria-label={`Abrir comprovante ${nome}`}
            title={nome}
            onClick={(event) => {
              event.stopPropagation()
              void abrirComprovante(item)
            }}
          >
            <Paperclip size={16} aria-hidden="true" />
          </button>
        )
      }}
      hint={rows.length ? undefined : hint || "Nenhuma despesa ou receita lançada."}
      submitLabel="Filtrar"
      pageClass="pdv-cli-page pdv-padrao-lista"
      filtersClass="pdv-cad-filters-linha"
      onSearch={(values) => setBusca({ nome: values.nome || "", plano: values.plano || "" })}
      markAll={(
        <input
          type="checkbox"
          aria-label="Marcar todos"
          checked={todosMarcados}
          onChange={alternarTodos}
        />
      )}
      rowMark={(index) => {
        const item = filtrados[index]
        if (!item) return null
        return (
          <input
            type="checkbox"
            aria-label={`Marcar ${item.name}`}
            checked={marcados.includes(item.code)}
            onClick={(event) => event.stopPropagation()}
            onChange={() => alternarMarca(item.code)}
          />
        )
      }}
      closedLabel="Visualizar"
      closedAction={(index) => {
        const item = filtrados[index]
        if (!item) return null
        return (
          <button
            className="venda-lupa"
            type="button"
            aria-label={`Ver lançamento ${item.code}`}
            onClick={(event) => {
              event.stopPropagation()
              setDetalhe(item)
            }}
          >
            <Search size={15} />
          </button>
        )
      }}
    />
    <PdvOverlayModal
      open={pedirExcluir}
      title={tituloExcluir}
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
            <button className="pdv-cad-btn pdv-cad-btn-red" type="button" disabled={excluindo} onClick={() => void confirmarExclusao()}>
              {excluindo ? "Excluindo..." : "Excluir"}
            </button>
          </div>
        </>
      }
    >
      <p>
        {alvos.length === 1
          ? `Excluir ${alvos[0]?.name || "este lançamento"}?`
          : `Excluir ${alvos.length} lançamentos marcados?`}
      </p>
    </PdvOverlayModal>
    <PdvOverlayModal
      open={Boolean(detalhe)}
      title={String(detalhe?.payload?.tipo || "despesa") === "receita" ? "Receita" : "Despesa"}
      size="form"
      icon={<Search size={18} strokeWidth={2.2} />}
      onClose={() => setDetalhe(null)}
    >
      {detalhe ? <FichaLancamento item={detalhe} nomeEstoque={nomeEstoque} onAbrir={() => void abrirComprovante(detalhe)} /> : null}
    </PdvOverlayModal>
    </>
  )
}

type LojaDestino = {
  id: string
  name: string
  clientName: string
  city: string
  phone: string
}

const LOJA_MANUTENCAO: LojaDestino = {
  id: "manutencao",
  name: "MANUTENÇÃO",
  clientName: "Manutenção",
  city: "",
  phone: "",
}

type LinhaTransferencia = {
  productId: string
  code: string
  name: string
  categoryId: string
  category: string
  stock: number
  qty: number
  cost: number
  imeis: string[]
}

function imeiLimpo(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "")
}

function pedeSerial(categorias: ProductCategory[], categoryId: string, category: string) {
  const id = categoryId.trim()
  const nome = category.trim().toLowerCase()
  if (!id && !nome) return true
  const row = categorias.find((item) => String(item.code) === id || item.id === id || item.name.trim().toLowerCase() === nome)
  if (!row) return true
  return row.requireSerial !== false
}

function CampoSerial({
  productId,
  storeId,
  value,
  ocupados,
  onChange,
}: {
  productId: string
  storeId: string
  value: string
  ocupados: string[]
  onChange: (imei: string) => void
}) {
  const [lista, setLista] = useState<string[] | null>(null)
  const [q, setQ] = useState("")
  const [aberto, setAberto] = useState(false)
  const [posicao, setPosicao] = useState({ top: 0, left: 0, width: 280 })
  const caixa = useRef<HTMLLabelElement>(null)

  const ocupadosRef = useRef(ocupados)
  ocupadosRef.current = ocupados
  const valorRef = useRef(value)
  valorRef.current = value

  useEffect(() => {
    let ativo = true
    api.get(`/clients/products/${productId}/imeis`, { params: { garantir: "1", storeId } }).then(({ data }) => {
      if (!ativo) return
      const imeis = ((data?.imeis || []) as string[]).map((item) => imeiLimpo(String(item))).filter((item) => item.length >= 8)
      setLista(imeis)
      if (!imeiLimpo(valorRef.current)) {
        const bloqueados = new Set(ocupadosRef.current.map(imeiLimpo).filter(Boolean))
        const livre = imeis.find((item) => !bloqueados.has(item))
        if (livre) onChange(livre)
      }
    }).catch(() => {
      if (ativo) setLista([])
    })
    return () => {
      ativo = false
    }
  }, [productId, storeId])

  function abrir() {
    const rect = caixa.current?.getBoundingClientRect()
    if (rect) setPosicao({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 280) })
    setAberto(true)
    setQ(value)
  }

  useEffect(() => {
    if (!aberto) return
    function fechar(event: PointerEvent) {
      if (caixa.current && !caixa.current.contains(event.target as Node)) setAberto(false)
    }
    function tecla(event: KeyboardEvent) {
      if (event.key === "Escape") setAberto(false)
    }
    document.addEventListener("pointerdown", fechar, true)
    window.addEventListener("keydown", tecla, true)
    return () => {
      document.removeEventListener("pointerdown", fechar, true)
      window.removeEventListener("keydown", tecla, true)
    }
  }, [aberto])

  const bloqueados = new Set(ocupados.map(imeiLimpo).filter(Boolean))
  const filtro = imeiLimpo(q)
  const visiveis = (lista || []).filter((imei) => {
    if (bloqueados.has(imei) && imei !== imeiLimpo(value)) return false
    return !filtro || imei.includes(filtro)
  })

  return (
    <label className="pdv-transf-serial-busca" ref={caixa}>
      <input
        value={aberto ? q : value}
        placeholder="Serial/IMEI"
        aria-label="Serial ou IMEI"
        autoComplete="off"
        spellCheck={false}
        onFocus={abrir}
        onChange={(event) => {
          const texto = imeiLimpo(event.target.value)
          setQ(texto)
          abrir()
          onChange(texto)
        }}
      />
      {aberto ? (
        <ul style={{ position: "fixed", top: posicao.top, left: posicao.left, width: posicao.width }}>
          {lista === null ? <li>Buscando...</li> : visiveis.length === 0 ? (
            <li>Nenhum serial/IMEI deste produto no estoque.</li>
          ) : visiveis.slice(0, 8).map((imei) => (
            <li key={imei}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(imei)
                  setAberto(false)
                  setQ("")
                }}
              >
                {imei}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </label>
  )
}

function lojasDaSessao(stores: Array<{ id: string; name: string; owner: string }>, storeId: string): LojaDestino[] {
  if (!storeId) return []
  return stores
    .filter((item) => item.id && item.id !== storeId)
    .map((item) => ({
      id: item.id,
      name: item.name,
      clientName: item.owner || "",
      city: "",
      phone: "",
    }))
}

export function TransferenciaLojas() {
  const navigate = useNavigate()
  const { storeId, storeName, stores } = usePdvSession()
  const daSessao = useMemo(() => lojasDaSessao(stores, storeId), [stores, storeId])
  const [remotas, setRemotas] = useState<LojaDestino[] | null>(null)
  const [consultaFalhou, setConsultaFalhou] = useState(false)
  const [destino, setDestino] = useState<LojaDestino | null>(null)
  const lojas = useMemo(() => {
    const porId = new Map(daSessao.map((item) => [item.id, item]))
    for (const item of remotas || []) {
      if (!item.id || item.id === storeId) continue
      const anterior = porId.get(item.id)
      porId.set(item.id, {
        id: item.id,
        name: item.name || anterior?.name || "",
        clientName: item.clientName || anterior?.clientName || "",
        city: item.city || anterior?.city || "",
        phone: item.phone || anterior?.phone || "",
      })
    }
    return [...porId.values(), LOJA_MANUTENCAO]
  }, [daSessao, remotas, storeId])

  useEffect(() => {
    setDestino((atual) => (atual && atual.id === storeId ? null : atual))
  }, [storeId])

  useEffect(() => {
    if (!storeId) return
    let ativo = true
    api
      .get("/clients/stores")
      .then(({ data }) => {
        if (!ativo) return
        const lista = (Array.isArray(data?.stores) ? data.stores : []) as Array<{
          id?: string
          name?: string
          clientName?: string | null
          city?: string | null
          phone?: string | null
        }>
        setRemotas(lista
          .filter((loja) => loja.id && loja.id !== storeId)
          .map((loja) => ({
            id: String(loja.id),
            name: String(loja.name || ""),
            clientName: String(loja.clientName || ""),
            city: String(loja.city || ""),
            phone: String(loja.phone || ""),
          })))
      })
      .catch(() => {
        if (ativo) setConsultaFalhou(true)
      })
    return () => {
      ativo = false
    }
  }, [storeId])

  if (destino) {
  return (
      <AberturaTransferencia
        origemId={storeId}
        origemNome={storeName}
        destino={destino}
        onVoltar={() => setDestino(null)}
      />
    )
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista pdv-transf-page pdv-transf-lojas" aria-labelledby="pdv-transf-lojas">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate(-1)}>
              Voltar
            </button>
            <h1 id="pdv-transf-lojas">ESCOLHA DA LOJA PARA TRANSFERÊNCIA</h1>
          </div>
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-num">Transf.</th>
                  <th className="pdv-col-texto">Loja destino</th>
                  <th className="pdv-col-texto">Razão</th>
                  <th className="pdv-col-texto">Cidade</th>
                  <th className="pdv-col-texto">Telefone</th>
                </tr>
              </thead>
              <tbody>
                {lojas.map((loja) => (
                  <tr key={loja.id} className="pdv-cad-row-link" onClick={() => setDestino(loja)}>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-mais"
                        type="button"
                        aria-label={`Abrir transferência para ${loja.name}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          setDestino(loja)
                        }}
                      >
                        <Plus size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-texto">{loja.name || "—"}</td>
                    <td className="pdv-col-texto">{loja.clientName || "—"}</td>
                    <td className="pdv-col-texto">{loja.city || "—"}</td>
                    <td className="pdv-col-texto">{loja.phone || "—"}</td>
                  </tr>
                ))}
                {lojas.length ? null : (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={5}>
                      {remotas || consultaFalhou ? "Nenhuma outra loja deste lojista para transferência." : "Carregando lojas..."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {lojas.length ? <p className="pdv-cad-kicker">Registro 1 a {lojas.length}, total de {lojas.length}</p> : null}
        </div>
      </section>
    </CadastroFrame>
  )
}

function AberturaTransferencia({
  origemId,
  origemNome,
  destino,
  onVoltar,
}: {
  origemId: string
  origemNome: string
  destino: LojaDestino
  onVoltar: () => void
}) {
  const [abertura, setAbertura] = useState<{ id: string; code: number; createdAt: string } | null>(null)
  const [codigo, setCodigo] = useState("")
  const [produto, setProduto] = useState("")
  const [listaAberta, setListaAberta] = useState(false)
  const buscaRef = useRef<HTMLLabelElement>(null)
  const [categorias, setCategorias] = useState<ProductCategory[]>([])
  const [sugestoes, setSugestoes] = useState<Array<{ id: string; code: string; name: string; reference: string; categoryId: string; category: string; stock: number; cost: number }>>([])
  const [buscando, setBuscando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const [linhas, setLinhas] = useState<LinhaTransferencia[]>([])
  const [obs, setObs] = useState("")
  const [transportadoras, setTransportadoras] = useState<CatalogItem[]>([])
  const [transportadora, setTransportadora] = useState("")
  const [erro, setErro] = useState("")
  const [aviso, setAviso] = useState("")
  const [ocupado, setOcupado] = useState(false)

  const eManutencao = destino.id === LOJA_MANUTENCAO.id

  useEffect(() => {
    let ativo = true
    if (eManutencao) {
      setAbertura({ id: LOJA_MANUTENCAO.id, code: 0, createdAt: new Date().toISOString() })
    } else {
      api
        .post("/clients/loja-transferencias", { origemId, destinoId: destino.id })
        .then(({ data }) => {
          if (!ativo) return
          setAbertura({ id: String(data.id), code: Number(data.code) || 0, createdAt: String(data.createdAt || "") })
        })
        .catch((err) => {
          if (!ativo) return
          const parsed = parseError(err)
          setErro(parsed.friend || parsed.message || "Não foi possível abrir a transferência.")
        })
    }
    listCatalog("carrier", true).then((items) => {
      if (ativo) setTransportadoras(items)
    }).catch(() => undefined)
    loadProductCategories(true).then((rows) => {
      if (ativo) setCategorias(rows)
    }).catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [origemId, destino.id, eManutencao])

  const qtde = linhas.reduce((sum, line) => sum + line.qty, 0)
  const total = linhas.reduce((sum, line) => sum + line.qty * line.cost, 0)

  useEffect(() => {
    const termo = produto.trim()
    if (termo.length < 2) {
      setSugestoes([])
      setBuscando(false)
      return
    }
    let ativo = true
    setBuscando(true)
    const timer = window.setTimeout(() => {
      api
        .get("/clients/products", { params: { search: termo, ativo: "1", rapido: "1", storeId: origemId } })
        .then(({ data }) => {
          if (!ativo) return
          const products = (Array.isArray(data?.products) ? data.products : []) as Array<{
            id: string
            code?: string
            name?: string
            lojaName?: string
            reference?: string
            categoryId?: string
            category?: string
            lojaStock?: number
            lojaCostAverage?: number
            costPrice?: number
            lojaCostPrice?: number
          }>
          setSugestoes(products.slice(0, 8).map((item) => ({
            id: item.id,
            code: String(item.code || ""),
            name: String(item.lojaName || item.name || ""),
            reference: String(item.reference || ""),
            categoryId: String(item.categoryId || ""),
            category: String(item.category || ""),
            stock: Math.floor(Number(item.lojaStock) || 0),
            cost: Number(item.lojaCostAverage) || Number(item.costPrice) || Number(item.lojaCostPrice) || 0,
          })))
        })
        .catch(() => {
          if (ativo) setSugestoes([])
        })
        .finally(() => {
          if (ativo) setBuscando(false)
        })
    }, 180)
    return () => {
      ativo = false
      window.clearTimeout(timer)
    }
  }, [produto, origemId])

  useEffect(() => {
    function fecharPonteiro(event: PointerEvent) {
      if (!buscaRef.current?.contains(event.target as Node)) setListaAberta(false)
    }
    function fecharTecla(event: KeyboardEvent) {
      if (event.key !== "Escape" && event.key !== "Esc") return
      setListaAberta(false)
      const ativo = document.activeElement
      if (ativo instanceof HTMLElement && buscaRef.current?.contains(ativo)) ativo.blur()
    }
    document.addEventListener("pointerdown", fecharPonteiro, true)
    window.addEventListener("keydown", fecharTecla, true)
    return () => {
      document.removeEventListener("pointerdown", fecharPonteiro, true)
      window.removeEventListener("keydown", fecharTecla, true)
    }
  }, [])

  function colocar(alvo: { id: string; code: string; name: string; categoryId?: string; category?: string; stock: number; cost: number }) {
    const stock = Math.floor(Number(alvo.stock) || 0)
    const cost = Number(alvo.cost) || 0
    if (!alvo.id) {
      setErro("Produto não encontrado.")
      return
    }
    if (stock <= 0) {
      setErro("Esse produto está sem estoque na loja de origem.")
      return
    }
    let limited = false
    setLinhas((current) => {
      const existente = current.find((line) => line.productId === alvo.id)
      if (existente) {
        if (existente.qty >= stock) limited = true
        const qty = Math.min(existente.qty + 1, stock)
        const imeis = existente.imeis.slice(0, qty)
        while (imeis.length < qty) imeis.push("")
        return current.map((line) => line.productId === alvo.id ? { ...line, qty, imeis, stock, cost } : line)
      }
      return [...current, {
        productId: alvo.id,
        code: alvo.code,
        name: alvo.name,
        categoryId: String(alvo.categoryId || ""),
        category: String(alvo.category || ""),
        stock,
        qty: 1,
        cost,
        imeis: [""],
      }]
    })
    if (limited) {
      setErro("A quantidade chegou no estoque da loja de origem.")
      return
    }
    setErro("")
    setCodigo("")
    setProduto("")
    setSugestoes([])
    setListaAberta(false)
  }

  async function adicionar() {
    if (ocupado || aviso) return
    const code = codigo.trim().toLowerCase()
    const name = produto.trim().toLowerCase()
    if (code) {
      const naLista = sugestoes.find((item) => item.code.toLowerCase() === code)
      if (naLista) {
        colocar(naLista)
        return
      }
      setOcupado(true)
      setErro("")
      setListaAberta(false)
      try {
        const { data } = await api.get("/clients/products", { params: { search: codigo.trim(), ativo: "1", rapido: "1", storeId: origemId } })
        const products = (Array.isArray(data?.products) ? data.products : []) as Array<{
          id?: string
          code?: string
          name?: string
          lojaName?: string
          categoryId?: string
          category?: string
          lojaStock?: number
          lojaCostAverage?: number
          costPrice?: number
          lojaCostPrice?: number
        }>
        const exato = products.find((item) => String(item.code || "").trim().toLowerCase() === code)
        if (!exato?.id) {
          setErro("Nenhum produto com esse código.")
          return
        }
        colocar({
          id: String(exato.id),
          code: String(exato.code || ""),
          name: String(exato.lojaName || exato.name || ""),
          categoryId: String(exato.categoryId || ""),
          category: String(exato.category || ""),
          stock: Math.floor(Number(exato.lojaStock) || 0),
          cost: Number(exato.lojaCostAverage) || Number(exato.costPrice) || Number(exato.lojaCostPrice) || 0,
        })
      } catch (err) {
        const parsed = parseError(err)
        setErro(parsed.friend || parsed.message || "Não foi possível buscar o produto.")
      } finally {
        setOcupado(false)
      }
      return
    }
    const peloNome = sugestoes.find((item) => item.name.toLowerCase() === name) || (sugestoes.length === 1 ? sugestoes[0] : undefined)
    if (peloNome) {
      colocar(peloNome)
      return
    }
    setErro(sugestoes.length ? "Escolha o produto na lista." : "Informe o código ou o nome do produto.")
  }

  async function concluir() {
    if (!abertura || ocupado) return
    if (!linhas.length) {
      setErro("Inclua um produto na transferência.")
      return
    }
    setOcupado(true)
    setErro("")
    const lines = linhas.map((line) => ({
      productId: line.productId,
      code: line.code,
      name: line.name,
      qty: line.qty,
      cost: line.cost,
      imeis: pedeSerial(categorias, line.categoryId, line.category) ? line.imeis.map(imeiLimpo).filter(Boolean) : [],
    }))
    try {
      if (eManutencao) {
        await api.post("/clients/manutencao", { lines, storeId: origemId })
        setConfirmar(false)
        setAviso("Os aparelhos saíram do estoque disponível e estão em manutenção. A coluna Manutenção mostra a quantidade, e o IMEI volta quando o aparelho retornar.")
        return
      }
      await api.post(`/clients/loja-transferencias/${abertura.id}/concluir`, {
        obs,
        transportadora,
        lines,
      })
      setConfirmar(false)
      setAviso(`Transferência ${abertura.code} enviada para ${destino.name}. Ela fica em abertas até a loja confirmar o recebimento.`)
    } catch (err) {
      const parsed = parseError(err)
      setErro(parsed.friend || parsed.message || "Não foi possível concluir a transferência.")
    } finally {
      setOcupado(false)
    }
  }

  const quando = abertura?.createdAt ? new Date(abertura.createdAt) : new Date()
  const dataTexto = Number.isNaN(quando.getTime())
    ? ""
    : quando.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-transf pdv-transf-page" aria-labelledby="pdv-transf-abre">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={onVoltar}>
              Voltar
            </button>
            <h1 id="pdv-transf-abre">Transferência</h1>
          </div>
          <div className="pdv-transf-rota">
            <div>
              <span>Da loja</span>
              <strong>{origemNome || "—"}</strong>
            </div>
            <span className="pdv-transf-seta" aria-hidden="true">
              <ArrowRight size={26} strokeWidth={2.6} />
            </span>
            <div>
              <span>Para a loja</span>
              <strong>{destino.name || "—"}</strong>
            </div>
            <div>
              <span>Número</span>
              <strong>{eManutencao ? "—" : abertura ? abertura.code : "..."}</strong>
              <em>{dataTexto}</em>
            </div>
          </div>
          <div className="pdv-transf-add">
            <label htmlFor="pdv-transf-cod">
              Código
              <input
                id="pdv-transf-cod"
                value={codigo}
                placeholder="Código"
                autoComplete="off"
                disabled={Boolean(aviso)}
                onChange={(event) => setCodigo(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    void adicionar()
                  }
                }}
              />
            </label>
            <label className="pdv-transf-add-prod" htmlFor="pdv-transf-nome" ref={buscaRef}>
              Produto
              <input
                id="pdv-transf-nome"
                value={produto}
                placeholder="Nome ou referência"
                autoComplete="off"
                disabled={Boolean(aviso)}
                onFocus={() => setListaAberta(true)}
                onBlur={(event) => {
                  const proximo = event.relatedTarget
                  if (!buscaRef.current?.contains(proximo instanceof Node ? proximo : null)) setListaAberta(false)
                }}
                onChange={(event) => {
                  setProduto(event.target.value)
                  setListaAberta(true)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setListaAberta(false)
                    return
                  }
                  if (event.key === "Enter") {
                    event.preventDefault()
                    setListaAberta(false)
                    void adicionar()
                  }
                }}
              />
              {listaAberta && produto.trim().length >= 2 ? (
                <ul className="pdv-transf-hits">
                  {buscando ? <li>Buscando...</li> : null}
                  {!buscando && sugestoes.length === 0 ? <li>Nenhum produto encontrado.</li> : null}
                  {sugestoes.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => colocar(item)}
                      >
                        <b>{item.code || "—"}</b>
                        <strong>{item.name}</strong>
                        <em>Est. {item.stock}</em>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </label>
            <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={ocupado || Boolean(aviso)} onClick={() => void adicionar()}>
              Adicionar
            </button>
          </div>
          <p className="pdv-transf-dica">O produto sai desta loja agora. Na outra loja ele entra no estoque quando o recebimento for confirmado.</p>
          {erro ? <p className="pdv-logo-msg" role="alert">{erro}</p> : null}
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table pdv-transf-grade">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Produto</th>
                  <th className="pdv-transf-serial">Serial/IMEI</th>
                  <th className="pdv-transf-num">Estoque</th>
                  <th className="pdv-transf-num">Qtde</th>
                  <th className="pdv-transf-num">Custo</th>
                  <th className="pdv-transf-num">Total</th>
                  <th className="pdv-col-centro" />
                </tr>
              </thead>
              <tbody>
                {linhas.map((line) => (
                  <tr key={line.productId}>
                    <td className="pdv-transf-cod">{line.code || "—"}</td>
                    <td>{line.name}</td>
                    <td className="pdv-transf-serial">
                      {pedeSerial(categorias, line.categoryId, line.category) ? line.imeis.map((imei, index) => (
                        <CampoSerial
                          key={`${line.productId}-${index}`}
                          productId={line.productId}
                          storeId={origemId}
                          value={imei}
                          ocupados={linhas.flatMap((item) => item.productId === line.productId ? item.imeis.filter((_, itemIndex) => itemIndex !== index) : item.imeis)}
                          onChange={(next) => setLinhas((current) => current.map((item) => {
                            if (item.productId !== line.productId) return item
                            const imeis = item.imeis.slice()
                            imeis[index] = next
                            return { ...item, imeis }
                          }))}
                        />
                      )) : "—"}
                    </td>
                    <td className="pdv-transf-num">{line.stock}</td>
                    <td className="pdv-transf-num">
                      <input
                        className="pdv-transf-qty"
                        inputMode="numeric"
                        aria-label={`Quantidade de ${line.name}`}
                        value={String(line.qty)}
                        onChange={(event) => {
                          const digits = Math.floor(Number(event.target.value.replace(/\D/g, "")) || 0)
                          const qty = Math.min(Math.max(1, digits || 1), Math.max(1, line.stock))
                          setLinhas((current) => current.map((item) => {
                            if (item.productId !== line.productId) return item
                            const imeis = item.imeis.slice(0, qty)
                            while (imeis.length < qty) imeis.push("")
                            return { ...item, qty, imeis }
                          }))
                        }}
                      />
                    </td>
                    <td className="pdv-transf-num">{money(line.cost)}</td>
                    <td className="pdv-transf-num">{money(line.qty * line.cost)}</td>
                    <td className="pdv-col-centro">
                      <button
                        className="pdv-transf-x"
                        type="button"
                        aria-label={`Tirar ${line.name}`}
                        onClick={() => setLinhas((current) => current.filter((item) => item.productId !== line.productId))}
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {linhas.length ? null : (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={8}>Adicione um produto pelo código ou pelo nome.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="pdv-transf-extra">
            <label>
              Observação
              <input value={obs} onChange={(event) => setObs(event.target.value)} autoComplete="off" disabled={Boolean(aviso)} />
            </label>
            <label>
              Transportadora
              <select value={transportadora} onChange={(event) => setTransportadora(event.target.value)} disabled={Boolean(aviso)}>
                <option value="">Selecione</option>
                {transportadoras.map((item) => (
                  <option key={item.code} value={item.name}>{item.name}</option>
                ))}
              </select>
            </label>
          </div>
          <footer className="pdv-transf-acoes">
            <p>Quantidade <strong>{qtde}</strong></p>
            <p>Total no custo <strong>{money(total)}</strong></p>
            <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={ocupado || !abertura || !linhas.length || Boolean(aviso)} onClick={() => {
              const falta = linhas.find((line) => pedeSerial(categorias, line.categoryId, line.category) && line.imeis.some((item) => imeiLimpo(item).length < 8))
              if (falta) {
                setErro(`Informe o serial/IMEI de ${falta.name}.`)
                return
              }
              const usados = linhas.flatMap((line) => pedeSerial(categorias, line.categoryId, line.category) ? line.imeis.map(imeiLimpo) : [])
              if (new Set(usados).size !== usados.length) {
                setErro("O mesmo serial/IMEI foi informado duas vezes.")
                return
              }
              setErro("")
              setConfirmar(true)
            }}>
              Transferir
            </button>
          </footer>
          {aviso ? (
            <div className="pdv-transf-modal" role="presentation">
              <div className="pdv-transf-dialog" role="dialog" aria-labelledby="pdv-transf-feita">
                <h2 id="pdv-transf-feita">{eManutencao ? "Enviado para manutenção" : "Transferência enviada"}</h2>
                <p>{aviso}</p>
                <div>
                  <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" onClick={onVoltar}>Ok</button>
                </div>
              </div>
            </div>
          ) : null}
          {confirmar ? (
            <div className="pdv-transf-modal" role="presentation" onClick={() => setConfirmar(false)}>
              <div className="pdv-transf-dialog" role="dialog" aria-labelledby="pdv-transf-confirma" onClick={(event) => event.stopPropagation()}>
                <h2 id="pdv-transf-confirma">{eManutencao ? "Enviar para manutenção" : "Confirmar transferência"}</h2>
                <p>
                  {eManutencao
                    ? `${qtde} ${qtde === 1 ? "unidade sai" : "unidades saem"} do estoque disponível e ${qtde === 1 ? "passa" : "passam"} a constar na coluna Manutenção. O IMEI deixa a venda até o aparelho voltar.`
                    : `${qtde} ${qtde === 1 ? "unidade sai" : "unidades saem"} de ${origemNome || "origem"} agora. Em ${destino.name} ${qtde === 1 ? "ela entra" : "elas entram"} no estoque só depois da confirmação do recebimento, pelo preço de custo.`}
                </p>
                <p>Total <strong>{money(total)}</strong></p>
                <div>
                  <button className="pdv-cad-btn" type="button" onClick={() => setConfirmar(false)}>Cancelar</button>
                  <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={ocupado} onClick={() => void concluir()}>Confirmar</button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </CadastroFrame>
  )
}
type TransferLine = { code: string; name: string; qty: number; price: number; imeis: string[]; productId?: string }

function TrocaSerial({
  orderId,
  productId,
  value,
  storeId,
  onTrocou,
}: {
  orderId: string
  productId: string
  value: string
  storeId: string
  onTrocou: (lines: TransferLine[]) => void
}) {
  const [lista, setLista] = useState<string[]>([])
  const [erro, setErro] = useState("")
  useEffect(() => {
    if (!productId) return
    let vivo = true
    api.get(`/clients/products/${productId}/imeis`).then(({ data }) => {
      if (!vivo) return
      setLista(((data?.imeis || []) as string[]).map((item) => imeiLimpo(String(item))).filter((item) => item.length >= 8))
    }).catch(() => {
      if (vivo) setLista([])
    })
    return () => { vivo = false }
  }, [productId])
  const atual = imeiLimpo(value)
  const opcoes = [...new Set([atual, ...lista].filter((item) => item.length >= 8))]
  return (
    <li>
      <select
        value={atual}
        aria-label="Trocar IMEI"
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          const novo = imeiLimpo(event.target.value)
          if (!novo || novo === atual) return
          setErro("")
          void api.put(`/clients/transferencias/${orderId}/imei`, { antigo: atual, novo, storeId }).then(({ data }) => {
            const lines = (data?.order?.lines || []) as TransferLine[]
            if (lines.length) onTrocou(lines)
          }).catch((err) => {
            setErro(parseError(err).friend || parseError(err).message || "Não foi possível trocar o IMEI.")
          })
        }}
      >
        {opcoes.map((imei) => <option key={imei} value={imei}>{imei}</option>)}
      </select>
      {erro ? <span className="pdv-logo-msg">{erro}</span> : null}
    </li>
  )
}
type TransferOrder = {
  id: string
  code: string
  date: string
  state: string
  total: number
  received?: boolean
  loja?: boolean
  partner?: string
  destino?: string
  lines?: TransferLine[]
}

function money(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function parseMoney(value: string) {
  const clean = value.trim().replace(/[R$\s]/g, "")
  if (!clean) return null
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean
  const number = Number(normalized)
  if (!Number.isFinite(number) || number < 0) return null
  return Math.round(number * 100) / 100
}

function maskValorReais(previous: string, raw: string) {
  const prev = (previous || "R$ 0,00").replace(/\s/g, "")
  let body = raw.replace(/R\$/gi, "").replace(/\s/g, "")
  if (prev === "R$0,00") {
    const marcado = body.replace(/\./g, ",")
    if (marcado === "," || marcado === "0," || marcado === "0,00," || marcado === "0,00.") return "R$ 0,"
    if (/^0,00\d+$/.test(marcado)) {
      const extra = marcado.slice(4).replace(/\D/g, "").replace(/^0+(?=\d)/, "")
      return extra ? `R$ ${extra}` : "R$ 0,00"
    }
    if (/^\d+0,00$/.test(marcado)) {
      const extra = marcado.slice(0, -4).replace(/\D/g, "").replace(/^0+(?=\d)/, "")
      return extra ? `R$ ${extra}` : "R$ 0,00"
    }
  }
  body = body.replace(/\./g, ",")
  const sep = body.indexOf(",")
  if (sep === -1) {
    const ints = body.replace(/\D/g, "").replace(/^0+(?=\d)/, "")
    return ints ? `R$ ${ints}` : "R$ 0,00"
  }
  const ints = body.slice(0, sep).replace(/\D/g, "").replace(/^0+(?=\d)/, "") || "0"
  const cents = body.slice(sep + 1).replace(/\D/g, "").slice(0, 2)
  return `R$ ${ints},${cents}`
}

function dataLancamento(value: unknown) {
  const raw = String(value || "")
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return raw || "—"
  return `${match[3]}/${match[2]}/${match[1]}`
}

function FichaLancamento({ item, nomeEstoque, onAbrir }: { item: CatalogItem; nomeEstoque: string; onAbrir: () => void }) {
  const tipo = String(item.payload.tipo || "despesa")
  const comprovante = String(item.payload.comprovante || "").trim()
  const loja = lojaDoLancamento(item, nomeEstoque)
  const linhas: Array<[string, string]> = [
    ["Código", String(item.code)],
    ["Tipo", tipo === "receita" ? "Receita" : "Despesa"],
    ["Descrição", maiusculo(item.name) || "—"],
    ["Plano de conta", String(item.payload.plano || "—")],
    ["Valor", formatValorLista(item.payload.total, tipo !== "receita")],
    ["Data", dataLancamento(item.payload.data)],
    ["Caixa", String(item.payload.caixa || "—")],
    ["Loja", loja || "—"],
  ]
  return (
    <dl className="pdv-desp-ficha">
      {linhas.map(([rotulo, valor]) => (
        <div key={rotulo}>
          <dt>{rotulo}</dt>
          <dd className={rotulo === "Valor" ? (tipo === "receita" ? "pdv-valor-pos" : "pdv-valor-neg") : undefined}>{valor}</dd>
        </div>
      ))}
      <div>
        <dt>Comprovante</dt>
        <dd>
          {comprovante ? (
            <button className="pdv-cad-btn" type="button" onClick={onAbrir}>
              <Paperclip size={15} aria-hidden="true" />
              {comprovante}
            </button>
          ) : "—"}
        </dd>
      </div>
    </dl>
  )
}

function formatValorLista(value: unknown, negativo = false) {
  const parsed = parseMoney(String(value ?? ""))
  if (parsed == null) return "—"
  const texto = parsed.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return negativo ? `-R$ ${texto}` : `R$ ${texto}`
}

function maskUnitPrice(raw: string) {
  const cleaned = raw.replace(/[^\d,]/g, "")
  if (!cleaned) return ""
  const comma = cleaned.indexOf(",")
  const intDigits = (comma === -1 ? cleaned : cleaned.slice(0, comma)).replace(/^0+(?=\d)/, "")
  const intPart = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  if (comma === -1) return intPart
  const dec = cleaned.slice(comma + 1).replace(/\D/g, "").slice(0, 2)
  return `${intPart || "0"},${dec}`
}

type TransferDetail = TransferOrder & { received: boolean; lines: TransferLine[] }

type TransferFaixa = "abertas" | "concluidas" | "estornadas"

export function TransferenciasList({ title }: { title: string }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { storeId, storeName } = usePdvSession()
  const recebidas = /\/transferencias\/recebidas\/(abertas|concluidas|estornadas)\/?$/.test(pathname)
  const faixa: TransferFaixa = pathname.includes("/estornadas")
    ? "estornadas"
    : pathname.includes("/concluidas")
      ? "concluidas"
      : "abertas"
  const recebidasAbertas = recebidas && faixa === "abertas"
  const recebidasConcluidas = recebidas && faixa === "concluidas"
  const semLista = pathname.includes("/excluidas")
  const guardado = pacoteDaLoja(storeId)
  const [lojaDaLista, setLojaDaLista] = useState(storeId)
  const [orders, setOrders] = useState<TransferOrder[]>(() => (faixa === "concluidas" ? guardado?.enviadasConcluidas : guardado?.enviadasAbertas) as TransferOrder[] || [])
  const [grupos, setGrupos] = useState<Record<TransferFaixa, TransferOrder[]>>(() => (guardado?.grupos as Record<TransferFaixa, TransferOrder[]>) || {
    abertas: [],
    concluidas: [],
    estornadas: [],
  })
  const [detail, setDetail] = useState<TransferDetail | null>(null)
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  const openRef = useRef<number | null>(null)
  const [error, setError] = useState("")
  const [carregando, setCarregando] = useState(!guardado)
  const confirmingRef = useRef<string | null>(null)
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null)
  const [openLines, setOpenLines] = useState<Record<string, boolean>>({})
  const [priceDraft, setPriceDraft] = useState<Record<string, string>>({})

  function nomeDaLoja(order: TransferOrder) {
    if (order.loja) return order.partner || ""
    return storeName || "Loja"
  }

  function origemRecebida(order: TransferOrder) {
    const gravada = order.loja ? (order.partner || "").trim() : ""
    return maiusculo(gravada || "ESTOQUE 1")
  }

  function destinoRecebida(order: TransferOrder) {
    const gravada = (order.destino || "").trim()
    return maiusculo(gravada || storeName || "")
  }

  function aplicarPacote(pacote: NonNullable<ReturnType<typeof pacoteDaLoja>>) {
    setGrupos(pacote.grupos as Record<TransferFaixa, TransferOrder[]>)
    setOrders((faixa === "concluidas" ? pacote.enviadasConcluidas : pacote.enviadasAbertas) as TransferOrder[])
  }

  if (lojaDaLista !== storeId) {
    const pacote = pacoteDaLoja(storeId)
    setLojaDaLista(storeId)
    if (pacote) aplicarPacote(pacote)
    else {
      setOrders([])
      setGrupos({ abertas: [], concluidas: [], estornadas: [] })
    }
    setCarregando(!pacote)
  }

  useEffect(() => {
    if (!storeId || semLista) {
      setCarregando(false)
      return
    }
    const pronto = pacoteDaLoja(storeId)
    if (pronto) {
      aplicarPacote(pronto)
      setCarregando(false)
    } else {
      setCarregando(true)
    }
    let ativo = true
    void aquecerTransferencias(storeId).then(() => {
      const pacote = pacoteDaLoja(storeId)
      if (!ativo || !pacote) return
      aplicarPacote(pacote)
      setCarregando(false)
    })
    return () => {
      ativo = false
    }
    // Trocar de aba/faixa so reaplica o pacote guardado; nao refaz as 7 buscas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId, semLista])

  useEffect(() => {
    if (!storeId || semLista) return
    const pronto = pacoteDaLoja(storeId)
    if (pronto) aplicarPacote(pronto)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recebidas, faixa])

  useEffect(() => {
    openRef.current = null
    setOpenIndex(null)
    setDetail(null)
    setOpenLines({})
  }, [faixa])

  function deOutraLoja(order: TransferOrder) {
    if (!order.loja) return true
    const origem = (order.partner || "").trim()
    if (!origem) return false
    return !storeName || origem.localeCompare(storeName, "pt-BR", { sensitivity: "accent" }) !== 0
  }

  const lista = recebidas ? grupos[faixa] : orders.filter(deOutraLoja)

  function asDetail(order: TransferOrder): TransferDetail {
    return {
      ...order,
      received: Boolean(order.received) || faixa === "concluidas",
      lines: order.lines || [],
    }
  }

  function openOrder(index: number) {
    const order = lista[index]
    if (!order || (!recebidasAbertas && !recebidasConcluidas && !(recebidas && faixa === "estornadas"))) return
    if (openIndex === index) {
      openRef.current = null
      setOpenIndex(null)
      setDetail(null)
      setOpenLines({})
      return
    }
    openRef.current = index
    setOpenIndex(index)
    setDetail(asDetail(order))
    setOpenLines({})
    setError("")
  }

  async function savePrice(index: number, line: TransferLine, raw: string) {
    if (!detail) return
    const key = `${line.code}-${index}`
    setPriceDraft((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    const price = parseMoney(raw)
    if (price == null) {
      setError("Informe um valor unitário válido.")
      return
    }
    if (Math.abs(price - (Number(line.price) || 0)) < 0.001) return
    setError("")
    try {
      const { data } = await api.patch(`/clients/transferencias/${detail.id}/preco`, { index, price, storeId })
      const total = Number(data?.total) || 0
      const orderId = detail.id
      setDetail((current) => current && current.id === orderId ? {
        ...current,
        total,
        lines: current.lines.map((item, itemIndex) => itemIndex === index ? { ...item, price } : item),
      } : current)
      setOrders((current) => current.map((order) => order.id === orderId ? { ...order, total } : order))
      setGrupos((current) => ({
        ...current,
        [faixa]: current[faixa].map((order) => order.id === orderId ? { ...order, total } : order),
      }))
    } catch (err) {
      setError(parseError(err).message || "Não foi possível salvar o valor.")
    }
  }

  async function confirmReceipt(order: TransferOrder, event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    if (confirmingRef.current) return
    if (!window.confirm(`Confirmar recebimento do pedido ${order.code}?`)) return
    confirmingRef.current = order.id
    setConfirmandoId(order.id)
    setError("")
      openRef.current = null
      setOpenIndex(null)
      setDetail(null)
    const recebido = { ...order, received: true }
    marcarRecebidaLocal(storeId, recebido)
    setGrupos((current) => ({
      abertas: current.abertas.filter((item) => item.id !== order.id),
      concluidas: current.concluidas.some((item) => item.id === order.id)
        ? current.concluidas
        : [recebido, ...current.concluidas],
      estornadas: current.estornadas,
    }))
    try {
      await api.post(order.loja ? `/clients/loja-transferencias/${order.id}/receber` : `/clients/transferencias/${order.id}/receber`, { storeId })
      const pacote = await aquecerTransferencias(storeId, true)
      if (pacote) aplicarPacote(pacote)
    } catch (err) {
      const falha = parseError(err)
      const texto = `${falha.message || ""} ${falha.friend || ""}`
      if (/este pedido já foi recebido/i.test(texto)) {
        const pacote = await aquecerTransferencias(storeId, true)
        if (pacote) aplicarPacote(pacote)
        return
      }
      desfazerRecebidaLocal(storeId, order)
      setGrupos((current) => ({
        abertas: current.abertas.some((item) => item.id === order.id)
          ? current.abertas
          : [order, ...current.abertas],
        concluidas: current.concluidas.filter((item) => item.id !== order.id),
        estornadas: current.estornadas,
      }))
      setError(falha.friend || falha.message || "Não foi possível confirmar o recebimento.")
    } finally {
      confirmingRef.current = null
      setConfirmandoId(null)
    }
  }

  const rows = lista.map((order) => recebidas
    ? [
        order.code,
        origemRecebida(order),
        destinoRecebida(order),
        new Date(order.date).toLocaleString("pt-BR"),
        Number(order.total || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
      ]
    : [
        order.code,
        nomeDaLoja(order),
        new Date(order.date).toLocaleString("pt-BR"),
        Number(order.total || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
      ])

  const expanded = openIndex == null ? null : detail ? (
    <section className="pdv-cad-receive" aria-label={`Pedido ${detail.code}`}>
      <table className="loja-table">
        <thead>
          <tr>
            <th className="pdv-col-num">Código</th>
            <th className="pdv-col-texto">Produto</th>
            <th className="pdv-col-num pdv-cad-price-head">Valor unit.</th>
            <th className="pdv-col-num">Qtd</th>
          </tr>
        </thead>
        <tbody>
          {detail.lines.map((line, index) => {
            const imeis = line.imeis.filter(Boolean)
            const key = `${line.code}-${index}`
            const open = !!openLines[key]
            return (
              <tr key={key}>
                <td className="pdv-col-num">{line.code || "—"}</td>
                <td className="pdv-col-texto">
                  <div className="loja-prod">
                    {imeis.length ? (
                      <button
                        type="button"
                        className="loja-plus"
                        aria-expanded={open}
                        aria-label={open ? "Fechar IMEIs" : "Abrir IMEIs"}
                        onClick={() => setOpenLines((current) => ({ ...current, [key]: !current[key] }))}
                      >
                        {open ? "–" : "+"}
                      </button>
                    ) : null}
                    <span>{line.name || "Produto"}</span>
                  </div>
                  {open && imeis.length ? (
                    <ul className="loja-imeis">
                      {imeis.map((serial) => (
                        detail.loja || !line.productId ? (
                          <li key={serial}>{serial}</li>
                        ) : (
                          <TrocaSerial
                            key={serial}
                            orderId={detail.id}
                            productId={line.productId}
                            value={serial}
                            storeId={storeId}
                            onTrocou={(lines) => setDetail((current) => current && current.id === detail.id ? { ...current, lines } : current)}
                          />
                        )
                      ))}
                    </ul>
                  ) : null}
                </td>
                <td className="pdv-col-num pdv-cad-price-cell">
                  {detail.received || detail.loja ? (
                    money(Number(line.price) || 0)
                  ) : (
                  <label className="pdv-cad-price-wrap">
                    <input
                      className="pdv-cad-price"
                      aria-label={`Valor unitário de ${line.name || "produto"}`}
                      inputMode="decimal"
                      autoComplete="off"
                      value={priceDraft[key] ?? money(Number(line.price) || 0)}
                      onClick={(event) => event.stopPropagation()}
                      onFocus={() => setPriceDraft((current) => ({
                        ...current,
                        [key]: maskUnitPrice((Number(line.price) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
                      }))}
                      onBeforeInput={(event) => {
                        const data = (event.nativeEvent as InputEvent).data || ""
                        if (data.length === 1 && /[^\d,]/.test(data)) event.preventDefault()
                      }}
                      onChange={(event) => setPriceDraft((current) => ({ ...current, [key]: maskUnitPrice(event.target.value) }))}
                      onBlur={(event) => savePrice(index, line, event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          event.currentTarget.blur()
                          return
                        }
                        if (event.ctrlKey || event.metaKey || event.altKey) return
                        if (["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Home", "End"].includes(event.key)) return
                        if (/^\d$/.test(event.key)) return
                        if (event.key === "," && !event.currentTarget.value.includes(",")) return
                        event.preventDefault()
                      }}
                    />
                    <Pencil className="pdv-cad-price-mark" size={14} strokeWidth={2.2} aria-hidden />
                  </label>
                  )}
                </td>
                <td className="pdv-col-num">{line.qty}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  ) : error ? (
    <p className="pdv-cad-kicker">{error}</p>
  ) : null

  const cards = recebidas ? (
    <div className="pdv-compra-cards pdv-compra-cards-3">
      <button
        type="button"
        className={`pdv-compra-card pdv-compra-card-abertas${faixa === "abertas" ? " is-on" : ""}`}
        onClick={() => navigate("/client/movimentacoes/transferencias/recebidas/abertas")}
      >
        <Clock size={22} strokeWidth={2.4} aria-hidden="true" />
        <span>Abertas</span>
        <strong>{grupos.abertas.length}</strong>
      </button>
      <button
        type="button"
        className={`pdv-compra-card pdv-compra-card-concluidas${faixa === "concluidas" ? " is-on" : ""}`}
        onClick={() => navigate("/client/movimentacoes/transferencias/recebidas/concluidas")}
      >
        <CheckCircle2 size={22} strokeWidth={2.4} aria-hidden="true" />
        <span>Concluídas</span>
        <strong>{grupos.concluidas.length}</strong>
      </button>
      <button
        type="button"
        className={`pdv-compra-card pdv-compra-card-estornadas${faixa === "estornadas" ? " is-on" : ""}`}
        onClick={() => navigate("/client/movimentacoes/transferencias/recebidas/estornadas")}
      >
        <RotateCcw size={22} strokeWidth={2.4} aria-hidden="true" />
        <span>Estornadas</span>
        <strong>{grupos.estornadas.length}</strong>
      </button>
    </div>
  ) : null

  return (
    <FilterPage
      title={recebidas ? "TRANSFERÊNCIAS RECEBIDAS" : title}
      pageClass="pdv-cli-page pdv-padrao-lista"
      fields={[
        { key: "cod", label: "Código" },
        { key: "loja", label: "Loja" },
      ]}
      lead={cards}
      columns={recebidas ? ["Código", "Loja Origem", "Loja Destino", "Data", "Total"] : ["Código", "Loja Destino", "Data", "Total"]}
      closedLabel="Situação"
      rows={rows}
      hint={error || (carregando && !lista.length ? "Carregando..." : !carregando && !lista.length ? "Nenhuma transferência nesta loja." : undefined)}
      premium
      onRowClick={recebidasAbertas || recebidasConcluidas || (recebidas && faixa === "estornadas") ? openOrder : undefined}
      expandedIndex={openIndex}
      expanded={expanded}
      closedAction={recebidas || recebidasAbertas || recebidasConcluidas ? (index) => {
        const order = lista[index]
        if (!order) return null
        if (recebidasAbertas && !order.loja && order.state !== "A receber") {
          return <span className="pdv-cad-kicker">{order.state || "A enviar"}</span>
        }
        if (!recebidasAbertas) {
          const open = openIndex === index
          return (
            <button
              className="pdv-cad-receive-go"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                openOrder(index)
              }}
            >
              {open ? "Ocultar" : "Visualizar"}
            </button>
          )
        }
        return (
          <button
            className="pdv-cad-receive-go"
            type="button"
            disabled={confirmandoId === order.id}
            onClick={(event) => confirmReceipt(order, event)}
          >
            {confirmandoId === order.id ? "Confirmando..." : "Confirmar recebimento"}
          </button>
        )
      } : undefined}
    />
  )
}
export { ContagemEstoque } from "./ContagemEstoque"
export function NfeList() {
  return <NfeListPainel />
}
export function NfseList() {
  return (
    <FilterPage
      title="NFS-E(SERVIÇOS)"
      emConstrucao
      fields={[
        { key: "numero", label: "Número" },
        { key: "inicio", label: "Data inicio", kind: "date" },
      ]}
      columns={["Número", "Tomador", "Data", "Valor", "Status"]}
      hint="NFS-e de terceiro. Sem emissão simulada."
    />
  )
}
export function ManifestacaoDest() {
  return (
    <FilterPage
      title="MANIFESTAÇÃO DO DESTINATÁRIO"
      emConstrucao
      fields={[{ key: "chave", label: "Chave" }]}
      columns={["Chave", "Emitente", "Data", "Status"]}
      hint="Consulta SEFAZ não está conectada."
    />
  )
}
export function ArquivosContador() {
  return (
    <FilterPage
      title="ARQUIVOS FISCAIS CONTADOR"
      emConstrucao
      fields={[{ key: "mes", label: "Mês" }]}
      columns={["Arquivo", "Período", "Status"]}
    />
  )
}
export function GerenciadorArquivos() {
  return (
    <FilterPage
      title="GERENCIADOR ARQUIVOS FISCAIS"
      emConstrucao
      fields={[{ key: "tipo", label: "Tipo", kind: "select", options: ["Todos"] }]}
      columns={["Arquivo", "Tipo", "Data"]}
    />
  )
}
export function BoletosPage({ title }: { title: string }) {
  return (
    <FilterPage
      title={title}
      emConstrucao
      fields={[{ key: "busca", label: "Busca" }]}
      columns={["Documento", "Cliente", "Vencimento", "Valor", "Status"]}
      hint="Boleto Cloud / Yapay não está conectado."
    />
  )
}
export function RelatorioCaixaClientes() {
  return (
    <FilterPage
      title="RELATÓRIO CAIXA DE CLIENTES"
      emConstrucao
      fields={[
        { key: "cliente", label: "Cliente" },
        { key: "inicio", label: "Data inicio", kind: "date" },
      ]}
      columns={["Cliente", "Data", "Valor"]}
    />
  )
}
