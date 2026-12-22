import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { api, parseError } from "../../../services/api"
import { useClientAuth } from "../../../hooks/clientAuth"
import { CadastroFrame } from "../cadastros/CadastroShell"
import { formatMoneyRs, type PdvProduct } from "../cadastros/produtos/types"
import { carregarEventos } from "../cadastros/usuarios/acessoEvento"
import { eventoPermitido } from "../cadastros/usuarios/groupEvents"
import { usePdvSession } from "../dashboard/PdvShell"
import "../cadastros/cadastros.css"

type TipoContagem = "total" | "parcial" | "adicional" | "retirada"
type EstadoContagem = "aberta" | "concluida" | "cancelada"

type LinhaContagem = {
  productId: string
  code: string
  name: string
  qty: number
  stockBefore: number
  sale: number
}

type Contagem = {
  id: string
  code: number
  tipo: TipoContagem
  estado: EstadoContagem
  bloqueiaLoja: boolean
  observacao: string
  abertoPor: string
  fechadoPor: string
  inicio: string
  fim: string
  itens: number
  total: number
  lines: LinhaContagem[]
}

const TIPO: Record<TipoContagem, string> = {
  total: "Total",
  parcial: "Parcial",
  adicional: "Adicional",
  retirada: "Retirada",
}

const ESTADO: Record<EstadoContagem, string> = {
  aberta: "Aberta",
  concluida: "Concluído",
  cancelada: "Cancelado",
}

function quando(iso: string) {
  if (!iso) return "—"
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return "—"
  return data.toLocaleString("pt-BR")
}

function usePodeContagem() {
  const { client } = useClientAuth()
  const [pode, setPode] = useState(false)
  const [pronto, setPronto] = useState(false)
  useEffect(() => {
    if (!client) return
    let ativo = true
    setPronto(false)
    carregarEventos(client.email.trim().toLowerCase(), client.username.trim().toLowerCase())
      .then((sessao) => {
        if (!ativo) return
        const grupo = String(sessao.grupo || "").trim().toUpperCase()
        setPode(!sessao.catalogo || grupo === "DIRETOR" || grupo === "SUPERVISOR" || eventoPermitido(sessao.eventos, "wm10.211"))
        setPronto(true)
      })
      .catch(() => {
        if (!ativo) return
        setPode(false)
        setPronto(true)
      })
    return () => {
      ativo = false
    }
  }, [client])
  return { pode, pronto }
}

export function ContagemEstoque() {
  const navigate = useNavigate()
  const { storeId, storeName } = usePdvSession()
  const { pode, pronto } = usePodeContagem()
  const [lista, setLista] = useState<Contagem[]>([])
  const [aberta, setAberta] = useState<Contagem | null>(null)
  const [erro, setErro] = useState("")
  const [aviso, setAviso] = useState("")
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState("")
  const [qtde, setQtde] = useState("1")
  const [achados, setAchados] = useState<PdvProduct[]>([])
  const [observacao, setObservacao] = useState("")
  const [ocupado, setOcupado] = useState(false)
  const buscaRef = useRef<HTMLInputElement>(null)

  function carregar() {
    setCarregando(true)
    api
      .get("/clients/contagens", { params: storeId ? { storeId } : {} })
      .then(({ data }) => {
        setLista((data.contagens || []) as Contagem[])
        setErro("")
      })
      .catch((err) => {
        setLista([])
        setErro(parseError(err).friend || "Não foi possível carregar as contagens.")
      })
      .finally(() => setCarregando(false))
  }

  useEffect(() => {
    carregar()
  }, [storeId])

  async function abrir(tipo: TipoContagem) {
    const producao = window.confirm(
      "Deseja abrir esta contagem com a loja em produção?\n\nOK: a loja continua vendendo.\nCancelar: bloqueia as vendas desta loja até finalizar ou cancelar a contagem.",
    )
    setOcupado(true)
    setErro("")
    try {
      const { data } = await api.post("/clients/contagens", {
        tipo,
        storeId,
        bloqueiaLoja: !producao,
      })
      setAberta(data.contagem as Contagem)
      setObservacao("")
      setAviso("")
      carregar()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível abrir a contagem.")
    } finally {
      setOcupado(false)
    }
  }

  async function abrirExistente(id: string) {
    setErro("")
    try {
      const { data } = await api.get(`/clients/contagens/${id}`)
      setAberta(data.contagem as Contagem)
      setObservacao(String(data.contagem?.observacao || ""))
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível abrir a contagem.")
    }
  }

  async function procurar(event: FormEvent) {
    event.preventDefault()
    const termo = busca.trim()
    if (!termo) return
    setErro("")
    try {
      const { data } = await api.get("/clients/products", {
        params: { search: termo, rapido: "1", storeId },
      })
      const produtos = (data.products || []) as PdvProduct[]
      const exato = produtos.find((produto) => String(produto.code || "").trim() === termo || String(produto.barcode || "").trim() === termo)
      setAchados(exato ? [] : produtos)
      if (exato) await incluir(exato)
      else if (produtos.length === 1) await incluir(produtos[0])
      if (!produtos.length) setErro("Não achei esse produto.")
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível buscar o produto.")
    }
  }

  async function incluir(produto: PdvProduct) {
    if (!aberta) return
    const qty = Number(String(qtde).replace(",", "."))
    setOcupado(true)
    setErro("")
    try {
      const { data } = await api.post(`/clients/contagens/${aberta.id}/itens`, { productId: produto.id, qty })
      setAberta(data.contagem as Contagem)
      setBusca("")
      setAchados([])
      setQtde("1")
      buscaRef.current?.focus()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível incluir o produto.")
    } finally {
      setOcupado(false)
    }
  }

  async function mudarQtde(productId: string, valor: string) {
    if (!aberta) return
    const qty = Number(String(valor).replace(",", "."))
    if (!Number.isFinite(qty) || qty < 0) return
    try {
      const { data } = await api.patch(`/clients/contagens/${aberta.id}/itens/${productId}`, { qty })
      setAberta(data.contagem as Contagem)
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível alterar a quantidade.")
    }
  }

  async function tirar(productId: string) {
    if (!aberta) return
    try {
      const { data } = await api.delete(`/clients/contagens/${aberta.id}/itens/${productId}`)
      setAberta(data.contagem as Contagem)
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível tirar o produto.")
    }
  }

  async function cancelar() {
    if (!aberta || !window.confirm("Cancelar esta contagem? O estoque não muda.")) return
    setOcupado(true)
    try {
      await api.post(`/clients/contagens/${aberta.id}/cancelar`)
      setAberta(null)
      carregar()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível cancelar a contagem.")
    } finally {
      setOcupado(false)
    }
  }

  async function finalizar() {
    if (!aberta) return
    const texto = aberta.tipo === "total"
      ? "Finalizar a contagem total? O estoque passa a ser a quantidade contada. Produto com estoque que não entrou na contagem fica zerado."
      : aberta.tipo === "parcial"
        ? "Finalizar a contagem parcial? O estoque dos produtos contados passa a ser a quantidade contada."
        : aberta.tipo === "adicional"
          ? "Finalizar e adicionar estas quantidades no estoque?"
          : "Finalizar e retirar estas quantidades do estoque?"
    if (!window.confirm(texto)) return
    setOcupado(true)
    setErro("")
    try {
      const { data } = await api.post(`/clients/contagens/${aberta.id}/finalizar`, { observacao })
      setAberta(data.contagem as Contagem)
      setAviso("Contagem finalizada. O estoque foi atualizado.")
      carregar()
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível finalizar a contagem.")
    } finally {
      setOcupado(false)
    }
  }

  const titulo = storeName ? `CONTAGENS DO ESTOQUE DA LOJA: ${storeName}` : "CONTAGENS DO ESTOQUE DA LOJA"

  if (pronto && !pode) {
    return (
      <CadastroFrame>
        <section className="pdv-cad-page pdv-cli-page">
          <div className="pdv-cad-sheet pdv-cad-sheet-wide">
            <h1>{titulo}</h1>
            <p className="pdv-cad-kicker">Supervisor ou diretor faz a contagem de estoque.</p>
          </div>
        </section>
      </CadastroFrame>
    )
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="pdv-contagem-title">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-contagem-title">{titulo}</h1>
          {aberta ? (
            <ContagemAberta
              contagem={aberta}
              busca={busca}
              qtde={qtde}
              achados={achados}
              observacao={observacao}
              ocupado={ocupado}
              erro={erro}
              aviso={aviso}
              onBusca={setBusca}
              onQtde={setQtde}
              onProcurar={procurar}
              onIncluir={incluir}
              onMudar={mudarQtde}
              onTirar={tirar}
              onObservacao={setObservacao}
              onFinalizar={finalizar}
              onCancelar={cancelar}
              buscaRef={buscaRef}
              onVoltar={() => {
                setAberta(null)
                setAchados([])
                carregar()
              }}
            />
          ) : (
            <>
              <div className="pdv-cad-actions">
                <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={ocupado} onClick={() => abrir("total")}>Nova Contagem</button>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={ocupado} onClick={() => abrir("total")}>Nova Contagem de Estoque Total</button>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={ocupado} onClick={() => abrir("parcial")}>Nova Contagem de Estoque Parcial</button>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={ocupado} onClick={() => abrir("adicional")}>ADICIONAR Estoque</button>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={ocupado} onClick={() => abrir("retirada")}>RETIRAR Estoque</button>
                <button className="pdv-cad-btn pdv-cad-btn-blue" type="button" onClick={() => navigate("/client/relatorios/estoque/contagem")}>Relatório Contagem de Estoque</button>
              </div>
              {erro ? <p className="pdv-cad-error">{erro}</p> : null}
              {carregando ? <p className="pdv-cad-kicker">Carregando…</p> : null}
              {!carregando && !lista.length ? <p className="pdv-cad-kicker">Nenhuma contagem nesta loja.</p> : null}
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table">
                  <thead>
                    <tr>
                      <th className="pdv-col-num">Cod Contagem</th>
                      <th className="pdv-col-texto">Estado</th>
                      <th className="pdv-col-texto">Tipo</th>
                      <th className="pdv-col-texto">Data Início</th>
                      <th className="pdv-col-texto">Data Fim</th>
                      <th className="pdv-col-num">Total Itens</th>
                      <th className="pdv-col-num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.map((item) => (
                      <tr key={item.id} onClick={() => abrirExistente(item.id)} style={{ cursor: "pointer" }}>
                        <td className="pdv-col-num">{item.code}</td>
                        <td className="pdv-col-texto">{ESTADO[item.estado]}</td>
                        <td className="pdv-col-texto">{TIPO[item.tipo]}</td>
                        <td className="pdv-col-texto">{quando(item.inicio)}</td>
                        <td className="pdv-col-texto">{quando(item.fim)}</td>
                        <td className="pdv-col-num">{item.itens}</td>
                        <td className="pdv-col-num">{formatMoneyRs(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>
    </CadastroFrame>
  )
}

function ContagemAberta(props: {
  contagem: Contagem
  busca: string
  qtde: string
  achados: PdvProduct[]
  observacao: string
  ocupado: boolean
  erro: string
  aviso: string
  onBusca: (valor: string) => void
  onQtde: (valor: string) => void
  onProcurar: (event: FormEvent) => void
  onIncluir: (produto: PdvProduct) => void
  onMudar: (productId: string, valor: string) => void
  onTirar: (productId: string) => void
  onObservacao: (valor: string) => void
  onFinalizar: () => void
  onCancelar: () => void
  onVoltar: () => void
  buscaRef: { current: HTMLInputElement | null }
}) {
  const { contagem } = props
  const editavel = contagem.estado === "aberta"
  const rotuloQtde = contagem.tipo === "adicional" ? "Quantidade a adicionar" : contagem.tipo === "retirada" ? "Quantidade a retirar" : "Quantidade contada"
  return (
    <>
      <p className="pdv-cad-kicker">
        Contagem {contagem.code} · {TIPO[contagem.tipo]} · {ESTADO[contagem.estado]}
        {contagem.bloqueiaLoja ? " · loja bloqueada para venda" : " · loja em produção"}
      </p>
      <div className="pdv-cad-actions">
        <button className="pdv-cad-btn" type="button" onClick={props.onVoltar}>Voltar</button>
        {editavel ? <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={props.ocupado} onClick={props.onFinalizar}>Finalizar</button> : null}
        {editavel ? <button className="pdv-cad-btn pdv-cad-btn-red" type="button" disabled={props.ocupado} onClick={props.onCancelar}>Cancelar contagem</button> : null}
      </div>
      {props.erro ? <p className="pdv-cad-error">{props.erro}</p> : null}
      {props.aviso ? <p className="pdv-cad-kicker">{props.aviso}</p> : null}
      {editavel ? (
        <form className="pdv-cad-filters pdv-contagem-busca" onSubmit={props.onProcurar}>
          <label>
            Código ou nome
            <input ref={props.buscaRef} value={props.busca} onChange={(event) => props.onBusca(event.target.value)} />
          </label>
          <label>
            {rotuloQtde}
            <input value={props.qtde} onChange={(event) => props.onQtde(event.target.value)} inputMode="decimal" />
          </label>
          <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">Incluir</button>
        </form>
      ) : null}
      {props.achados.length > 1 ? (
        <div className="pdv-cad-table-wrap">
          <table className="pdv-cad-table">
            <tbody>
              {props.achados.map((produto) => (
                <tr key={produto.id}>
                  <td className="pdv-col-num">{produto.code}</td>
                  <td className="pdv-col-texto">{produto.name}</td>
                  <td className="pdv-col-num">
                    <button className="pdv-cad-btn" type="button" onClick={() => props.onIncluir(produto)}>Escolher</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="pdv-cad-table-wrap">
        <table className="pdv-cad-table">
          <thead>
            <tr>
              <th className="pdv-col-num">Código</th>
              <th className="pdv-col-texto">Produto</th>
              <th className="pdv-col-num">Estoque</th>
              <th className="pdv-col-num">Quantidade</th>
              <th className="pdv-col-num">Venda</th>
              {editavel ? <th className="pdv-col-num">Tirar</th> : null}
            </tr>
          </thead>
          <tbody>
            {contagem.lines.map((line) => (
              <tr key={line.productId}>
                <td className="pdv-col-num">{line.code || "—"}</td>
                <td className="pdv-col-texto">{line.name}</td>
                <td className="pdv-col-num">{line.stockBefore}</td>
                <td className="pdv-col-num">
                  {editavel ? (
                    <input
                      key={`${line.productId}-${line.qty}`}
                      defaultValue={String(line.qty)}
                      inputMode="decimal"
                      onBlur={(event) => props.onMudar(line.productId, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          event.currentTarget.blur()
                        }
                      }}
                      style={{ width: 72, textAlign: "center" }}
                    />
                  ) : line.qty}
                </td>
                <td className="pdv-col-num">{formatMoneyRs(line.qty * line.sale)}</td>
                {editavel ? (
                  <td className="pdv-col-num">
                    <button className="pdv-cad-btn pdv-cad-btn-red" type="button" onClick={() => props.onTirar(line.productId)}>Tirar</button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!contagem.lines.length ? <p className="pdv-cad-kicker">Nenhum produto nesta contagem.</p> : null}
      <p className="pdv-cad-kicker">
        Abriu: {contagem.abertoPor || "—"} · {quando(contagem.inicio)}
        {contagem.fim ? ` · Fechou: ${contagem.fechadoPor || "—"} · ${quando(contagem.fim)}` : ""}
      </p>
      {editavel ? (
        <label>
          Observação
          <input value={props.observacao} onChange={(event) => props.onObservacao(event.target.value)} />
        </label>
      ) : contagem.observacao ? <p className="pdv-cad-kicker">{contagem.observacao}</p> : null}
    </>
  )
}

export function RelatorioContagemEstoque() {
  const { storeId } = usePdvSession()
  const { pode, pronto } = usePodeContagem()
  const [lista, setLista] = useState<Contagem[]>([])
  const [inicio, setInicio] = useState("")
  const [fim, setFim] = useState("")
  const [estado, setEstado] = useState("Todos")
  const [erro, setErro] = useState("")
  const [buscou, setBuscou] = useState(false)

  const filtrada = useMemo(() => lista.filter((item) => {
    const dia = item.inicio.slice(0, 10)
    if (inicio && dia < inicio) return false
    if (fim && dia > fim) return false
    if (estado !== "Todos" && ESTADO[item.estado] !== estado) return false
    return true
  }), [lista, inicio, fim, estado])

  function buscar() {
    setErro("")
    api
      .get("/clients/contagens", { params: storeId ? { storeId } : {} })
      .then(({ data }) => {
        setLista((data.contagens || []) as Contagem[])
        setBuscou(true)
      })
      .catch((err) => {
        setLista([])
        setErro(parseError(err).friend || "Não foi possível carregar o relatório.")
      })
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1>RELATÓRIO CONTAGEM DE ESTOQUE</h1>
          {!pronto ? <p className="pdv-cad-kicker">Carregando…</p> : !pode ? <p className="pdv-cad-kicker">Supervisor ou diretor vê a contagem de estoque.</p> : (
            <>
              <form className="pdv-cad-filters pdv-contagem-relatorio" onSubmit={(event) => { event.preventDefault(); buscar() }}>
                <label>Data início<input type="date" value={inicio} onChange={(event) => setInicio(event.target.value)} /></label>
                <label>Data fim<input type="date" value={fim} onChange={(event) => setFim(event.target.value)} /></label>
                <label>
                  Estado
                  <select value={estado} onChange={(event) => setEstado(event.target.value)}>
                    <option>Todos</option>
                    <option>Aberta</option>
                    <option>Concluído</option>
                    <option>Cancelado</option>
                  </select>
                </label>
                <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">Buscar</button>
              </form>
              {erro ? <p className="pdv-cad-error">{erro}</p> : null}
              {buscou && !filtrada.length ? <p className="pdv-cad-kicker">Nenhuma contagem neste filtro.</p> : null}
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table">
                  <thead>
                    <tr>
                      <th className="pdv-col-num">Cod Contagem</th>
                      <th className="pdv-col-texto">Estado</th>
                      <th className="pdv-col-texto">Tipo</th>
                      <th className="pdv-col-texto">Data Início</th>
                      <th className="pdv-col-texto">Usuário</th>
                      <th className="pdv-col-num">Total Itens</th>
                      <th className="pdv-col-num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrada.map((item) => (
                      <tr key={item.id}>
                        <td className="pdv-col-num">{item.code}</td>
                        <td className="pdv-col-texto">{ESTADO[item.estado]}</td>
                        <td className="pdv-col-texto">{TIPO[item.tipo]}</td>
                        <td className="pdv-col-texto">{quando(item.inicio)}</td>
                        <td className="pdv-col-texto">{item.fechadoPor || item.abertoPor || "—"}</td>
                        <td className="pdv-col-num">{item.itens}</td>
                        <td className="pdv-col-num">{formatMoneyRs(item.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>
    </CadastroFrame>
  )
}
