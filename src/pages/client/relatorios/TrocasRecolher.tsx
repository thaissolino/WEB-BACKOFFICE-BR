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
  produto: string
  imei: string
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

  async function confirmar(linha: Linha) {
    if (!storeId || ocupado) return
    setOcupado(linha.imei)
    try {
      await api.post(`/clients/pdv-vendas/${linha.saleId}/recolher`, { imei: linha.imei, storeId })
      setLinhas((atual) => atual.map((item) => item.saleId === linha.saleId && item.imei === linha.imei ? { ...item, pendente: false } : item))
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
      columns={["Cod. Vendas", "Loja", "Caixa", "Identificação", "Cliente", "Usuário", "Data Abertura", "Data Conclusão", "Total", "Frete", "Produto", "IMEI", "Status"]}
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
        linha.produto,
        linha.imei,
        linha.pendente ? "Pendente" : "Recebido",
      ])}
      hint={visiveis.length ? undefined : hint || (aba === "pendente" ? "Nenhuma troca pendente neste filtro." : "Nenhuma troca recebida neste filtro.")}
      lead={(
        <div className="pdv-compra-cards pdv-compra-cards-2">
          <button type="button" className={`pdv-compra-card pdv-compra-card-abertas${aba === "pendente" ? " is-on" : ""}`} onClick={() => setAba("pendente")}>
            <span>Pendentes</span>
            <strong>{pendentes}</strong>
            <em>Aguardando o aparelho</em>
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
          <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={ocupado === linha.imei} onClick={() => void confirmar(linha)}>
            {ocupado === linha.imei ? "..." : "Confirmar"}
          </button>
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
