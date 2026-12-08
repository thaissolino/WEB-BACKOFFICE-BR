import { FormEvent, useMemo, useState } from "react"
import { useLocation } from "react-router-dom"
import { Printer } from "lucide-react"
import FilterPage from "../pdv/FilterPage"
import { api, parseError } from "../../../services/api"
import { usePdvSession } from "../dashboard/PdvShell"
import { formatMoneyRs, lojaProductName, type PdvProduct } from "../cadastros/produtos/types"
import { imprimirEtiquetasPadrao } from "../../gestao-invoices/components/utils/etiquetaPadrao"

type Linha = {
  id: string
  code: string
  name: string
  price: number
  stock: number
  qty: number
  selected: boolean
}

const MAX_POR_PRODUTO = 200
const MAX_ETIQUETAS = 400

function texto(value: unknown) {
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return ""
}

function inteiro(value: unknown) {
  const n = Math.round(Number(value) || 0)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(MAX_POR_PRODUTO, n)
}

export function RelatorioEtiquetas() {
  const gestao = useLocation().pathname.startsWith("/gestao")
  const { storeId } = usePdvSession()
  const [nome, setNome] = useState("")
  const [codigo, setCodigo] = useState("")
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [hint, setHint] = useState("")
  const [buscou, setBuscou] = useState(false)

  const etiquetas = useMemo(() => {
    const lista: Linha[] = []
    for (const linha of linhas) {
      if (!linha.selected) continue
      const qtd = inteiro(linha.qty)
      for (let i = 0; i < qtd && lista.length < MAX_ETIQUETAS; i += 1) lista.push(linha)
    }
    return lista
  }, [linhas])

  function buscar(event?: FormEvent) {
    event?.preventDefault()
    setBuscou(true)
    setHint("Carregando...")
    const params: Record<string, string> = {
      ativo: "1",
      page: "1",
      limit: "80",
      wide: "1",
      light: "1",
      stockField: gestao ? "backoffice" : "loja",
      order: "name",
    }
    if (nome.trim()) params.nome = nome.trim()
    if (codigo.trim()) params.codProduto = codigo.trim()
    if (!gestao && storeId) params.storeId = storeId
    if (!nome.trim() && !codigo.trim()) params.comEstoque = "1"
    api
      .get("/clients/products", { params })
      .then(({ data }) => {
        const products = (Array.isArray(data?.products) ? data.products : []) as PdvProduct[]
        const proximas = products
          .filter((item) => item && item.id)
          .map((item) => {
            const stock = inteiro(gestao ? item.stockQuantity : item.lojaStock)
            const price = gestao
              ? Number(item.salePrice) || 0
              : Number(item.lojaSalePrice ?? item.salePrice) || 0
            return {
              id: texto(item.id),
              code: texto(item.code),
              name: gestao ? texto(item.name) : lojaProductName(item),
              price: Number.isFinite(price) ? price : 0,
              stock,
              qty: stock > 0 ? stock : 1,
              selected: true,
            }
          })
        setLinhas(proximas)
        setHint(proximas.length ? "" : "Nenhum produto para esse filtro.")
      })
      .catch((err) => {
        setLinhas([])
        setHint(parseError(err).friend || "Não foi possível carregar os produtos.")
      })
  }

  function atualizar(id: string, patch: Partial<Linha>) {
    setLinhas((atual) => atual.map((linha) => (linha.id === id ? { ...linha, ...patch } : linha)))
  }

  function imprimir() {
    if (!etiquetas.length) {
      setHint("Marque um produto e informe a quantidade.")
      return
    }
    setHint("")
    const grupos = new Map<string, { code: string; name: string; quantity: number }>()
    for (const linha of etiquetas) {
      const atual = grupos.get(linha.id)
      if (atual) atual.quantity += 1
      else grupos.set(linha.id, { code: linha.code || "0", name: linha.name || "Produto", quantity: 1 })
    }
    void imprimirEtiquetasPadrao([...grupos.values()]).catch(() => setHint("Não foi possível gerar as etiquetas."))
  }

  const todos = linhas.length > 0 && linhas.every((linha) => linha.selected)

  return (
    <div className="pdv-venda-round">
      <FilterPage
        title="ETIQUETAS"
        pageClass="pdv-cli-page"
        fields={[]}
        columns={[]}
        hideList
        extra={(
          <>
            <h1 id="pdv-filter-title">ETIQUETAS</h1>
            <form className="pdv-cad-filters" onSubmit={buscar}>
              <label>
                Nome do produto
                <input value={nome} onChange={(event) => setNome(event.target.value)} autoComplete="off" />
              </label>
              <label>
                Código
                <input value={codigo} onChange={(event) => setCodigo(event.target.value)} autoComplete="off" />
              </label>
              <div className="pdv-prod-toolbar">
                <button className="pdv-prod-btn pdv-prod-btn-ink" type="submit">Buscar</button>
              </div>
            </form>
            {hint ? <p className="pdv-cad-kicker" role="status">{hint}</p> : null}
            {buscou && linhas.length ? (
              <>
                <div className="pdv-cad-table-wrap etq-tabela">
                  <table className="pdv-cad-table">
                    <thead>
                      <tr>
                        <th>Cód</th>
                        <th>Produto</th>
                        <th className="num">Preço</th>
                        <th className="num">Estoque</th>
                        <th className="num">Qtd</th>
                        <th className="act">
                          <label className="etq-marca">
                            Imprimir
                            <input
                              type="checkbox"
                              checked={todos}
                              onChange={(event) => setLinhas((atual) => atual.map((linha) => ({ ...linha, selected: event.target.checked })))}
                            />
                          </label>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((linha) => (
                        <tr key={linha.id}>
                          <td>{linha.code || "—"}</td>
                          <td>{linha.name || "—"}</td>
                          <td className="num">{formatMoneyRs(linha.price)}</td>
                          <td className="num">{linha.stock}</td>
                          <td className="num">
                            <input
                              className="etq-qtd"
                              inputMode="numeric"
                              value={linha.qty}
                              onChange={(event) => {
                                const qty = inteiro(event.target.value)
                                atualizar(linha.id, { qty, selected: qty > 0 })
                              }}
                            />
                          </td>
                          <td className="act">
                            <input
                              type="checkbox"
                              checked={linha.selected}
                              onChange={() => atualizar(linha.id, { selected: !linha.selected })}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="etq-rodape">
                  <button className="pdv-cad-btn" type="button" onClick={() => setLinhas((atual) => atual.map((linha) => ({ ...linha, qty: linha.stock > 0 ? linha.stock : 1, selected: true })))}>
                    Quantidade igual ao estoque
                  </button>
                  <p>Total: <strong>{etiquetas.length}</strong></p>
                  <button className="pdv-prod-btn pdv-prod-btn-ink" type="button" onClick={imprimir}>
                    <Printer size={15} aria-hidden="true" />
                    Gerar etiquetas
                  </button>
                </div>
                <p className="etq-nota">Mesmo padrão da entrada: nome, código de barras e o número. Nome comprido quebra em duas linhas. Duas etiquetas por folha.</p>
              </>
            ) : null}
          </>
        )}
      />
      <style>{`
        .etq-tabela { overflow-x: auto; }
        .etq-qtd { width: 4.5rem; text-align: right; }
        .etq-marca { display: inline-flex; align-items: center; gap: 6px; }
        .etq-rodape { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 12px; }
        .etq-rodape p { margin: 0; }
        .etq-nota { margin: 10px 0 0; color: var(--chrome-muted, #667); font-size: 0.92rem; }
        @media (max-width: 719px) {
          .etq-rodape { align-items: stretch; }
          .etq-rodape .pdv-prod-btn, .etq-rodape .pdv-cad-btn { width: 100%; justify-content: center; }
        }
      `}</style>
    </div>
  )
}
