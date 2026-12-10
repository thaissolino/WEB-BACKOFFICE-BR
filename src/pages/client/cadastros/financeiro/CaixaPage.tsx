import { FormEvent, useEffect, useMemo, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { CreditCard, KeyRound, Plus, RefreshCw, Settings, Users, X } from "lucide-react"
import { CadastroFrame } from "../CadastroShell"
import { FormRow } from "../catalog/FormBits"
import { getCatalog, createCatalog, listCatalog, updateCatalog } from "../catalog/catalogApi"
import { createLojaCaixa, deleteLojaCaixas, listLojaCaixas, updateLojaCaixa, type LojaCaixa } from "./caixaApi"
import { parseError } from "../../../../services/api"
import { avisarSalvo } from "../../avisoSalvo"
import { AtivoToggle } from "../produtos/QuickCadWindows"
import { usePdvSession } from "../../dashboard/PdvShell"

const TRANSF = ["Manual", "Automática", "Abertura de Caixa"]
const PRINTERS = ["Nenhuma", "Bematech", "Daruma"]

export default function CaixaPage() {
  const { storeId } = usePdvSession()
  const [rows, setRows] = useState<LojaCaixa[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [nome, setNome] = useState("")
  const [creating, setCreating] = useState(false)
  const [askDelete, setAskDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState("")
  const [gear, setGear] = useState<LojaCaixa | null>(null)
  const [payOptions, setPayOptions] = useState<string[]>([])
  const [userOptions, setUserOptions] = useState<string[]>([])
  const [gearPay, setGearPay] = useState<string[]>([])
  const [gearUsers, setGearUsers] = useState<string[]>([])
  const [gearModo, setGearModo] = useState<"finaliza" | "espera">("finaliza")
  const [gearPermitirTrocar, setGearPermitirTrocar] = useState(true)
  const [gearObrigarVendedor, setGearObrigarVendedor] = useState(true)
  const [gearSenha, setGearSenha] = useState("")
  const [gearSaving, setGearSaving] = useState(false)

  function load() {
    if (!storeId) {
      setRows([])
      return
    }
    listLojaCaixas(undefined, storeId)
      .then(setRows)
      .catch((err) => setError(parseError(err).friend || "Não foi possível carregar."))
  }

  useEffect(() => { load() }, [storeId])

  useEffect(() => {
    if (!askDelete && !gear) return
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !deleting && !gearSaving) {
        setAskDelete(false)
        setGear(null)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [askDelete, deleting, gear, gearSaving])

  function namesOf(value: unknown) {
    return Array.isArray(value) ? value.map((item) => String(item)).filter(Boolean) : []
  }

  async function openGear(item: LojaCaixa) {
    setGear(item)
    setGearPay(namesOf(item.payload.formasPagamento))
    setGearUsers(namesOf(item.payload.vendedores))
    setGearModo(item.payload.modo === "espera" ? "espera" : "finaliza")
    setGearPermitirTrocar(item.payload.permitirTrocarCaixa !== false)
    setGearObrigarVendedor(item.payload.obrigarVendedor !== false)
    setGearSenha(String(item.payload.senhaAcesso || ""))
    try {
      const [pays, users] = await Promise.all([
        listCatalog("payment", true),
        listCatalog("user", true),
      ])
      setPayOptions(pays.map((row) => row.name))
      setUserOptions(users.map((row) => row.name))
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível carregar formas e vendedores.")
    }
  }

  function toggleName(list: string[], name: string, setList: (next: string[]) => void) {
    setList(list.includes(name) ? list.filter((item) => item !== name) : [...list, name])
  }

  async function saveGear() {
    if (!gear || gearSaving) return
    setGearSaving(true)
    setError("")
    try {
      await patch(gear, {
        formasPagamento: gearPay,
        vendedores: gearUsers,
        obrigarVendedor: gearObrigarVendedor,
        modo: gearModo,
        permitirTrocarCaixa: gearPermitirTrocar,
        senhaAcesso: gearSenha.trim(),
      })
      avisarSalvo("Caixa salvo.")
      setGear(null)
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível salvar os parâmetros.")
    } finally {
      setGearSaving(false)
    }
  }

  function toggle(code: number) {
    setPicked((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]))
  }

  async function inactivateSelected() {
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
    if (!picked.length || deleting) return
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
    await updateLojaCaixa(item.code, { name: item.name, payload: { ...item.payload, ...payload }, active, storeId })
    load()
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault()
    const name = nome.trim()
    if (!name || creating || !storeId) return
    setCreating(true)
    setError("")
    try {
      await createLojaCaixa(name, storeId)
      avisarSalvo("Caixa criado.")
      setNome("")
      load()
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível criar o caixa.")
    } finally {
      setCreating(false)
    }
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-fin-caixa" aria-labelledby="pdv-caixa-cad">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <h1 id="pdv-caixa-cad">CAIXAS DA LOJA</h1>
          {error ? <p className="pdv-prod-status" role="alert">{error}</p> : null}
          <form className="pdv-cad-caixa-new" onSubmit={onCreate}>
            <input
              value={nome}
              onChange={(event) => setNome(event.target.value)}
              placeholder="Nome do caixa"
              aria-label="Nome do caixa"
              autoComplete="off"
            />
            <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={creating || !nome.trim()}>
              <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
              {creating ? "Criando..." : "Novo caixa"}
            </button>
            <button className="pdv-cad-btn" type="button" disabled={!picked.length} onClick={inactivateSelected}>
              Inativar selecionados
            </button>
            <button className="pdv-cad-btn" type="button" disabled={!picked.length} onClick={() => setAskDelete(true)}>
              Excluir selecionados
            </button>
          </form>
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos"
                      checked={rows.length > 0 && picked.length === rows.length}
                      onChange={(event) => setPicked(event.target.checked ? rows.map((item) => item.code) : [])}
                    />
                  </th>
                  <th>Parâmetros</th>
                  <th>Liberar PDV</th>
                  <th>Cod</th>
                  <th className="pdv-fin-nome">Nome</th>
                  <th>Gerar despesa</th>
                  <th>Transferência de saldo</th>
                  <th>Conferência na venda</th>
                  <th>Mostrar na venda</th>
                  <th>Impressora</th>
                  <th>Ativo</th>
                  <th>Atualizar</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={12}>Nenhum caixa nesta loja. Crie o primeiro acima.</td>
                  </tr>
                ) : null}
                {rows.map((item) => (
                  <tr key={item.code}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${item.name}`}
                        checked={picked.includes(item.code)}
                        onChange={() => toggle(item.code)}
                      />
                    </td>
                    <td>
                      <button className="pdv-cad-icon-btn" type="button" aria-label={`Parâmetros de ${item.name}`} onClick={() => openGear(item)}>
                        <Settings size={16} aria-hidden="true" />
                      </button>
                    </td>
                    <td><AtivoToggle value={Boolean(item.payload.liberarPdv ?? true)} onChange={(next) => patch(item, { liberarPdv: next })} /></td>
                    <td>{item.code}</td>
                    <td className="pdv-fin-nome">{item.name}</td>
                    <td><AtivoToggle value={Boolean(item.payload.gerarDespesa)} onChange={(next) => patch(item, { gerarDespesa: next })} /></td>
                    <td>
                      <select
                        value={String(item.payload.transferenciaSaldo || "Manual")}
                        onChange={(event) => patch(item, { transferenciaSaldo: event.target.value })}
                      >
                        {TRANSF.map((opt) => <option key={opt}>{opt}</option>)}
                      </select>
                    </td>
                    <td><AtivoToggle value={Boolean(item.payload.conferenciaVenda)} onChange={(next) => patch(item, { conferenciaVenda: next })} /></td>
                    <td><AtivoToggle value={Boolean(item.payload.mostrarVenda ?? true)} onChange={(next) => patch(item, { mostrarVenda: next })} /></td>
                    <td>
                      <select
                        value={String(item.payload.impressora || "Nenhuma")}
                        onChange={(event) => patch(item, { impressora: event.target.value })}
                      >
                        {PRINTERS.map((opt) => <option key={opt}>{opt}</option>)}
                      </select>
                    </td>
                    <td><AtivoToggle value={item.active} onChange={(next) => patch(item, {}, next)} /></td>
                    <td>
                      <button className="pdv-prod-gear" type="button" aria-label={`Atualizar ${item.name}`} onClick={() => patch(item, {})}>
                        <RefreshCw size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      {gear ? (
        <div className="pdv-caixa-confirm">
          <div
            className="pdv-caixa-confirm-card pdv-gear-card pdv-fin-caixa"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pdv-caixa-gear-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="pdv-gear-head">
              <span className="pdv-gear-mark" aria-hidden="true">
                <Settings size={18} />
              </span>
              <div className="pdv-gear-titles">
                <h2 id="pdv-caixa-gear-title">Parâmetros do caixa</h2>
                <p>{gear.name}</p>
              </div>
              <button className="pdv-cad-icon-btn pdv-gear-close" type="button" aria-label="Fechar" onClick={() => setGear(null)}>
                <X size={16} />
              </button>
            </header>
            <div className="pdv-gear-grid">
              <section className="pdv-gear-block">
                <div className="pdv-gear-block-head">
                  <CreditCard size={16} aria-hidden="true" />
                  <div>
                    <strong>Formas de pagamento</strong>
                    <p>Marque uma ou várias. Sem marca, o PDV libera todas.</p>
                  </div>
                  <span className="pdv-gear-count">{gearPay.length ? `${gearPay.length} marcada${gearPay.length === 1 ? "" : "s"}` : "Todas"}</span>
                </div>
                <div className="pdv-gear-list">
                  {[...new Set([...payOptions, ...gearPay])].length === 0 ? <span>Nenhuma forma cadastrada.</span> : null}
                  {[...new Set([...payOptions, ...gearPay])].map((name) => (
                    <label key={name} className={gearPay.includes(name) ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
                      <input
                        type="checkbox"
                        checked={gearPay.includes(name)}
                        onChange={() => toggleName(gearPay, name, setGearPay)}
                      />
                      {name}
                    </label>
                  ))}
                </div>
              </section>
              <section className="pdv-gear-block">
                <div className="pdv-gear-block-head">
                  <Users size={16} aria-hidden="true" />
                  <div>
                    <strong>Vendedores neste caixa</strong>
                    <p>Marque quem pode vender neste caixa.</p>
                  </div>
                  <span className="pdv-gear-count">{gearUsers.length ? `${gearUsers.length}` : "0"}</span>
                </div>
                <label className={gearObrigarVendedor ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
                  <input type="checkbox" checked={gearObrigarVendedor} onChange={(event) => setGearObrigarVendedor(event.target.checked)} />
                  Obrigar vendedor na venda
                </label>
                <div className="pdv-gear-list">
                  {[...new Set([...userOptions, ...gearUsers])].length === 0 ? <span>Nenhum usuário cadastrado.</span> : null}
                  {[...new Set([...userOptions, ...gearUsers])].map((name) => (
                    <label key={name} className={gearUsers.includes(name) ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
                      <input
                        type="checkbox"
                        checked={gearUsers.includes(name)}
                        onChange={() => toggleName(gearUsers, name, setGearUsers)}
                      />
                      {name}
                    </label>
                  ))}
                </div>
              </section>
              <fieldset className="pdv-gear-block">
                <legend className="pdv-gear-block-head">
                  <Settings size={16} aria-hidden="true" />
                  <strong>Baixa da venda</strong>
                </legend>
                <label className={gearModo === "finaliza" ? "pdv-gear-choice is-on" : "pdv-gear-choice"}>
                  <input type="radio" name="modo-caixa" checked={gearModo === "finaliza"} onChange={() => setGearModo("finaliza")} />
                  <span>
                    <b>Finaliza a venda</b>
                    Este caixa fecha o pedido na hora.
                  </span>
                </label>
                <label className={gearModo === "espera" ? "pdv-gear-choice is-on" : "pdv-gear-choice"}>
                  <input type="radio" name="modo-caixa" checked={gearModo === "espera"} onChange={() => setGearModo("espera")} />
                  <span>
                    <b>Vendas em aberto</b>
                    Este caixa só envia para vendas em aberto.
                  </span>
                </label>
              </fieldset>
              <fieldset className="pdv-gear-block">
                <legend className="pdv-gear-block-head">
                  <KeyRound size={16} aria-hidden="true" />
                  <strong>Acesso</strong>
                </legend>
                <label className={gearPermitirTrocar ? "pdv-gear-opt is-on" : "pdv-gear-opt"}>
                  <input type="checkbox" checked={gearPermitirTrocar} onChange={(event) => setGearPermitirTrocar(event.target.checked)} />
                  Permitir trocar de caixa no PDV
                </label>
                <label className="pdv-gear-field">
                  Senha para abrir o caixa (opcional)
                  <input value={gearSenha} onChange={(event) => setGearSenha(event.target.value)} autoComplete="new-password" placeholder="Deixe vazio para não exigir" />
                </label>
              </fieldset>
            </div>
            <div className="pdv-caixa-confirm-actions">
              <button className="pdv-cad-btn" type="button" disabled={gearSaving} onClick={() => setGear(null)}>Cancelar</button>
              <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={gearSaving} onClick={saveGear}>
                {gearSaving ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {askDelete ? (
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
