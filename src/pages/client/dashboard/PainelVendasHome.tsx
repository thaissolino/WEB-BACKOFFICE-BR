import { useEffect, useMemo, useRef, useState } from "react"
import { listPainelVendas, type LojaPdvPayment, type LojaPdvSale } from "../movimentacoes/LojaVendasPainel"
import { usePainelVendas } from "../cadastros/usuarios/useVerCusto"
import { catalogoPronto, listCatalog, updateCatalog, type CatalogItem } from "../cadastros/catalog/catalogApi"
import { categoryFromCatalog, loadProductCategories, type ProductCategory } from "../cadastros/produtos/categoryModel"
import { usePdvSession } from "./PdvShell"
import { useClientAuth } from "../../../hooks/clientAuth"
import { api } from "../../../services/api"
import { phoneToWhatsAppHref } from "./supportChannels"

const PERIODOS = ["hoje", "ontem", "7", "mes", "passado", "30", "ano"] as const

const CORES_CAT = ["#c4a15a"]

function iso(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`
}

function intervalo(chave: (typeof PERIODOS)[number]) {
  const hoje = new Date()
  const fim = iso(hoje)
  if (chave === "hoje") return { inicio: fim, fim }
  if (chave === "ontem") {
    const dia = new Date(hoje)
    dia.setDate(dia.getDate() - 1)
    return { inicio: iso(dia), fim: iso(dia) }
  }
  if (chave === "7" || chave === "30") {
    const dia = new Date(hoje)
    dia.setDate(dia.getDate() - (chave === "7" ? 6 : 29))
    return { inicio: iso(dia), fim }
  }
  if (chave === "passado") {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)
    const fimMes = new Date(hoje.getFullYear(), hoje.getMonth(), 0)
    return { inicio: iso(ini), fim: iso(fimMes) }
  }
  if (chave === "ano") return { inicio: `${hoje.getFullYear()}-01-01`, fim: `${hoje.getFullYear()}-12-31` }
  return { inicio: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), fim }
}

function anteriorDe(inicio: string, fim: string) {
  const ini = new Date(`${inicio}T12:00:00`)
  const end = new Date(`${fim}T12:00:00`)
  const dias = Math.round((end.getTime() - ini.getTime()) / 86400000) + 1
  const fimAnt = new Date(ini)
  fimAnt.setDate(fimAnt.getDate() - 1)
  const iniAnt = new Date(fimAnt)
  iniAnt.setDate(iniAnt.getDate() - (dias - 1))
  return { inicio: iso(iniAnt), fim: iso(fimAnt) }
}

function diaDaVenda(venda: LojaPdvSale) {
  return (venda.finalizedAt || venda.createdAt || "").slice(0, 10)
}

function brl(valor: number) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function curto(dia: string) {
  return dia.slice(8, 10) + "/" + dia.slice(5, 7)
}

function chaveCat(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR")
}

function acharCategoria(categorias: ProductCategory[], categoryId?: string, category?: string) {
  const id = (categoryId || "").trim()
  const nome = (category || "").trim()
  return categorias.find((item) =>
    (id && (item.id === id || String(item.code) === id))
    || (nome && (chaveCat(item.name) === chaveCat(nome) || chaveCat(item.id) === chaveCat(nome))),
  )
}

function nomeCategoriaDaLinha(
  linha: { productId?: string; category?: string; categoryId?: string },
  categorias: ProductCategory[],
  mapaProduto: Record<string, { category: string; categoryId: string }>,
) {
  const doProduto = linha.productId ? mapaProduto[linha.productId] : undefined
  const achou = acharCategoria(categorias, linha.categoryId || doProduto?.categoryId, linha.category || doProduto?.category)
  if (achou) return achou.name
  return (linha.category || doProduto?.category || "").trim() || "Sem categoria"
}

function ehAparelho(nomeCategoria: string, linha: { serials?: string[] }) {
  if (/iphone|celular|smartphone|samsung|xiaomi|motorola|watch|ipad|macbook|seminovo/i.test(nomeCategoria)) return true
  return nomeCategoria === "Sem categoria" && (linha.serials || []).some((serial) => Boolean(serial))
}

function topCategorias(categorias: Record<string, { qtd: number; total: number }>, limite = 5) {
  return Object.entries(categorias)
    .filter(([, item]) => item.total > 0 || item.qtd > 0)
    .sort((a, b) => b[1].total - a[1].total || b[1].qtd - a[1].qtd)
    .slice(0, limite)
}

function linhaValor(qty: number, price: number, discount: number) {
  return Math.max(0, qty) * Math.max(0, price - discount)
}

function nomeForma(forma: string) {
  return forma === "Upgrade" || /troca/i.test(forma) ? "Troca (abatido no aparelho)" : forma
}

function partes(pagamento: LojaPdvPayment) {
  return { forma: pagamento.method || "Não informada", valor: Number(pagamento.amount) || 0, troca: pagamento.troca }
}

function chaveNome(nome: string) {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR")
}

function vendasDoMesPorProduto(vendas: LojaPdvSale[], storeId: string, inicio: string, fim: string) {
  const porId = new Map<string, number>()
  const porNome = new Map<string, number>()
  for (const venda of vendas) {
    const loja = (venda.storeId || "").trim()
    if (loja && loja !== storeId) continue
    const dia = diaDaVenda(venda)
    if (dia < inicio || dia > fim) continue
    for (const linha of venda.lines || []) {
      const qtd = Math.max(0, Number(linha.qty) || 0)
      if (!qtd) continue
      const id = String(linha.productId || "").trim()
      if (id) porId.set(id, (porId.get(id) || 0) + qtd)
      const nome = chaveNome(linha.name || "")
      if (nome) porNome.set(nome, (porNome.get(nome) || 0) + qtd)
    }
  }
  return { porId, porNome }
}

function estoqueDosMaisVendidos(
  lista: Array<{ id: string; nome: string; qtd: number }>,
  vendas: LojaPdvSale[],
  storeId: string,
  inicio: string,
  fim: string,
) {
  const vendidos = vendasDoMesPorProduto(vendas, storeId, inicio, fim)
  return lista
    .map((item) => ({
      ...item,
      vendidos: vendidos.porId.get(item.id) || vendidos.porNome.get(chaveNome(item.nome)) || 0,
    }))
    .filter((item) => item.vendidos > 0)
    .sort((a, b) => b.vendidos - a.vendidos || a.qtd - b.qtd || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, 6)
    .map(({ id, nome, qtd }) => ({ id, nome, qtd }))
}

const NOMES_MULHER = new Set(["adriana", "adriane", "aline", "amanda", "ana", "andreia", "beatriz", "bruna", "camila", "carla", "carolina", "claudia", "cristina", "daniela", "debora", "elaine", "fabiana", "fernanda", "gabriela", "helena", "isabela", "jessica", "julia", "juliana", "larissa", "leticia", "luciana", "maria", "mariana", "patricia", "paula", "priscila", "rafaela", "renata", "sandra", "simone", "tatiane", "vanessa"])
const NOMES_HOMEM = new Set(["andre", "antonio", "bruno", "carlos", "daniel", "diego", "edson", "eduardo", "felipe", "fernando", "gabriel", "guilherme", "gustavo", "joao", "jose", "lucas", "luiz", "marcos", "mateus", "paulo", "pedro", "rafael", "ricardo", "rodrigo", "thiago", "vinicius"])

function generoDoNome(nome: string) {
  const primeiro = chaveNome(nome).split(/\s+/)[0] || ""
  if (!primeiro || /loja|teste|store|caixa|vendedor/.test(chaveNome(nome))) return "neutro"
  if (NOMES_MULHER.has(primeiro)) return "mulher"
  if (NOMES_HOMEM.has(primeiro)) return "homem"
  if (primeiro.endsWith("a")) return "mulher"
  return "homem"
}

async function fotoDoArquivo(file: File) {
  const bitmap = await createImageBitmap(file)
  const lado = 160
  const canvas = document.createElement("canvas")
  canvas.width = lado
  canvas.height = lado
  const ctx = canvas.getContext("2d")
  if (!ctx) return ""
  const escala = Math.max(lado / bitmap.width, lado / bitmap.height)
  const largura = bitmap.width * escala
  const altura = bitmap.height * escala
  ctx.drawImage(bitmap, (lado - largura) / 2, (lado - altura) / 2, largura, altura)
  bitmap.close()
  return canvas.toDataURL("image/jpeg", 0.82)
}

function Bonequinho({ genero }: { genero: string }) {
  const mulher = genero === "mulher"
  const neutro = genero === "neutro"
  const fundo = mulher ? "#fde7ef" : neutro ? "#f6efe4" : "#e7f1f8"
  const pele = mulher ? "#f6c7a8" : "#efc09a"
  const peleSombra = mulher ? "#e8b08e" : "#ddb08a"
  const cabelo = mulher ? "#4a2d24" : "#2a211c"
  const roupa = mulher ? "#d45b80" : neutro ? "#c4923a" : "#3d78a8"
  const roupaEscura = mulher ? "#b84468" : neutro ? "#a67828" : "#2f628c"
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="60" fill={fundo} />
      {mulher ? <path d="M28 62c1-30 14-46 32-46s31 16 32 46c1 20-6 36-16 44H44C34 98 27 82 28 62z" fill={cabelo} /> : null}
      <path d="M16 122c7-30 24-42 44-42s37 12 44 42" fill={roupa} />
      <path d="M46 78c3 10 25 10 28 0v12c-8 6-20 6-28 0z" fill={peleSombra} />
      <ellipse cx="60" cy="56" rx="24" ry="26" fill={pele} />
      <ellipse cx="36" cy="58" rx="5" ry="7" fill={pele} />
      <ellipse cx="84" cy="58" rx="5" ry="7" fill={pele} />
      {mulher ? (
        <>
          <path d="M36 50c3-20 14-30 24-30s21 10 24 30c-7-12-15-16-24-16s-17 4-24 16z" fill={cabelo} />
          <path d="M34 58c-3 14 1 28 8 36c-8-4-12-16-12-28c0-6 1-10 4-8z" fill={cabelo} />
          <path d="M86 58c3 14-1 28-8 36c8-4 12-16 12-28c0-6-1-10-4-8z" fill={cabelo} />
        </>
      ) : (
        <>
          <path d="M36 50c2-18 12-28 24-28s22 10 24 28c-4-8-8-12-12-13c2 6-2 10-8 8c-6 3-12 1-16-3c-4 3-8 5-12 8z" fill={cabelo} />
          <path d="M38 46c6-4 12-5 16-2" fill="none" stroke={cabelo} strokeWidth="5" strokeLinecap="round" />
        </>
      )}
      <path d="M46 50c3-2 8-2 11 0" fill="none" stroke="#6a4636" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M63 50c3-2 8-2 11 0" fill="none" stroke="#6a4636" strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="51" cy="58" rx="5" ry="5.6" fill="#fff" />
      <ellipse cx="69" cy="58" rx="5" ry="5.6" fill="#fff" />
      <circle cx="51.6" cy="59" r="2.8" fill="#2a2118" />
      <circle cx="69.6" cy="59" r="2.8" fill="#2a2118" />
      <circle cx="52.6" cy="57.8" r="1" fill="#fff" />
      <circle cx="70.6" cy="57.8" r="1" fill="#fff" />
      <ellipse cx="44" cy="66" rx="4.2" ry="2.4" fill="#f0a090" opacity="0.7" />
      <ellipse cx="76" cy="66" rx="4.2" ry="2.4" fill="#f0a090" opacity="0.7" />
      <path d="M57 64c1.4 2 4.6 2 6 0" fill="none" stroke="#d08968" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M52 72c3.2 4 12.8 4 16 0" fill="none" stroke="#c46a58" strokeWidth="2" strokeLinecap="round" />
      <path d="M42 96c6-8 12-10 18-10s12 2 18 10" fill="none" stroke={roupaEscura} strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

function lucroDoPeriodo(vendas: LojaPdvSale[], inicio: string, fim: string) {
  let lucro = 0
  let comCusto = 0
  for (const venda of vendas) {
    const dia = diaDaVenda(venda)
    if (dia < inicio || dia > fim) continue
    for (const linha of venda.lines || []) {
      const custoLinha = Number((linha as { cost?: number }).cost) || 0
      if (!(custoLinha > 0)) continue
      const qty = Math.max(0, linha.qty)
      lucro += linhaValor(linha.qty, linha.price, linha.discount) - custoLinha * qty
      comCusto += qty
    }
  }
  return { lucro, comCusto }
}

function somaPeriodo(vendas: LojaPdvSale[], inicio: string, fim: string) {
  let total = 0
  let qtd = 0
  const mapa: Record<string, number> = {}
  for (const venda of vendas) {
    const dia = diaDaVenda(venda)
    if (dia < inicio || dia > fim) continue
    const valor = Number(venda.total) || 0
    total += valor
    qtd += 1
    mapa[dia] = (mapa[dia] || 0) + valor
  }
  return { total, qtd, mapa, ticket: qtd ? total / qtd : 0 }
}

function diasEntre(inicio: string, fim: string) {
  const dias: string[] = []
  const cursor = new Date(`${inicio}T12:00:00`)
  const limite = new Date(`${fim}T12:00:00`)
  while (cursor <= limite && dias.length < 40) {
    dias.push(iso(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  return dias
}

function eixoCurto(valor: number) {
  if (valor >= 1000) {
    const mil = valor / 1000
    const texto = mil >= 10 || mil % 1 === 0 ? String(Math.round(mil)) : mil.toFixed(1).replace(".", ",")
    return `${texto}k`
  }
  return String(Math.round(valor))
}

function tetoEixo(max: number) {
  if (!(max > 0)) return 1
  const exp = 10 ** Math.floor(Math.log10(max))
  const n = max / exp
  const passo = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return passo * exp
}

function mesNome(dia: string) {
  return ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"][Number(dia.slice(5, 7)) - 1] || ""
}

function diaBarra(dia: string) {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}

function curvaLinha(pontos: Array<{ x: number; y: number }>) {
  if (!pontos.length) return ""
  let d = `M ${pontos[0].x} ${pontos[0].y}`
  for (let i = 0; i < pontos.length - 1; i += 1) {
    const atual = pontos[i]
    const proximo = pontos[i + 1]
    const meio = (atual.x + proximo.x) / 2
    d += ` C ${meio} ${atual.y}, ${meio} ${proximo.y}, ${proximo.x} ${proximo.y}`
  }
  return d
}

function curvaArea(pontos: Array<{ x: number; y: number }>, base: number) {
  if (!pontos.length) return ""
  return `${curvaLinha(pontos)} L ${pontos[pontos.length - 1].x} ${base} L ${pontos[0].x} ${base} Z`
}

function Linha14({ dias, mapa }: { dias: string[]; mapa: Record<string, number> }) {
  const valores = dias.map((dia) => mapa[dia] || 0)
  const max = tetoEixo(Math.max(1, ...valores))
  const largura = 720
  const altura = 188
  const esq = 42
  const dir = 12
  const topo = 10
  const base = 28
  const plotW = largura - esq - dir
  const plotH = altura - topo - base
  const pontos = valores.map((valor, indice) => {
    const x = esq + (dias.length <= 1 ? plotW / 2 : (indice / (dias.length - 1)) * plotW)
    const y = topo + plotH - (valor / max) * plotH
    return { x, y, valor, dia: dias[indice] }
  })
  return (
    <div className="pdv-dv-grafico pdv-dv-grafico-14">
      <svg viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Vendas dos últimos 14 dias">
        {[0, 0.25, 0.5, 0.75, 1].map((fatia) => {
          const y = topo + plotH - fatia * plotH
          return (
            <g key={fatia}>
              <line x1={esq} x2={esq + plotW} y1={y} y2={y} className="pdv-dv-grade" />
              <text x={esq - 6} y={y + 3} textAnchor="end" className="pdv-dv-eixo">{eixoCurto(max * fatia)}</text>
            </g>
          )
        })}
        <path d={curvaArea(pontos, topo + plotH)} className="pdv-dv-area" />
        <path d={curvaLinha(pontos)} className="pdv-dv-linha-venda" />
        {pontos.map((ponto) => (
          <circle key={ponto.dia} cx={ponto.x} cy={ponto.y} r="3.5" className="pdv-dv-ponto">
            <title>{`${curto(ponto.dia)}: ${brl(ponto.valor)}`}</title>
          </circle>
        ))}
        {pontos.map((ponto, indice) => (
          indice % 2 === 0 || indice === pontos.length - 1 ? (
            <text key={`dia-${ponto.dia}`} x={ponto.x} y={altura - 8} textAnchor="middle" className="pdv-dv-eixo">{diaBarra(ponto.dia)}</text>
          ) : null
        ))}
      </svg>
    </div>
  )
}

function Variacao({ atual, anterior }: { atual: number; anterior: number }) {
  if (!(anterior > 0)) return <small className="pdv-dv-var neutro">sem base de comparação</small>
  const v = ((atual - anterior) / anterior) * 100
  return <small className={`pdv-dv-var ${v >= 0 ? "sobe" : "desce"}`}>{v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1).replace(".", ",")}% vs. período anterior</small>
}

type ItemVenda = {
  id: string
  dia: string
  nome: string
  categoria: string
  valor: number
  qty: number
  vendedor: string
  cliente: string
  formas: string
  trocas: { nome: string; valor: number; imei?: string }[]
}

type PainelGuardado = {
  sales?: LojaPdvSale[]
  lojas?: Array<{ id: string; name: string }>
  verLucro?: boolean
  storeId?: string
  estoqueBaixo?: Array<{ id: string; nome: string; qtd: number }>
  aniversarios?: Array<{ nome: string; dia: string; fone: string }>
  sumidos?: Array<{ nome: string; fone: string; dias: number }>
  sumidosTotal?: number
  usuarios?: CatalogItem[]
  categorias?: ProductCategory[]
  mapaProduto?: Record<string, { category: string; categoryId: string }>
}

function lerPainelGuardado(chave: string): PainelGuardado | null {
  if (!chave) return null
  try {
    const cru = JSON.parse(localStorage.getItem(chave) || "") as PainelGuardado
    if (!cru || !Array.isArray(cru.sales)) return null
    return cru
  } catch {
    return null
  }
}

function gravarPainelGuardado(chave: string, parte: PainelGuardado) {
  if (!chave) return
  try {
    const atual = lerPainelGuardado(chave) || {}
    const texto = JSON.stringify({ ...atual, ...parte, em: Date.now() })
    if (texto.length < 1800000) localStorage.setItem(chave, texto)
  } catch { /* sem espaço; segue sem cache */ }
}

export default function PainelVendasHome() {
  const acesso = usePainelVendas()
  const verPainel = acesso?.painel === true
  const verRanking = acesso?.ranking === true || verPainel
  const soRanking = verRanking && !verPainel
  const { storeName, stores, storeId } = usePdvSession()
  const { client } = useClientAuth()
  const cacheChave = client?.id ? "gv-painel-vendas:" + client.id : ""
  const guardado = useMemo(() => lerPainelGuardado(cacheChave), [cacheChave])
  const [lucroDaApi, setLucroDaApi] = useState<boolean | null>(() => (typeof guardado?.verLucro === "boolean" ? guardado.verLucro : null))
  const verLucro = lucroDaApi === true
  const periodo = "mes" as const
  const categoria = "todas"
  const [categoriasCatalogo, setCategoriasCatalogo] = useState<ProductCategory[]>(() => {
    if (guardado?.categorias?.length) return guardado.categorias
    return (catalogoPronto("product_category", true) || []).map(categoryFromCatalog).filter((item) => item.active !== false)
  })
  const [mapaProduto, setMapaProduto] = useState<Record<string, { category: string; categoryId: string }>>(() => guardado?.mapaProduto || {})
  const [vendas, setVendas] = useState<LojaPdvSale[]>(() => guardado?.sales || [])
  const [lojasPainel, setLojasPainel] = useState<Array<{ id: string; name: string }>>(() => guardado?.lojas || [])
  const vendasDaLoja = useMemo(() => {
    if (!storeId) return []
    const variasLojas = (lojasPainel.length || stores.length) > 1
    return vendas.filter((venda) => {
      const marcado = (venda.storeId || "").trim()
      if (marcado) return marcado === storeId
      return !variasLojas
    })
  }, [vendas, storeId, lojasPainel.length, stores.length])
  const vendasDoPainel = soRanking ? vendas : vendasDaLoja
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro">(() => (guardado ? "ok" : "carregando"))
  const [fotos, setFotos] = useState<Record<string, string>>({})
  const [usuarios, setUsuarios] = useState<CatalogItem[]>(() => guardado?.usuarios || catalogoPronto("user", true) || [])
  const [usuariosProntos, setUsuariosProntos] = useState(() => Boolean((guardado?.usuarios || catalogoPronto("user", true) || []).length))
  const [fotoAlvo, setFotoAlvo] = useState("")
  const [fotoAviso, setFotoAviso] = useState("")
  const fotoInput = useRef<HTMLInputElement>(null)
  const mesmaLoja = Boolean(guardado?.storeId && guardado.storeId === storeId)
  const [estoqueBaixo, setEstoqueBaixo] = useState<Array<{ id: string; nome: string; qtd: number }>>(() => (mesmaLoja ? guardado?.estoqueBaixo || [] : []))
  const [aniversarios, setAniversarios] = useState<Array<{ nome: string; dia: string; fone: string }>>(() => (mesmaLoja ? guardado?.aniversarios || [] : []))
  const [sumidos, setSumidos] = useState<Array<{ nome: string; fone: string; dias: number }>>(() => (mesmaLoja ? guardado?.sumidos || [] : []))
  const [sumidosTotal, setSumidosTotal] = useState(() => (mesmaLoja ? guardado?.sumidosTotal || 0 : 0))
  const [estoquePronto, setEstoquePronto] = useState(() => mesmaLoja && Array.isArray(guardado?.estoqueBaixo))
  const [clientesProntos, setClientesProntos] = useState(() => mesmaLoja && Array.isArray(guardado?.aniversarios))
  const [categoriaAberta, setCategoriaAberta] = useState("")

  useEffect(() => {
    if (!storeId) return
    const atual = lerPainelGuardado(cacheChave)
    if (atual?.storeId && atual.storeId !== storeId) {
      setEstoqueBaixo([])
      setAniversarios([])
      setSumidos([])
      setSumidosTotal(0)
      setEstoquePronto(false)
      setClientesProntos(false)
      return
    }
    if (!atual || atual.storeId !== storeId) return
    if (Array.isArray(atual.estoqueBaixo)) {
      setEstoqueBaixo(atual.estoqueBaixo)
      setEstoquePronto(true)
    }
    if (Array.isArray(atual.aniversarios)) {
      setAniversarios(atual.aniversarios)
      setSumidos(atual.sumidos || [])
      setSumidosTotal(atual.sumidosTotal || 0)
      setClientesProntos(true)
    }
  }, [cacheChave, storeId])

  useEffect(() => {
    if (!acesso || (!acesso.painel && !acesso.ranking)) return
    let vivo = true
    // Com cache, mostra na hora e revalida em segundo plano sem piscar.
    if (!guardado) setEstado("carregando")
    listPainelVendas()
      .then((painel) => {
        if (!vivo) return
        setVendas(painel.sales)
        setLojasPainel(painel.lojas)
        const lucroAgora = painel.verLucro === null ? acesso?.lucro === true : painel.verLucro
        setLucroDaApi(lucroAgora)
        setEstado("ok")
        gravarPainelGuardado(cacheChave, { sales: painel.sales, lojas: painel.lojas, verLucro: lucroAgora })
      })
      .catch(() => {
        if (vivo && !guardado) setEstado("erro")
      })
    return () => {
      vivo = false
    }
  }, [acesso, cacheChave])

  const resumo = useMemo(() => {
    const { inicio, fim } = intervalo(periodo)
    const antes = anteriorDe(inicio, fim)
    const noIntervalo = (venda: LojaPdvSale, ini: string, end: string) => {
      const dia = diaDaVenda(venda)
      return dia >= ini && dia <= end
    }
    const baseLojas = lojasPainel.length ? lojasPainel : stores
    const lojas = (baseLojas.length ? baseLojas : estado === "carregando" ? [] : [{ id: storeName || "loja", name: storeName || "Esta loja" }]).map((loja) => ({
      id: loja.id,
      name: loja.name || "Loja",
    }))
    const idDaLoja = (venda: LojaPdvSale) => {
      const marcado = (venda.storeId || "").trim()
      if (marcado && lojas.some((loja) => loja.id === marcado)) return marcado
      const nome = (venda.lojaNome || venda.caixaName || "").trim()
      const achou = lojas.find((loja) => loja.name && nome && loja.name.localeCompare(nome, "pt-BR", { sensitivity: "accent" }) === 0)
      if (achou) return achou.id
      if (lojas.length === 1) return lojas[0].id
      return ""
    }
    const ler = (ini: string, end: string, fonte: LojaPdvSale[] = vendasDoPainel) => {
      const mapa: Record<string, number> = {}
      const categorias: Record<string, { qtd: number; total: number }> = {}
      const formas: Record<string, number> = {}
      const vendedores: Record<string, { nome: string; qtd: number; total: number }> = {}
      const itens: ItemVenda[] = []
      const trocas: { nome: string; valor: number; dia: string; imei?: string }[] = []
      let celulares = 0
      let qtdVendas = 0
      let lucro = 0
      let custo = 0
      let comCusto = 0
      let total = 0
      for (const venda of fonte.filter((item) => noIntervalo(item, ini, end))) {
        const dia = diaDaVenda(venda)
        const pagamentos = (venda.payments || []).map(partes)
        const textoFormas = pagamentos.map((parte) => `${nomeForma(parte.forma)} ${brl(parte.valor)}`).join(" + ")
        const trocasDaVenda: ItemVenda["trocas"] = []
        for (const parte of pagamentos) {
          formas[parte.forma] = (formas[parte.forma] || 0) + parte.valor
          if (parte.troca?.name || parte.troca?.imei) {
            const troca = { nome: parte.troca.name || "Aparelho", valor: parte.valor, dia, imei: parte.troca.imei }
            trocas.push(troca)
            trocasDaVenda.push(troca)
          }
        }
        let totalVendaFiltrado = 0
        for (const linha of venda.lines || []) {
          const cat = nomeCategoriaDaLinha(linha, categoriasCatalogo, mapaProduto)
          if (categoria !== "todas" && cat !== categoria) continue
          const valor = linhaValor(linha.qty, linha.price, linha.discount)
          const vendedor = (linha.seller || venda.sellerName || "").trim() || "Sem vendedor"
          if (!vendedores[vendedor]) vendedores[vendedor] = { nome: vendedor, qtd: 0, total: 0 }
          if (!categorias[cat]) categorias[cat] = { qtd: 0, total: 0 }
          categorias[cat].qtd += linha.qty
          categorias[cat].total += valor
          totalVendaFiltrado += valor
          if (ehAparelho(cat, linha)) {
            celulares += linha.qty
            vendedores[vendedor].qtd += linha.qty
          }
          vendedores[vendedor].total += valor
          const custoLinha = Number((linha as { cost?: number }).cost) || 0
          if (custoLinha > 0) {
            custo += custoLinha * Math.max(0, linha.qty)
            lucro += valor - custoLinha * Math.max(0, linha.qty)
            comCusto += linha.qty
          }
          itens.push({
            id: `${venda.id}-${linha.code}-${itens.length}`,
            dia,
            nome: linha.name,
            categoria: cat,
            valor,
            qty: linha.qty,
            vendedor: (linha.seller || venda.sellerName || "").trim() || "Sem vendedor",
            cliente: venda.customerName || "Consumidor",
            formas: textoFormas,
            trocas: trocasDaVenda,
          })
        }
        if (categoria === "todas" && (venda.lines || []).length === 0) totalVendaFiltrado = Number(venda.total) || 0
        total += categoria === "todas" ? Number(venda.total) || totalVendaFiltrado : totalVendaFiltrado
        mapa[dia] = (mapa[dia] || 0) + (categoria === "todas" ? Number(venda.total) || 0 : totalVendaFiltrado)
        if (totalVendaFiltrado > 0 || (categoria === "todas" && (Number(venda.total) || 0) > 0)) qtdVendas += 1
      }
      return { mapa, categorias, formas, vendedores, itens, trocas, celulares, lucro, custo, comCusto, total, qtdVendas }
    }
    const atual = ler(inicio, fim)
    const passado = ler(antes.inicio, antes.fim)
    const rankingBruto = Object.values(atual.vendedores).filter((item) => item.total > 0 || item.qtd > 0)
    const nomesCadastrados = new Map<string, string>()
    for (const user of usuarios) {
      if (user.active === false) continue
      const canon = (user.name || "").trim()
      if (!canon) continue
      for (const valor of [user.name, String(user.payload.nome || ""), String(user.payload.apelido || ""), String(user.payload.usuario || "")]) {
        const chave = chaveNome(valor)
        if (chave) nomesCadastrados.set(chave, canon)
      }
    }
    const juntos = new Map<string, { nome: string; qtd: number; total: number }>()
    if (usuariosProntos && nomesCadastrados.size > 0) {
      for (const item of rankingBruto) {
        const canon = nomesCadastrados.get(chaveNome(item.nome))
        if (!canon) continue
        const atualRank = juntos.get(canon) || { nome: canon, qtd: 0, total: 0 }
        atualRank.qtd += item.qtd
        atualRank.total += item.total
        juntos.set(canon, atualRank)
      }
    }
    const ranking = [...juntos.values()].sort((a, b) => b.qtd - a.qtd || b.total - a.total)
    const porLoja = lojas.map((loja) => ({
      ...loja,
      ...ler(inicio, fim, vendas.filter((venda) => idDaLoja(venda) === loja.id)),
    }))
    const lugares = [...porLoja].sort((a, b) => b.total - a.total)
    return { inicio, fim, ...atual, anterior: passado.total, ranking, vendasCaixa: vendasDoPainel.length, porLoja, lugares }
  }, [vendas, vendasDoPainel, periodo, categoria, stores, lojasPainel, storeName, estado, categoriasCatalogo, mapaProduto, usuarios, usuariosProntos])

  const topo = resumo.ranking.slice(0, 5)
  const podio = topo.length >= 5
    ? [topo[3], topo[1], topo[0], topo[2], topo[4]]
    : topo.length === 4
      ? [topo[3], topo[1], topo[0], topo[2]]
      : topo.length === 3
        ? [topo[1], topo[0], topo[2]]
        : topo
  const maiorRank = Math.max(1, ...resumo.ranking.map((item) => item.qtd || item.total))
  const hojeIso = iso(new Date())
  const ontemIso = iso(new Date(Date.now() - 86400000))
  const vendasHoje = useMemo(() => somaPeriodo(vendasDoPainel, hojeIso, hojeIso), [vendasDoPainel, hojeIso])
  const vendasOntem = useMemo(() => somaPeriodo(vendasDoPainel, ontemIso, ontemIso), [vendasDoPainel, ontemIso])
  const inicioMes = `${hojeIso.slice(0, 8)}01`
  const vendasMes = useMemo(() => somaPeriodo(vendasDoPainel, inicioMes, hojeIso), [vendasDoPainel, inicioMes, hojeIso])
  const mesAnteriorFim = useMemo(() => {
    const base = new Date(`${hojeIso}T12:00:00`)
    const fim = new Date(base.getFullYear(), base.getMonth(), 0)
    const dia = Math.min(base.getDate(), fim.getDate())
    return { inicio: iso(new Date(fim.getFullYear(), fim.getMonth(), 1)), fim: iso(new Date(fim.getFullYear(), fim.getMonth(), dia)) }
  }, [hojeIso])
  const vendasMesAnterior = useMemo(() => somaPeriodo(vendasDoPainel, mesAnteriorFim.inicio, mesAnteriorFim.fim), [vendasDoPainel, mesAnteriorFim])
  const lucroMes = useMemo(() => lucroDoPeriodo(vendasDoPainel, inicioMes, hojeIso), [vendasDoPainel, inicioMes, hojeIso])
  const lucroMesAnterior = useMemo(() => lucroDoPeriodo(vendasDoPainel, mesAnteriorFim.inicio, mesAnteriorFim.fim), [vendasDoPainel, mesAnteriorFim])
  const diasRestantes = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate()
  const dias14 = useMemo(() => {
    const fim = new Date()
    const inicio = new Date()
    inicio.setDate(inicio.getDate() - 13)
    return diasEntre(iso(inicio), iso(fim))
  }, [])
  const mapa14 = useMemo(() => somaPeriodo(vendasDoPainel, dias14[0], dias14[dias14.length - 1]).mapa, [vendasDoPainel, dias14])
  const total14 = useMemo(() => somaPeriodo(vendasDoPainel, dias14[0], dias14[dias14.length - 1]).total, [vendasDoPainel, dias14])
  const media14 = dias14.length ? total14 / dias14.length : 0
  const melhor14 = dias14.reduce((melhor, dia) => {
    const valor = mapa14[dia] || 0
    return valor > melhor.valor ? { dia, valor } : melhor
  }, { dia: dias14[0] || hojeIso, valor: mapa14[dias14[0]] || 0 })
  const fotoDoVendedor = (nome: string) => fotos[chaveNome(nome)] || ""
  const maisVendidos = useMemo(() => {
    const porCat = new Map<string, { nome: string; qtd: number; produtos: Map<string, { nome: string; qtd: number }> }>()
    for (const item of resumo.itens) {
      const catNome = (item.categoria || "").trim() || "Sem categoria"
      const catChave = chaveCat(catNome)
      const cat = porCat.get(catChave) || { nome: catNome, qtd: 0, produtos: new Map() }
      cat.qtd += Math.max(0, item.qty)
      const prodNome = (item.nome || "").trim() || "Produto"
      const prodChave = chaveNome(prodNome)
      const prod = cat.produtos.get(prodChave) || { nome: prodNome, qtd: 0 }
      prod.qtd += Math.max(0, item.qty)
      cat.produtos.set(prodChave, prod)
      porCat.set(catChave, cat)
    }
    return [...porCat.values()]
      .filter((item) => item.qtd > 0)
      .sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, "pt-BR"))
      .slice(0, 5)
      .map((item) => ({
        nome: item.nome,
        qtd: item.qtd,
        produtos: [...item.produtos.values()]
          .sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, "pt-BR"))
          .slice(0, 5),
      }))
  }, [resumo.itens])
  const melhoresTrocas = useMemo(() => {
    const mapa = new Map<string, { nome: string; qtd: number }>()
    for (const troca of resumo.trocas) {
      const nome = (troca.nome || "").trim() || "Aparelho"
      const chave = chaveNome(nome)
      const atual = mapa.get(chave) || { nome, qtd: 0 }
      atual.qtd += 1
      mapa.set(chave, atual)
    }
    return [...mapa.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, "pt-BR")).slice(0, 5)
  }, [resumo.trocas])
  const clientesQueMaisCompram = useMemo(() => {
    const mapa = new Map<string, { nome: string; qtd: number }>()
    for (const item of resumo.itens) {
      const nome = (item.cliente || "").trim()
      const chave = chaveNome(nome)
      if (!chave || chave === "consumidor" || chave === "consumidor final") continue
      const atual = mapa.get(chave) || { nome, qtd: 0 }
      atual.qtd += Math.max(0, item.qty)
      mapa.set(chave, atual)
    }
    return [...mapa.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, "pt-BR")).slice(0, 5)
  }, [resumo.itens])

  useEffect(() => {
    if (!acesso || (!acesso.painel && !acesso.ranking)) return
    function atualizar() {
      if (document.visibilityState === "hidden") return
      listPainelVendas()
        .then((painel) => {
          setVendas(painel.sales)
          setLojasPainel(painel.lojas)
          const lucroAgora = painel.verLucro === null ? acesso?.lucro === true : painel.verLucro
          setLucroDaApi(lucroAgora)
          setEstado("ok")
          gravarPainelGuardado(cacheChave, { sales: painel.sales, lojas: painel.lojas, verLucro: lucroAgora })
        })
        .catch(() => undefined)
    }
    window.addEventListener("focus", atualizar)
    document.addEventListener("visibilitychange", atualizar)
    return () => {
      window.removeEventListener("focus", atualizar)
      document.removeEventListener("visibilitychange", atualizar)
    }
  }, [acesso])

  async function gravarFoto(file: File) {
    const nome = fotoAlvo
    setFotoAviso("")
    if (!nome) return
    try {
      const foto = await fotoDoArquivo(file)
      if (!foto) {
        setFotoAviso("Não consegui ler essa foto.")
        return
      }
      const user = usuarios.find((item) => [item.name, String(item.payload.nome || ""), String(item.payload.apelido || ""), String(item.payload.usuario || "")].some((valor) => chaveNome(valor) === chaveNome(nome)))
      if (!user) {
        setFotoAviso("Esse vendedor não está no cadastro de usuários.")
        return
      }
      await updateCatalog("user", user.code, { payload: { ...user.payload, foto } })
      setFotos((atual) => {
        const mapa = { ...atual }
        for (const valor of [user.name, String(user.payload.nome || ""), String(user.payload.apelido || ""), String(user.payload.usuario || ""), nome]) {
          if (valor.trim()) mapa[chaveNome(valor)] = foto
        }
        return mapa
      })
    } catch {
      setFotoAviso("Não consegui salvar a foto.")
    }
  }

  useEffect(() => {
    if (!verPainel) return
    let vivo = true
    loadProductCategories(true)
      .then((lista) => {
        if (!vivo) return
        const ativas = lista.filter((item) => item.active !== false)
        setCategoriasCatalogo(ativas)
        gravarPainelGuardado(cacheChave, { categorias: ativas })
      })
      .catch(() => undefined)
    ;(async () => {
      const mapa: Record<string, { category: string; categoryId: string }> = {}
      for (let page = 1; page <= 20; page += 1) {
        const { data } = await api.get("/clients/products", { params: { todos: "1", page: String(page), limit: "200", light: "1", wide: "1" } })
        const lista = Array.isArray(data?.products) ? data.products as Array<{ id?: string; category?: string; categoryId?: string }> : []
        for (const item of lista) {
          const id = String(item.id || "")
          if (!id) continue
          mapa[id] = { category: String(item.category || ""), categoryId: String(item.categoryId || "") }
        }
        if (lista.length < 200) break
      }
      if (!vivo) return
      setMapaProduto(mapa)
      gravarPainelGuardado(cacheChave, { mapaProduto: mapa })
    })().catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [verPainel, cacheChave])

  useEffect(() => {
    if (!acesso || (!acesso.painel && !acesso.ranking)) return
    let vivo = true
    listCatalog("user", true)
      .then((users) => {
        if (!vivo) return
        setUsuarios(users)
        setUsuariosProntos(true)
        gravarPainelGuardado(cacheChave, { usuarios: users.map((user) => ({ ...user, payload: { ...user.payload, foto: "" } })) })
        const mapa: Record<string, string> = {}
        for (const user of users) {
          const foto = String(user.payload.foto || "")
          if (!foto.startsWith("data:image/")) continue
          for (const nome of [user.name, String(user.payload.nome || ""), String(user.payload.apelido || ""), String(user.payload.usuario || "")]) {
            if (nome.trim()) mapa[chaveNome(nome)] = foto
          }
        }
        setFotos(mapa)
      })
      .catch(() => {
        if (vivo) setUsuariosProntos(true)
      })
    return () => {
      vivo = false
    }
  }, [acesso, cacheChave])

  useEffect(() => {
    if (!verPainel || !storeId || estado !== "ok") return
    let vivo = true
    const hoje = iso(new Date())
    const inicioMesAtual = `${hoje.slice(0, 8)}01`
    ;(async () => {
      const baixos: Array<{ id: string; nome: string; qtd: number }> = []
      for (let page = 1; page <= 8; page += 1) {
        const { data } = await api.get("/clients/products", {
          params: { ativo: "1", page: String(page), limit: "200", wide: "1", stockField: "loja", storeId, estoqueOp: "<=", estoque: "3", light: "1" },
        })
        const pagina = Array.isArray(data?.products) ? data.products : []
        const lote = pagina
          .map((item: { id?: string; name?: string; lojaName?: string; lojaStock?: number }) => ({
            id: String(item.id || ""),
            nome: String(item.lojaName || item.name || "Produto"),
            qtd: Math.floor(Number(item.lojaStock) || 0),
          }))
          .filter((item: { id: string; qtd: number }) => item.id && item.qtd <= 3)
        baixos.push(...lote)
        if (pagina.length < 200) break
      }
      if (!vivo) return
      const lista = estoqueDosMaisVendidos(baixos, vendas, storeId, inicioMesAtual, hoje)
      setEstoqueBaixo(lista)
      setEstoquePronto(true)
      gravarPainelGuardado(cacheChave, { storeId, estoqueBaixo: lista })
    })().catch(() => {
      if (vivo) setEstoquePronto(true)
    })
    return () => {
      vivo = false
    }
  }, [verPainel, storeId, cacheChave, estado, vendas])

  useEffect(() => {
    if (!verPainel || !storeId || estado !== "ok") return
    let vivo = true
    const ultima = new Map<string, string>()
    for (const venda of vendasDaLoja) {
      const nome = chaveNome(venda.customerName || "")
      if (!nome || nome === "consumidor" || nome === "consumidor final") continue
      const dia = diaDaVenda(venda)
      if (!ultima.has(nome) || dia > (ultima.get(nome) || "")) ultima.set(nome, dia)
    }
    ;(async () => {
      const clientes: Array<{ name?: string; birthDate?: string; mobile?: string; phone?: string }> = []
      for (let page = 1; page <= 6; page += 1) {
        const { data } = await api.get("/clients/customers", { params: { ativo: "1", storeId, page, pageSize: 500 } })
        const lote = Array.isArray(data?.customers) ? data.customers : []
        clientes.push(...lote)
        if (page >= (Number(data?.totalPages) || 1) || lote.length === 0) break
      }
      if (!vivo) return
      const hoje = new Date()
      const proximos: Array<{ nome: string; dia: string; fone: string; ordem: number }> = []
      const parados: Array<{ nome: string; fone: string; dias: number }> = []
      for (const cliente of clientes) {
        const nome = String(cliente.name || "").trim()
        if (!nome) continue
        const fone = String(cliente.mobile || cliente.phone || "")
        const nasc = String(cliente.birthDate || "").slice(0, 10)
        if (/^\d{4}-\d{2}-\d{2}$/.test(nasc)) {
          const mes = Number(nasc.slice(5, 7))
          const dia = Number(nasc.slice(8, 10))
          let alvo = new Date(hoje.getFullYear(), mes - 1, dia)
          if (alvo < new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) alvo = new Date(hoje.getFullYear() + 1, mes - 1, dia)
          const ordem = Math.round((alvo.getTime() - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime()) / 86400000)
          if (ordem >= 0 && ordem <= 7) proximos.push({ nome, dia: `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`, fone, ordem })
        }
        const compra = ultima.get(chaveNome(nome))
        if (compra) {
          const dias = Math.round((new Date(`${hojeIso}T12:00:00`).getTime() - new Date(`${compra}T12:00:00`).getTime()) / 86400000)
          if (dias >= 60) parados.push({ nome, fone, dias })
        }
      }
      proximos.sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"))
      parados.sort((a, b) => b.dias - a.dias)
      const nivers = proximos.slice(0, 5).map(({ nome, dia, fone }) => ({ nome, dia, fone }))
      const paradosTopo = parados.slice(0, 4)
      setAniversarios(nivers)
      setSumidosTotal(parados.length)
      setSumidos(paradosTopo)
      setClientesProntos(true)
      gravarPainelGuardado(cacheChave, { storeId, aniversarios: nivers, sumidos: paradosTopo, sumidosTotal: parados.length })
    })().catch(() => {
      if (vivo) setClientesProntos(true)
    })
    return () => {
      vivo = false
    }
  }, [verPainel, storeId, estado, vendasDaLoja, hojeIso, cacheChave])

  if (!acesso || (!verPainel && !verRanking)) return null

  return (
    <section className="pdv-bi pdv-dv" id="pdv-bi" aria-labelledby="pdv-bi-titulo">
      <div className="pdv-bi-topo pdv-dv-cabeca">
        <div>
          <h2 id="pdv-bi-titulo">{soRanking ? "Ranking de vendedores" : "Vendas da loja"}</h2>
          {soRanking ? <p className="pdv-dv-sub">Quem mais vendeu em todas as lojas neste período.</p> : null}
        </div>
      </div>
      {verPainel ? (
        <div className="pdv-dv-kpis pdv-dv-kpis-hoje">
          <article className="tom-hoje">
            <span>Vendas de hoje</span>
            <b>{estado === "ok" ? brl(vendasHoje.total) : "…"}</b>
            {estado === "ok" ? <Variacao atual={vendasHoje.total} anterior={vendasOntem.total} /> : null}
            <small>{estado === "ok" ? `${vendasHoje.qtd} venda(s) · ontem ${brl(vendasOntem.total)}` : "\u00a0"}</small>
          </article>
          <article className="tom-ticket">
            <span>Ticket médio de hoje</span>
            <b>{estado === "ok" ? brl(vendasHoje.ticket) : "…"}</b>
            {estado === "ok" ? <Variacao atual={vendasHoje.ticket} anterior={vendasOntem.ticket} /> : null}
            <small>{estado === "ok" ? `ontem ${brl(vendasOntem.ticket)}` : "\u00a0"}</small>
          </article>
          <article className="tom-mes">
            <span>Vendas do mês</span>
            <b>{estado === "ok" ? brl(vendasMes.total) : "…"}</b>
            {estado === "ok" ? <Variacao atual={vendasMes.total} anterior={vendasMesAnterior.total} /> : null}
            <small>{estado === "ok" ? `${diasRestantes} dia(s) restante(s) · mesmo período do mês passado ${brl(vendasMesAnterior.total)}` : "\u00a0"}</small>
          </article>
          {verLucro ? (
            <article className="tom-lucro">
              <span>Lucro do mês</span>
              <b className={lucroMes.lucro >= 0 ? "sobe" : "desce"}>{estado === "ok" ? brl(lucroMes.lucro) : "…"}</b>
              {estado === "ok" ? <Variacao atual={lucroMes.lucro} anterior={lucroMesAnterior.lucro} /> : null}
              <small>{estado === "ok" ? `${lucroMes.comCusto} item(ns) com custo neste mês` : "\u00a0"}</small>
            </article>
          ) : null}
        </div>
      ) : null}
      {verRanking || verPainel ? (
        <article className="pdv-dv-painel tom-rank pdv-dv-rank-card">
          {verRanking ? (
            <>
              <header className="pdv-dv-rank-cabeca">
                <span className="pdv-dv-rank-ico" aria-hidden="true">🏆</span>
                <div>
                  <h3>Ranking de vendedores</h3>
                  <p>{periodo === "mes" ? `Pódio do mês - ${mesNome(hojeIso)} ${hojeIso.slice(0, 4)}` : "Pódio do período"}</p>
                </div>
              </header>
              {!usuariosProntos || estado !== "ok" ? null : podio.length === 0 ? <p className="pdv-bi-vazio">{resumo.vendasCaixa > 0 ? "Nenhum vendedor cadastrado vendeu neste período." : "Nenhuma venda neste período."}</p> : (
                <div className={`pdv-dv-podio${podio.length > 3 ? " pdv-dv-podio-cinco" : ""}`}>
                  {podio.map((item) => {
                    const pos = topo.indexOf(item) + 1
                    const foto = fotoDoVendedor(item.nome)
                    return (
                      <div className={`pdv-dv-lugar p${pos}`} key={item.nome}>
                        {pos === 1 ? <span className="pdv-dv-coroa" aria-hidden="true">👑</span> : <span className="pdv-dv-coroa-vazia" aria-hidden="true" />}
                        <button
                          type="button"
                          className="pdv-dv-foto"
                          title="Clique para colocar a foto"
                          onClick={() => {
                            setFotoAlvo(item.nome)
                            setFotoAviso("")
                            fotoInput.current?.click()
                          }}
                        >
                          {foto ? <img src={foto} alt="" /> : <Bonequinho genero={generoDoNome(item.nome)} />}
                        </button>
                        <div className="pdv-dv-bloco">
                          <em className="pdv-dv-medalha">{pos}º</em>
                          <b>{item.nome}</b>
                          <small>{brl(item.total)}</small>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
              <input
                ref={fotoInput}
                className="pdv-dv-foto-arquivo"
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ""
                  if (file) void gravarFoto(file)
                }}
              />
              {fotoAviso ? <p className="pdv-bi-vazio">{fotoAviso}</p> : null}
            </>
          ) : null}
          {verRanking || verPainel ? (
            <div className="pdv-dv-rank-vendas">
              <h4>Vendas dos últimos 14 dias</h4>
              <Linha14 dias={dias14} mapa={mapa14} />
              <p className="pdv-dv-rank-resumo">Média 14 dias: {brl(media14)} • Melhor dia: {diaBarra(melhor14.dia)} {brl(melhor14.valor)}</p>
            </div>
          ) : null}
        </article>
      ) : null}
      {verPainel ? (
        <div className="pdv-dv-alertas">
          <article className="pdv-dv-painel tom-estoque">
            <h3>Estoque acabando</h3>
            <p className="pdv-dv-hint">Os mais vendidos deste mês com 3 unidades ou menos.</p>
            {!estoquePronto ? null : estoqueBaixo.length === 0 ? <p className="pdv-bi-vazio">Nenhum dos mais vendidos está com 3 unidades ou menos.</p> : estoqueBaixo.map((item) => (
              <div className="pdv-dv-alerta" key={item.id}>
                <span>{item.nome}</span>
                <b className={item.qtd <= 1 ? "critico" : "baixo"}>{item.qtd} un. · {item.qtd <= 1 ? "Crítico" : "Baixo"}</b>
              </div>
            ))}
          </article>
          <article className="pdv-dv-painel tom-niver">
            <h3>Aniversariantes</h3>
            <p className="pdv-dv-hint">Hoje e os próximos 7 dias.</p>
            {!clientesProntos ? null : aniversarios.length === 0 ? <p className="pdv-bi-vazio">Nenhum aniversário nesta semana.</p> : aniversarios.map((item) => (
              <div className="pdv-dv-alerta" key={`${item.nome}-${item.dia}`}>
                <span>{item.nome} · {item.dia}</span>
                {item.fone ? <a href={phoneToWhatsAppHref(item.fone)} target="_blank" rel="noreferrer">WhatsApp</a> : <small>sem telefone</small>}
              </div>
            ))}
          </article>
          <article className="pdv-dv-painel tom-sumidos">
            <h3>Clientes sumidos</h3>
            <p className="pdv-dv-hint">{clientesProntos ? `${sumidosTotal} cliente(s) sem compra há 60 dias ou mais.` : "\u00a0"}</p>
            {!clientesProntos ? null : sumidos.length === 0 ? <p className="pdv-bi-vazio">Ninguém nessa lista.</p> : sumidos.map((item) => (
              <div className="pdv-dv-alerta" key={item.nome}>
                <span>{item.nome} · {item.dias} dias</span>
                {item.fone ? <a href={phoneToWhatsAppHref(item.fone)} target="_blank" rel="noreferrer">WhatsApp</a> : <small>sem telefone</small>}
              </div>
            ))}
          </article>
        </div>
      ) : null}
      {verPainel ? (
        <div className="pdv-dv-alertas">
          <article className="pdv-dv-painel tom-vendidos">
            <h3>Produtos mais vendidos</h3>
            <p className="pdv-dv-hint">As 5 categorias que mais venderam neste mês. Toque para ver os produtos.</p>
            {estado !== "ok" ? null : maisVendidos.length === 0 ? <p className="pdv-bi-vazio">Nenhuma venda neste mês.</p> : maisVendidos.map((item) => {
              const aberta = categoriaAberta === item.nome
              return (
                <div key={item.nome}>
                  <button
                    type="button"
                    className="pdv-dv-cat"
                    aria-expanded={aberta}
                    onClick={() => setCategoriaAberta(aberta ? "" : item.nome)}
                  >
                    <span>{item.nome} {aberta ? "▾" : "▸"}</span>
                    <b>{item.qtd} un.</b>
                  </button>
                  {aberta ? (
                    <div className="pdv-dv-cat-produtos">
                      {item.produtos.map((produto) => (
                        <div className="pdv-dv-alerta" key={produto.nome}>
                          <span>{produto.nome}</span>
                          <b>{produto.qtd} un.</b>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </article>
          <article className="pdv-dv-painel tom-trocas">
            <h3>Melhores trocas</h3>
            <p className="pdv-dv-hint">Os 5 aparelhos que mais entraram na troca neste mês.</p>
            {estado !== "ok" ? null : melhoresTrocas.length === 0 ? <p className="pdv-bi-vazio">Nenhuma troca neste mês.</p> : melhoresTrocas.map((item) => (
              <div className="pdv-dv-alerta" key={item.nome}>
                <span>{item.nome}</span>
                <b>{item.qtd} un.</b>
              </div>
            ))}
          </article>
          <article className="pdv-dv-painel tom-clientes">
            <h3>Clientes que mais compram</h3>
            <p className="pdv-dv-hint">Os 5 clientes com mais produtos neste mês.</p>
            {estado !== "ok" ? null : clientesQueMaisCompram.length === 0 ? <p className="pdv-bi-vazio">Nenhum cliente identificado neste mês.</p> : clientesQueMaisCompram.map((item) => (
              <div className="pdv-dv-alerta" key={item.nome}>
                <span>{item.nome}</span>
                <b>{item.qtd} un.</b>
              </div>
            ))}
          </article>
        </div>
      ) : null}
      {estado === "carregando" && stores.length === 0 && lojasPainel.length === 0 ? <p className="pdv-bi-vazio">Carregando as lojas…</p> : null}
      {estado === "erro" ? <p className="pdv-bi-vazio">Não consegui ler o caixa. Atualize a página.</p> : null}
      {estado === "ok" || stores.length > 0 || lojasPainel.length > 0 ? (
        <>
          {verPainel ? (
          <div className="pdv-dv-lojas">
            {resumo.porLoja.map((loja) => {
              const lugar = resumo.lugares.findIndex((item) => item.id === loja.id) + 1
              return (
                <article className="pdv-dv-painel pdv-dv-loja tom-loja" key={loja.id}>
                  <div className="pdv-dv-loja-topo">
                    <div>
                      <strong><i />{loja.name}</strong>
                      <small>{curto(resumo.inicio)} a {curto(resumo.fim)}</small>
                      <small>{loja.qtdVendas} venda(s) desta loja</small>
                    </div>
                    <div className="pdv-dv-loja-total">
                      <b>{estado === "carregando" ? "…" : brl(loja.total)}</b>
                      {verLucro && loja.comCusto > 0 ? (
                        <small>💰 Lucro {brl(loja.lucro)} · média {brl(loja.lucro / loja.comCusto)}</small>
                      ) : null}
                      {loja.total > 0 ? <em>{lugar}º lugar</em> : null}
                    </div>
                  </div>
                  {(() => {
                    const tops = topCategorias(loja.categorias)
                    const maior = Math.max(1, ...tops.map(([, item]) => item.total))
                    if (!tops.length) return <p className="pdv-bi-vazio">Nenhuma categoria vendida neste período.</p>
                    return tops.map(([nome, item], indice) => (
                      <div className="pdv-dv-meta" key={nome}>
                        <div><span>{nome}</span><b>{brl(item.total)} · {item.qtd} un.</b></div>
                        <div className="pdv-dv-trilho"><i style={{ width: `${Math.max(4, (item.total / maior) * 100)}%`, background: CORES_CAT[indice % CORES_CAT.length] }} /></div>
                      </div>
                    ))
                  })()}
                </article>
              )
            })}
          </div>
          ) : null}

          {verRanking && resumo.ranking.length > 5 ? (
          <article className="pdv-dv-painel">
            <h3>Demais vendedores</h3>
            {resumo.ranking.slice(5).map((item, indice) => {
              const foto = fotoDoVendedor(item.nome)
              return (
              <div className="pdv-dv-rank" key={item.nome}>
                <span className="pdv-dv-rank-nome">{foto ? <img src={foto} alt="" /> : <em>{item.nome.slice(0, 1).toUpperCase()}</em>}{indice + 6}º {item.nome}</span>
                <i><b style={{ width: `${Math.max(4, ((item.qtd || item.total) / maiorRank) * 100)}%` }} /></i>
                <strong>{item.qtd} aparelho(s) · {brl(item.total)}</strong>
              </div>
              )
            })}
          </article>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
