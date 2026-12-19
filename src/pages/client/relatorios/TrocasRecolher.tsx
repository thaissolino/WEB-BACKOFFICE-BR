import { useEffect, useMemo, useState } from "react"
import { api, parseError } from "../../../services/api"
import { formatMoneyRs } from "../cadastros/produtos/types"
import { usePdvSession } from "../dashboard/PdvShell"
import FilterPage from "../pdv/FilterPage"
import { SaleFilterBar } from "../movimentacoes/LojaVendasPainel"
import { mesAtualSaleFilters, type SaleFilters } from "../movimentacoes/lojaSalesFilters"

type Linha = {
  saleId: string
  code: string
  caixa: string
  identificacao: string
  cliente: string
  usuario: string
  abertura: string
  conclusao: string
  dia: string
  total: number
  frete: number
  produtoCodigo: string
  produto: string
  imei: string
  indice: number
  pendente: boolean
}

function when(value?: string) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return `${date.toLocaleDateString("pt-BR")} ${date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
}

function passa(linha: Linha, filtros: SaleFilters) {
  if (filtros.inicio && linha.dia && linha.dia < filtros.inicio) return false
  if (filtros.fim && linha.dia && linha.dia > filtros.fim) return false
  if (filtros.cod.trim() && !linha.code.toLowerCase().includes(filtros.cod.trim().toLowerCase())) return false
  if (filtros.nome.trim() && !linha.cliente.toLowerCase().includes(filtros.nome.trim().toLowerCase())) return false
  return true
}

export function TrocasRecolher() {
  const { storeId, storeName } = usePdvSession()
  const inicial = mesAtualSaleFilters()
  const [draft, setDraft] = useState<SaleFilters>(inicial)
  const [filtros, setFiltros] = useState<SaleFilters>(inicial)
  const [aba, setAba] = useState<"pendente" | "concluida">("pendente")
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [hint, setHint] = useState("Carregando...")
  const [ocupado, setOcupado] = useState("")
  const [imeis, setImeis] = useState<Record<string, string>>({})

  function carregar() {
    if (!storeId) {
      setLinhas([])
      setHint("Abra a loja para ver as trocas.")
      return
    }
    setHint("Carregando...")
    api.get("/clients/pdv-vendas/trocas-recolher", { params: { storeId } })
      .then((res) => {
        setLinhas((res.data.rows || []) as Linha[])
        setHint("")
      })
      .catch((err) => setHint(parseError(err).friend || "Não foi possível carregar as trocas."))
  }

  useEffect(() => {
    carregar()
  }, [storeId])

  const visiveis = useMemo(
    () => linhas.filter((linha) => linha.pendente === (aba === "pendente") && passa(linha, filtros)),
    [linhas, aba, filtros],
  )
  const pendentes = linhas.filter((linha) => linha.pendente).length
  const concluidas = linhas.length - pendentes

  function chave(linha: Linha) {
    return `${linha.saleId}:${linha.indice}`
  }

  async function confirmar(linha: Linha) {
    if (!storeId || ocupado) return
    const imei = (linha.imei.trim().length >= 8 ? linha.imei : imeis[chave(linha)] || "").trim().toUpperCase().replace(/\s+/g, "")
    if (imei.length < 8) {
      setHint("Informe o IMEI para receber o aparelho.")
      return
    }
    const id = chave(linha)
    setOcupado(id)
    setHint("")
    try {
      await api.post(`/clients/pdv-vendas/${linha.saleId}/recolher`, { imei, storeId, indice: linha.indice })
      setLinhas((atual) => atual.map((item) => chave(item) === id ? { ...item, imei, pendente: false } : item))
    } catch (err) {
      setHint(parseError(err).friend || "Não foi possível confirmar a devolução.")
    } finally {
      setOcupado("")
    }
  }

  return (
    <FilterPage
      title="TROCAS PENDENTES"
      pageClass="pdv-cli-page pdv-padrao-lista"
      fields={[]}
      columns={["Cod. Vendas", "Loja", "Caixa", "Identificação", "Cliente", "Usuário", "Data Abertura", "Data Conclusão", "Total", "Frete", "Cód.", "Produto", "IMEI", "Status"]}
      rows={visiveis.map((linha) => [
        linha.code,
        storeName || "—",
        linha.caixa || "—",
        linha.identificacao || "—",
        linha.cliente || "—",
        linha.usuario || "—",
        when(linha.abertura),
        when(linha.conclusao),
        formatMoneyRs(linha.total),
        linha.frete > 0 ? formatMoneyRs(linha.frete) : "—",
        linha.produtoCodigo || "—",
        linha.produto,
        linha.imei || "—",
        linha.pendente ? "Pendente" : "Recebido",
      ])}
      hint={hint || (visiveis.length ? undefined : (aba === "pendente" ? "Nenhuma troca pendente neste filtro." : "Nenhuma troca recebida neste filtro."))}
      lead={(
        <div className="pdv-compra-cards pdv-compra-cards-2">
          <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${aba === "pendente" ? " is-on" : ""}`} onClick={() => setAba("pendente")}>
            <span>Pendentes</span>
            <strong>{pendentes}</strong>
            <em>No estoque, falta recolher</em>
          </button>
          <button type="button" className={`pdv-compra-card pdv-compra-card-concluidas${aba === "concluida" ? " is-on" : ""}`} onClick={() => setAba("concluida")}>
            <span>Concluídas</span>
            <strong>{concluidas}</strong>
            <em>Aparelho recebido</em>
          </button>
        </div>
      )}
      closedLabel={aba === "pendente" ? "Confirmar" : ""}
      closedAction={aba === "pendente" ? (index) => {
        const linha = visiveis[index]
        if (!linha) return null
        return (
          <span className="pdv-troca-receber">
            {linha.imei.trim().length >= 8 ? null : (
              <input
                value={imeis[chave(linha)] || ""}
                placeholder="IMEI"
                aria-label={`IMEI da troca ${linha.code}`}
                maxLength={20}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setImeis((atual) => ({ ...atual, [chave(linha)]: event.target.value.toUpperCase() }))}
              />
            )}
            <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={ocupado === chave(linha)} onClick={() => void confirmar(linha)}>
              {ocupado === chave(linha) ? "..." : "Confirmar"}
            </button>
          </span>
        )
      } : undefined}
      extra={(
        <>
          <SaleFilterBar
            draft={draft}
            onDraft={setDraft}
            onApply={setFiltros}
            onClear={() => {
              const limpo = mesAtualSaleFilters()
              setDraft(limpo)
              setFiltros(limpo)
            }}
          />
        </>
      )}
    />
  )
}
