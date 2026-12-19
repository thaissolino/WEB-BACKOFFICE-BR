import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Folder, Search } from "lucide-react"
import { api, parseError } from "../../../../services/api"
import { lojaAberta } from "../../lojaAberta"
import PdvOverlayModal from "../../dashboard/PdvOverlayModal"
import { SaleDetailPanel, type LojaPdvSale } from "../../movimentacoes/LojaVendasPainel"

type Venda = {
  id: string
  code: string
  tipo: string
  loja: string
  date: string
  total: number
}

function reais(valor: number) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

export default function HistoricoClienteModal({
  code,
  name,
  onClose,
}: {
  code: string
  name: string
  onClose: () => void
}) {
  const [vendas, setVendas] = useState<Venda[]>([])
  const [mais, setMais] = useState("")
  const [erro, setErro] = useState("")
  const [carregando, setCarregando] = useState(true)
  const [abrindo, setAbrindo] = useState("")
  const [pedido, setPedido] = useState<LojaPdvSale | null>(null)

  async function abrirPedido(venda: Venda) {
    if (!venda.id || abrindo) return
    setAbrindo(venda.id)
    setErro("")
    try {
      const { data } = await api.get(`/clients/pdv-vendas/${venda.id}`)
      const sale = (data?.sale || null) as LojaPdvSale | null
      if (!sale) setErro("Não foi possível abrir a venda.")
      else setPedido(sale)
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível abrir a venda.")
    } finally {
      setAbrindo("")
    }
  }

  useEffect(() => {
    let ativo = true
    api
      .get(`/clients/customers/${code}/historico`, { params: { storeId: lojaAberta() } })
      .then(({ data }) => {
        if (!ativo) return
        setVendas(Array.isArray(data?.vendas) ? data.vendas : [])
        setMais(String(data?.produtoMaisVendido || ""))
      })
      .catch((err) => {
        if (!ativo) return
        setErro(parseError(err).friend || "Não foi possível abrir o histórico.")
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [code])

  return (
    <>
    <PdvOverlayModal
      open
      title={`Histórico das vendas de ${name}`}
      size="wide"
      className="pdv-hist-popup"
      icon={<Folder size={18} strokeWidth={2.2} />}
      onClose={() => {
        if (pedido) return
        onClose()
      }}
      footer={mais ? <p className="pdv-hist-mais">Produto mais vendido: <strong>{mais}</strong></p> : undefined}
    >
      {erro ? <p className="pdv-cad-error" role="alert">{erro}</p> : null}
      {carregando ? <p className="pdv-cad-note">Carregando...</p> : null}
      {!carregando && !erro && !vendas.length ? <p className="pdv-cad-note">Nenhuma venda deste cliente.</p> : null}
      {vendas.length ? (
        <div className="pdv-cad-table-wrap pdv-padrao-lista">
          <table className="pdv-cad-table">
            <thead>
              <tr>
                <th className="pdv-col-num">Ver</th>
                <th className="pdv-col-num">Vendas</th>
                <th className="pdv-col-texto">Tipo</th>
                <th className="pdv-col-texto">Loja</th>
                <th className="pdv-col-texto">Data</th>
                <th className="pdv-col-num">Total</th>
              </tr>
            </thead>
            <tbody>
              {vendas.map((venda, index) => {
                const chave = venda.id || venda.code || String(index)
                return (
                  <tr key={chave}>
                    <td className="pdv-col-num">
                      <button
                        className="venda-lupa"
                        type="button"
                        aria-label={`Abrir venda ${venda.code || ""}`}
                        disabled={!venda.id || abrindo === venda.id}
                        onClick={() => void abrirPedido(venda)}
                      >
                        <Search size={15} />
                      </button>
                    </td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-hist-codigo"
                        type="button"
                        disabled={!venda.id || abrindo === venda.id}
                        onClick={() => void abrirPedido(venda)}
                      >
                        {venda.code || "—"}
                      </button>
                    </td>
                    <td className="pdv-col-texto">{venda.tipo || "Venda"}</td>
                    <td className="pdv-col-texto">{venda.loja || "—"}</td>
                    <td className="pdv-col-texto">{venda.date || "—"}</td>
                    <td className="pdv-col-num">{reais(Number(venda.total) || 0)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </PdvOverlayModal>
    {pedido && typeof document !== "undefined"
      ? createPortal(
        <div className="pdv-hist-venda-frente">
          <SaleDetailPanel sale={pedido} onClose={() => setPedido(null)} />
        </div>,
        document.body,
      )
      : null}
    </>
  )
}
