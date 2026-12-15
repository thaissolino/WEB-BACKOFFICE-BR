import { useMemo, useState } from "react"

type Taxa = { nome: string; taxa: number; tipo: "debito" | "credito"; parcelas: number }

const PADRAO: Taxa[] = [
  { nome: "Débito", taxa: 1.99, tipo: "debito", parcelas: 1 },
  { nome: "Crédito à vista (1x)", taxa: 3.49, tipo: "credito", parcelas: 1 },
  { nome: "Crédito 2x", taxa: 4.99, tipo: "credito", parcelas: 2 },
  { nome: "Crédito 3x", taxa: 5.5, tipo: "credito", parcelas: 3 },
  { nome: "Crédito 4x", taxa: 5.99, tipo: "credito", parcelas: 4 },
  { nome: "Crédito 5x", taxa: 6.99, tipo: "credito", parcelas: 5 },
  { nome: "Crédito 6x", taxa: 7.99, tipo: "credito", parcelas: 6 },
  { nome: "Crédito 7x", taxa: 8.9, tipo: "credito", parcelas: 7 },
  { nome: "Crédito 8x", taxa: 9.5, tipo: "credito", parcelas: 8 },
  { nome: "Crédito 9x", taxa: 10.5, tipo: "credito", parcelas: 9 },
  { nome: "Crédito 10x", taxa: 11.2, tipo: "credito", parcelas: 10 },
  { nome: "Crédito 11x", taxa: 11.9, tipo: "credito", parcelas: 11 },
  { nome: "Crédito 12x", taxa: 12.9, tipo: "credito", parcelas: 12 },
  { nome: "Crédito 13x", taxa: 13.4, tipo: "credito", parcelas: 13 },
  { nome: "Crédito 14x", taxa: 15, tipo: "credito", parcelas: 14 },
  { nome: "Crédito 15x", taxa: 16.5, tipo: "credito", parcelas: 15 },
  { nome: "Crédito 16x", taxa: 18.5, tipo: "credito", parcelas: 16 },
  { nome: "Crédito 17x", taxa: 19, tipo: "credito", parcelas: 17 },
  { nome: "Crédito 18x", taxa: 20, tipo: "credito", parcelas: 18 },
]

const CHAVE = "gv-taxas-cartao"
const ACRESCIMO_LINK = 5

function brl(valor: number) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function numero(valor: string) {
  const texto = valor.trim()
  if (!texto) return 0
  if (texto.includes(",")) return Number(texto.replace(/\./g, "").replace(",", ".")) || 0
  return Number(texto) || 0
}

function lerTaxas() {
  try {
    const cru = JSON.parse(localStorage.getItem(CHAVE) || "")
    if (!Array.isArray(cru) || !cru.length) return PADRAO
    return cru as Taxa[]
  } catch {
    return PADRAO
  }
}

function cobrar(valor: number, taxa: number, parcelas: number) {
  if (!(valor > 0) || taxa >= 100) return null
  const total = valor / (1 - taxa / 100)
  return { total, parcela: total / Math.max(1, parcelas), taxaReais: total - valor }
}

export default function CalculadoraTaxas() {
  const [valorTexto, setValorTexto] = useState("")
  const [canal, setCanal] = useState<"maquina" | "link">("maquina")
  const [escolha, setEscolha] = useState(12)
  const [taxas, setTaxas] = useState<Taxa[]>(lerTaxas)
  const [editando, setEditando] = useState(false)
  const valor = numero(valorTexto)

  const formas = useMemo(() => {
    if (canal === "maquina") return taxas
    return taxas
      .filter((item) => item.tipo === "credito" && item.parcelas <= 12)
      .map((item) => ({
        ...item,
        nome: item.parcelas === 1 ? "Link à vista (1x)" : `Link ${item.parcelas}x`,
        taxa: Math.round((item.taxa + ACRESCIMO_LINK) * 100) / 100,
      }))
  }, [canal, taxas])

  const atual = formas.find((item) => item.tipo === "credito" && item.parcelas === escolha) || formas[0]
  const conta = atual ? cobrar(valor, atual.taxa, atual.parcelas) : null

  function mudarTaxa(indice: number, taxa: number) {
    const proxima = taxas.map((item, i) => (i === indice ? { ...item, taxa } : item))
    setTaxas(proxima)
    localStorage.setItem(CHAVE, JSON.stringify(proxima))
  }

  function restaurar() {
    setTaxas(PADRAO)
    localStorage.removeItem(CHAVE)
  }

  return (
    <div className="pdv-up">
      <section className="pdv-bi-card">
        <label className="pdv-up-campo">
          Valor à vista
          <input value={valorTexto} inputMode="decimal" placeholder="0,00" onChange={(event) => setValorTexto(event.target.value)} />
        </label>
        <div className="pdv-bi-chips">
          <button type="button" className={canal === "maquina" ? "on" : ""} onClick={() => setCanal("maquina")}>Maquininha</button>
          <button type="button" className={canal === "link" ? "on" : ""} onClick={() => setCanal("link")}>Link de pagamento</button>
        </div>
        <p className="pdv-bi-nota">
          O cliente paga o valor à vista mais a taxa. No link, a taxa de crédito sobe {ACRESCIMO_LINK} pontos, até 12x.
        </p>
        {conta && atual ? (
          <div className="pdv-up-resultado">
            <p>{atual.nome} · {atual.taxa.toLocaleString("pt-BR")}%</p>
            <strong>{brl(conta.total)}</strong>
            <span>{atual.parcelas}x de {brl(conta.parcela)} · a loja deixa {brl(conta.taxaReais)} de taxa</span>
          </div>
        ) : <p className="pdv-bi-vazio">Informe o valor à vista.</p>}
        <div className="pdv-taxa-lista">
          {formas.map((item) => {
            const linha = cobrar(valor, item.taxa, item.parcelas)
            const ativa = atual?.nome === item.nome
            return (
              <button key={item.nome} type="button" className={ativa ? "on" : ""} onClick={() => setEscolha(item.parcelas)}>
                <span>{item.nome}<small>{item.taxa.toLocaleString("pt-BR")}%</small></span>
                <b>{linha ? `${item.parcelas}x ${brl(linha.parcela)}` : "—"}</b>
              </button>
            )
          })}
        </div>
        <button type="button" className="pdv-up-seguir" onClick={() => setEditando((aberto) => !aberto)}>{editando ? "Fechar taxas" : "Ajustar taxas da maquininha"}</button>
        {editando ? (
          <div className="pdv-taxa-editar">
            {taxas.map((item, indice) => (
              <label key={item.nome}>
                {item.nome}
                <input
                  value={String(item.taxa).replace(".", ",")}
                  inputMode="decimal"
                  onChange={(event) => mudarTaxa(indice, numero(event.target.value))}
                />
              </label>
            ))}
            <button type="button" onClick={restaurar}>Restaurar padrão</button>
          </div>
        ) : null}
      </section>
    </div>
  )
}
