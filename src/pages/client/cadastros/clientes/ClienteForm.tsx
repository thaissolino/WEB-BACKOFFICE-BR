import { FormEvent, useEffect, useRef, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import CadastroShell from "../CadastroShell"
import { api, parseError } from "../../../../services/api"
import { lojaAberta } from "../../lojaAberta"
import { formatCep, formatCpfCnpj, formatPhoneBr, PHONE_BR_MAX_LENGTH } from "../../../../utils/brMasks"
import { buscarEnderecoPorCep } from "../../../../utils/buscarCep"
import { avisarSalvo } from "../../avisoSalvo"
import { esquecerDestinatario } from "../../pdv/ReciboNota"
import { UFS } from "./types"

const EMPTY = {
  name: "",
  responsible: "",
  portfolio: "",
  phone: "",
  mobile: "",
  birthDate: "",
  email: "",
  classification: "",
  city: "",
  state: "",
  cep: "",
  address: "",
  number: "",
  neighborhood: "",
  complement: "",
  document: "",
  financialCode: "",
}

function formDoCliente(customer: Partial<typeof EMPTY> | null | undefined) {
  if (!customer?.name && !customer?.document && !customer?.phone) return null
  return {
    name: customer.name || "",
    responsible: customer.responsible || "",
    portfolio: customer.portfolio || "",
    phone: customer.phone || "",
    mobile: customer.mobile || "",
    birthDate: customer.birthDate || "",
    email: customer.email || "",
    classification: customer.classification || "",
    city: customer.city || "",
    state: customer.state || "",
    cep: customer.cep || "",
    address: customer.address || "",
    number: customer.number || "",
    neighborhood: customer.neighborhood || "",
    complement: customer.complement || "",
    document: customer.document || "",
    financialCode: customer.financialCode || "",
  }
}

export default function ClienteForm({ criar = false }: { criar?: boolean }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { code = "" } = useParams()
  const vindo = criar ? null : formDoCliente((location.state as { customer?: Partial<typeof EMPTY> } | null)?.customer)
  const [form, setForm] = useState(vindo || EMPTY)
  const [loading, setLoading] = useState(!criar && !vindo)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState("")
  const [cepMsg, setCepMsg] = useState("")
  const [docAviso, setDocAviso] = useState("")
  const cepBusca = useRef("")
  const docPedido = useRef(0)
  const mexeu = useRef(false)

  useEffect(() => {
    if (criar || !code) {
      setLoading(false)
      return
    }
    const pronto = formDoCliente((location.state as { customer?: Partial<typeof EMPTY> } | null)?.customer)
    mexeu.current = false
    if (pronto) {
      setForm(pronto)
      cepBusca.current = (pronto.cep || "").replace(/\D/g, "")
      setLoading(false)
    } else {
      setLoading(true)
    }
    let ativo = true
    api
      .get(`/clients/customers/${code}`, { params: { storeId: lojaAberta() } })
      .then(({ data }) => {
        if (!ativo || mexeu.current) return
        const preenchido = formDoCliente(data.customer as Partial<typeof EMPTY>)
        if (!preenchido) return
        setForm(preenchido)
        cepBusca.current = (preenchido.cep || "").replace(/\D/g, "")
        setStatus("")
      })
      .catch((err) => {
        if (!ativo || pronto) return
        setStatus(parseError(err).friend || "Não foi possível abrir o cliente.")
      })
      .finally(() => {
        if (ativo) setLoading(false)
      })
    return () => {
      ativo = false
    }
  }, [code, criar, location.state])

  function setField(key: keyof typeof EMPTY, value: string) {
    mexeu.current = true
    setForm((current) => ({ ...current, [key]: value }))
  }

  function avisoClienteExistente(nome: string) {
    const limpo = nome.trim()
    return limpo
      ? `Já existe um cliente com este CPF: ${limpo}.`
      : "Já existe um cliente com este CPF."
  }

  async function buscarClienteDoCpf(digits: string) {
    const { data } = await api.get("/clients/customers", { params: { document: digits, storeId: lojaAberta() } })
    const found = (data.customers as Array<{ name?: string }> | undefined) ?? []
    return found[0] ?? null
  }

  async function aoDigitarDocumento(value: string) {
    const document = formatCpfCnpj(value)
    setField("document", document)
    if (!criar) return
    const digits = document.replace(/\D/g, "")
    if (digits.length !== 11) {
      docPedido.current += 1
      setDocAviso("")
      return
    }
    const pedido = ++docPedido.current
    try {
      const achou = await buscarClienteDoCpf(digits)
      if (pedido !== docPedido.current) return
      setDocAviso(achou ? avisoClienteExistente(achou.name || "") : "")
    } catch {
      if (pedido !== docPedido.current) return
      setDocAviso("")
    }
  }

  async function onCep(value: string) {
    const cep = formatCep(value)
    setField("cep", cep)
    const digits = cep.replace(/\D/g, "")
    if (digits.length !== 8 || digits === cepBusca.current) return
    cepBusca.current = digits
    setCepMsg("Buscando endereço...")
    const data = await buscarEnderecoPorCep(digits)
    if (!data) {
      cepBusca.current = ""
      setCepMsg("CEP não encontrado.")
      return
    }
    setForm((current) => ({
      ...current,
      cep,
      address: data.parcial ? current.address : data.address || current.address,
      neighborhood: data.parcial ? current.neighborhood || data.neighborhood : data.neighborhood || current.neighborhood,
      city: data.parcial ? current.city || data.city : data.city || current.city,
      state: data.state || current.state,
      complement: current.complement || data.complement,
    }))
    setCepMsg(data.address && !data.parcial ? "Endereço preenchido pelo CEP. Informe o número." : "Cidade e UF preenchidas pelo CEP. Informe a rua e o número.")
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!form.name.trim()) {
      setStatus("Informe o nome.")
      return
    }
    if (criar) {
      const digits = form.document.replace(/\D/g, "")
      if (digits.length === 11) {
        try {
          const achou = await buscarClienteDoCpf(digits)
          if (achou) {
            const aviso = avisoClienteExistente(achou.name || "")
            setDocAviso(aviso)
            setStatus(aviso)
            return
          }
          setDocAviso("")
        } catch (err) {
          setStatus(parseError(err).friend || "Não foi possível verificar o CPF.")
          return
        }
      }
    }
    setSaving(true)
    setStatus("")
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        responsible: form.name.trim(),
        portfolio: form.portfolio || "",
        phone: form.phone || "",
        classification: form.classification || "",
        city: form.city || "",
        state: form.state || "",
        cep: form.cep || "",
        document: form.document || "",
        financialCode: form.financialCode || "0",
      }
      if (criar) {
        const { data } = await api.post("/clients/customers", payload, { params: { storeId: lojaAberta() } })
        const novo = String((data.customer as { code?: string | number })?.code || "")
        esquecerDestinatario()
        avisarSalvo("Cliente cadastrado.")
        navigate("/client/clientes", { state: { returnedCustomerCode: novo } })
      } else {
        await api.put(`/clients/customers/${code}`, payload, { params: { storeId: lojaAberta() } })
        esquecerDestinatario()
        avisarSalvo("Cliente salvo.")
        navigate("/client/clientes", { state: { returnedCustomerCode: String(code) } })
      }
    } catch (err) {
      setStatus(parseError(err).friend || "Não foi possível salvar o cliente.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="cli-form-title">
        <div className="pdv-cad-sheet cli-edit">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate("/client/clientes", { state: { returnedCustomerCode: String(code) } })}>
              Voltar
            </button>
            <h1 id="cli-form-title">{criar ? "CADASTRAR CLIENTE" : "ATUALIZAR CLIENTE"}</h1>
          </div>
          {loading ? <p>Carregando o cliente...</p> : null}
          {status ? <p className="pdv-cad-error" role="status">{status}</p> : null}
          {!loading ? (
            <form id="cli-cadastro" className="cli-edit-scroll" onSubmit={onSubmit}>
              <fieldset>
                <legend>Dados</legend>
                <div className="cli-edit-grid">
                  {criar ? null : (
                    <label>
                      Código
                      <input value={code} readOnly />
                    </label>
                  )}
                  <label className="cli-edit-span">
                    Nome
                    <input value={form.name} onChange={(event) => setField("name", event.target.value.toLocaleUpperCase("pt-BR"))} required autoFocus={criar} />
                  </label>
                  <label>
                    CPF / CNPJ
                    <input value={form.document} onChange={(event) => void aoDigitarDocumento(event.target.value)} inputMode="numeric" />
                    {docAviso ? <span className="pdv-cad-error" role="alert">{docAviso}</span> : null}
                  </label>
                  <label>
                    Telefone
                    <input value={form.phone} onChange={(event) => setField("phone", formatPhoneBr(event.target.value))} inputMode="tel" maxLength={PHONE_BR_MAX_LENGTH} />
                  </label>
                  <label>
                    Celular
                    <input value={form.mobile} onChange={(event) => setField("mobile", formatPhoneBr(event.target.value))} inputMode="tel" maxLength={PHONE_BR_MAX_LENGTH} />
                  </label>
                  <label>
                    Data de nascimento
                    <input value={form.birthDate} onChange={(event) => setField("birthDate", event.target.value)} type="date" />
                  </label>
                  <label className="cli-edit-span">
                    E-mail
                    <input value={form.email} onChange={(event) => setField("email", event.target.value)} type="email" autoComplete="email" placeholder="cliente@email.com" />
                  </label>
                </div>
              </fieldset>

              <fieldset>
                <legend>Endereço</legend>
                <div className="cli-edit-grid">
                  <label>
                    CEP
                    <input value={form.cep} onChange={(event) => void onCep(event.target.value)} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" />
                    <span className="cli-cep-note">{cepMsg || "Digite o CEP para preencher o endereço."}</span>
                  </label>
                  <label className="cli-edit-span">
                    Logradouro
                    <input value={form.address} onChange={(event) => setField("address", event.target.value)} autoComplete="address-line1" />
                  </label>
                  <label>
                    Número
                    <input value={form.number} onChange={(event) => setField("number", event.target.value)} autoComplete="off" />
                  </label>
                  <label>
                    Complemento
                    <input value={form.complement} onChange={(event) => setField("complement", event.target.value)} autoComplete="address-line2" />
                  </label>
                  <label>
                    Bairro
                    <input value={form.neighborhood} onChange={(event) => setField("neighborhood", event.target.value)} />
                  </label>
                  <label>
                    Cidade
                    <input value={form.city} onChange={(event) => setField("city", event.target.value)} />
                  </label>
                  <label>
                    UF
                    <select value={form.state} onChange={(event) => setField("state", event.target.value)}>
                      <option value="">Selecione...</option>
                      {UFS.map((uf) => (
                        <option key={uf} value={uf}>{uf}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </fieldset>

              <div className="cli-edit-save">
                <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={saving}>
                  {saving ? "Salvando..." : criar ? "Cadastrar" : "Salvar"}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </section>
    </CadastroShell>
  )
}
