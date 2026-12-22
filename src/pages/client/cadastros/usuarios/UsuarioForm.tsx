import { FormEvent, useEffect, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import CadastroShell from "../CadastroShell"
import { RadioSimNao } from "../catalog/FormBits"
import { UFS } from "../clientes/types"
import { catalogoPronto, createCatalog, getCatalog, listCatalog, updateCatalog } from "../catalog/catalogApi"
import { listLojaCaixas } from "../financeiro/caixaApi"
import { api, parseError } from "../../../../services/api"
import { avisarSalvo } from "../../avisoSalvo"
import { formatCep, formatPhoneBr } from "../../../../utils/brMasks"
import { buscarEnderecoPorCep } from "../../../../utils/buscarCep"
import { usePdvSession } from "../../dashboard/PdvShell"

function grupoVendedor(nome: string) {
  return nome.trim().toLocaleLowerCase("pt-BR").includes("vendedor")
}

function tomDoGrupo(nome: string) {
  const texto = nome.trim().toLocaleUpperCase("pt-BR")
  if (texto === "DIRETOR") return "diretor"
  if (texto === "SUPERVISOR") return "supervisor"
  if (texto.includes("GERENTE")) return "gerente"
  if (texto === "ADMINISTRATIVO") return "admin"
  if (texto === "CAIXA") return "caixa"
  if (texto.includes("VENDEDOR")) return "vendedor"
  return "outro"
}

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
  foto: "",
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

export default function UsuarioForm() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const editId = Number(params.get("id") || 0)
  const { stores, storeName, storeId } = usePdvSession()
  const [form, setForm] = useState({ ...EMPTY, loja: storeName })
  const cadastroLoja = useRef({ storeId: "", loja: "" })
  const [groups, setGroups] = useState<{ code: number; name: string }[]>(() =>
    (catalogoPronto("group", true) || []).map((item) => ({ code: item.code, name: item.name })),
  )
  const [caixas, setCaixas] = useState<{ code: number; name: string }[]>(() =>
    (catalogoPronto("cash_register", true) || []).map((item) => ({ code: item.code, name: item.name })),
  )
  const [status, setStatus] = useState("")
  const [saving, setSaving] = useState(false)
  const [enviarSenha, setEnviarSenha] = useState(false)
  const [loginAberto, setLoginAberto] = useState(false)
  const [cepMsg, setCepMsg] = useState("")
  const cepBusca = useRef("")
  const usuarioRef = useRef<HTMLInputElement>(null)
  const vendedor = grupoVendedor(form.grupo)
  const acessoLiberado = Boolean(form.grupo) && (!vendedor || loginAberto)

  async function aoDigitarCep(value: string) {
    const cep = formatCep(value)
    setForm((current) => ({ ...current, cep }))
    const digits = cep.replace(/\D/g, "")
    if (digits.length !== 8 || digits === cepBusca.current) return
    cepBusca.current = digits
    setCepMsg("Buscando endereço...")
    const achou = await buscarEnderecoPorCep(digits)
    if (!achou) {
      cepBusca.current = ""
      setCepMsg("CEP não encontrado.")
      return
    }
    setForm((current) => ({
      ...current,
      cep,
      endereco: achou.parcial ? current.endereco : achou.address || current.endereco,
      bairro: achou.parcial ? current.bairro || achou.neighborhood : achou.neighborhood || current.bairro,
      cidade: achou.parcial ? current.cidade || achou.city : achou.city || current.cidade,
      uf: achou.state || current.uf,
    }))
    setCepMsg(achou.address && !achou.parcial ? "Endereço preenchido pelo CEP. Informe o número." : "Cidade e UF preenchidas pelo CEP. Informe a rua e o número.")
  }

  useEffect(() => {
    listCatalog("group", true).then((rows) => setGroups(rows.map((item) => ({ code: item.code, name: item.name })))).catch(() => undefined)
    const catalogo = listCatalog("cash_register", true).then((rows) => rows.map((item) => ({ code: item.code, name: item.name })))
    const loja = listLojaCaixas(true, storeId || undefined).then((rows) => rows.map((item) => ({ code: item.code, name: item.name })))
    Promise.all([catalogo, loja])
      .then(([doCatalogo, daLoja]) => setCaixas(daLoja.length ? daLoja : doCatalogo))
      .catch(() => undefined)
  }, [storeId])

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
        const lojaId = String(item.payload.storeId ?? "")
        const lojaNome = stores.find((store) => store.id === lojaId)?.name
          || String(item.payload.loja ?? storeName).split(",")[0].trim()
          || storeName
        cadastroLoja.current = {
          storeId: lojaId,
          loja: lojaNome,
        }
        setForm({
          ...EMPTY,
          nome: item.name,
          usuario: String(item.payload.usuario ?? ""),
          senha: "",
          apelido: String(item.payload.apelido ?? ""),
          email: String(item.payload.email ?? ""),
          celular: String(item.payload.celular ?? ""),
          telefone: String(item.payload.telefone ?? ""),
          loja: lojaNome,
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
          foto: String(item.payload.foto ?? ""),
        })
        const grupo = String(item.payload.grupo ?? "")
        const usuario = String(item.payload.usuario ?? "")
        setLoginAberto(!grupoVendedor(grupo) || Boolean(usuario.trim()))
      })
      .catch(() => setStatus("Não foi possível carregar o usuário."))
  }, [editId, storeName, stores])

  function toggleList(key: "operadorCaixa" | "vendedorCaixa" | "filiais", value: string) {
    setForm((current) => {
      const has = current[key].includes(value)
      return { ...current, [key]: has ? current[key].filter((item) => item !== value) : [...current[key], value] }
    })
  }

  function escolherGrupo(nome: string) {
    setForm((current) => ({ ...current, grupo: nome }))
    setLoginAberto(grupoVendedor(nome) ? Boolean(form.usuario.trim()) : true)
    setStatus("")
  }

  function liberarAcesso() {
    setLoginAberto(true)
    window.setTimeout(() => usuarioRef.current?.focus(), 0)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const querLogin = acessoLiberado && (!vendedor || Boolean(form.usuario.trim() || form.senha.trim() || enviarSenha))
    const faltando = [
      !form.grupo ? "grupo de acesso" : "",
      !form.loja ? "loja" : "",
      vendedor && !form.nome.trim() ? "nome" : "",
      querLogin && !form.usuario.trim() ? "usuário" : "",
      querLogin && !editId && !enviarSenha && form.senha.trim().length < 6 ? "senha com 6 caracteres ou mais" : "",
      querLogin && vendedor && !form.email.trim() ? "e-mail para o acesso" : "",
      enviarSenha && !form.email.trim() ? "e-mail para enviar a senha" : "",
    ].filter(Boolean)
    if (faltando.length) {
      setStatus(`Preencha: ${faltando.join(", ")}.`)
      return
    }
    setSaving(true)
    setStatus("")
    const semLogin = vendedor && !querLogin
    const nome = form.nome.trim() || (semLogin ? "" : form.usuario.trim())
    const { senha, ...rest } = form
    const payload: Record<string, unknown> = {
      ...rest,
      nome,
      usuario: semLogin ? "" : form.usuario.trim(),
    }
    if (editId && cadastroLoja.current.storeId) {
      payload.storeId = cadastroLoja.current.storeId
      payload.loja = cadastroLoja.current.loja || form.loja
    } else {
      const store = stores.find((item) => item.name === form.loja)
      if (store?.id) payload.storeId = store.id
    }
    if (!semLogin && senha.trim()) payload.senha = senha.trim()
    try {
      const saved = editId
        ? await updateCatalog("user", editId, { name: nome, payload, active: true })
        : await createCatalog("user", { name: nome, payload, active: true })
      if (!semLogin && enviarSenha) {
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
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista cli-user-page" aria-labelledby="pdv-user-form">
        <div className="pdv-cad-sheet cli-edit">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate("/client/usuarios")}>
              Voltar
            </button>
            <h1 id="pdv-user-form">{editId ? "ATUALIZAR USUÁRIO" : "CADASTRAR USUÁRIO"}</h1>
          </div>
          {status ? <p className="pdv-cad-error" role="status">{status}</p> : null}
          <form className="cli-edit-scroll" onSubmit={onSubmit}>
            <fieldset className="cli-bloco-grupo">
              <legend>Grupo de acesso</legend>
              <p className="cli-user-dica">Escolha o grupo desta pessoa. No vendedor, o acesso começa fechado.</p>
              <div className="cli-user-grupos" role="radiogroup" aria-label="Grupo de acesso">
                {groups.map((group) => {
                  const marcado = form.grupo === group.name
                  return (
                    <button
                      key={group.code}
                      className={`cli-user-grupo-btn ${tomDoGrupo(group.name)}${marcado ? " is-on" : ""}`}
                      type="button"
                      role="radio"
                      aria-checked={marcado}
                      onClick={() => escolherGrupo(group.name)}
                    >
                      {group.name.toLocaleUpperCase("pt-BR")}
                    </button>
                  )
                })}
              </div>
            </fieldset>

            <fieldset className="cli-bloco-acesso">
              <legend>Acesso</legend>
              {vendedor && !loginAberto ? (
                <button className="cli-user-lock" type="button" onDoubleClick={liberarAcesso}>
                  <strong>Acesso fechado</strong>
                  <span>Este vendedor entra na venda pelo nome. Usuário e senha não são obrigatórios.</span>
                  <em>Dois cliques para liberar o acesso.</em>
                </button>
              ) : (
                <div className="cli-edit-grid">
                  {vendedor ? <p className="cli-edit-span cli-user-dica">Acesso liberado. Preencha só se esta pessoa for entrar no sistema.</p> : null}
                  <label>
                    Usuário{vendedor ? "" : " *"}
                    <input ref={usuarioRef} value={form.usuario} onChange={(event) => setForm((current) => ({ ...current, usuario: event.target.value }))} autoComplete="off" />
                  </label>
                  <label>
                    Senha{vendedor || editId || enviarSenha ? "" : " *"}
                    <input type="password" value={form.senha} onChange={(event) => setForm((current) => ({ ...current, senha: event.target.value }))} autoComplete="new-password" placeholder={editId ? "Em branco mantém a atual" : vendedor ? "Opcional" : undefined} />
                  </label>
                  <div className="cli-edit-span">
                    <span className="cli-edit-label">Loja *</span>
                    <fieldset className="cli-edit-radios">
                      <legend className="pdv-sr">Loja</legend>
                      {stores.map((store) => (
                        <label key={store.id} className={form.loja === store.name ? "is-on" : ""}>
                          <input type="radio" name="loja" checked={form.loja === store.name} disabled={Boolean(editId)} onChange={() => setForm((current) => ({ ...current, loja: store.name }))} />
                          {store.name}
                        </label>
                      ))}
                    </fieldset>
                  </div>
                  <label className="cli-edit-check cli-edit-span">
                    <input type="checkbox" checked={enviarSenha} onChange={(event) => setEnviarSenha(event.target.checked)} />
                    Enviar senha para o e-mail e pedir troca no primeiro acesso
                  </label>
                </div>
              )}
              {vendedor && !loginAberto ? (
                <div className="cli-edit-span">
                  <span className="cli-edit-label">Loja *</span>
                  <fieldset className="cli-edit-radios">
                    <legend className="pdv-sr">Loja</legend>
                    {stores.map((store) => (
                      <label key={store.id} className={form.loja === store.name ? "is-on" : ""}>
                        <input type="radio" name="loja" checked={form.loja === store.name} disabled={Boolean(editId)} onChange={() => setForm((current) => ({ ...current, loja: store.name }))} />
                        {store.name}
                      </label>
                    ))}
                  </fieldset>
                </div>
              ) : null}
            </fieldset>

            <fieldset className="cli-bloco-dados">
              <legend>Dados</legend>
              <div className="cli-edit-grid">
                <label className="cli-edit-span cli-user-foto">
                  Foto do ranking
                  <span className="cli-user-foto-linha">
                    {form.foto ? <img src={form.foto} alt="" /> : <i>{(form.nome || form.usuario || "?").slice(0, 1)}</i>}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ""
                        if (!file) return
                        void fotoDoArquivo(file).then((foto) => {
                          if (foto) setForm((current) => ({ ...current, foto }))
                        }).catch(() => setStatus("Não consegui ler essa foto."))
                      }}
                    />
                    {form.foto ? (
                      <button type="button" className="pdv-cad-btn" onClick={() => setForm((current) => ({ ...current, foto: "" }))}>
                        Tirar foto
                      </button>
                    ) : null}
                  </span>
                </label>
                <label className="cli-edit-span">
                  Nome{vendedor ? " *" : ""}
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

            <fieldset className="cli-bloco-end">
              <legend>Endereço</legend>
              <div className="cli-edit-grid">
                <label>
                  CEP
                  <input value={form.cep} onChange={(event) => void aoDigitarCep(event.target.value)} inputMode="numeric" placeholder="00000-000" autoComplete="postal-code" />
                  <span className="cli-cep-note">{cepMsg || "Digite o CEP para preencher o endereço."}</span>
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
                  <select value={form.uf} onChange={(event) => setForm({ ...form, uf: event.target.value })}>
                    <option value="">Selecione...</option>
                    {UFS.map((uf) => (
                      <option key={uf} value={uf}>{uf}</option>
                    ))}
                  </select>
                </label>
              </div>
            </fieldset>

            <fieldset className="cli-bloco-caixa">
              <legend>Caixa</legend>
              <div className="cli-edit-grid">
                <div>
                  <span className="cli-edit-label">Operador de caixa</span>
                  <div className="pdv-cad-check-grid">
                    {caixas.map((caixa) => (
                      <label key={caixa.code}>
                        <input type="checkbox" checked={form.operadorCaixa.includes(caixa.name)} onChange={() => toggleList("operadorCaixa", caixa.name)} />
                        {caixa.name}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="cli-edit-label">Vendedor no caixa</span>
                  <div className="pdv-cad-check-grid">
                    {caixas.map((caixa) => (
                      <label key={`v-${caixa.code}`}>
                        <input type="checkbox" checked={form.vendedorCaixa.includes(caixa.name)} onChange={() => toggleList("vendedorCaixa", caixa.name)} />
                        {caixa.name}
                      </label>
                    ))}
                  </div>
                </div>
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
                {saving ? "Salvando..." : editId ? "Atualizar" : "Cadastrar"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </CadastroShell>
  )
}
