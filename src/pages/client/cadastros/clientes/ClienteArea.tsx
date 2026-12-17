import { useEffect, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import CadastroShell from "../CadastroShell"
import { api, parseError } from "../../../../services/api"
import { lojaAberta } from "../../lojaAberta"
import { formatCpfCnpj } from "../../../../utils/brMasks"
import type { StoreCustomer } from "./types"

type Linha = {
  date: string
  product: string
  origin: string
  qty: string
}

type Pacote = {
  customer: StoreCustomer
  linhas: Linha[]
}

const DISCO = "gv-cli-historico"

const TITULOS: Record<string, string> = {
  historico: "Histórico",
  crediario: "Crediário",
  consignado: "Consignado",
  imprimir: "Imprimir",
  "analise-credito": "Análise de Crédito",
  "gerar-boleto": "Gerar Boleto Recorrente",
  "gerenciar-boleto": "Gerenciar Boleto Recorrente",
  "endereco-entrega": "Endereço de Entrega",
  caixa: "Caixa",
  "consulta-crediario": "Consulta Meu Crediário",
}

const TEXTOS: Record<string, string> = {
  crediario: "As parcelas e o saldo do crediário deste cliente ficam nesta tela.",
  consignado: "As mercadorias em consignado deste cliente ficam nesta tela.",
  imprimir: "A ficha deste cliente, pronta para imprimir, fica nesta tela.",
  "analise-credito": "O limite e a situação de crédito deste cliente ficam nesta tela.",
  "gerar-boleto": "Os boletos recorrentes deste cliente são gerados nesta tela.",
  "gerenciar-boleto": "Os boletos recorrentes já emitidos deste cliente ficam nesta tela.",
  "endereco-entrega": "O endereço de entrega deste cliente fica nesta tela.",
  caixa: "O movimento de caixa deste cliente fica nesta tela.",
  "consulta-crediario": "A consulta de crediário deste cliente fica nesta tela.",
}

function lerMapa(): Record<string, Pacote> {
  try {
    const bruto = sessionStorage.getItem(DISCO)
    if (!bruto) return {}
    const mapa = JSON.parse(bruto) as Record<string, Pacote>
    return mapa && typeof mapa === "object" ? mapa : {}
  } catch {
    return {}
  }
}

function lerPacote(code: string) {
  return lerMapa()[code] || null
}

function gravarPacote(code: string, pacote: Pacote) {
  try {
    const mapa = lerMapa()
    mapa[code] = pacote
    const chaves = Object.keys(mapa)
    if (chaves.length > 40) delete mapa[chaves[0]]
    sessionStorage.setItem(DISCO, JSON.stringify(mapa))
  } catch {
    /* o histórico segue na memória da tela */
  }
}

export function aquecerHistorico(code: string) {
  if (!code || lerPacote(code)) return
  api
    .get(`/clients/customers/${code}/historico`, { params: { storeId: lojaAberta() } })
    .then(({ data }) => {
      const customer = data.customer as StoreCustomer
      if (!customer) return
      gravarPacote(code, { customer, linhas: (data.linhas || []) as Linha[] })
    })
    .catch(() => undefined)
}

function documento(valor: string) {
  const digitos = valor.replace(/\D/g, "")
  if (digitos.length === 11 || digitos.length === 14) return formatCpfCnpj(digitos)
  return valor
}

export default function ClienteArea() {
  const navigate = useNavigate()
  const { id = "", action = "" } = useParams()
  const location = useLocation()
  const state = (location.state as {
    title?: string
    name?: string
    phone?: string
    document?: string
    email?: string
    lastProduct?: string
  } | null) ?? null
  const historico = action === "historico"
  const titulo = state?.title || TITULOS[action] || "Cliente"
  const salvo = historico ? lerPacote(id) : null
  const [customer, setCustomer] = useState<StoreCustomer | null>(salvo?.customer ?? null)
  const [linhas, setLinhas] = useState<Linha[]>(salvo?.linhas ?? [])
  const [erro, setErro] = useState("")
  const [carregando, setCarregando] = useState(!salvo)

  useEffect(() => {
    let ativo = true
    if (!lerPacote(id)) setCarregando(true)
    setErro("")
    const pedido = historico
      ? api.get(`/clients/customers/${id}/historico`, { params: { storeId: lojaAberta() } })
      : api.get(`/clients/customers/${id}`, { params: { storeId: lojaAberta() } })
    pedido
      .then(({ data }) => {
        if (!ativo) return
        const cliente = (data.customer || data) as StoreCustomer
        const compras = historico ? ((data.linhas || []) as Linha[]) : []
        setCustomer(cliente)
        setLinhas(compras)
        if (historico) gravarPacote(id, { customer: cliente, linhas: compras })
      })
      .catch((err) => {
        if (!ativo) return
        if (!lerPacote(id)) setErro(parseError(err).friend || "Não foi possível abrir o cliente.")
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [id, historico])

  const nome = customer?.name || state?.name || ""
  const ultimo = customer?.lastProduct || state?.lastProduct || linhas.find((item) => item.product)?.product || ""
  const telefone = customer?.phone || state?.phone || ""
  const doc = customer?.document || state?.document || ""
  const email = customer?.email || state?.email || ""
  const codigo = customer?.code || id

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista pdv-cli-hist" aria-labelledby="cli-area-title">
        <div className="pdv-cad-sheet">
          <div className="cli-edit-head">
            <button
              className="pdv-cad-btn pdv-cad-btn-back pdv-voltar"
              type="button"
              onClick={() => navigate("/client/clientes", { state: { returnedCustomerCode: id } })}
            >
              Voltar
            </button>
            <h1 id="cli-area-title">{titulo}</h1>
          </div>
          {erro ? <p className="pdv-cad-error" role="alert">{erro}</p> : null}
          {nome || !carregando ? (
            <header className="pdv-hist-quem">
              <h2>{nome || "Cliente"}</h2>
              <p>Código {codigo}</p>
              <ul className="pdv-hist-meta">
                {doc ? <li><span>CPF / CNPJ</span><strong>{documento(doc)}</strong></li> : null}
                {telefone ? <li><span>Telefone</span><strong>{telefone}</strong></li> : null}
                {email ? <li><span>E-mail</span><strong>{email}</strong></li> : null}
              </ul>
            </header>
          ) : (
            <p className="pdv-cad-note">Carregando...</p>
          )}
          {historico && !erro ? (
            <>
              <article className="pdv-hist-ultimo">
                <span>Último produto comprado</span>
                <strong>{ultimo || (carregando ? "Carregando..." : "Nenhuma compra registrada")}</strong>
              </article>
              {linhas.length ? (
                <div className="pdv-cad-table-wrap">
                  <table className="pdv-cad-table">
                    <thead>
                      <tr>
                        <th className="pdv-col-texto">Produto</th>
                        <th className="pdv-col-texto">Origem</th>
                        <th className="pdv-col-texto">Data</th>
                        <th className="pdv-col-num">Qtd.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((item, index) => (
                        <tr key={`${item.origin}-${item.product}-${index}`}>
                          <td className="pdv-col-texto">{item.product}</td>
                          <td className="pdv-col-texto">{item.origin}</td>
                          <td className="pdv-col-texto">{item.date}</td>
                          <td className="pdv-col-num">{item.qty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}
          {!historico && !carregando && !erro ? (
            <p className="pdv-cad-note">{TEXTOS[action] || "Os dados deste cliente ficam nesta tela."}</p>
          ) : null}
        </div>
      </section>
    </CadastroShell>
  )
}
