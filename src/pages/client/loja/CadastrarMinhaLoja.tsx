import { FormEvent, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { api, parseError } from "../../../services/api"
import "../cadastros/cadastros.css"

function digitos(value: string, max: number) {
  return value.replace(/\D/g, "").slice(0, max)
}

function documento(value: string) {
  const d = digitos(value, 14)
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2")
  }
  return d.replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2")
}

function telefone(value: string) {
  const d = digitos(value, 11)
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d{1,4})$/, "$1-$2")
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{1,4})$/, "$1-$2")
}

export default function CadastrarMinhaLoja() {
  const navigate = useNavigate()
  const [nome, setNome] = useState("")
  const [doc, setDoc] = useState("")
  const [fone, setFone] = useState("")
  const [email, setEmail] = useState("")
  const [cidade, setCidade] = useState("")
  const [endereco, setEndereco] = useState("")
  const [responsavel, setResponsavel] = useState("")
  const [status, setStatus] = useState("")
  const [enviada, setEnviada] = useState(false)
  const [confirmada, setConfirmada] = useState(false)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    api.get("/clients/minha-loja")
      .then(({ data }) => {
        if (data?.aguardando) {
          setEnviada(true)
          setNome(String(data.loja?.nome || ""))
        }
      })
      .catch(() => undefined)
  }, [])

  async function salvar(event: FormEvent) {
    event.preventDefault()
    if (nome.trim().length < 2) {
      setStatus("Informe o nome da loja.")
      return
    }
    setSalvando(true)
    setStatus("")
    try {
      await api.post("/clients/minha-loja", {
        name: nome.trim(),
        document: doc.replace(/\D/g, "") || null,
        phone: fone.trim() || null,
        email: email.trim() || null,
        city: cidade.trim() || null,
        address: endereco.trim() || null,
        manager: responsavel.trim() || null,
      })
      setEnviada(true)
      setConfirmada(true)
    } catch (err) {
      setStatus(parseError(err).friend || "Não foi possível enviar a loja.")
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="pdv-cad-page pdv-cli-page minha-loja" aria-labelledby="minha-loja-titulo">
      <div className="pdv-cad-sheet">
        <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate("/client/pedidos")}>
          Voltar
        </button>
        <h1 id="minha-loja-titulo">Cadastrar loja</h1>
        <p>A loja fica no seu acesso. A central libera e ela passa a valer.</p>
        {status ? <p className="pdv-prod-status" role="status">{status}</p> : null}
        {enviada && !confirmada ? <p>Cadastro efetuado. Aguarde a liberação do suporte.</p> : null}
        {enviada ? null : (
          <form className="pdv-cad-form" onSubmit={(event) => void salvar(event)}>
            <label className="minha-loja-field">
              Nome da loja
              <input value={nome} onChange={(event) => setNome(event.target.value)} autoComplete="organization" required />
            </label>
            <label className="minha-loja-field">
              CNPJ / CPF
              <input value={doc} onChange={(event) => setDoc(documento(event.target.value))} inputMode="numeric" autoComplete="off" />
            </label>
            <label className="minha-loja-field">
              Telefone
              <input value={fone} onChange={(event) => setFone(telefone(event.target.value))} inputMode="tel" autoComplete="tel" />
            </label>
            <label className="minha-loja-field">
              E-mail
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </label>
            <label className="minha-loja-field">
              Cidade
              <input value={cidade} onChange={(event) => setCidade(event.target.value)} autoComplete="address-level2" />
            </label>
            <label className="minha-loja-field">
              Responsável
              <input value={responsavel} onChange={(event) => setResponsavel(event.target.value)} autoComplete="name" />
            </label>
            <label className="minha-loja-field">
              Endereço
              <input value={endereco} onChange={(event) => setEndereco(event.target.value)} autoComplete="street-address" />
            </label>
            <button className="pdv-cad-btn pdv-cad-btn-green" type="submit" disabled={salvando}>
              {salvando ? "Cadastrando..." : "Cadastrar loja"}
            </button>
          </form>
        )}
      </div>
      {confirmada ? (
        <div className="pdv-confirm-scrim">
          <div className="pdv-confirm-card pdv-liberacao-card" role="dialog" aria-modal="true" aria-labelledby="loja-cadastrada-titulo">
            <p className="pdv-liberacao-kicker">Cadastro da loja</p>
            <p id="loja-cadastrada-titulo"><strong>Cadastro efetuado com sucesso</strong></p>
            <p>Aguarde a liberação do suporte. A loja entra na lista quando a central liberar.</p>
            <div className="pdv-confirm-actions">
              <button className="pdv-liberacao-go" type="button" onClick={() => { setConfirmada(false); navigate("/client/pedidos"); }}>
                Entendi
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
