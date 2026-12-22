import { FormEvent, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { Plus, RefreshCw, Settings } from "lucide-react"
import { CaixaParametrosModal } from "./CaixaParametros"
import { CadastroFrame } from "../CadastroShell"
import { FormRow } from "../catalog/FormBits"
import { aquecerCatalogo, getCatalog, createCatalog, listCatalog, updateCatalog } from "../catalog/catalogApi"
import { caixasGuardados, deleteLojaCaixas, listLojaCaixas, updateLojaCaixa, type LojaCaixa } from "./caixaApi"
import { parseError } from "../../../../services/api"
import { avisarSalvo } from "../../avisoSalvo"
import { AtivoToggle } from "../produtos/QuickCadWindows"
import { usePdvSession } from "../../dashboard/PdvShell"
import { useCaixaPermissao } from "./useCaixaPermissao"

const TRANSF = ["Manual", "Automática", "Abertura de Caixa"]
const PRINTERS = ["Nenhuma", "Bematech", "Daruma"]

export default function CaixaPage() {
  const { storeId, stores } = usePdvSession()
  const { criar: podeCriar, editar: podeEditar, excluir: podeExcluir } = useCaixaPermissao()
  const veTodos = podeCriar || podeEditar || podeExcluir
  function nomeDaLoja(item: LojaCaixa) {
    const id = String(item.payload.storeId || "")
    return stores.find((loja) => loja.id === id)?.name || ""
  }
  const podeMarcar = podeEditar || podeExcluir
  const [rows, setRows] = useState<LojaCaixa[]>(() => (storeId ? caixasGuardados(undefined, storeId) || [] : []))
  const [picked, setPicked] = useState<number[]>([])
  const [nome, setNome] = useState("")
  const [criando, setCriando] = useState(false)
  const [askDelete, setAskDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState("")
  const [gear, setGear] = useState<LojaCaixa | null>(null)
  const lojaAtual = useRef(storeId)
  lojaAtual.current = storeId

  function load() {
    if (!storeId) {
      setRows([])
      return
    }
    const loja = storeId
    const guardados = caixasGuardados(undefined, loja)
    setRows(guardados || [])
    listLojaCaixas(undefined, loja)
      .then((items) => {
        if (lojaAtual.current !== loja) return
        setRows(items)
      })
      .catch((err) => setError(parseError(err).friend || "Não foi possível carregar."))
  }

  useEffect(() => { load() }, [storeId, veTodos])

  useEffect(() => {
    void aquecerCatalogo("user", true)
    void aquecerCatalogo("payment", true)
  }, [])

  useEffect(() => {
    if (!askDelete) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !deleting) setAskDelete(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [askDelete, deleting])

  function pedirExcluirGear() {
    if (!gear || !podeExcluir) return
    setPicked([gear.code])
    setGear(null)
    setAskDelete(true)
  }

  function toggle(code: number) {
    setPicked((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]))
  }

  async function inactivateSelected() {
    if (!podeEditar) return
    const chosen = rows.filter((item) => picked.includes(item.code))
    if (!chosen.length) return
    try {
      await Promise.all(chosen.map((item) => updateLojaCaixa(item.code, { name: item.name, payload: item.payload, active: false, storeId })))
      setPicked([])
      load()
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível inativar.")
    }
  }

  async function confirmDelete() {
    if (!podeExcluir || !picked.length || deleting) return
    setDeleting(true)
    setError("")
    try {
      await deleteLojaCaixas(picked, storeId)
      setPicked([])
      setAskDelete(false)
      load()
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível excluir.")
      setAskDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  async function patch(item: LojaCaixa, payload: Record<string, unknown>, active = item.active) {
    if (!podeEditar) return
    await updateLojaCaixa(item.code, { name: item.name, payload: { ...item.payload, ...payload }, active, storeId })
    load()
  }

  function abrirCriacao(event: FormEvent) {
    event.preventDefault()
    if (!podeCriar || !storeId) return
    setCriando(true)
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-fin-caixa" aria-labelledby="pdv-caixa-cad">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-caixa-cad">CAIXAS DA LOJA</h1>
          {error ? <p className="pdv-prod-status" role="alert">{error}</p> : null}
          {podeCriar || podeEditar || podeExcluir ? (
            <form className="pdv-cad-caixa-new" onSubmit={abrirCriacao}>
              {podeCriar ? (
                <>
                  <input
                    value={nome}
                    onChange={(event) => setNome(event.target.value.toLocaleUpperCase("pt-BR"))}
                    placeholder="Nome do caixa"
                    aria-label="Nome do caixa"
                    autoComplete="off"
                  />
                  <button className="pdv-cad-btn pdv-cad-btn-green" type="submit">
                    <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                    Novo caixa
                  </button>
                </>
              ) : null}
              {podeEditar ? (
                <button className="pdv-cad-btn" type="button" disabled={!picked.length} onClick={inactivateSelected}>
                  Inativar selecionados
                </button>
              ) : null}
              {podeExcluir ? (
                <button className="pdv-cad-btn pdv-cad-btn-red" type="button" disabled={!picked.length} onClick={() => setAskDelete(true)}>
                  Excluir selecionados
                </button>
              ) : null}
            </form>
          ) : null}
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  {podeMarcar ? (
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos"
                        checked={rows.length > 0 && picked.length === rows.length}
                        onChange={(event) => setPicked(event.target.checked ? rows.map((item) => item.code) : [])}
                      />
                    </th>
                  ) : null}
                  {podeEditar ? <th>Parâmetros</th> : null}
                  <th>Liberar PDV</th>
                  <th>Cod</th>
                  <th className="pdv-fin-nome">Nome</th>
                  {veTodos ? <th className="pdv-col-texto">Loja</th> : null}
                  <th>Gerar despesa</th>
                  <th>Transferência de saldo</th>
                  <th>Conferência na venda</th>
                  <th>Mostrar na venda</th>
                  <th>Impressora</th>
                  <th>Ativo</th>
                  {podeEditar ? <th>Atualizar</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={veTodos ? 13 : 12}>{podeCriar ? "Nenhum caixa nesta loja. Crie o primeiro acima." : "Nenhum caixa nesta loja."}</td>
                  </tr>
                ) : null}
                {rows.map((item) => (
                  <tr key={item.code}>
                    {podeMarcar ? (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar ${item.name}`}
                          checked={picked.includes(item.code)}
                          onChange={() => toggle(item.code)}
                        />
                      </td>
                    ) : null}
                    {podeEditar ? (
                      <td>
                        <button className="pdv-cad-icon-btn" type="button" aria-label={`Parâmetros de ${item.name}`} onClick={() => { setCriando(false); setGear(item) }}>
                          <Settings size={16} aria-hidden="true" />
                        </button>
                      </td>
                    ) : null}
                    <td>{podeEditar ? <AtivoToggle value={Boolean(item.payload.liberarPdv ?? true)} onChange={(next) => patch(item, { liberarPdv: next })} /> : (item.payload.liberarPdv ?? true) ? "Sim" : "Não"}</td>
                    <td>{item.code}</td>
                    <td className="pdv-fin-nome">{item.name.toLocaleUpperCase("pt-BR")}</td>
                    {veTodos ? <td className="pdv-col-texto">{nomeDaLoja(item)}</td> : null}
                    <td>{podeEditar ? <AtivoToggle value={Boolean(item.payload.gerarDespesa)} onChange={(next) => patch(item, { gerarDespesa: next })} /> : item.payload.gerarDespesa ? "Sim" : "Não"}</td>
                    <td>
                      {podeEditar ? (
                        <select
                          value={String(item.payload.transferenciaSaldo || "Manual")}
                          onChange={(event) => patch(item, { transferenciaSaldo: event.target.value })}
                        >
                          {TRANSF.map((opt) => <option key={opt}>{opt}</option>)}
                        </select>
                      ) : String(item.payload.transferenciaSaldo || "Manual")}
                    </td>
                    <td>{podeEditar ? <AtivoToggle value={Boolean(item.payload.conferenciaVenda)} onChange={(next) => patch(item, { conferenciaVenda: next })} /> : item.payload.conferenciaVenda ? "Sim" : "Não"}</td>
                    <td>{podeEditar ? <AtivoToggle value={Boolean(item.payload.mostrarVenda ?? true)} onChange={(next) => patch(item, { mostrarVenda: next })} /> : (item.payload.mostrarVenda ?? true) ? "Sim" : "Não"}</td>
                    <td>
                      {podeEditar ? (
                        <select
                          value={String(item.payload.impressora || "Nenhuma")}
                          onChange={(event) => patch(item, { impressora: event.target.value })}
                        >
                          {PRINTERS.map((opt) => <option key={opt}>{opt}</option>)}
                        </select>
                      ) : String(item.payload.impressora || "Nenhuma")}
                    </td>
                    <td>{podeEditar ? <AtivoToggle value={item.active} onChange={(next) => patch(item, {}, next)} /> : item.active ? "Sim" : "Não"}</td>
                    {podeEditar ? (
                      <td>
                        <button className="pdv-prod-gear" type="button" aria-label={`Atualizar ${item.name}`} onClick={() => patch(item, {})}>
                          <RefreshCw size={15} aria-hidden="true" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      {(gear && podeEditar) || (criando && podeCriar) ? (
        <CaixaParametrosModal
          mode={gear ? "editar" : "criar"}
          caixa={gear}
          nomeInicial={nome}
          storeId={storeId}
          onClose={() => { setGear(null); setCriando(false) }}
          onSaved={() => {
            avisarSalvo(gear ? "Caixa salvo." : "Caixa criado.")
            setNome("")
            setGear(null)
            setCriando(false)
            load()
          }}
          onExcluir={gear && podeExcluir ? pedirExcluirGear : undefined}
        />
      ) : null}
      {askDelete && podeExcluir ? (
        <div className="pdv-caixa-confirm" onClick={() => { if (!deleting) setAskDelete(false) }}>
          <div
            className="pdv-caixa-confirm-card"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pdv-caixa-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="pdv-caixa-confirm-title">
              {picked.length === 1 ? "Excluir este caixa?" : `Excluir ${picked.length} caixas?`}
            </h2>
            <p>Essa exclusão vale só para esta loja.</p>
            <ul>
              {rows.filter((item) => picked.includes(item.code)).map((item) => (
                <li key={item.code}>
                  <span>{item.name}</span>
                  <b>{item.code}</b>
                </li>
              ))}
            </ul>
            <div className="pdv-caixa-confirm-actions">
              <button className="pdv-cad-btn" type="button" disabled={deleting} onClick={() => setAskDelete(false)}>
                Cancelar
              </button>
              <button className="pdv-cad-btn pdv-cad-btn-red" type="button" disabled={deleting} onClick={confirmDelete}>
                {deleting ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </CadastroFrame>
  )
}

type ContaPlano = { codigo: string; nome: string }

function lerContas(payload: Record<string, unknown>): ContaPlano[] {
  const raw = payload.contas
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const codigo = String((item as { codigo?: unknown }).codigo ?? "").trim()
    const nomeConta = String((item as { nome?: unknown }).nome ?? "").trim()
    if (!nomeConta) return []
    return [{ codigo, nome: nomeConta }]
  })
}

export function PlanoContaForm() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const listPath = pathname.startsWith("/gestao/") ? "/gestao/cadastro/financeiro/plano-conta" : "/client/financeiro/plano-conta"
  const [params] = useSearchParams()
  const editId = Number(params.get("id") || 0)
  const [nome, setNome] = useState("")
  const [ordem, setOrdem] = useState("")
  const [descricao, setDescricao] = useState("")
  const [grupo, setGrupo] = useState("")
  const [contas, setContas] = useState<ContaPlano[]>([])
  const [contasProntas, setContasProntas] = useState(!editId)
  const [novoNome, setNovoNome] = useState("")
  const [teto, setTeto] = useState(0)
  const [tetoPronto, setTetoPronto] = useState(false)
  const [busca, setBusca] = useState("")
  const [status, setStatus] = useState("")

  useEffect(() => {
    listCatalog("account_plan")
      .then((rows) => {
        let max = 0
        for (const row of rows) {
          for (const conta of lerContas(row.payload)) {
            const n = Number(conta.codigo)
            if (Number.isInteger(n) && n > max) max = n
          }
        }
        setTeto(max)
        setTetoPronto(true)
      })
      .catch(() => setTetoPronto(true))
  }, [])

  useEffect(() => {
    if (!editId) return
    getCatalog("account_plan", editId).then((item) => {
      setNome(item.name)
      setOrdem(String(item.payload.ordem ?? ""))
      setDescricao(String(item.payload.descricao ?? ""))
      setGrupo(String(item.payload.grupo ?? ""))
      setContas(lerContas(item.payload))
      setContasProntas(true)
    }).catch(() => setStatus("Não foi possível carregar."))
  }, [editId])

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (!q) return contas
    return contas.filter((conta) => `${conta.codigo} ${conta.nome}`.toLowerCase().includes(q))
  }, [busca, contas])

  function payloadDoCentro(lista: ContaPlano[]) {
    return {
      ordem,
      descricao,
      ...(grupo ? { grupo } : {}),
      ...(contasProntas ? { contas: lista } : {}),
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!nome.trim()) {
      setStatus("Informe o centro de custo.")
      return
    }
    try {
      const payload = payloadDoCentro(contas)
      if (editId) await updateCatalog("account_plan", editId, { name: nome, payload })
      else await createCatalog("account_plan", { name: nome, payload })
      avisarSalvo("Centro de custo salvo.")
      navigate(listPath)
    } catch (err) {
      const parsed = parseError(err)
      setStatus(parsed.friend || parsed.message || "Não foi possível salvar.")
    }
  }

  function maiorCodigo(lista: ContaPlano[]) {
    let max = teto
    for (const conta of lista) {
      const n = Number(conta.codigo)
      if (Number.isInteger(n) && n > max) max = n
    }
    return max
  }

  async function incluirConta() {
    const nomeConta = novoNome.trim()
    if (!nomeConta) {
      setStatus("Informe o nome da conta.")
      return
    }
    if (!tetoPronto) {
      setStatus("Aguarde o próximo código.")
      return
    }
    const codigo = String(maiorCodigo(contas) + 1)
    const proximas = [...contas, { codigo, nome: nomeConta }]
    setContas(proximas)
    setTeto(Number(codigo))
    setNovoNome("")
    setStatus("")
    if (!editId || !contasProntas) return
    try {
      await updateCatalog("account_plan", editId, { name: nome.trim() || nomeConta, payload: payloadDoCentro(proximas) })
      avisarSalvo("Conta incluída.")
    } catch (err) {
      const parsed = parseError(err)
      setStatus(parsed.friend || parsed.message || "Não foi possível incluir a conta.")
    }
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page" aria-labelledby="pdv-plano-form">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-plano-form">CADASTRAR CENTRO DE CUSTO</h1>
          <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate(listPath)}>
            Voltar
          </button>
          <form className="pdv-cad-form" onSubmit={onSubmit}>
            <div className="pdv-cad-form-bar">Cadastrar Centro de Custo</div>
            <FormRow label="Centro de Custo">
              <input value={nome} onChange={(event) => setNome(event.target.value)} autoComplete="off" />
            </FormRow>
            <FormRow label="Ordem">
              <input value={ordem} onChange={(event) => setOrdem(event.target.value)} autoComplete="off" />
            </FormRow>
            <FormRow label="Descrição Interna">
              <textarea rows={4} value={descricao} onChange={(event) => setDescricao(event.target.value)} />
            </FormRow>
            <div className="pdv-plano-contas">
              <h2>Plano de contas</h2>
              <p>{contas.length ? `${contas.length} contas neste centro.` : "Nenhuma conta neste centro."}</p>
              <label className="pdv-plano-busca">
                Cod Despesa
                <input value={busca} onChange={(event) => setBusca(event.target.value)} autoComplete="off" placeholder="Código ou nome" />
              </label>
              <div className="pdv-cad-table-wrap">
                <table className="pdv-cad-table">
                  <thead>
                    <tr>
                      <th>Cod Despesa</th>
                      <th>Nome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map((conta) => (
                      <tr key={`${conta.codigo}-${conta.nome}`}>
                        <td>{conta.codigo}</td>
                        <td>{conta.nome}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pdv-plano-add">
                <p className="pdv-plano-seq">Código {tetoPronto ? maiorCodigo(contas) + 1 : "…"}</p>
                <label>
                  Nome
                  <input name="nome" value={novoNome} onChange={(event) => setNovoNome(event.target.value)} autoComplete="off" />
                </label>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="button" onClick={() => void incluirConta()}>
                  Incluir conta
                </button>
              </div>
            </div>
            {status ? <p className="pdv-prod-status" role="status">{status}</p> : null}
            <div className="pdv-cad-form-go">
              <button className="pdv-cad-btn pdv-cad-btn-green" type="submit">
                <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                Cadastrar
              </button>
            </div>
          </form>
        </div>
      </section>
    </CadastroFrame>
  )
}
