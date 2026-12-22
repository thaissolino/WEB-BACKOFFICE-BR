import { useEffect, useMemo, useRef, useState } from "react"
import { Printer, Search, Wrench, X } from "lucide-react"
import { api, parseError } from "../../../services/api"
import PdvOverlayModal from "../dashboard/PdvOverlayModal"
import { usePdvSession } from "../dashboard/PdvShell"
import FilterPage from "../pdv/FilterPage"
import { SaleDetailPanel, SaleFilterBar, type LojaPdvSale } from "../movimentacoes/LojaVendasPainel"
import { mesAtualSaleFilters, type SaleFilters } from "../movimentacoes/lojaSalesFilters"
import { CORPO_MANUTENCAO, TITULO_MANUTENCAO, carregarTextosRecibo, garantirTextosRecibo, preencherTermoManutencao, textoDaManutencao } from "../pdv/ReciboNota"

type ItemLoja = {
  id: string
  code: string
  name: string
  imei: string
  qty: number
  createdAt: string
  voltouEm: string
}

type ItemCliente = {
  id: string
  saleId?: string
  code: string
  caixa: string
  cliente: string
  telefone: string
  documento: string
  usuario: string
  codigo?: string
  nome?: string
  produto: string
  imei: string
  total: number
  frete: number
  abertura: string
  conclusao: string
  dia: string
  aberta: boolean
}

type Aparelho = { code: string; name: string; imei: string }

type VendaBusca = {
  saleId: string
  code: string
  caixa: string
  cliente: string
  telefone?: string
  documento?: string
  usuario: string
  abertura: string
  aparelhos: Aparelho[]
}


type Escolha = { saleId: string; aparelho: Aparelho }

function serialLimpo(value: string) {
  return value.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
}

function nomeSemCodigo(code: string, name: string) {
  const codigo = code.trim()
  let nome = name.trim()
  if (codigo && nome.toLocaleUpperCase("pt-BR").startsWith(codigo.toLocaleUpperCase("pt-BR"))) {
    nome = nome.slice(codigo.length).replace(/^[\s.\-:]+/, "").trim()
  }
  return nome || name.trim()
}

function quando(value?: string) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
}

function dia(value?: string) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
  return partes
}

function chaveLista(storeId: string) {
  return `em-manutencao:${storeId}`
}

function lerLista(storeId: string): { loja: ItemLoja[]; cliente: ItemCliente[] } | null {
  if (!storeId || typeof sessionStorage === "undefined") return null
  try {
    const raw = sessionStorage.getItem(chaveLista(storeId))
    if (!raw) return null
    const data = JSON.parse(raw) as { loja?: ItemLoja[]; cliente?: ItemCliente[] }
    if (!Array.isArray(data.loja) || !Array.isArray(data.cliente)) return null
    return { loja: data.loja, cliente: data.cliente }
  } catch {
    return null
  }
}

function guardarLista(storeId: string, loja: ItemLoja[], cliente: ItemCliente[]) {
  if (!storeId || typeof sessionStorage === "undefined") return
  try {
    sessionStorage.setItem(chaveLista(storeId), JSON.stringify({ loja, cliente }))
  } catch {
    /* a lista não cabe no navegador */
  }
}

function passa(codigo: string, nome: string, produto: string, imei: string, data: string, filtros: SaleFilters) {
  if (filtros.inicio && data && data < filtros.inicio) return false
  if (filtros.fim && data && data > filtros.fim) return false
  const cod = filtros.cod.trim().toLowerCase()
  if (cod && !`${codigo} ${imei}`.toLowerCase().includes(cod)) return false
  const busca = filtros.nome.trim().toLowerCase()
  if (busca && !`${nome} ${produto}`.toLowerCase().includes(busca)) return false
  return true
}

export function EmManutencao() {
  const { storeId, storeName } = usePdvSession()
  const inicial = mesAtualSaleFilters()
  const [draft, setDraft] = useState<SaleFilters>(inicial)
  const [filtros, setFiltros] = useState<SaleFilters>(inicial)
  const [origem, setOrigem] = useState<"loja" | "cliente">("loja")
  const [aba, setAba] = useState<"aberta" | "concluida">("aberta")
  const guardada = lerLista(storeId)
  const [loja, setLoja] = useState<ItemLoja[]>(guardada?.loja || [])
  const [cliente, setCliente] = useState<ItemCliente[]>(guardada?.cliente || [])
  const [hint, setHint] = useState(guardada ? "" : "Carregando...")
  const lojaAtual = useRef(guardada?.loja || [])
  const clienteAtual = useRef(guardada?.cliente || [])
  const [ocupado, setOcupado] = useState("")
  const [termo, setTermo] = useState<ItemCliente | null>(null)
  const [textoManut, setTextoManut] = useState({ titulo: TITULO_MANUTENCAO, corpo: CORPO_MANUTENCAO })
  const [nova, setNova] = useState(false)
  const [buscaTermo, setBuscaTermo] = useState("")
  const [vendas, setVendas] = useState<VendaBusca[]>([])
  const [buscaHint, setBuscaHint] = useState("")
  const [escolha, setEscolha] = useState<Escolha | null>(null)
  const [pedir, setPedir] = useState<null | { tipo: "loja" | "devolver" | "cancelar"; id: string; texto: string }>(null)
  const [vendaAberta, setVendaAberta] = useState<LojaPdvSale | null>(null)

  function carregar() {
    if (!storeId) {
      setLoja([])
      setCliente([])
      lojaAtual.current = []
      clienteAtual.current = []
      setHint("Abra a loja para ver a manutenção.")
      return
    }
    const cache = lerLista(storeId)
    if (cache) {
      setLoja(cache.loja)
      setCliente(cache.cliente)
      lojaAtual.current = cache.loja
      clienteAtual.current = cache.cliente
      setHint("")
    } else if (!lojaAtual.current.length && !clienteAtual.current.length) {
      setHint("Carregando...")
    }
    const prazo = new AbortController()
    const timer = window.setTimeout(() => prazo.abort(), 12000)
    let falhas = 0
    let pendentes = 2
    const acabou = () => {
      pendentes -= 1
      if (pendentes === 0) window.clearTimeout(timer)
    }
    const falhou = (err: unknown) => {
      falhas += 1
      if (falhas < 2 || lojaAtual.current.length || clienteAtual.current.length) return
      setHint(prazo.signal.aborted ? "A lista demorou para responder. Atualize a página." : parseError(err).friend || "Não foi possível carregar a manutenção.")
    }
    api.get("/clients/manutencao", { params: { storeId, todas: "1" }, signal: prazo.signal }).then((res) => {
      const items = Array.isArray(res.data?.items) ? res.data.items as ItemLoja[] : []
      lojaAtual.current = items
      setLoja(items)
      setHint("")
      guardarLista(storeId, items, clienteAtual.current)
    }).catch(falhou).finally(acabou)
    api.get("/clients/manutencao/cliente", { params: { storeId }, signal: prazo.signal }).then((res) => {
      const items = Array.isArray(res.data?.items) ? res.data.items as ItemCliente[] : []
      clienteAtual.current = items
      setCliente(items)
      setHint("")
      guardarLista(storeId, lojaAtual.current, items)
    }).catch(falhou).finally(acabou)
  }

  useEffect(() => {
    carregar()
  }, [storeId])

  useEffect(() => {
    if (!termo) return
    const limpar = () => setTermo(null)
    window.addEventListener("afterprint", limpar)
    return () => window.removeEventListener("afterprint", limpar)
  }, [termo])

  const lojaVisivel = useMemo(
    () => loja.filter((item) => Boolean(item.voltouEm) === (aba === "concluida") && passa(item.code, "", item.name, item.imei, dia(item.createdAt), filtros)),
    [loja, aba, filtros],
  )
  const clienteVisivel = useMemo(
    () => cliente.filter((item) => item.aberta === (aba === "aberta") && passa(item.code, item.cliente, item.produto, item.imei, item.dia, filtros)),
    [cliente, aba, filtros],
  )
  const emManutencao = useMemo(() => {
    const chaves = new Set<string>()
    const imeis = new Set<string>()
    for (const item of cliente) {
      if (!item.aberta) continue
      const serial = serialLimpo(item.imei || "")
      if (serial) imeis.add(serial)
      chaves.add(`${item.code}|${serial}|${(item.codigo || "").trim()}`)
    }
    return { chaves, imeis }
  }, [cliente])
  const vendasLivres = useMemo(
    () => vendas
      .map((venda) => ({
        ...venda,
        aparelhos: venda.aparelhos.filter((aparelho) => {
          const serial = serialLimpo(aparelho.imei)
          if (serial && emManutencao.imeis.has(serial)) return false
          return !emManutencao.chaves.has(`${venda.code}|${serial}|${aparelho.code.trim()}`)
        }),
      }))
      .filter((venda) => venda.aparelhos.length > 0),
    [vendas, emManutencao],
  )
  const lojaAberta = loja.filter((item) => !item.voltouEm).length
  const clienteAberto = cliente.filter((item) => item.aberta).length
  const abertasOrigem = origem === "loja" ? lojaAberta : clienteAberto
  const concluidasOrigem = origem === "loja" ? loja.length - lojaAberta : cliente.length - clienteAberto

  async function imprimir(item: ItemCliente) {
    try {
      await garantirTextosRecibo()
      const salvo = textoDaManutencao(await carregarTextosRecibo())
      setTextoManut({
        titulo: salvo?.titulo || TITULO_MANUTENCAO,
        corpo: salvo?.corpo || CORPO_MANUTENCAO,
      })
    } catch {
      setTextoManut({ titulo: TITULO_MANUTENCAO, corpo: CORPO_MANUTENCAO })
    }
    setTermo(item)
    window.setTimeout(() => window.print(), 200)
  }

  async function confirmarLoja(id: string) {
    setOcupado(id)
    setHint("")
    try {
      await api.post(`/clients/manutencao/${id}/voltar`)
      setPedir(null)
      carregar()
    } catch (err) {
      setHint(parseError(err).friend || "Não foi possível devolver o aparelho ao estoque.")
    } finally {
      setOcupado("")
    }
  }

  async function confirmarCliente(id: string, caminho: "devolver" | "cancelar") {
    if (!storeId) return
    setOcupado(id)
    setHint("")
    try {
      await api.post(`/clients/manutencao/cliente/${id}/${caminho}`, { storeId })
      setPedir(null)
      carregar()
    } catch (err) {
      setHint(parseError(err).friend || "Não foi possível atualizar a manutenção.")
    } finally {
      setOcupado("")
    }
  }

  useEffect(() => {
    if (!nova || !storeId) return
    const termo = buscaTermo.trim()
    if (termo.length < 2) {
      setVendas([])
      setBuscaHint("")
      return
    }
    const timer = window.setTimeout(() => {
      setBuscaHint("Buscando...")
      api.get("/clients/manutencao/cliente/vendas", { params: { storeId, nome: termo } })
        .then(({ data }) => {
          const lista = Array.isArray(data?.vendas) ? data.vendas as VendaBusca[] : []
          setVendas(lista)
          setBuscaHint(lista.length ? "" : "Nenhuma venda finalizada com esses dados nesta loja.")
        })
        .catch((err) => setBuscaHint(parseError(err).friend || "Não foi possível buscar as vendas."))
    }, 280)
    return () => window.clearTimeout(timer)
  }, [buscaTermo, nova, storeId])

  async function abrirVenda(item: ItemCliente) {
    if (!item.saleId) {
      setHint("Esta entrada não tem a venda ligada.")
      return
    }
    setOcupado(item.id)
    setHint("")
    try {
      const { data } = await api.get(`/clients/pdv-vendas/${item.saleId}`)
      setVendaAberta((data?.sale || null) as LojaPdvSale | null)
      if (!data?.sale) setHint("Não foi possível abrir a venda.")
    } catch (err) {
      setHint(parseError(err).friend || "Não foi possível abrir a venda.")
    } finally {
      setOcupado("")
    }
  }

  async function darEntrada() {
    if (!storeId || !escolha) return
    setOcupado("nova")
    setBuscaHint("")
    try {
      await api.post("/clients/manutencao/cliente", {
        storeId,
        saleId: escolha.saleId,
        imei: escolha.aparelho.imei,
        productCode: escolha.aparelho.code,
      })
      setNova(false)
      setBuscaTermo("")
      setVendas([])
      setEscolha(null)
      setOrigem("cliente")
      setAba("aberta")
      carregar()
    } catch (err) {
      setBuscaHint(parseError(err).friend || "Não foi possível dar entrada.")
    } finally {
      setOcupado("")
    }
  }

  const colunasCliente = ["Cod. Vendas", "Cliente", "Vendedor", "Data Abertura", "Data Conclusão", "Cód.", "Produto", "IMEI"]
  const colunasLoja = ["Código", "Loja", "Produto", "IMEI", "Qtd", "Data Abertura", "Data Conclusão"]
  const vazio = origem === "loja"
    ? (aba === "aberta" ? "Nenhum aparelho da loja em manutenção." : "Nenhum aparelho da loja concluído neste filtro.")
    : (aba === "aberta" ? "Nenhum aparelho de cliente em manutenção." : "Nenhum aparelho de cliente devolvido neste filtro.")

  return (
    <>
      <FilterPage
        title="EM MANUTENÇÃO"
        pageClass="pdv-cli-page pdv-padrao-lista"
        fields={[]}
        columns={origem === "cliente" ? colunasCliente : colunasLoja}
        rows={origem === "cliente"
          ? clienteVisivel.map((item) => [
            item.code || "—",
            item.cliente || "—",
            item.usuario || "—",
            quando(item.abertura),
            quando(item.conclusao),
            item.codigo || "—",
            item.nome || item.produto || "—",
            item.imei || "—",
          ])
          : lojaVisivel.map((item) => [
            item.code || "—",
            storeName || "—",
            item.name || "—",
            item.imei || "—",
            String(item.qty || 0),
            quando(item.createdAt),
            quando(item.voltouEm),
          ])}
        hint={(origem === "cliente" ? clienteVisivel : lojaVisivel).length ? undefined : hint || vazio}
        titleAside={(
          <button
            className="pdv-cad-btn pdv-cad-btn-green pdv-manut-nova"
            type="button"
            onClick={() => { setNova(true); setBuscaHint(""); setBuscaTermo(""); setVendas([]); setEscolha(null) }}
          >
            Nova entrada
          </button>
        )}
        lead={(
          <>
            <div className="pdv-compra-cards pdv-compra-cards-2">
              <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${origem === "loja" ? " is-on" : ""}`} onClick={() => setOrigem("loja")}>
                <span>Da loja</span>
                <strong>{lojaAberta}</strong>
                <em>Veio da transferência</em>
              </button>
              <button type="button" className={`pdv-compra-card pdv-compra-card-nova${origem === "cliente" ? " is-on" : ""}`} onClick={() => setOrigem("cliente")}>
                <span>Do cliente</span>
                <strong>{clienteAberto}</strong>
                <em>Garantia da venda</em>
              </button>
            </div>
            <div className="pdv-manut-abas">
              <button type="button" className={aba === "aberta" ? "is-on" : ""} onClick={() => setAba("aberta")}>Em manutenção ({abertasOrigem})</button>
              <button type="button" className={aba === "concluida" ? "is-on" : ""} onClick={() => setAba("concluida")}>Concluídas ({concluidasOrigem})</button>
            </div>
          </>
        )}
        rowLead={origem === "cliente" ? (index) => {
          const item = clienteVisivel[index]
          if (!item) return null
          return (
            <button className="venda-lupa" type="button" aria-label={`Abrir venda ${item.code || ""}`} disabled={ocupado === item.id} onClick={() => void abrirVenda(item)}>
              <Search size={15} />
            </button>
          )
        } : undefined}
        rowLeadLabel={origem === "cliente" ? "" : undefined}
        closedLabel={origem === "cliente" ? "" : aba === "aberta" ? "Confirmar" : ""}
        closedAction={origem === "cliente" || aba === "aberta" ? (index) => {
          if (origem === "loja") {
            const item = lojaVisivel[index]
            if (!item || aba !== "aberta") return null
            return (
              <button className="pdv-cad-btn pdv-cad-btn-ink pdv-manut-acao" type="button" disabled={ocupado === item.id} onClick={() => setPedir({ tipo: "loja", id: item.id, texto: `${item.name || "Este aparelho"} volta para o estoque. Não precisa de nova transferência.` })}>
                Confirmar
              </button>
            )
          }
          const item = clienteVisivel[index]
          if (!item) return null
          return (
            <span className="pdv-manut-acoes">
              {aba === "aberta" ? (
                <>
                  <button className="pdv-cad-btn pdv-cad-btn-ink pdv-manut-acao" type="button" disabled={ocupado === item.id} onClick={() => setPedir({ tipo: "devolver", id: item.id, texto: `${item.nome || item.produto || "Este aparelho"} foi devolvido ao cliente. O estoque não muda.` })}>
                    Confirmar
                  </button>
                  <button className="pdv-cad-btn pdv-cad-btn-red pdv-manut-acao" type="button" disabled={ocupado === item.id} onClick={() => setPedir({ tipo: "cancelar", id: item.id, texto: "Cancelar esta entrada? O estoque não muda e ela sai da lista." })}>
                    Cancelar
                  </button>
                </>
              ) : null}
              <button className="pdv-prod-gear" type="button" aria-label="Imprimir termo" onClick={() => imprimir(item)}>
                <Printer size={15} aria-hidden="true" />
              </button>
            </span>
          )
        } : undefined}
        extra={(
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
        )}
      />
      {nova ? (
        <div className="pdv-caixa-confirm" onClick={() => { if (ocupado !== "nova") setNova(false) }}>
          <div className="pdv-caixa-confirm-card cx-open-modal cx-client-picker" role="dialog" aria-modal="true" aria-labelledby="cx-manut-cliente" onClick={(event) => event.stopPropagation()}>
            <header className="cx-open-head">
              <div>
                <h2 id="cx-manut-cliente">Selecionar cliente</h2>
                <p className="cx-open-sub">Busque por nome, CPF ou CNPJ</p>
              </div>
              <button className="pdv-cad-icon-btn pdv-gear-close" type="button" aria-label="Fechar" onClick={() => { if (ocupado !== "nova") setNova(false) }}>
                <X size={16} />
              </button>
            </header>
            <div className="cx-client-picker-search">
              <Search size={16} aria-hidden="true" />
              <input
                value={buscaTermo}
                onChange={(event) => { setBuscaTermo(event.target.value.toLocaleUpperCase("pt-BR")); setEscolha(null) }}
                placeholder="Nome, CPF ou CNPJ..."
                autoComplete="off"
                autoFocus
              />
            </div>
            {buscaHint || (vendas.length > 0 && vendasLivres.length === 0) ? (
              <p className="cx-open-sub">{buscaHint || "Esses aparelhos já estão em manutenção."}</p>
            ) : null}
            <ul className="cx-client-picker-list">
              {vendasLivres.flatMap((venda) => venda.aparelhos.map((aparelho) => {
                const chave = `${venda.saleId}-${aparelho.imei}-${aparelho.code}`
                const ativo = escolha?.saleId === venda.saleId && escolha.aparelho.imei === aparelho.imei && escolha.aparelho.code === aparelho.code
                return (
                  <li key={chave}>
                    <button type="button" className={ativo ? "is-on" : undefined} onClick={() => setEscolha({ saleId: venda.saleId, aparelho })}>
                      <strong>{venda.cliente}</strong>
                      <span>{[venda.documento, venda.telefone].filter(Boolean).join(" · ") || `Venda ${venda.code || "—"}`}</span>
                      <span className="cx-manut-produto"><em>{aparelho.code || "—"}</em>{nomeSemCodigo(aparelho.code, aparelho.name)}</span>
                      <span>{aparelho.imei ? `IMEI ${aparelho.imei}` : "Sem IMEI"}</span>
                    </button>
                  </li>
                )
              }))}
            </ul>
            <div className="pdv-caixa-confirm-actions pdv-manut-entrada">
              <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={!escolha || ocupado === "nova"} onClick={() => void darEntrada()}>
                {ocupado === "nova" ? "Salvando..." : "Dar entrada"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <PdvOverlayModal
        open={Boolean(pedir)}
        title={pedir?.tipo === "cancelar" ? "Cancelar entrada" : "Confirmar"}
        size="form"
        icon={<Wrench size={18} strokeWidth={2.2} />}
        onClose={() => { if (!ocupado) setPedir(null) }}
        footer={(
          <div className="pdv-modal-actions">
            <button className="pdv-cad-btn" type="button" disabled={Boolean(ocupado)} onClick={() => setPedir(null)}>Voltar</button>
            <button
              className={`pdv-cad-btn ${pedir?.tipo === "cancelar" ? "pdv-cad-btn-red" : "pdv-cad-btn-ink"}`}
              type="button"
              disabled={Boolean(ocupado)}
              onClick={() => {
                if (!pedir) return
                if (pedir.tipo === "loja") void confirmarLoja(pedir.id)
                else void confirmarCliente(pedir.id, pedir.tipo)
              }}
            >
              {ocupado ? "Salvando..." : "Confirmar"}
            </button>
          </div>
        )}
      >
        <p>{pedir?.texto}</p>
      </PdvOverlayModal>
      {vendaAberta ? <SaleDetailPanel sale={vendaAberta} onClose={() => setVendaAberta(null)} /> : null}
      {termo ? (
        <section className="termo-manut-folha" aria-hidden="true">
          <h1>{textoManut.titulo || TITULO_MANUTENCAO}</h1>
          <div className="termo-manut-dados">
            <p><strong>Loja</strong><span>{storeName || "—"}</span></p>
            <p><strong>Cliente</strong><span>{termo.cliente || "—"}</span></p>
            {termo.telefone ? <p><strong>Telefone</strong><span>{termo.telefone}</span></p> : null}
            {termo.documento ? <p><strong>Documento</strong><span>{termo.documento}</span></p> : null}
            <p><strong>Aparelho</strong><span>{termo.nome || nomeSemCodigo(termo.codigo || "", termo.produto) || "—"}</span></p>
            <p><strong>IMEI</strong><span>{termo.imei || "—"}</span></p>
            <p><strong>Data</strong><span>{quando(termo.abertura)}</span></p>
          </div>
          <p className="termo-manut-texto">
            {preencherTermoManutencao(textoManut.corpo || CORPO_MANUTENCAO, {
              loja: storeName || "",
              cliente: termo.cliente || "",
              telefone: termo.telefone || "",
              documento: termo.documento || "",
              aparelho: termo.nome || nomeSemCodigo(termo.codigo || "", termo.produto) || "",
              imei: termo.imei || "",
              data: quando(termo.abertura),
            })}
          </p>
          <aside className="termo-manut-prazo">
            <strong>Ciência do cliente — prazo legal</strong>
            <p>O aparelho é produto durável. Pelo Código de Defesa do Consumidor, a loja tem até <b>30 dias</b> para sanar o defeito (art. 18, § 1º).</p>
            <p>Se o defeito não for sanado nesse prazo, o cliente pode escolher a troca do aparelho, a devolução do valor pago atualizado ou o abatimento do preço.</p>
            <p>Esse prazo de conserto só muda se o cliente concordar por escrito, entre 7 e 180 dias (art. 18, § 2º).</p>
            <p>O prazo para reclamar do defeito é de <b>90 dias</b> (art. 26, II).</p>
            <p>Ao assinar, o cliente declara que leu e está ciente destes prazos.</p>
          </aside>
          <div className="termo-manut-assinaturas">
            <p className="termo-manut-assinatura">Assinatura do cliente</p>
            <p className="termo-manut-assinatura">Assinatura da loja</p>
          </div>
        </section>
      ) : null}
    </>
  )
}
