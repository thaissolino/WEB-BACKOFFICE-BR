import { useEffect, useRef, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import { ArrowRight, X } from "lucide-react"
import { api, parseError } from "../../services/api"
import { estoqueAtual, gravarEstoqueAtual } from "../../services/estoqueAtual"
import { CadastroFrame } from "../client/cadastros/CadastroShell"
import FilterPage from "../client/pdv/FilterPage"
import "../client/cadastros/cadastros.css"

type Estoque = { id: string; nome: string }
type Produto = { id: string; code: string; name: string; quantity: number; cost: number }
type Linha = Produto & { qty: number }
type Transferencia = {
  id: string
  code: number
  origem: string
  destino: string
  criada: string
  lines: Array<{ name?: string; code?: string; qty?: number; cost?: number }>
}

const TITULOS: Record<string, string> = {
  abertas: "ABERTAS",
  concluidas: "CONCLUÍDAS",
  estornadas: "ESTORNADAS",
  excluidas: "EXCLUÍDAS",
}

function money(value: number) {
  return (Number(value) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

export default function GestaoEstoqueTransferencias() {
  const { pathname } = useLocation()
  const { faixa = "abertas" } = useParams()
  const [estoques, setEstoques] = useState<Estoque[]>([])
  const [origemId, setOrigemId] = useState(() => estoqueAtual())
  const [erro, setErro] = useState("")
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    function ouvir() { setOrigemId(estoqueAtual()) }
    window.addEventListener("br-estoque", ouvir)
    return () => window.removeEventListener("br-estoque", ouvir)
  }, [])

  useEffect(() => {
    api.get("/backoffice/estoques").then(({ data }) => {
      const lista = (data.estoques || []) as Estoque[]
      setEstoques(lista)
      if (!lista.some((item) => item.id === estoqueAtual()) && lista[0]) {
        gravarEstoqueAtual(lista[0].id)
        setOrigemId(lista[0].id)
      }
    }).catch((err) => setErro(parseError(err).friend || "Não foi possível carregar os estoques."))
      .finally(() => setPronto(true))
  }, [])

  const origem = estoques.find((item) => item.id === origemId)
  const lista = pathname.includes("/enviadas/") || pathname.includes("/recebidas/") || pathname.endsWith("/buscar")

  if (lista) {
    return (
      <Lista
        origemId={origemId}
        papel={pathname.includes("/recebidas/") ? "destino" : "origem"}
        faixa={pathname.endsWith("/buscar") ? "buscar" : faixa}
        recebidas={pathname.includes("/recebidas/")}
      />
    )
  }

  return (
    <Escolha
      origem={origem}
      destinos={estoques.filter((item) => item.id !== origemId)}
      carregando={!pronto}
      erro={erro}
      onErro={setErro}
    />
  )
}

function Escolha({
  origem,
  destinos,
  carregando,
  erro,
  onErro,
}: {
  origem?: Estoque
  destinos: Estoque[]
  carregando: boolean
  erro: string
  onErro: (texto: string) => void
}) {
  const navigate = useNavigate()
  const [destino, setDestino] = useState<Estoque | null>(null)

  useEffect(() => {
    setDestino((atual) => (atual && atual.id === origem?.id ? null : atual))
  }, [origem?.id])

  if (destino && origem) {
    return <Formulario origem={origem} destino={destino} onVoltar={() => setDestino(null)} onErro={onErro} />
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-transf-page" aria-labelledby="pdv-transf-estoques">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate(-1)}>
              Voltar
            </button>
            <h1 id="pdv-transf-estoques">ESCOLHA DO ESTOQUE PARA TRANSFERÊNCIA</h1>
          </div>
          {erro ? <p className="pdv-logo-msg" role="alert">{erro}</p> : null}
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-centro">Transf.</th>
                  <th>Estoque destino</th>
                </tr>
              </thead>
              <tbody>
                {destinos.map((item) => (
                  <tr key={item.id} className="pdv-cad-row-link" onClick={() => setDestino(item)}>
                    <td className="pdv-col-centro">
                      <button
                        className="pdv-transf-mais"
                        type="button"
                        aria-label={`Abrir transferência para ${item.nome}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          setDestino(item)
                        }}
                      >
                        +
                      </button>
                    </td>
                    <td>{item.nome}</td>
                  </tr>
                ))}
                {destinos.length ? null : (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={2}>
                      {carregando ? "Carregando..." : "Escolha o estoque de origem no topo."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {destinos.length ? <p className="pdv-cad-kicker">Registro 1 a {destinos.length}, total de {destinos.length}</p> : null}
        </div>
      </section>
    </CadastroFrame>
  )
}

function Formulario({
  origem,
  destino,
  onVoltar,
  onErro,
}: {
  origem: Estoque
  destino: Estoque
  onVoltar: () => void
  onErro: (texto: string) => void
}) {
  const [codigo, setCodigo] = useState("")
  const [produto, setProduto] = useState("")
  const [listaAberta, setListaAberta] = useState(false)
  const buscaRef = useRef<HTMLLabelElement>(null)
  const [sugestoes, setSugestoes] = useState<Produto[]>([])
  const [buscando, setBuscando] = useState(false)
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [obs, setObs] = useState("")
  const [erro, setErro] = useState("")
  const [aviso, setAviso] = useState("")
  const [numero, setNumero] = useState<number | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const abertaEm = useRef(new Date())
  const qtde = linhas.reduce((soma, linha) => soma + linha.qty, 0)
  const total = linhas.reduce((soma, linha) => soma + linha.qty * linha.cost, 0)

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
      api.get(`/backoffice/estoques/${origem.id}/produtos`, { params: { search: termo } })
        .then(({ data }) => {
          if (!ativo) return
          const lista = (Array.isArray(data?.produtos) ? data.produtos : []) as Produto[]
          setSugestoes(lista.map((item) => ({
            id: item.id,
            code: String(item.code || ""),
            name: String(item.name || ""),
            quantity: Math.floor(Number(item.quantity) || 0),
            cost: Number(item.cost) || 0,
          })))
        })
        .catch(() => { if (ativo) setSugestoes([]) })
        .finally(() => { if (ativo) setBuscando(false) })
    }, 180)
    return () => {
      ativo = false
      window.clearTimeout(timer)
    }
  }, [produto, origem.id])

  useEffect(() => {
    function fecharPonteiro(event: PointerEvent) {
      if (!buscaRef.current?.contains(event.target as Node)) setListaAberta(false)
    }
    function fecharTecla(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      setListaAberta(false)
    }
    document.addEventListener("pointerdown", fecharPonteiro, true)
    window.addEventListener("keydown", fecharTecla, true)
    return () => {
      document.removeEventListener("pointerdown", fecharPonteiro, true)
      window.removeEventListener("keydown", fecharTecla, true)
    }
  }, [])

  function colocar(alvo: Produto) {
    const stock = Math.floor(Number(alvo.quantity) || 0)
    if (stock <= 0) {
      setErro("Esse produto está sem estoque na origem.")
      return
    }
    let limited = false
    setLinhas((atual) => {
      const existente = atual.find((linha) => linha.id === alvo.id)
      if (existente) {
        if (existente.qty >= stock) limited = true
        return atual.map((linha) => linha.id === alvo.id ? { ...linha, qty: Math.min(linha.qty + 1, stock), quantity: stock, cost: alvo.cost } : linha)
      }
      return [...atual, { ...alvo, quantity: stock, qty: 1 }]
    })
    if (limited) {
      setErro("A quantidade chegou no estoque de origem.")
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
      try {
        const { data } = await api.get(`/backoffice/estoques/${origem.id}/produtos`, { params: { search: codigo.trim() } })
        const lista = (Array.isArray(data?.produtos) ? data.produtos : []) as Produto[]
        const exato = lista.find((item) => String(item.code || "").trim().toLowerCase() === code)
        if (!exato?.id) {
          setErro("Nenhum produto com esse código.")
          return
        }
        colocar(exato)
      } catch (err) {
        setErro(parseError(err).friend || "Não foi possível buscar o produto.")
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
    if (ocupado || !linhas.length) return
    setOcupado(true)
    setErro("")
    onErro("")
    try {
      const { data } = await api.post("/backoffice/estoque-transferencias", {
        origemId: origem.id,
        destinoId: destino.id,
        obs,
        lines: linhas.map((linha) => ({
          productId: linha.id,
          code: linha.code,
          name: linha.name,
          qty: linha.qty,
          cost: linha.cost,
        })),
      })
      setConfirmar(false)
      setNumero(Number(data.code) || null)
      setAviso(`Transferência ${data.code} enviada para ${destino.nome}. Ela fica em abertas até o estoque confirmar o recebimento.`)
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível enviar a transferência.")
    } finally {
      setOcupado(false)
    }
  }

  const dataTexto = abertaEm.current.toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  })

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
              <span>Do estoque</span>
              <strong>{origem.nome}</strong>
            </div>
            <span className="pdv-transf-seta" aria-hidden="true">
              <ArrowRight size={26} strokeWidth={2.6} />
            </span>
            <div>
              <span>Para o estoque</span>
              <strong>{destino.nome}</strong>
            </div>
            <div>
              <span>Número</span>
              <strong>{numero ?? "—"}</strong>
              <em>{dataTexto}</em>
            </div>
          </div>
          <div className="pdv-transf-add">
            <label htmlFor="gestao-transf-cod">
              Código
              <input
                id="gestao-transf-cod"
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
            <label className="pdv-transf-add-prod" htmlFor="gestao-transf-nome" ref={buscaRef}>
              Produto
              <input
                id="gestao-transf-nome"
                value={produto}
                placeholder="Nome ou referência"
                autoComplete="off"
                disabled={Boolean(aviso)}
                onFocus={() => setListaAberta(true)}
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
                      <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => colocar(item)}>
                        <b>{item.code || "—"}</b>
                        <strong>{item.name}</strong>
                        <em>Est. {item.quantity}</em>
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
          <p className="pdv-transf-dica">O produto sai deste estoque agora. No outro estoque ele entra quando o recebimento for confirmado.</p>
          {erro ? <p className="pdv-logo-msg" role="alert">{erro}</p> : null}
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table pdv-transf-grade">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Produto</th>
                  <th className="pdv-transf-num">Estoque</th>
                  <th className="pdv-transf-num">Qtde</th>
                  <th className="pdv-transf-num">Custo</th>
                  <th className="pdv-transf-num">Total</th>
                  <th className="pdv-col-centro" />
                </tr>
              </thead>
              <tbody>
                {linhas.map((linha) => (
                  <tr key={linha.id}>
                    <td className="pdv-transf-cod">{linha.code || "—"}</td>
                    <td>{linha.name}</td>
                    <td className="pdv-transf-num">{linha.quantity}</td>
                    <td className="pdv-transf-num">
                      <input
                        className="pdv-transf-qty"
                        inputMode="numeric"
                        aria-label={`Quantidade de ${linha.name}`}
                        value={String(linha.qty)}
                        onChange={(event) => {
                          const digits = Math.floor(Number(event.target.value.replace(/\D/g, "")) || 0)
                          const qty = Math.min(Math.max(1, digits || 1), Math.max(1, linha.quantity))
                          setLinhas((atual) => atual.map((item) => item.id === linha.id ? { ...item, qty } : item))
                        }}
                      />
                    </td>
                    <td className="pdv-transf-num">{money(linha.cost)}</td>
                    <td className="pdv-transf-num">{money(linha.qty * linha.cost)}</td>
                    <td className="pdv-col-centro">
                      <button className="pdv-transf-x" type="button" aria-label={`Tirar ${linha.name}`} onClick={() => setLinhas((atual) => atual.filter((item) => item.id !== linha.id))}>
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {linhas.length ? null : (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={7}>Adicione um produto pelo código ou pelo nome.</td>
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
          </div>
          <footer className="pdv-transf-acoes">
            <p>Quantidade <strong>{qtde}</strong></p>
            <p>Total no custo <strong>{money(total)}</strong></p>
            <button
              className="pdv-cad-btn pdv-cad-btn-ink"
              type="button"
              disabled={ocupado || !linhas.length || Boolean(aviso)}
              onClick={() => { setErro(""); setConfirmar(true) }}
            >
              Transferir
            </button>
          </footer>
          {aviso ? (
            <div className="pdv-transf-modal" role="presentation">
              <div className="pdv-transf-dialog" role="dialog" aria-labelledby="pdv-transf-feita">
                <h2 id="pdv-transf-feita">Transferência enviada</h2>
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
                <h2 id="pdv-transf-confirma">Confirmar transferência</h2>
                <p>
                  {qtde} {qtde === 1 ? "unidade sai" : "unidades saem"} de {origem.nome} agora. Em {destino.nome} {qtde === 1 ? "ela entra" : "elas entram"} no estoque só depois da confirmação do recebimento.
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

function Lista({
  origemId,
  papel,
  faixa,
  recebidas,
}: {
  origemId: string
  papel: "origem" | "destino"
  faixa: string
  recebidas: boolean
}) {
  const [rows, setRows] = useState<Transferencia[]>([])
  const [erro, setErro] = useState("")
  const [q, setQ] = useState("")
  const titulo = faixa === "buscar"
    ? "BUSCAR TRANSFERÊNCIA"
    : `${recebidas ? "TRANSFERÊNCIAS RECEBIDAS" : "TRANSFERÊNCIAS ENVIADAS"} ${TITULOS[faixa] || ""}`

  function carregar(termo = q) {
    if (!origemId) return
    api.get("/backoffice/estoque-transferencias", { params: { estoqueId: origemId, papel, faixa, q: termo } })
      .then(({ data }) => setRows((data.transferencias || []) as Transferencia[]))
      .catch((err) => setErro(parseError(err).friend || "Não foi possível listar as transferências."))
  }

  useEffect(() => { carregar("") }, [origemId, papel, faixa])

  async function receber(item: Transferencia) {
    setErro("")
    try {
      await api.post(`/backoffice/estoque-transferencias/${item.id}/receber`, { estoqueId: origemId })
      setRows((atual) => atual.filter((linha) => linha.id !== item.id))
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível receber a transferência.")
    }
  }

  const grade = rows.map((item) => {
    const total = item.lines.reduce((soma, linha) => soma + (Number(linha.qty) || 0) * (Number(linha.cost) || 0), 0)
    const quando = item.criada ? new Date(item.criada).toLocaleString("pt-BR") : "—"
    return [String(item.code), recebidas ? item.origem : item.destino, quando, money(total)]
  })

  return (
    <FilterPage
      title={titulo}
      pageClass="pdv-cli-page pdv-transf-page"
      fields={faixa === "buscar" ? [{ key: "cod", label: "Código" }] : []}
      columns={["Código", recebidas ? "Estoque origem" : "Estoque destino", "Data", "Total"]}
      rows={grade}
      hint={erro || (!rows.length ? "Nenhuma transferência nesta lista." : undefined)}
      premium
      onSearch={faixa === "buscar" ? (values) => { setQ(values.cod || ""); carregar(values.cod || "") } : undefined}
      closedAction={recebidas && faixa === "abertas" ? (index) => {
        const item = rows[index]
        if (!item) return null
        return (
          <button className="pdv-cad-receive-go" type="button" onClick={() => void receber(item)}>
            Confirmar recebimento
          </button>
        )
      } : undefined}
    />
  )
}
