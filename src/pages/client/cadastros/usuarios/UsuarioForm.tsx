import { FormEvent, useEffect, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { Plus } from "lucide-react"
import CadastroShell from "../CadastroShell"
import { RadioSimNao } from "../catalog/FormBits"
import { createCatalog, getCatalog, listCatalog, updateCatalog } from "../catalog/catalogApi"
import { api, parseError } from "../../../../services/api"
import { avisarSalvo } from "../../avisoSalvo"
import { formatPhoneBr } from "../../../../utils/brMasks"
import { usePdvSession } from "../../dashboard/PdvShell"

const EMPTY = {
  nome: "",
  usuario: "",
  senha: "",
  apelido: "",
  email: "",
  celular: "",
  telefone: "",
  loja: "",
  grupo: "",
  cep: "",
  endereco: "",
  complemento: "",
  bairro: "",
  cidade: "",
  uf: "SP",
  rg: "",
  cpf: "",
  operadorCaixa: [] as string[],
  vendedorCaixa: [] as string[],
  filiais: [] as string[],
  notificaEmail: false,
  inativarSemLogar: false,
}

export default function UsuarioForm() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const editId = Number(params.get("id") || 0)
  const { stores, storeName } = usePdvSession()
  const [form, setForm] = useState({ ...EMPTY, loja: storeName })
  const [groups, setGroups] = useState<{ code: number; name: string }[]>([])
  const [caixas, setCaixas] = useState<{ code: number; name: string }[]>([])
  const [status, setStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const [enviarSenha, setEnviarSenha] = useState(false)

  useEffect(() => {
    listCatalog("group", true).then((rows) => setGroups(rows.map((item) => ({ code: item.code, name: item.name })))).catch(() => setGroups([]))
    listCatalog("cash_register", true).then((rows) => setCaixas(rows.map((item) => ({ code: item.code, name: item.name })))).catch(() => setCaixas([]))
  }, [])

  useEffect(() => {
    if (editId || !stores.length) return
    setForm((current) => {
      if (current.loja && stores.some((store) => store.name === current.loja)) return current
      const chosen = stores.find((store) => store.name === storeName) || stores[0]
      return chosen ? { ...current, loja: chosen.name } : current
    })
  }, [editId, storeName, stores])

  useEffect(() => {
    if (!editId) return
    getCatalog("user", editId)
      .then((item) => {
        setForm({
          ...EMPTY,
          nome: item.name,
          usuario: String(item.payload.usuario ?? ""),
          senha: "",
          apelido: String(item.payload.apelido ?? ""),
          email: String(item.payload.email ?? ""),
          celular: String(item.payload.celular ?? ""),
          telefone: String(item.payload.telefone ?? ""),
          loja: String(item.payload.loja ?? storeName),
          grupo: String(item.payload.grupo ?? ""),
          cep: String(item.payload.cep ?? ""),
          endereco: String(item.payload.endereco ?? ""),
          complemento: String(item.payload.complemento ?? ""),
          bairro: String(item.payload.bairro ?? ""),
          cidade: String(item.payload.cidade ?? ""),
          uf: String(item.payload.uf ?? "SP"),
          rg: String(item.payload.rg ?? ""),
          cpf: String(item.payload.cpf ?? ""),
          operadorCaixa: Array.isArray(item.payload.operadorCaixa) ? (item.payload.operadorCaixa as string[]) : [],
          vendedorCaixa: Array.isArray(item.payload.vendedorCaixa) ? (item.payload.vendedorCaixa as string[]) : [],
          filiais: Array.isArray(item.payload.filiais) ? (item.payload.filiais as string[]) : [],
          notificaEmail: Boolean(item.payload.notificaEmail),
          inativarSemLogar: Boolean(item.payload.inativarSemLogar),
        })
      })
      .catch(() => setStatus("Não foi possível carregar o usuário."))
  }, [editId, storeName])

  function toggleList(key: "operadorCaixa" | "vendedorCaixa" | "filiais", value: string) {
    setForm((current) => {
      const has = current[key].includes(value)
      return { ...current, [key]: has ? current[key].filter((item) => item !== value) : [...current[key], value] }
    })
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const faltando = [
      !form.usuario.trim() ? "usuário" : "",
      !editId && !enviarSenha && form.senha.trim().length < 6 ? "senha com 6 caracteres ou mais" : "",
      !form.loja ? "loja" : "",
      !form.grupo ? "grupo de acesso" : "",
      enviarSenha && !form.email.trim() ? "e-mail para enviar a senha" : "",
    ].filter(Boolean)
    if (faltando.length) {
      setStatus(`Preencha: ${faltando.join(", ")}.`)
      return
    }
    setSaving(true)
    setStatus("")
    const nome = form.nome.trim() || form.usuario.trim()
    const { senha, ...rest } = form
    const payload: Record<string, unknown> = { ...rest, nome }
    const store = stores.find((item) => item.name === form.loja)
    if (store?.id) payload.storeId = store.id
    if (senha.trim()) payload.senha = senha.trim()
    try {
      const saved = editId
        ? await updateCatalog("user", editId, { name: nome, payload, active: true })
        : await createCatalog("user", { name: nome, payload, active: true })
      if (enviarSenha) {
        try {
          await api.post(`/clients/catalog/user/${saved.code}/senha`)
        } catch (err) {
          const parsed = parseError(err)
          avisarSalvo("Usuário salvo. O e-mail da senha não saiu.")
          setStatus(parsed.friend || parsed.message || "Usuário salvo. O e-mail da senha não saiu.")
          navigate("/client/usuarios")
          return
        }
      }
      avisarSalvo("Usuário salvo.")
      navigate("/client/usuarios")
    } catch (err) {
      const parsed = parseError(err)
      setStatus(parsed.friend || parsed.message || "Não foi possível salvar.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="pdv-user-form">
        <div className="pdv-cad-sheet cli-edit">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate("/client/usuarios")}>
              Voltar
            </button>
            <h1 id="pdv-user-form">{editId ? "ATUALIZAR USUÁRIO" : "CADASTRAR USUÁRIO"}</h1>
          </div>
          {status ? <p className="pdv-cad-error" role="status">{status}</p> : null}
          <form className="cli-edit-scroll" onSubmit={onSubmit}>
            <fieldset>
              <legend>Acesso</legend>
              <div className="cli-edit-grid">
                <label>
                  Usuário *
                  <input value={form.usuario} onChange={(event) => setForm((current) => ({ ...current, usuario: event.target.value }))} autoComplete="off" autoFocus={!editId} />
                </label>
                <label>
                  Senha{editId || enviarSenha ? "" : " *"}
                  <input type="password" value={form.senha} onChange={(event) => setForm((current) => ({ ...current, senha: event.target.value }))} autoComplete="new-password" placeholder={editId ? "Em branco mantém a atual" : undefined} />
                </label>
                <label>
                  Grupo de acesso *
                  <select value={form.grupo} onChange={(event) => setForm((current) => ({ ...current, grupo: event.target.value }))}>
                    <option value="">Selecione</option>
                    {groups.map((group) => (
                      <option key={group.code} value={group.name}>{group.name.toLocaleUpperCase("pt-BR")}</option>
                    ))}
                  </select>
                </label>
                <div className="cli-edit-span">
                  <span className="cli-edit-label">Loja *</span>
                  <fieldset className="cli-edit-radios">
                    <legend className="pdv-sr">Loja</legend>
                    {stores.map((store) => (
                      <label key={store.id}>
                        <input type="radio" name="loja" checked={form.loja === store.name} onChange={() => setForm((current) => ({ ...current, loja: store.name }))} />
                        {store.name}
                      </label>
                    ))}
                  </fieldset>
                </div>
                <label className="cli-edit-span">
                  <span className="cli-edit-check">
                    <input type="checkbox" checked={enviarSenha} onChange={(event) => setEnviarSenha(event.target.checked)} />
                    Enviar senha para o e-mail e pedir troca no primeiro acesso
                  </span>
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend>Dados</legend>
              <div className="cli-edit-grid">
                <label className="cli-edit-span">
                  Nome
                  <input value={form.nome} onChange={(event) => setForm((current) => ({ ...current, nome: event.target.value.toLocaleUpperCase("pt-BR") }))} autoComplete="off" />
                </label>
                <label>
                  Apelido
                  <input value={form.apelido} onChange={(event) => setForm((current) => ({ ...current, apelido: event.target.value.toLocaleUpperCase("pt-BR") }))} autoComplete="off" />
                </label>
                <label>
                  E-mail
                  <input value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} autoComplete="off" />
                </label>
                <label>
                  Celular
                  <input value={form.celular} onChange={(event) => setForm((current) => ({ ...current, celular: formatPhoneBr(event.target.value) }))} autoComplete="off" inputMode="tel" />
                </label>
                <label>
                  Telefone
                  <input value={form.telefone} onChange={(event) => setForm((current) => ({ ...current, telefone: formatPhoneBr(event.target.value) }))} autoComplete="off" inputMode="tel" />
                </label>
                <label>
                  CPF
                  <input value={form.cpf} onChange={(event) => setForm({ ...form, cpf: event.target.value })} autoComplete="off" />
                </label>
                <label>
                  RG
                  <input value={form.rg} onChange={(event) => setForm({ ...form, rg: event.target.value })} autoComplete="off" />
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend>Endereço</legend>
              <div className="cli-edit-grid">
                <label>
                  CEP
                  <input value={form.cep} onChange={(event) => setForm({ ...form, cep: event.target.value })} autoComplete="off" />
                </label>
                <label className="cli-edit-span">
                  Endereço
                  <input value={form.endereco} onChange={(event) => setForm({ ...form, endereco: event.target.value })} autoComplete="off" />
                </label>
                <label>
                  Número / complemento
                  <input value={form.complemento} onChange={(event) => setForm({ ...form, complemento: event.target.value })} autoComplete="off" />
                </label>
                <label>
                  Bairro
                  <input value={form.bairro} onChange={(event) => setForm({ ...form, bairro: event.target.value })} autoComplete="off" />
                </label>
                <label>
                  Cidade
                  <input value={form.cidade} onChange={(event) => setForm({ ...form, cidade: event.target.value })} autoComplete="off" />
                </label>
                <label>
                  UF
                  <input value={form.uf} onChange={(event) => setForm({ ...form, uf: event.target.value.toLocaleUpperCase("pt-BR").slice(0, 2) })} autoComplete="off" />
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend>Caixa</legend>
              <div className="cli-edit-grid">
                <label>
                  Operador de caixa
                  <select multiple value={form.operadorCaixa} onChange={(event) => setForm({ ...form, operadorCaixa: Array.from(event.target.selectedOptions).map((opt) => opt.value) })}>
                    {caixas.map((caixa) => (
                      <option key={caixa.code} value={caixa.name}>{caixa.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Vendedor no caixa
                  <select multiple value={form.vendedorCaixa} onChange={(event) => setForm({ ...form, vendedorCaixa: Array.from(event.target.selectedOptions).map((opt) => opt.value) })}>
                    {caixas.map((caixa) => (
                      <option key={`v-${caixa.code}`} value={caixa.name}>{caixa.name}</option>
                    ))}
                  </select>
                </label>
                <div className="cli-edit-span">
                  <span className="cli-edit-label">Filiais</span>
                  <div className="pdv-cad-check-grid">
                    {stores.map((store) => (
                      <label key={store.id}>
                        <input type="checkbox" checked={form.filiais.includes(store.name)} onChange={() => toggleList("filiais", store.name)} />
                        {store.name}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="cli-edit-label">Recebe notificação por e-mail</span>
                  <RadioSimNao name="notificaEmail" value={form.notificaEmail} onChange={(next) => setForm({ ...form, notificaEmail: next })} />
                </div>
                <div>
                  <span className="cli-edit-label">Inativar por tempo sem logar</span>
                  <RadioSimNao name="inativarSemLogar" value={form.inativarSemLogar} onChange={(next) => setForm({ ...form, inativarSemLogar: next })} />
                </div>
              </div>
            </fieldset>

            <div className="cli-edit-save">
              <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={saving}>
                <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                {saving ? "Salvando..." : editId ? "Atualizar" : "Cadastrar"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </CadastroShell>
  )
}
