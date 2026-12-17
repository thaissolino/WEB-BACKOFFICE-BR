import { FormEvent, useEffect, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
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

export default function ClienteForm({ criar = false }: { criar?: boolean }) {
  const navigate = useNavigate()
  const { code = "" } = useParams()
  const [form, setForm] = useState(EMPTY)
  const [loading, setLoading] = useState(!criar)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState("")
  const [cepMsg, setCepMsg] = useState("")
  const cepBusca = useRef("")

  useEffect(() => {
    if (criar || !code) {
      setLoading(false)
      return
    }
    api
      .get(`/clients/customers/${code}`, { params: { storeId: lojaAberta() } })
      .then(({ data }) => {
        const customer = data.customer as Partial<typeof EMPTY>
        setForm({
          name: customer.name || "",
          responsible: customer.responsible || "",
          portfolio: customer.portfolio || "",
          phone: customer.phone || "",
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
        })
        cepBusca.current = (customer.cep || "").replace(/\D/g, "")
        setStatus("")
      })
      .catch((err) => setStatus(parseError(err).friend || "Não foi possível abrir o cliente."))
      .finally(() => setLoading(false))
  }, [code, criar])

  function setField(key: keyof typeof EMPTY, value: string) {
    setForm((current) => ({ ...current, [key]: value }))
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
                    <input value={form.document} onChange={(event) => setField("document", formatCpfCnpj(event.target.value))} inputMode="numeric" />
                  </label>
                  <label>
                    Telefone
                    <input value={form.phone} onChange={(event) => setField("phone", formatPhoneBr(event.target.value))} inputMode="tel" maxLength={PHONE_BR_MAX_LENGTH} />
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
