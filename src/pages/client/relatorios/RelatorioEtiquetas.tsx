import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import { useLocation } from "react-router-dom"
import { Eye, Printer } from "lucide-react"
import FilterPage from "../pdv/FilterPage"
import { api, parseError } from "../../../services/api"
import { usePdvSession } from "../dashboard/PdvShell"
import PdvOverlayModal from "../dashboard/PdvOverlayModal"
import { formatMoneyBr, formatMoneyRs, lojaProductName, parseMoneyBr, precoDaVenda, type PdvProduct } from "../cadastros/produtos/types"
import { barcodeFromProductCode } from "../../gestao-invoices/components/utils/productBarcode"
import { faixasCode128, imprimirEtiquetasPadrao, medidaEtiqueta, TAMANHOS_ETIQUETA, tituloDaFaixa, type EtiquetaOpcoes, type TamanhoEtiqueta, type ValorEtiqueta } from "../../gestao-invoices/components/utils/etiquetaPadrao"
import { buscarPadraoEtiqueta, gravarPadraoEtiquetaLocal, lerPadraoEtiquetaLocal, mesmoPadrao, type PadraoEtiqueta } from "./etiquetaCliente"

type Linha = {
  id: string
  code: string
  name: string
  price: number
  cost: number
  stock: number
  qty: number
  selected: boolean
}

type VistaLinha = Linha & { bateria: number | null }

const MAX_POR_PRODUTO = 200
const MAX_ETIQUETAS = 400
const FOLHA_MAX = 12

const MODELO: Linha = {
  id: "modelo",
  code: "48",
  name: "SEMINOVO 15 PRO MAX 256GB AZUL",
  price: 4400,
  cost: 2800,
  stock: 1,
  qty: 1,
  selected: true,
}

function porcentagem(value: unknown) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 100) return null
  return Math.round(n)
}

async function buscarBaterias(ids: string[]) {
  const unicos = [...new Set(ids.filter((id) => id && id !== "modelo"))]
  const pares = await Promise.all(unicos.map(async (id) => {
    try {
      const { data } = await api.get(`/clients/products/${id}/imeis`, { params: { etiqueta: "1" } })
      const imeis = Array.isArray(data?.imeis) ? data.imeis.map((item: unknown) => String(item || "")) : []
      const mapa = data?.baterias && typeof data.baterias === "object" ? data.baterias as Record<string, unknown> : {}
      const lista = imeis.map((imei) => {
        const digitos = imei.replace(/\D/g, "")
        return porcentagem(mapa[imei] ?? mapa[digitos])
      })
      return [id, lista] as const
    } catch {
      return [id, [] as Array<number | null>] as const
    }
  }))
  const mapa: Record<string, Array<number | null>> = {}
  for (const [id, lista] of pares) mapa[id] = lista
  return mapa
}

function texto(value: unknown) {
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return ""
}

function inteiro(value: unknown) {
  const n = Math.round(Number(value) || 0)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(MAX_POR_PRODUTO, n)
}

function valorDigitado(raw: string) {
  const limpo = String(raw).replace(/[^\d,]/g, "")
  const corte = limpo.indexOf(",")
  if (corte < 0) return limpo.replace(/^0+(?=\d)/, "")
  const parte = limpo.slice(0, corte).replace(/\D/g, "").replace(/^0+(?=\d)/, "") || "0"
  const centavos = limpo.slice(corte + 1).replace(/\D/g, "").slice(0, 2)
  return `${parte},${centavos}`
}

function custoDe(item: PdvProduct, gestao: boolean) {
  if (gestao) return Number(item.costPrice) || 0
  const medio = Number(item.lojaCostAverage) || 0
  if (medio > 0) return medio
  const loja = Number(item.lojaCostPrice) || 0
  if (loja > 0) return loja
  return Number(item.costPrice) || 0
}

function Barras({ code, faixa = false }: { code: string; faixa?: boolean }) {
  const faixas = faixasCode128(barcodeFromProductCode(code || "0"))
  let cursor = 0
  const partes = faixas.map((faixa) => {
    const parte = { ...faixa, x: cursor }
    cursor += faixa.modulos
    return parte
  })
  return (
    <svg className="etq-barras" viewBox={`0 0 ${cursor || 1} 40`} preserveAspectRatio={faixa ? "xMidYMid meet" : "none"} role="img" aria-label="Código de barras">
      {partes.map((parte, index) => (
        parte.ligado ? <rect key={index} x={parte.x} y="0" width={parte.modulos} height="40" fill="#111" /> : null
      ))}
    </svg>
  )
}

function LinhaQueCabe({ texto, className }: { texto: string; className: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = ref.current
    const pai = el?.parentElement
    if (!el || !pai) return
    const ajustar = () => {
      if (el.clientWidth < 8) return
      if (!el.dataset.teto) {
        el.style.fontSize = ""
        const lido = parseFloat(getComputedStyle(el).fontSize)
        if (lido > 0) el.dataset.teto = String(lido)
      }
      let size = Number(el.dataset.teto) || 12
      el.style.fontSize = `${size}px`
      let volta = 0
      while (volta < 80 && size > 5.5 && el.scrollWidth > el.clientWidth + 1) {
        size -= 0.25
        el.style.fontSize = `${size}px`
        volta += 1
      }
    }
    ajustar()
    const obs = new ResizeObserver(ajustar)
    obs.observe(pai)
    return () => obs.disconnect()
  }, [texto])
  return <span ref={ref} className={className}>{texto}</span>
}

function CampoVenda({ valor, nome, onChange, onSave }: { valor: number; nome: string; onChange: (preco: number) => void; onSave: (preco: number) => void }) {
  const [texto, setTexto] = useState(() => formatMoneyBr(valor))
  const foco = useRef(false)
  useEffect(() => {
    if (foco.current) return
    setTexto(formatMoneyBr(valor))
  }, [valor])
  return (
    <label className="etq-preco">
      <span>R$</span>
      <input
        inputMode="decimal"
        aria-label={`Valor de venda de ${nome}`}
        title="Preço de venda desta etiqueta"
        value={texto}
        onFocus={(event) => {
          foco.current = true
          event.currentTarget.select()
        }}
        onMouseUp={(event) => event.preventDefault()}
        onChange={(event) => {
          const next = valorDigitado(event.target.value)
          setTexto(next)
          if (next) onChange(Math.max(0, parseMoneyBr(next)))
        }}
        onBlur={() => {
          foco.current = false
          if (!texto.trim()) {
            setTexto(formatMoneyBr(valor))
            return
          }
          const preco = Math.max(0, parseMoneyBr(texto))
          setTexto(formatMoneyBr(preco))
          onChange(preco)
          onSave(preco)
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
        }}
      />
    </label>
  )
}

function EtiquetaVista({ linha, opcoes }: { linha: VistaLinha; opcoes: EtiquetaOpcoes }) {
  const faixa = tituloDaFaixa(linha.name, linha.bateria, opcoes.bateria)
  const numero = barcodeFromProductCode(linha.code || "0")
  const mostraPreco = opcoes.valor !== "nenhum"
  const preco = opcoes.valor === "venda" ? linha.price : opcoes.valor === "custo" ? linha.cost : 0
  const linhas = [{ texto: numero, classe: "etq-faixa-codigo" }, { texto: faixa.nome, classe: "etq-faixa-nome" }]
  if (faixa.saude) linhas.push({ texto: faixa.saude, classe: "etq-faixa-saude" })
  if (mostraPreco) linhas.push({ texto: formatMoneyRs(preco), classe: "etq-faixa-preco" })
  const forma = opcoes.tamanho === "29x90" ? "etq-vista-pe" : opcoes.tamanho === "90x29" ? "etq-vista-deitada" : ""
  const conteudo = (
    <>
      {opcoes.barras ? <Barras code={linha.code} /> : opcoes.codigo ? <span className="etq-faixa-numero">{numero}</span> : null}
      <span className="etq-faixa-linhas etq-faixa-linhas-reta">
        {linhas.map((item) => (
          <span key={item.classe} className="etq-faixa-quebra">
            <LinhaQueCabe texto={item.texto} className={item.classe} />
          </span>
        ))}
      </span>
    </>
  )
  return (
    <article className={`etq-vista ${forma}`.trim()}>
      {opcoes.tamanho === "29x90" ? <span className="etq-vista-giro">{conteudo}</span> : conteudo}
    </article>
  )
}

export function RelatorioEtiquetas() {
  const gestao = useLocation().pathname.startsWith("/gestao")
  const { storeId } = usePdvSession()
  const [nome, setNome] = useState("")
  const [codigo, setCodigo] = useState("")
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [hint, setHint] = useState("")
  const [buscou, setBuscou] = useState(false)
  const guardado = lerPadraoEtiquetaLocal()
  const [barras, setBarras] = useState(guardado ? guardado.barras : true)
  const [comCodigo, setComCodigo] = useState(guardado ? guardado.codigo : false)
  const [valor, setValor] = useState<ValorEtiqueta>(guardado ? guardado.valor : "nenhum")
  const [comBateria, setComBateria] = useState(guardado ? guardado.bateria : false)
  const [tamanho, setTamanho] = useState<TamanhoEtiqueta>(guardado ? guardado.tamanho : "42x25")
  const [padraoPronto, setPadraoPronto] = useState(gestao || Boolean(guardado))
  const escolhaLocal = useRef(false)
  const gravouPadrao = useRef(false)
  const [baterias, setBaterias] = useState<Record<string, Array<number | null>>>({})
  const [folha, setFolha] = useState(false)
  const cacheBateria = useRef<Record<string, Array<number | null>>>({})
  const vendaGravada = useRef<Record<string, number>>({})

  const opcoes = useMemo<EtiquetaOpcoes>(() => ({ barras, codigo: comCodigo, valor, bateria: comBateria, tamanho }), [barras, comCodigo, valor, comBateria, tamanho])
  const medida = medidaEtiqueta(tamanho)
  const idsSelecionados = linhas.filter((linha) => linha.selected).map((linha) => linha.id).join("|")

  useEffect(() => {
    if (gestao) {
      setPadraoPronto(true)
      return
    }
    let vivo = true
    buscarPadraoEtiqueta()
      .then((padrao) => {
        if (!vivo) return
        if (padrao && !escolhaLocal.current) {
          const atual: PadraoEtiqueta = {
            barras: guardado ? guardado.barras : true,
            codigo: guardado ? guardado.codigo : false,
            valor: guardado ? guardado.valor : "nenhum",
            bateria: guardado ? guardado.bateria : false,
            tamanho: guardado ? guardado.tamanho : "42x25",
          }
          if (!mesmoPadrao(atual, padrao)) {
            setBarras(padrao.barras)
            setComCodigo(padrao.codigo)
            setValor(padrao.valor)
            setComBateria(padrao.bateria)
            setTamanho(padrao.tamanho)
          }
        }
        setPadraoPronto(true)
      })
      .catch(() => {
        if (vivo) setPadraoPronto(true)
      })
    return () => { vivo = false }
  }, [gestao])

  useEffect(() => {
    if (!padraoPronto || gestao) return
    if (!gravouPadrao.current) {
      gravouPadrao.current = true
      return
    }
    const salvo: PadraoEtiqueta = { barras, codigo: comCodigo, valor, bateria: comBateria, tamanho }
    gravarPadraoEtiquetaLocal(salvo)
    const espera = window.setTimeout(() => {
      void api.put("/clients/etiquetas-padrao", salvo).catch(() => undefined)
    }, 200)
    return () => window.clearTimeout(espera)
  }, [padraoPronto, gestao, barras, comCodigo, valor, comBateria, tamanho])

  useEffect(() => {
    if (!comBateria || !idsSelecionados) return
    const ids = idsSelecionados.split("|")
    const faltam = ids.filter((id) => !(id in cacheBateria.current))
    if (!faltam.length) return
    let vivo = true
    void buscarBaterias(faltam).then((mapa) => {
      if (!vivo) return
      cacheBateria.current = { ...cacheBateria.current, ...mapa }
      setBaterias({ ...cacheBateria.current })
    })
    return () => { vivo = false }
  }, [comBateria, idsSelecionados])

  const etiquetas = useMemo(() => {
    const lista: VistaLinha[] = []
    for (const linha of linhas) {
      if (!linha.selected) continue
      const qtd = inteiro(linha.qty)
      const nums = baterias[linha.id] || []
      for (let i = 0; i < qtd && lista.length < MAX_ETIQUETAS; i += 1) {
        lista.push({ ...linha, bateria: comBateria ? (nums[i] ?? null) : null })
      }
    }
    return lista
  }, [linhas, baterias, comBateria])

  const amostra: VistaLinha = etiquetas[0] || { ...MODELO, bateria: comBateria ? 87 : null }
  const modelo = !etiquetas.length

  function buscar(event?: FormEvent) {
    event?.preventDefault()
    setBuscou(true)
    setHint("Carregando...")
    const params: Record<string, string> = {
      ativo: "1",
      page: "1",
      limit: "80",
      wide: "1",
      light: "1",
      stockField: gestao ? "backoffice" : "loja",
      order: "name",
    }
    if (nome.trim()) params.nome = nome.trim()
    if (codigo.trim()) params.codProduto = codigo.trim()
    if (!gestao && storeId) params.storeId = storeId
    if (!nome.trim() && !codigo.trim()) params.comEstoque = "1"
    api
      .get("/clients/products", { params })
      .then(({ data }) => {
        const products = (Array.isArray(data?.products) ? data.products : []) as PdvProduct[]
        const proximas = products
          .filter((item) => item && item.id)
          .map((item) => {
            const stock = inteiro(gestao ? item.stockQuantity : item.lojaStock)
            const price = gestao ? Number(item.salePrice) || 0 : precoDaVenda(item)
            return {
              id: texto(item.id),
              code: texto(item.code),
              name: gestao ? texto(item.name) : lojaProductName(item),
              price: Number.isFinite(price) ? price : 0,
              cost: custoDe(item, gestao),
              stock,
              qty: stock > 0 ? stock : 1,
              selected: true,
            }
          })
        const gravada: Record<string, number> = {}
        for (const item of proximas) gravada[item.id] = item.price
        vendaGravada.current = gravada
        setLinhas(proximas)
        setHint(proximas.length ? "" : "Nenhum produto para esse filtro.")
      })
      .catch((err) => {
        setLinhas([])
        setHint(parseError(err).friend || "Não foi possível carregar os produtos.")
      })
  }

  function atualizar(id: string, patch: Partial<Linha>) {
    setLinhas((atual) => atual.map((linha) => (linha.id === id ? { ...linha, ...patch } : linha)))
  }

  function gravarVenda(id: string, price: number) {
    if (gestao) return
    const antes = vendaGravada.current[id]
    if (antes != null && Math.abs(antes - price) < 0.009) return
    void api.put(`/clients/products/${id}`, { lojaSalePrice: price, storeId }).then(() => {
      vendaGravada.current[id] = price
    }).catch(() => {
      setHint("Não foi possível salvar o valor de venda.")
    })
  }

  async function imprimir() {
    if (!etiquetas.length) {
      setHint("Marque um produto e informe a quantidade.")
      return
    }
    setHint("")
    let mapa = cacheBateria.current
    if (comBateria) {
      const ids = [...new Set(etiquetas.map((linha) => linha.id))]
      const faltam = ids.filter((id) => !(id in mapa))
      if (faltam.length) {
        const novos = await buscarBaterias(faltam)
        mapa = { ...mapa, ...novos }
        cacheBateria.current = mapa
        setBaterias(mapa)
      }
    }
    const grupos = new Map<string, { code: string; name: string; quantity: number; venda: number; custo: number; baterias: Array<number | null> }>()
    const indice = new Map<string, number>()
    for (const linha of etiquetas) {
      const i = indice.get(linha.id) || 0
      indice.set(linha.id, i + 1)
      const lista = mapa[linha.id] || []
      const pct = comBateria ? (lista[i] ?? null) : null
      const atual = grupos.get(linha.id)
      if (atual) {
        atual.quantity += 1
        atual.baterias.push(pct)
      } else {
        grupos.set(linha.id, {
          code: linha.code || "0",
          name: linha.name || "Produto",
          quantity: 1,
          venda: linha.price,
          custo: linha.cost,
          baterias: [pct],
        })
      }
    }
    try {
      await imprimirEtiquetasPadrao([...grupos.values()], opcoes)
    } catch {
      setHint("Não foi possível gerar as etiquetas.")
    }
  }

  const todos = linhas.length > 0 && linhas.every((linha) => linha.selected)
  const folhaItens = etiquetas.length ? etiquetas.slice(0, FOLHA_MAX) : [amostra]
  const resto = Math.max(0, etiquetas.length - folhaItens.length)

  return (
    <div className="pdv-venda-round">
      <FilterPage
        title="ETIQUETAS"
        pageClass="pdv-cli-page pdv-padrao-lista etq-page"
        fields={[]}
        columns={[]}
        hideList
        extra={(
          <>
            <h1 id="pdv-filter-title">ETIQUETAS</h1>
            <form className="pdv-cad-filters" onSubmit={buscar}>
              <label>
                Nome do produto
                <input value={nome} onChange={(event) => setNome(event.target.value)} autoComplete="off" />
              </label>
              <label>
                Código
                <input value={codigo} onChange={(event) => setCodigo(event.target.value)} autoComplete="off" />
              </label>
              <div className="pdv-prod-toolbar">
                <button className="pdv-cad-btn pdv-cad-btn-ink" type="submit">Buscar</button>
              </div>
            </form>

            {padraoPronto ? <section className="etq-painel" aria-label="Modelo da etiqueta">
              <div className="etq-opcoes">
                <div className="etq-linha">
                  <p>O que entra na etiqueta</p>
                  <div className="etq-chips">
                    <button className={barras ? "etq-opcao is-on" : "etq-opcao"} type="button" aria-pressed={barras} onClick={() => { escolhaLocal.current = true; setBarras(true); setComCodigo(false) }}>
                      Código de barras
                    </button>
                    <button className={comCodigo ? "etq-opcao is-on" : "etq-opcao"} type="button" aria-pressed={comCodigo} onClick={() => { escolhaLocal.current = true; setComCodigo(true); setBarras(false) }}>
                      Código
                    </button>
                  </div>
                </div>
                <div className="etq-linha">
                  <p>Bateria</p>
                  <div className="etq-chips">
                    <button className={comBateria ? "etq-opcao is-on" : "etq-opcao"} type="button" aria-pressed={comBateria} onClick={() => { escolhaLocal.current = true; setComBateria((atual) => !atual) }}>
                      Bateria %
                    </button>
                  </div>
                </div>
                <div className="etq-linha">
                  <p>Valor</p>
                  <div className="etq-chips" role="group" aria-label="Valor na etiqueta">
                    {([
                      ["venda", "Valor de venda"],
                      ["custo", "Valor de custo"],
                    ] as Array<[Exclude<ValorEtiqueta, "nenhum">, string]>).map(([id, rotulo]) => (
                      <button key={id} className={valor === id ? "etq-opcao is-on" : "etq-opcao"} type="button" aria-pressed={valor === id} onClick={() => { escolhaLocal.current = true; setValor((atual) => atual === id ? "nenhum" : id) }}>
                        {rotulo}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="etq-linha">
                  <p>Tamanho</p>
                  <div className="etq-chips" role="group" aria-label="Tamanho da etiqueta">
                    {TAMANHOS_ETIQUETA.map((item) => (
                      <button
                        key={item.id}
                        className={tamanho === item.id ? "etq-opcao is-on" : "etq-opcao"}
                        type="button"
                        aria-pressed={tamanho === item.id}
                        onClick={() => { escolhaLocal.current = true; setTamanho(item.id) }}
                      >
                        {item.rotulo}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="etq-vista-box">
                <p>{modelo ? "Modelo" : amostra.name}</p>
                <EtiquetaVista linha={amostra} opcoes={opcoes} />
                <span>
                  {modelo ? (comBateria ? "O 87% é só no modelo. No produto entra a bateria daquele aparelho." : "Busque um produto para ver o dele.") : "A etiqueta muda conforme as opções."}
                </span>
              </div>
            </section> : null}

            {hint ? <p className="pdv-cad-kicker" role="status">{hint}</p> : null}
            {buscou && linhas.length ? (
              <>
                <div className="pdv-cad-table-wrap">
                  <table className="pdv-cad-table">
                    <thead>
                      <tr>
                        <th className="pdv-col-num">Código</th>
                        <th className="pdv-col-texto">Produto</th>
                        <th className="pdv-col-moeda">Venda</th>
                        <th className="pdv-col-moeda">Custo</th>
                        <th className="pdv-col-num">Estoque</th>
                        <th className="pdv-col-num">Qtd</th>
                        <th className="pdv-col-mark">
                          <label className="etq-marca">
                            Imprimir
                            <input
                              type="checkbox"
                              checked={todos}
                              onChange={(event) => setLinhas((atual) => atual.map((linha) => ({ ...linha, selected: event.target.checked })))}
                            />
                          </label>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((linha) => (
                        <tr key={linha.id}>
                          <td className="pdv-col-num">{linha.code || "—"}</td>
                          <td className="pdv-col-texto">{linha.name || "—"}</td>
                          <td className="pdv-col-moeda">
                            <CampoVenda
                              valor={linha.price}
                              nome={linha.name || "produto"}
                              onChange={(price) => atualizar(linha.id, { price })}
                              onSave={(price) => gravarVenda(linha.id, price)}
                            />
                          </td>
                          <td className="pdv-col-moeda">{formatMoneyRs(linha.cost)}</td>
                          <td className="pdv-col-num">{linha.stock}</td>
                          <td className="pdv-col-num">
                            <input
                              className="etq-qtd"
                              inputMode="numeric"
                              value={linha.qty}
                              onChange={(event) => {
                                const qty = inteiro(event.target.value)
                                atualizar(linha.id, { qty, selected: qty > 0 })
                              }}
                            />
                          </td>
                          <td className="pdv-col-mark">
                            <input
                              type="checkbox"
                              checked={linha.selected}
                              aria-label={`Imprimir ${linha.name}`}
                              onChange={() => atualizar(linha.id, { selected: !linha.selected })}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="etq-rodape">
                  <button className="pdv-cad-btn" type="button" onClick={() => setLinhas((atual) => atual.map((linha) => ({ ...linha, qty: linha.stock > 0 ? linha.stock : 1, selected: true })))}>
                    Quantidade igual ao estoque
                  </button>
                  <p>Total: <strong>{etiquetas.length}</strong></p>
                </div>
              </>
            ) : null}

            <div className="etq-acoes">
              <button className="pdv-cad-btn" type="button" onClick={() => setFolha(true)}>
                <Eye size={15} aria-hidden="true" />
                Visualizar
              </button>
              <button className="pdv-cad-btn pdv-cad-btn-green" type="button" onClick={imprimir}>
                <Printer size={15} aria-hidden="true" />
                Gerar etiquetas
              </button>
            </div>
          </>
        )}
      />
      <PdvOverlayModal
        open={folha}
        title={modelo ? "Modelo da etiqueta" : "Folha das etiquetas"}
        size="wide"
        className="etq-folha-modal"
        icon={<Eye size={18} strokeWidth={2.2} />}
        onClose={() => setFolha(false)}
        footer={(
          <div className="pdv-modal-actions">
            <button className="pdv-cad-btn" type="button" onClick={() => setFolha(false)}>Fechar</button>
            <button className="pdv-cad-btn pdv-cad-btn-green" type="button" onClick={imprimir} disabled={modelo}>
              Gerar etiquetas
            </button>
          </div>
        )}
      >
        <p className="etq-folha-nota">
          {modelo
            ? "Este é o modelo. Busque e marque os produtos para imprimir os deles."
            : `${etiquetas.length} ${etiquetas.length === 1 ? "etiqueta" : "etiquetas"}. ${medida.rotulo}. ${medida.porFolha === 2 ? "Duas por folha." : "Uma por folha."}`}
        </p>
        <div className={tamanho === "42x25" ? "etq-folha" : "etq-folha etq-folha-faixa"}>
          {folhaItens.map((linha, index) => (
            <EtiquetaVista key={`${linha.id}-${index}`} linha={linha} opcoes={opcoes} />
          ))}
        </div>
        {resto ? <p className="etq-folha-nota">E mais {resto} na impressão.</p> : null}
      </PdvOverlayModal>
    </div>
  )
}
