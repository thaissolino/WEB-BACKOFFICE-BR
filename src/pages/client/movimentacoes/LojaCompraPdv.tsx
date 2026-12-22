import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { Ban, Battery, FileUp, Info, Plus, Search } from "lucide-react"
import { api, parseError } from "../../../services/api"
import { avisarSalvo } from "../avisoSalvo"
import { useClientAuth } from "../../../hooks/clientAuth"
import { CadastroFrame } from "../cadastros/CadastroShell"
import CategorySelect from "../cadastros/produtos/CategorySelect"
import SearchableSelect from "../cadastros/produtos/SearchableSelect"
import { lojaProductName, productSalePrice, type PdvProduct } from "../cadastros/produtos/types"
import { listCatalog } from "../cadastros/catalog/catalogApi"
import { categoryFromCatalog, type ProductCategory } from "../cadastros/produtos/categoryModel"
import { chaveDoCaixa } from "../dashboard/mockData"
import { lojaAberta } from "../lojaAberta"
import PdvOverlayModal from "../dashboard/PdvOverlayModal"
import { usePdvSession } from "../dashboard/PdvShell"
import { usePodeAlterarProdutoCompra, useVerCusto } from "../cadastros/usuarios/useVerCusto"

type Linha = {
  productId: string
  code: string
  name: string
  qty: number
  price: number
  discount: number
  surcharge: number
  saleSuggest: number
  saleCurrent: number
  stock: number
  serials: string[]
  baterias: Array<number | null>
  categoryId: string
  category: string
}

type Pendente = {
  product: PdvProduct
  qty: number
  price: number
}

type Meta = {
  invoiceDate: string
  invoiceNumber: string
  notes: string
  userName: string
  caixa: string
  paymentMethod: string
  profitCalc: string
  accessory: boolean
  accessoryValue: number
  anexo: string
  storeId?: string
}

type Compra = {
  id: string
  code: string
  supplier: string
  status: "aberta" | "concluida" | "estornada"
  lines: Linha[]
  meta?: Partial<Meta>
  total: number
}

function hojeIso() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })
}

const comprasProntas = new Map<string, Compra>()
const comprasEmCurso = new Map<string, Promise<Compra>>()

function linhasDa(compra: Compra): Linha[] {
  return (compra.lines || []).map((linha) => ({
    productId: String(linha.productId || ""),
    code: linha.code || "",
    name: linha.name || "",
    qty: Number(linha.qty) || 1,
    price: Number(linha.price) || 0,
    discount: Number(linha.discount) || 0,
    surcharge: Number(linha.surcharge) || 0,
    saleSuggest: Number(linha.saleSuggest) || 0,
    saleCurrent: Number(linha.saleCurrent) || 0,
    stock: Number(linha.stock) || 0,
    serials: Array.isArray(linha.serials) ? linha.serials.map((item) => String(item || "")) : [],
    baterias: Array.isArray(linha.baterias) ? linha.baterias.map((item) => (item == null ? null : Number(item))) : [],
    categoryId: linha.categoryId || "",
    category: linha.category || "",
  }))
}

function metaDa(compra: Compra, usuario: string, caixa: string): Meta {
  return {
    ...META_VAZIA,
    ...compra.meta,
    invoiceDate: compra.meta?.invoiceDate || hojeIso(),
    userName: compra.meta?.userName || usuario,
    caixa: compra.meta?.caixa || caixa,
    accessory: compra.meta?.accessory === true,
    accessoryValue: Number(compra.meta?.accessoryValue) || 0,
  }
}

function chaveDaCompra(id: string) {
  return `${lojaAberta()}|${id}`
}

export function compraGuardada(id: string) {
  return comprasProntas.get(chaveDaCompra(id)) || null
}

export function garantirCompra(id: string) {
  const chave = chaveDaCompra(id)
  const pronta = comprasProntas.get(chave)
  if (pronta) return Promise.resolve(pronta)
  const emCurso = comprasEmCurso.get(chave)
  if (emCurso) return emCurso
  const storeId = lojaAberta()
  const pedido = api.get(`/clients/compras/${id}`, { params: storeId ? { storeId } : undefined }).then(({ data }) => {
    const compra = data?.compra as Compra
    if (compra?.id) comprasProntas.set(chave, compra)
    comprasEmCurso.delete(chave)
    return compra
  }).catch((err) => {
    comprasEmCurso.delete(chave)
    throw err
  })
  comprasEmCurso.set(chave, pedido)
  return pedido
}

const META_VAZIA: Meta = {
  invoiceDate: hojeIso(),
  invoiceNumber: "",
  notes: "",
  userName: "",
  caixa: "",
  paymentMethod: "",
  profitCalc: "Por Produto",
  accessory: false,
  accessoryValue: 0,
  anexo: "",
}

function reais(value?: number) {
  return (Number(value) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function formatarMoeda(value?: number) {
  return (Number(value) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function lerCentavos(texto: string) {
  const digits = texto.replace(/\D/g, "").slice(0, 12)
  return Number(digits || "0") / 100
}

function selecionarCaixa(event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) {
  event.currentTarget.select()
}

function CaixaMoeda({
  value,
  disabled,
  ariaLabel,
  onChange,
}: {
  value: number
  disabled?: boolean
  ariaLabel?: string
  onChange: (valor: number) => void
}) {
  const [texto, setTexto] = useState(formatarMoeda(value))
  const [foco, setFoco] = useState(false)
  useEffect(() => {
    if (!foco) setTexto(formatarMoeda(value))
  }, [value, foco])
  return (
    <span className="pdv-compra-reais">
      <span aria-hidden="true">R$</span>
      <input
        inputMode="numeric"
        value={foco ? texto : formatarMoeda(value)}
        disabled={disabled}
        aria-label={ariaLabel}
        autoComplete="off"
        onFocus={(event) => {
          setFoco(true)
          setTexto(formatarMoeda(value))
          event.currentTarget.select()
        }}
        onMouseUp={(event) => event.preventDefault()}
        onChange={(event) => {
          const valor = lerCentavos(event.target.value)
          const shown = formatarMoeda(valor)
          setTexto(shown)
          onChange(valor)
          const input = event.target
          requestAnimationFrame(() => {
            const end = shown.length
            input.setSelectionRange(end, end)
          })
        }}
        onBlur={() => {
          setFoco(false)
          onChange(lerCentavos(texto))
        }}
      />
    </span>
  )
}

function unidades(qty: number) {
  const n = Math.round(Number(qty) || 0)
  if (n < 1) return 1
  return Math.min(n, 40)
}

function subtotal(linha: Linha) {
  const bruto = linha.qty * linha.price - linha.discount + linha.surcharge
  return Math.max(0, Math.round(bruto * 100) / 100)
}

function custoLoja(produto: PdvProduct) {
  return Number(produto.lojaCostPrice) || Number(produto.costPrice) || 0
}

function vendaLoja(produto: PdvProduct) {
  const loja = Number(produto.lojaSalePrice)
  if (produto.lojaSalePrice != null && Number.isFinite(loja) && loja > 0) return loja
  return productSalePrice(produto)
}

function margemPct(compra: number, venda: number) {
  if (compra <= 0) return venda > 0 ? 100 : null
  return ((venda - compra) / compra) * 100
}

function tag(root: Document | Element, name: string) {
  return root.getElementsByTagNameNS("*", name)[0]?.textContent?.trim() || ""
}

function seminovo(nome: string, categoria = "") {
  return `${nome} ${categoria}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes("seminovo")
}

function textoBateria(valor: number | null | undefined) {
  return valor == null ? "" : String(valor)
}

function lerBateria(valor: string) {
  const limpo = valor.replace(/\D/g, "").slice(0, 3)
  if (!limpo) return null
  return Math.min(100, Number(limpo))
}

function linhaDe(produto: PdvProduct): Linha {
  return {
    productId: produto.id,
    code: produto.code || "",
    name: lojaProductName(produto),
    qty: 1,
    price: custoLoja(produto),
    discount: 0,
    surcharge: 0,
    saleSuggest: vendaLoja(produto),
    saleCurrent: productSalePrice(produto),
    stock: Number(produto.lojaStock ?? produto.stockQuantity) || 0,
    serials: [],
    baterias: [],
    categoryId: produto.categoryId || "",
    category: produto.category || "",
  }
}

function semCategoria(categoryId: string, category: string) {
  const id = categoryId.trim()
  const name = category.trim()
  if (!id && !name) return true
  const limpo = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  return limpo === "sem categoria" || limpo === "-" || limpo === "—"
}

function serialObrigatorio(flags: ProductCategory[], categoryId: string, category: string) {
  if (semCategoria(categoryId, category)) return true
  const id = categoryId.trim()
  const name = category.trim().toLowerCase()
  const row = flags.find((item) => item.id === id || item.name.trim().toLowerCase() === name || String(item.code) === id)
  return row ? row.requireSerial : true
}

function imeiLimpo(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, "")
}

function serialIncompleto(linha: Linha, flags: ProductCategory[]) {
  if (!serialObrigatorio(flags, linha.categoryId, linha.category)) return false
  for (let index = 0; index < linha.qty; index += 1) {
    if (imeiLimpo(linha.serials[index] || "").length < 8) return true
  }
  return false
}

export function NovaCompra() {
  const verCusto = useVerCusto()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const id = params.get("id") || ""
  const { client } = useClientAuth()
  const { storeId } = usePdvSession()
  const salva = compraGuardada(id)
  const caixaSalva = typeof sessionStorage === "undefined" ? "" : sessionStorage.getItem(chaveDoCaixa(storeId)) || ""
  const [compra, setCompra] = useState<Compra | null>(salva)
  const [linhas, setLinhas] = useState<Linha[]>(() => salva ? linhasDa(salva) : [])
  const [meta, setMeta] = useState<Meta>(() => salva ? metaDa(salva, client?.name || "", caixaSalva) : META_VAZIA)
  const [nome, setNome] = useState("")
  const [categoria, setCategoria] = useState("")
  const [categorias, setCategorias] = useState<Array<{ id: string; name: string }>>([])
  const [formasPagamento, setFormasPagamento] = useState<string[]>([])
  const [flagsSerial, setFlagsSerial] = useState<ProductCategory[]>([])
  const [achados, setAchados] = useState<PdvProduct[]>([])
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  const [buscando, setBuscando] = useState(false)
  const [buscou, setBuscou] = useState(false)
  const [falta, setFalta] = useState("")
  const [aviso, setAviso] = useState("")
  const [tentando, setTentando] = useState("")
  const [imeiAlvo, setImeiAlvo] = useState("")
  const [imeiErro, setImeiErro] = useState("")
  const [busy, setBusy] = useState(false)
  const podeAlterarProduto = usePodeAlterarProdutoCompra()
  const [trocaLinha, setTrocaLinha] = useState<Linha | null>(null)
  const [trocaBusca, setTrocaBusca] = useState("")
  const [trocaAchados, setTrocaAchados] = useState<PdvProduct[]>([])
  const [trocaEscolhido, setTrocaEscolhido] = useState<PdvProduct | null>(null)
  const [imeisLivres, setImeisLivres] = useState<Record<string, string[]>>({})
  const [bateriaPedido, setBateriaPedido] = useState<{
    productId: string
    index: number
    imei: string
    antigo: number | null
    novo: number
  } | null>(null)
  const obsRef = useRef<HTMLTextAreaElement>(null)
  const bateriasSalvas = useRef<Record<string, Array<number | null>>>({})
  const xmlRef = useRef<HTMLInputElement>(null)
  const buscaRef = useRef<HTMLInputElement>(null)
  const buscaGeracao = useRef(0)
  const enterPendente = useRef(false)
  const pronto = useRef(false)
  const nomeRef = useRef("")
  const snap = useRef({ id: "", supplier: "", linhas, meta, aberta: false, storeId: "" })
  nomeRef.current = client?.name || ""
  const opcoesCategoria = useMemo(
    () => [
      { id: "__uncategorized__", label: "Sem categoria", depth: 0 },
      ...categorias
        .filter((item) => item.name && !/sem\s*categoria/i.test(item.name.normalize("NFD").replace(/\p{M}/gu, "")))
        .map((item) => ({ id: item.id, label: item.name, depth: 0 })),
    ],
    [categorias],
  )

  snap.current = {
    id,
    supplier: compra?.supplier || "",
    linhas,
    meta,
    aberta: compra?.status === "aberta",
    storeId: storeId || "",
  }

  useEffect(() => {
    const campo = obsRef.current
    if (!campo) return
    campo.style.height = "auto"
    const bordas = campo.offsetHeight - campo.clientHeight
    campo.style.height = `${Math.max(campo.scrollHeight + bordas, 88)}px`
    campo.scrollTop = 0
  }, [meta.notes, compra?.id])

  useEffect(() => {
    if (!id) {
      navigate("/client/movimentacoes/compras", { replace: true })
      return
    }
    let vivo = true
    pronto.current = compraGuardada(id)?.status === "aberta"
    void garantirCompra(id)
      .then((atual) => {
        if (!vivo || !atual) return
        const caixa = typeof sessionStorage === "undefined" ? "" : sessionStorage.getItem(chaveDoCaixa(storeId)) || ""
        if (atual.id) comprasProntas.set(chaveDaCompra(atual.id), atual)
        setAviso("")
        setCompra(atual)
        const proximas = linhasDa(atual)
        setLinhas(proximas)
        bateriasSalvas.current = Object.fromEntries(proximas.map((linha) => [linha.productId, linha.baterias.slice()]))
        setMeta(metaDa(atual, nomeRef.current, caixa))
        pronto.current = atual.status === "aberta"
      })
      .catch(() => {
        if (vivo) setAviso("Não foi possível abrir esta compra.")
      })
    api.get("/clients/products/categories").then(({ data }) => {
      if (vivo) setCategorias((data?.categories || []) as Array<{ id: string; name: string }>)
    }).catch(() => {
      if (vivo) setCategorias([])
    })
    listCatalog("payment", true).then((itens) => {
      if (vivo) setFormasPagamento(itens.map((item) => item.name).filter(Boolean))
    }).catch(() => {
      if (vivo) setFormasPagamento([])
    })
    listCatalog("product_category", true).then((itens) => {
      if (vivo) setFlagsSerial(itens.map(categoryFromCatalog))
    }).catch(() => {
      if (vivo) setFlagsSerial([])
    })
    return () => {
      vivo = false
    }
  }, [id, navigate])

  useEffect(() => {
    if (!client?.name) return
    setMeta((atual) => atual.userName ? atual : { ...atual, userName: client.name })
  }, [client?.name])

  useEffect(() => {
    return () => {
      const atual = snap.current
      if (!pronto.current || !atual.aberta || !atual.id) return
      void api.put(`/clients/compras/${atual.id}`, {
        supplier: atual.supplier,
        lines: atual.linhas,
        meta: { ...atual.meta, storeId: atual.storeId || undefined },
        storeId: atual.storeId || undefined,
      })
    }
  }, [])

  useEffect(() => {
    if (!imeiErro) return
    document.querySelector<HTMLInputElement>(".pdv-imei-pop-campo.is-bad")?.focus()
  }, [imeiErro])

  function mudarLinha(productId: string, patch: Partial<Linha>) {
    setLinhas((atual) => atual.map((item) => item.productId === productId ? { ...item, ...patch } : item))
  }

  useEffect(() => {
    if (compra?.status !== "concluida") return
    const ids = [...new Set(linhas.map((linha) => linha.productId).filter(Boolean))]
    if (!ids.length) return
    let vivo = true
    Promise.all(ids.map(async (productId) => {
      try {
        const { data } = await api.get(`/clients/products/${productId}/imeis`, { params: { excetoCompra: id } })
        const lista = Array.isArray(data?.imeis) ? data.imeis.map((item: unknown) => String(item || "").trim()).filter((item: string) => item.length >= 8) : []
        return [productId, lista] as const
      } catch {
        return [productId, [] as string[]] as const
      }
    })).then((pares) => {
      if (!vivo) return
      const mapa: Record<string, string[]> = {}
      for (const [productId, lista] of pares) mapa[productId] = lista
      setImeisLivres(mapa)
    })
    return () => { vivo = false }
  }, [compra?.status, compra?.id, id, linhas])

  useEffect(() => {
    if (!trocaLinha) return
    const q = trocaBusca.trim()
    if (q.length < 2) {
      setTrocaAchados([])
      return
    }
    let vivo = true
    const espera = window.setTimeout(() => {
      void api.get("/clients/products", {
        params: { page: "1", limit: "20", wide: "1", light: "1", order: "name", search: q, ativo: "1" },
      }).then(({ data }) => {
        if (!vivo) return
        const lista = Array.isArray(data?.products) ? data.products as PdvProduct[] : []
        setTrocaAchados(lista.filter((item) => item.id !== trocaLinha.productId))
      }).catch(() => {
        if (vivo) setTrocaAchados([])
      })
    }, 250)
    return () => {
      vivo = false
      window.clearTimeout(espera)
    }
  }, [trocaLinha, trocaBusca])

  function abrirTrocaProduto(linha: Linha) {
    setTrocaLinha(linha)
    setTrocaBusca("")
    setTrocaAchados([])
    setTrocaEscolhido(null)
  }

  function fecharTrocaProduto() {
    if (busy) return
    setTrocaLinha(null)
    setTrocaBusca("")
    setTrocaAchados([])
    setTrocaEscolhido(null)
  }

  async function confirmarTrocaProduto() {
    if (!id || !trocaLinha || !trocaEscolhido) return
    setBusy(true)
    try {
      const { data } = await api.put(`/clients/compras/${id}/produto`, {
        productId: trocaLinha.productId,
        novoProductId: trocaEscolhido.id,
        storeId: storeId || compra?.meta?.storeId || undefined,
      })
      const atual = data?.compra as Compra | undefined
      if (atual?.id) {
        comprasProntas.set(chaveDaCompra(atual.id), atual)
        setCompra(atual)
        setLinhas(linhasDa(atual))
      }
      setTrocaLinha(null)
      setTrocaBusca("")
      setTrocaAchados([])
      setTrocaEscolhido(null)
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível alterar o produto.")
    } finally {
      setBusy(false)
    }
  }

  async function gravarImeiCompra(linha: Linha, index: number, valor: string) {
    const imei = valor.toUpperCase().replace(/\s+/g, "")
    const antes = (linha.serials[index] || "").toUpperCase().replace(/\s+/g, "")
    if (!id || !imei || imei === antes) return
    setBusy(true)
    try {
      const { data } = await api.put(`/clients/compras/${id}/imei`, { productId: linha.productId, index, imei, storeId: storeId || undefined })
      const atual = data?.compra as Compra | undefined
      if (atual?.id) {
        comprasProntas.set(chaveDaCompra(atual.id), atual)
        setCompra(atual)
        setLinhas(linhasDa(atual))
      }
      setAviso(String(data?.aviso || ""))
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível trocar o IMEI.")
    } finally {
      setBusy(false)
    }
  }

  function mudarImei(productId: string, index: number, valor: string) {
    const imei = valor.toUpperCase().replace(/\s+/g, "")
    setLinhas((atual) => atual.map((item) => {
      if (item.productId !== productId) return item
      const serials = item.serials.slice()
      serials[index] = imei
      return { ...item, serials }
    }))
  }

  function mudarBateria(productId: string, index: number, valor: string) {
    setLinhas((atual) => atual.map((item) => {
      if (item.productId !== productId) return item
      const baterias = item.baterias.slice()
      baterias[index] = lerBateria(valor)
      return { ...item, baterias }
    }))
  }

  function bateriaDaLinha(productId: string, index: number) {
    const salvas = bateriasSalvas.current[productId]
    if (salvas && index < salvas.length) return salvas[index] ?? null
    const linha = (compra?.lines || []).find((item) => item.productId === productId)
    const valor = linha?.baterias?.[index]
    return valor == null ? null : Number(valor)
  }

  function podeEditarBateria(linha: Linha, index: number) {
    if (!compra) return false
    if (compra.status === "aberta") return true
    if (compra.status !== "concluida") return false
    return imeiLimpo(linha.serials[index] || "").length >= 8
  }

  function pedirBateria(linha: Linha, index: number, valorTexto?: string) {
    if (compra?.status !== "concluida") return
    const imei = imeiLimpo(linha.serials[index] || "")
    if (imei.length < 8) {
      mudarBateria(linha.productId, index, textoBateria(bateriaDaLinha(linha.productId, index)))
      return
    }
    const novo = valorTexto === undefined ? (linha.baterias[index] ?? null) : lerBateria(valorTexto)
    const antigo = bateriaDaLinha(linha.productId, index)
    if (novo == null) {
      mudarBateria(linha.productId, index, textoBateria(antigo))
      return
    }
    if (novo === antigo) return
    setBateriaPedido({ productId: linha.productId, index, imei, antigo, novo })
  }

  function cancelarBateria() {
    if (!bateriaPedido) return
    mudarBateria(bateriaPedido.productId, bateriaPedido.index, textoBateria(bateriaPedido.antigo))
    setBateriaPedido(null)
  }

  async function confirmarBateria() {
    if (!bateriaPedido || !id) return
    setBusy(true)
    try {
      const { data } = await api.put(`/clients/compras/${id}/bateria`, {
        productId: bateriaPedido.productId,
        index: bateriaPedido.index,
        imei: bateriaPedido.imei,
        bateria: bateriaPedido.novo,
        storeId: storeId || undefined,
      })
      const atual = data?.compra as Compra | undefined
      if (atual?.id) {
        comprasProntas.set(chaveDaCompra(atual.id), atual)
        const proximas = linhasDa(atual)
        setCompra(atual)
        setLinhas(proximas)
        bateriasSalvas.current = Object.fromEntries(proximas.map((linha) => [linha.productId, linha.baterias.slice()]))
      } else {
        mudarBateria(bateriaPedido.productId, bateriaPedido.index, String(bateriaPedido.novo))
        const salvas = (bateriasSalvas.current[bateriaPedido.productId] || []).slice()
        salvas[bateriaPedido.index] = bateriaPedido.novo
        bateriasSalvas.current[bateriaPedido.productId] = salvas
      }
      setBateriaPedido(null)
      avisarSalvo("Bateria salva.")
    } catch (err) {
      mudarBateria(bateriaPedido.productId, bateriaPedido.index, textoBateria(bateriaPedido.antigo))
      setBateriaPedido(null)
      setAviso(parseError(err).friend || "Não foi possível salvar a bateria.")
    } finally {
      setBusy(false)
    }
  }

  function produtoPendente(produto: PdvProduct): Pendente {
    return { product: produto, qty: 1, price: custoLoja(produto) }
  }

  function separarTodos(lista: PdvProduct[]) {
    const q = nome.trim()
    const naNota = new Set(snap.current.linhas.map((linha) => linha.productId))
    const novos = lista.filter((produto) => !naNota.has(produto.id))
    setPendentes(novos.map(produtoPendente))
    setAchados([])
    setBuscou(true)
    if (!lista.length) {
      setFalta(q ? `Esse produto não está no cadastro: ${q}` : "Nenhum produto encontrado no cadastro.")
    } else if (!novos.length) {
      setFalta("Esses produtos já estão na nota.")
    } else {
      setFalta("")
    }
    setNome("")
    enterPendente.current = false
    window.setTimeout(() => buscaRef.current?.focus(), 0)
  }

  function mudarTopo(produto: PdvProduct, patch: Partial<Pick<Pendente, "qty" | "price">>) {
    setPendentes((atual) => {
      const ja = atual.find((item) => item.product.id === produto.id)
      if (ja) return atual.map((item) => item.product.id === produto.id ? { ...item, ...patch } : item)
      return [...atual, { ...produtoPendente(produto), ...patch }]
    })
  }

  function incluir(item: Pendente) {
    setLinhas((atual) => {
      const ja = atual.find((linha) => linha.productId === item.product.id)
      if (ja) {
        return atual.map((linha) => linha.productId === item.product.id
          ? { ...linha, qty: linha.qty + Math.max(1, item.qty), price: item.price || linha.price }
          : linha)
      }
      return [...atual, { ...linhaDe(item.product), qty: Math.max(1, item.qty), price: item.price }]
    })
    setPendentes((atual) => atual.filter((pendente) => pendente.product.id !== item.product.id))
    window.setTimeout(() => buscaRef.current?.focus(), 0)
  }

  useEffect(() => {
    if (compra && compra.status !== "aberta") return
    buscaRef.current?.focus()
  }, [compra, id])

  useEffect(() => {
    const q = nome.trim()
    if (!q && !categoria) {
      buscaGeracao.current += 1
      enterPendente.current = false
      setAchados([])
      setBuscou(false)
      setBuscando(false)
      return
    }
    if (q.length === 1) {
      buscaGeracao.current += 1
      setAchados([])
      setBuscou(false)
      setBuscando(false)
      return
    }
    const geracao = ++buscaGeracao.current
    setBuscando(true)
    setBuscou(false)
    const espera = window.setTimeout(() => {
      void api
        .get("/clients/products", {
          params: {
            page: "1",
            limit: "200",
            wide: "1",
            light: "1",
            order: "name",
            search: q || undefined,
            categoryId: (q && categoria === "__uncategorized__" ? "" : categoria).trim() || undefined,
            ativo: "1",
          },
        })
        .then(({ data }) => {
          if (geracao !== buscaGeracao.current) return
          const lista = (data?.products || []) as PdvProduct[]
          if (enterPendente.current) {
            separarTodos(lista)
            return
          }
          const naNotaAgora = new Set(snap.current.linhas.map((linha) => linha.productId))
          setPendentes(lista.filter((produto) => !naNotaAgora.has(produto.id)).map(produtoPendente))
          setAchados(lista)
          setBuscou(true)
          setFalta(lista.length ? "" : q ? `Esse produto não está no cadastro: ${q}` : "Nenhum produto encontrado no cadastro.")
        })
        .catch(() => {
          if (geracao !== buscaGeracao.current) return
          setAchados([])
          setAviso("Não foi possível buscar o produto.")
        })
        .finally(() => {
          if (geracao === buscaGeracao.current) setBuscando(false)
        })
    }, 80)
    return () => window.clearTimeout(espera)
  }, [nome, categoria])

  async function gravar() {
    if (!id || compra?.status !== "aberta") return
    await api.put(`/clients/compras/${id}`, { supplier: compra.supplier, lines: linhas, meta: { ...meta, storeId: storeId || undefined }, storeId: storeId || undefined })
  }

  async function sair() {
    setBusy(true)
    try {
      await gravar()
    } catch (err) {
      setAviso(parseError(err).friend || "Não foi possível guardar a compra.")
      setBusy(false)
      return
    }
    pronto.current = false
    // Voltar para a MESMA aba de onde abriu (concluidas volta concluidas);
    // sem faixa na URL, vale o status da compra.
    const faixaUrl = params.get("faixa") || ""
    const destino = ["abertas", "concluidas", "estornadas"].includes(faixaUrl)
      ? faixaUrl
      : compra?.status === "concluida" ? "concluidas" : compra?.status === "estornada" ? "estornadas" : "abertas"
    navigate(`/client/movimentacoes/compras/${destino}`)
  }

  async function finalizar() {
    if (!linhas.length) {
      setAviso("Inclua um produto.")
      return
    }
    const semImei = linhas.find((linha) => serialIncompleto(linha, flagsSerial))
    if (semImei) {
      setImeiErro("")
      setImeiAlvo(semImei.productId)
      return
    }
    const vistos = new Set<string>()
    for (const linha of linhas) {
      if (!serialObrigatorio(flagsSerial, linha.categoryId, linha.category)) continue
      for (let index = 0; index < linha.qty; index += 1) {
        const imei = imeiLimpo(linha.serials[index] || "")
        if (vistos.has(imei)) {
          setAviso(`O IMEI ${imei} foi informado duas vezes.`)
          return
        }
        vistos.add(imei)
      }
    }
    setBusy(true)
    setAviso("")
    setTentando("")
    // Servidor reiniciando (deploy) derruba a conexao sem resposta: tenta de
    // novo sozinho por ate ~8 minutos, SEM modal com Ok em nenhum momento
    // (a pessoa clicava Ok e achava que tinha parado; aba aberta ha horas
    // ainda mostrava o modal da versao antiga). Cada tentativa tem teto de
    // 25s: sem teto a requisicao pendurava ate o proxy derrubar. Finalizar e
    // idempotente/retomavel na API, nao duplica a entrada no estoque.
    // Preco de venda 0,00 (capa/pelicula nova) nao trava: entra sem preco.
    const esperas = [3000, 5000, 8000, 12000, 15000, 20000, 20000, 25000, 25000, 30000, 30000, 30000, 30000, 30000, 30000, 30000]
    for (let tentativa = 0; ; tentativa += 1) {
      try {
        await api.post(`/clients/compras/${id}/finalizar`, {
          lines: linhas,
          meta: { ...meta, storeId: storeId || undefined },
          storeId: storeId || undefined,
        }, { timeout: 25000 })
        setTentando("")
        pronto.current = false
        navigate("/client/movimentacoes/compras/concluidas")
        return
      } catch (err) {
        const erro = parseError(err)
        const semResposta = erro.code === "sem_conexao" || erro.code === "servidor_instavel" || erro.code === "COMPRA_FINALIZANDO"
        if (!semResposta) {
          setTentando("")
          setAviso(erro.friend || erro.message || "Não foi possível finalizar a compra.")
          setBusy(false)
          return
        }
        if (tentativa >= esperas.length) {
          // Sem resposta ate o fim: aviso inline no rodape, nunca modal.
          // A compra continua aberta/retomavel; tocar Finalizar de novo retoma.
          setTentando("O servidor ainda não respondeu. Toque em Finalizar compra de novo para continuar daqui, sem remontar a compra.")
          setBusy(false)
          return
        }
        setTentando(
          erro.code === "COMPRA_FINALIZANDO"
            ? "Compra finalizando no servidor, aguardando concluir. Não feche esta tela..."
            : "O servidor não respondeu. Tentando de novo sozinho, não feche esta tela...",
        )
        await new Promise((resolve) => window.setTimeout(resolve, esperas[tentativa]))
      }
    }
  }

  async function vincularXml(arquivo: File) {
    const texto = await arquivo.text()
    const xml = new DOMParser().parseFromString(texto, "application/xml")
    if (xml.querySelector("parsererror")) {
      setAviso("Esse arquivo não é um XML de nota.")
      return
    }
    const detalhes = [...xml.getElementsByTagNameNS("*", "det")]
    const ide = xml.getElementsByTagNameNS("*", "ide")[0]
    const numero = ide ? tag(ide, "nNF") : ""
    const data = ide ? tag(ide, "dhEmi").slice(0, 10) : ""
    setMeta((atual) => ({ ...atual, invoiceNumber: numero || atual.invoiceNumber, invoiceDate: data || atual.invoiceDate }))
    const faltou: string[] = []
    let proximas = [...snap.current.linhas]
    for (const detalhe of detalhes) {
      const prod = detalhe.getElementsByTagNameNS("*", "prod")[0]
      if (!prod) continue
      const code = tag(prod, "cProd")
      const name = tag(prod, "xProd")
      const qty = Math.max(1, Number(tag(prod, "qCom").replace(",", ".")) || 1)
      const price = Number(tag(prod, "vUnCom").replace(",", ".")) || 0
      if (!code) {
        faltou.push(name || "item sem código")
        continue
      }
      try {
        const { data } = await api.get("/clients/products", { params: { codProduto: code, page: "1", limit: "5", exactCodes: "1" } })
        const produto = ((data?.products || []) as PdvProduct[]).find((item) => item.code === code)
        if (!produto) {
          faltou.push(name || code)
          continue
        }
        const ja = proximas.find((item) => item.productId === produto.id)
        proximas = ja
          ? proximas.map((item) => item.productId === produto.id ? { ...item, qty: item.qty + qty, price: price || item.price } : item)
          : [...proximas, { ...linhaDe(produto), qty, price: price || linhaDe(produto).price }]
      } catch {
        faltou.push(name || code)
      }
    }
    setLinhas(proximas)
    setAviso(faltou.length ? `XML lido. Sem cadastro: ${faltou.join(", ")}` : "XML vinculado nesta compra.")
  }

  const naNota = new Set(linhas.map((linha) => linha.productId))
  const topo = pendentes.filter((item) => !naNota.has(item.product.id))
  const qtd = linhas.reduce((soma, linha) => soma + linha.qty, 0)
  const desconto = linhas.reduce((soma, linha) => soma + linha.discount, 0)
  const acrescimo = linhas.reduce((soma, linha) => soma + linha.surcharge, 0)
  const total = linhas.reduce((soma, linha) => soma + subtotal(linha), 0)
  const travada = compra?.status !== "aberta"
  const linhaImei = linhas.find((linha) => linha.productId === imeiAlvo) || null

  function fecharImei() {
    setImeiAlvo("")
    setImeiErro("")
  }

  function confirmarImei() {
    if (!linhaImei) {
      fecharImei()
      return
    }
    const serials = Array.from({ length: linhaImei.qty }, (_, index) => imeiLimpo(linhaImei.serials[index] || ""))
    if (serials.some((imei) => imei.length < 8)) {
      setImeiErro("Digite pelo menos 8 caracteres.")
      return
    }
    const vistos = new Set<string>()
    for (const imei of serials) {
      if (vistos.has(imei)) {
        setImeiErro(`O IMEI ${imei} foi informado duas vezes.`)
        return
      }
      vistos.add(imei)
    }
    fecharImei()
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-compra-pdv pdv-padrao-lista" aria-labelledby="pdv-nova-compra-title">
        <div className="pdv-cad-sheet pdv-compra-sheet">
          <header className="pdv-compra-head">
            <button type="button" className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" disabled={busy} onClick={() => void sair()}>
              Voltar
            </button>
            <div className="pdv-compra-titles">
              <h1 id="pdv-nova-compra-title">CÓDIGO DA COMPRA: {compra?.code || "—"}</h1>
              <p>FORNECEDOR: {typeof compra?.supplier === "string" && compra.supplier.trim() ? compra.supplier.trim().toLocaleUpperCase("pt-BR") : "—"}</p>
            </div>
            <div className="pdv-compra-head-actions">
              <button type="button" className="pdv-cad-btn" disabled={travada} onClick={() => xmlRef.current?.click()}>
                <FileUp size={16} aria-hidden="true" />
                Vincular XML
              </button>
              <input
                ref={xmlRef}
                className="pdv-compra-file"
                type="file"
                accept=".xml,text/xml,application/xml"
                onChange={(event) => {
                  const arquivo = event.target.files?.[0]
                  if (arquivo) void vincularXml(arquivo)
                  event.target.value = ""
                }}
              />
            </div>
          </header>

          <div className="pdv-compra-quadro">
            <div className="pdv-compra-search">
              <div className="pdv-compra-search-bar">
                <Search size={15} aria-hidden="true" />
                <input
                  ref={buscaRef}
                  value={nome}
                  onChange={(event) => {
                    setFalta("")
                    setNome(event.target.value)
                  }}
                  placeholder="Digite o código ou o nome do produto"
                  autoComplete="off"
                  aria-label="Código ou nome do produto"
                  disabled={travada}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return
                    event.preventDefault()
                    if (travada) return
                    if (buscando) {
                      enterPendente.current = true
                      return
                    }
                    if (nome.trim() || categoria) separarTodos(achados)
                  }}
                />
              </div>
              <CategorySelect
                selected={categoria ? [categoria] : []}
                onChange={(next) => setCategoria(next[0] || "")}
                options={opcoesCategoria}
                placeholder="Todas"
                disabled={travada}
              />
            </div>
            {falta ? <p className="pdv-compra-falta" role="status">{falta}</p> : null}

            <div className="pdv-compra-topo">
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table pdv-compra-tabela pdv-compra-tabela-topo">
                  <colgroup>
                    <col className="pdv-col-cod" />
                    <col className="pdv-col-nome" />
                    {verCusto ? <col className="pdv-col-money" /> : null}
                    <col className="pdv-col-qtd" />
                    <col className="pdv-col-money" />
                    <col className="pdv-col-acao" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="pdv-col-num">Código</th>
                      <th className="pdv-col-texto">Nome</th>
                      {verCusto ? <th className="pdv-col-num pdv-compra-mid">Preço de custo</th> : null}
                      <th className="pdv-col-num pdv-compra-mid">Quantidade</th>
                      <th className="pdv-col-num pdv-compra-mid">Valor de compra</th>
                      <th className="pdv-col-num pdv-compra-mid">Incluir</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topo.map((item) => {
                      const nome = lojaProductName(item.product)
                      return (
                        <tr key={item.product.id}>
                          <td className="pdv-col-num">{item.product.code || ""}</td>
                          <td className="pdv-col-texto pdv-compra-nome-cell">{nome}</td>
                          {verCusto ? (
                            <td className="pdv-col-num pdv-compra-money">
                              <span className="pdv-compra-valor">
                                <span>R$</span>
                                <b>{formatarMoeda(custoLoja(item.product))}</b>
                              </span>
                            </td>
                          ) : null}
                          <td className="pdv-col-num pdv-compra-mid">
                            <input
                              className="pdv-compra-num"
                              onFocus={selecionarCaixa}
                              onMouseUp={(event) => event.preventDefault()}
                              type="number"
                              min={1}
                              value={item.qty}
                              disabled={travada}
                              aria-label={`Quantidade de ${nome}`}
                              onChange={(event) => mudarTopo(item.product, { qty: Math.max(1, Number(event.target.value) || 1) })}
                            />
                          </td>
                          <td className="pdv-col-num pdv-compra-mid">
                            <CaixaMoeda
                              value={item.price}
                              disabled={travada}
                              ariaLabel={`Valor de compra de ${nome}`}
                              onChange={(price) => mudarTopo(item.product, { price })}
                            />
                          </td>
                          <td className="pdv-col-num pdv-compra-mid">
                            <button
                              type="button"
                              className="pdv-prod-mais"
                              disabled={travada}
                              aria-label={`Incluir ${nome} na nota`}
                              onClick={() => incluir(item)}
                            >
                              <Plus size={15} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="pdv-compra-extra">
              <label>
                Data da nota
                <input type="date" value={meta.invoiceDate} disabled={travada} onChange={(event) => setMeta({ ...meta, invoiceDate: event.target.value })} />
              </label>
              <label>
                Número da nota
                <input value={meta.invoiceNumber} disabled={travada} onChange={(event) => setMeta({ ...meta, invoiceNumber: event.target.value })} autoComplete="off" />
              </label>
            </div>

            <div className="pdv-compra-nota">
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table pdv-compra-tabela pdv-compra-tabela-nota">
                  <colgroup>
                    <col className="pdv-col-cod" />
                    <col className="pdv-col-nome" />
                    <col className="pdv-col-qtd" />
                    <col className="pdv-col-money" />
                    <col className="pdv-col-qtd" />
                    <col className="pdv-col-money" />
                    <col className="pdv-col-money" />
                    <col className="pdv-col-ml pdv-col-sugerido" />
                    <col className="pdv-col-money" />
                    {travada ? null : <col className="pdv-col-acao" />}
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="pdv-col-num">Código</th>
                      <th className="pdv-col-texto">Nome</th>
                      <th className="pdv-col-num pdv-compra-mid">Estoque atual</th>
                      <th className="pdv-col-num pdv-compra-mid">Valor de compra</th>
                      <th className="pdv-col-num pdv-compra-mid">Quantidade</th>
                      <th className="pdv-col-num pdv-compra-mid">Desconto</th>
                      <th className="pdv-col-num pdv-compra-mid">Acréscimo</th>
                      <th className="pdv-col-num pdv-compra-mid pdv-col-sugerido">Valor de venda sugerido</th>
                      <th className="pdv-col-num pdv-compra-mid">Subtotal</th>
                      {travada ? null : <th className="pdv-col-num pdv-compra-mid pdv-col-acao">Excluir</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((linha) => {
                      const margem = linha.saleSuggest > 0 ? margemPct(linha.price, linha.saleSuggest) : null
                      const prejuizo = margem != null && linha.price > linha.saleSuggest
                      return (
                        <tr key={linha.productId}>
                          <td className="pdv-col-num">{linha.code}</td>
                          <td className="pdv-col-texto pdv-compra-nome-cell">
                            <span>{linha.name}</span>
                            {compra?.status === "concluida" && podeAlterarProduto ? (
                              <button
                                type="button"
                                className="pdv-compra-trocar"
                                disabled={busy}
                                onClick={() => abrirTrocaProduto(linha)}
                              >
                                Alterar produto
                              </button>
                            ) : null}
                            {serialObrigatorio(flagsSerial, linha.categoryId, linha.category) ? (
                              <div className="pdv-compra-imeis">
                                {Array.from({ length: unidades(linha.qty) }, (_, index) => (
                                  <div className="pdv-compra-imei-par" key={`${linha.productId}-${index}`}>
                                    {travada ? (
                                      <select
                                        className="pdv-compra-imei"
                                        value={linha.serials[index] || ""}
                                        aria-label={`IMEI ou serial de ${linha.name}`}
                                        disabled={busy}
                                        onChange={(event) => void gravarImeiCompra(linha, index, event.target.value)}
                                      >
                                        <option value="">{(linha.serials[index] || imeisLivres[linha.productId]?.length) ? "Selecione" : "Nenhum no estoque"}</option>
                                        {[...new Set([linha.serials[index] || "", ...(imeisLivres[linha.productId] || [])].filter((item) => item.length >= 8))].map((imei) => (
                                          <option key={imei} value={imei}>{imei}</option>
                                        ))}
                                      </select>
                                    ) : (
                                    <input
                                      className="pdv-compra-imei"
                                      value={linha.serials[index] || ""}
                                      placeholder="IMEI/SERIAL"
                                      aria-label={`IMEI ou serial de ${linha.name}`}
                                      maxLength={20}
                                      autoComplete="off"
                                      spellCheck={false}
                                      onChange={(event) => mudarImei(linha.productId, index, event.target.value)}
                                    />
                                    )}
                                    {seminovo(linha.name, linha.category) ? (
                                      <label className="pdv-bateria">
                                        <Battery size={13} strokeWidth={2.2} aria-hidden="true" />
                                        <input
                                          value={textoBateria(linha.baterias[index])}
                                          inputMode="numeric"
                                          maxLength={3}
                                          placeholder=""
                                          aria-label={`Bateria de ${linha.name}`}
                                          disabled={!podeEditarBateria(linha, index)}
                                          onChange={(event) => mudarBateria(linha.productId, index, event.target.value)}
                                          onBlur={(event) => pedirBateria(linha, index, event.currentTarget.value)}
                                          onKeyDown={(event) => {
                                            if (event.key !== "Enter") return
                                            event.preventDefault()
                                            event.currentTarget.blur()
                                          }}
                                        />
                                        <span>%</span>
                                      </label>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td className="pdv-col-num pdv-compra-mid">{linha.stock}</td>
                          <td className="pdv-col-num pdv-compra-mid">
                            <CaixaMoeda
                              value={linha.price}
                              disabled={travada}
                              ariaLabel={`Valor de compra de ${linha.name}`}
                              onChange={(price) => mudarLinha(linha.productId, { price })}
                            />
                          </td>
                          <td className="pdv-col-num pdv-compra-mid">
                            <input
                              className="pdv-compra-num"
                              onFocus={selecionarCaixa}
                              onMouseUp={(event) => event.preventDefault()}
                              type="number"
                              min={1}
                              value={linha.qty}
                              disabled={travada}
                              onChange={(event) => mudarLinha(linha.productId, { qty: Math.max(1, Number(event.target.value) || 1) })}
                            />
                          </td>
                          <td className="pdv-col-num pdv-compra-mid">
                            <CaixaMoeda
                              value={linha.discount}
                              disabled={travada}
                              ariaLabel={`Desconto de ${linha.name}`}
                              onChange={(discount) => mudarLinha(linha.productId, { discount })}
                            />
                          </td>
                          <td className="pdv-col-num pdv-compra-mid">
                            <CaixaMoeda
                              value={linha.surcharge}
                              disabled={travada}
                              ariaLabel={`Acréscimo de ${linha.name}`}
                              onChange={(surcharge) => mudarLinha(linha.productId, { surcharge })}
                            />
                          </td>
                          <td className="pdv-col-num pdv-compra-mid pdv-col-sugerido">
                            <div className="pdv-compra-ml">
                              <CaixaMoeda
                                value={linha.saleSuggest}
                                disabled={travada}
                                ariaLabel={`Valor de venda sugerido de ${linha.name}`}
                                onChange={(saleSuggest) => mudarLinha(linha.productId, { saleSuggest })}
                              />
                              {margem == null ? null : (
                                <span className={`pdv-compra-ml-tag${prejuizo ? " is-bad" : ""}`}>
                                  ML: {margem.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="pdv-col-num pdv-compra-money">
                            <span className="pdv-compra-valor">
                              <span>R$</span>
                              <b>{formatarMoeda(subtotal(linha))}</b>
                            </span>
                          </td>
                          {travada ? null : (
                            <td className="pdv-col-num pdv-compra-mid pdv-col-acao">
                              <button
                                type="button"
                                className="pdv-prod-off"
                                aria-label={`Excluir ${linha.name}`}
                                onClick={() => setLinhas((atual) => atual.filter((item) => item.productId !== linha.productId))}
                              >
                                <Ban size={15} aria-hidden="true" />
                              </button>
                            </td>
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <PdvOverlayModal
              open={Boolean(bateriaPedido)}
              title="Bateria"
              size="support"
              icon={<Battery size={18} />}
              onClose={cancelarBateria}
              footer={
                <div className="pdv-modal-actions">
                  <button className="pdv-cad-btn" type="button" disabled={busy} onClick={cancelarBateria}>
                    Cancelar
                  </button>
                  <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={busy} onClick={() => void confirmarBateria()}>
                    {busy ? "Salvando..." : "Confirmar"}
                  </button>
                </div>
              }
            >
              <p className="pdv-logo-hint">
                {bateriaPedido
                  ? `Alterar a bateria do IMEI ${bateriaPedido.imei} para ${bateriaPedido.novo}%?`
                  : ""}
              </p>
            </PdvOverlayModal>

            <PdvOverlayModal
              open={Boolean(trocaLinha)}
              title="Alterar produto"
              size="support"
              icon={<Info size={18} />}
              onClose={fecharTrocaProduto}
              footer={
                <div className="pdv-modal-actions">
                  <button className="pdv-cad-btn" type="button" disabled={busy} onClick={fecharTrocaProduto}>
                    Cancelar
                  </button>
                  <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={busy || !trocaEscolhido} onClick={() => void confirmarTrocaProduto()}>
                    {busy ? "Salvando..." : "Confirmar"}
                  </button>
                </div>
              }
            >
              {trocaLinha ? (
                <div className="pdv-compra-troca">
                  <p className="pdv-logo-hint">
                    Trocar {trocaLinha.name} por outro produto. O estoque e o IMEI passam para o produto novo.
                  </p>
                  <input
                    className="pdv-compra-troca-busca"
                    value={trocaBusca}
                    onChange={(event) => {
                      setTrocaBusca(event.target.value)
                      setTrocaEscolhido(null)
                    }}
                    placeholder="Digite o código ou o nome do produto"
                    autoComplete="off"
                    aria-label="Produto novo"
                  />
                  <div className="pdv-compra-troca-lista">
                    {trocaAchados.map((produto) => (
                      <button
                        type="button"
                        key={produto.id}
                        className={`pdv-compra-troca-item${trocaEscolhido?.id === produto.id ? " is-on" : ""}`}
                        onClick={() => setTrocaEscolhido(produto)}
                      >
                        <b>{produto.code}</b>
                        <span>{produto.name}</span>
                      </button>
                    ))}
                  </div>
                  {trocaEscolhido ? (
                    <p className="pdv-logo-hint">Novo produto: {trocaEscolhido.code} {trocaEscolhido.name}</p>
                  ) : null}
                </div>
              ) : null}
            </PdvOverlayModal>

            <PdvOverlayModal
              open={Boolean(aviso)}
              title="Aviso"
              size="support"
              icon={<Info size={18} />}
              onClose={() => setAviso("")}
              footer={
                <button className="pdv-logo-save" type="button" onClick={() => setAviso("")}>
                  Ok
                </button>
              }
            >
              <p className="pdv-logo-hint">{aviso}</p>
            </PdvOverlayModal>

            <PdvOverlayModal
              open={Boolean(linhaImei)}
              title="IMEI/SERIAL"
              size="support"
              icon={<Info size={18} />}
              onClose={fecharImei}
              footer={
                <button className="pdv-logo-save" type="button" onClick={confirmarImei}>
                  Ok
                </button>
              }
            >
              {linhaImei ? (
                <div className="pdv-imei-pop">
                  <p className="pdv-imei-pop-prod">
                    <b>{linhaImei.code}</b>
                    <span>{linhaImei.name}</span>
                  </p>
                  <p className="pdv-imei-pop-dica">
                    {linhaImei.qty > 1 ? "Preencha um IMEI/serial para cada unidade." : "Preencha o IMEI/serial desta unidade."}
                  </p>
                  <div className="pdv-imei-pop-campos">
                    {Array.from({ length: unidades(linhaImei.qty) }, (_, index) => {
                      const vazio = imeiLimpo(linhaImei.serials[index] || "").length < 8
                      const primeiro = linhaImei.serials.findIndex((valor) => imeiLimpo(valor || "").length < 8)
                      return (
                        <label className="pdv-imei-pop-linha" key={`${linhaImei.productId}-pop-${index}`}>
                          {linhaImei.qty > 1 ? <span>{index + 1}</span> : null}
                          <input
                            className={`pdv-imei-pop-campo${imeiErro && vazio ? " is-bad" : ""}`}
                            value={linhaImei.serials[index] || ""}
                            placeholder="IMEI/SERIAL"
                            aria-label={`IMEI ou serial ${index + 1} de ${linhaImei.name}`}
                            maxLength={20}
                            autoComplete="off"
                            spellCheck={false}
                            data-pdv-modal-initial={index === (primeiro < 0 ? 0 : primeiro) ? "" : undefined}
                            onChange={(event) => {
                              setImeiErro("")
                              mudarImei(linhaImei.productId, index, event.target.value)
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault()
                                confirmarImei()
                              }
                            }}
                          />
                          {seminovo(linhaImei.name, linhaImei.category) ? (
                            <span className="pdv-bateria">
                              <Battery size={13} strokeWidth={2.2} aria-hidden="true" />
                              <input
                                value={textoBateria(linhaImei.baterias[index])}
                                inputMode="numeric"
                                maxLength={3}
                                placeholder=""
                                aria-label={`Bateria ${index + 1} de ${linhaImei.name}`}
                                onChange={(event) => mudarBateria(linhaImei.productId, index, event.target.value)}
                              />
                              <span>%</span>
                            </span>
                          ) : null}
                        </label>
                      )
                    })}
                  </div>
                  {imeiErro ? <p className="pdv-imei-pop-erro">{imeiErro}</p> : null}
                </div>
              ) : null}
            </PdvOverlayModal>

            <label className="pdv-compra-obs">
              Observação
              <textarea
                ref={obsRef}
                value={meta.notes}
                disabled={travada}
                onChange={(event) => setMeta({ ...meta, notes: event.target.value })}
                rows={3}
              />
            </label>
          </div>

          <footer className="pdv-compra-foot">
            <div className="pdv-compra-foot-stats">
              <p><span>Itens</span><b>{qtd}</b></p>
              <p><span>Desconto</span><b>{reais(desconto)}</b></p>
              <p className="pdv-compra-total"><span>Total</span><b>{reais(total)}</b></p>
            </div>
            <label className="pdv-compra-foot-pay" id="pdv-compra-pay-label">
              Forma de pagamento
              <SearchableSelect
                value={meta.paymentMethod}
                onChange={(paymentMethod) => setMeta({ ...meta, paymentMethod })}
                options={
                  meta.paymentMethod && !formasPagamento.includes(meta.paymentMethod)
                    ? [...formasPagamento, meta.paymentMethod]
                    : formasPagamento
                }
                emptyLabel="Selecione"
                labelledBy="pdv-compra-pay-label"
                disabled={travada || !compra}
              />
            </label>
            <div className="pdv-compra-foot-acao">
              {!compra ? (
                <p className="pdv-compra-foot-msg" role="status">Carregando...</p>
              ) : travada ? (
                <p className="pdv-compra-foot-msg" role="status">
                  {compra.status === "estornada" ? "Esta compra já foi estornada." : "Esta compra já foi concluída."}
                </p>
              ) : (
                <>
                  {tentando ? <p className="pdv-compra-foot-msg" role="status">{tentando}</p> : null}
                  <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={busy} onClick={() => void finalizar()}>
                    {busy ? "Finalizando..." : "Finalizar compra"}
                  </button>
                </>
              )}
            </div>
          </footer>
        </div>
      </section>
    </CadastroFrame>
  )
}
