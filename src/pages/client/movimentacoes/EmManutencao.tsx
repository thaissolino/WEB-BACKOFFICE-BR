import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { api, parseError } from "../../../services/api"
import { CadastroFrame } from "../cadastros/CadastroShell"

type ItemManutencao = {
  id: string
  code: string
  name: string
  imei: string
  qty: number
  createdAt: string
}

function dataTexto(value: string) {
  const quando = new Date(value)
  if (Number.isNaN(quando.getTime())) return "—"
  return quando.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function EmManutencao() {
  const navigate = useNavigate()
  const [itens, setItens] = useState<ItemManutencao[]>([])
  const [erro, setErro] = useState("")
  const [carregando, setCarregando] = useState(true)
  const [voltando, setVoltando] = useState("")
  const [pedir, setPedir] = useState<ItemManutencao | null>(null)

  useEffect(() => {
    let ativo = true
    api
      .get("/clients/manutencao")
      .then(({ data }) => {
        if (!ativo) return
        setItens(Array.isArray(data?.items) ? data.items : [])
      })
      .catch((err) => {
        if (!ativo) return
        const parsed = parseError(err)
        setErro(parsed.friend || parsed.message || "Não foi possível carregar a manutenção.")
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [])

  async function voltar(item: ItemManutencao) {
    setVoltando(item.id)
    setErro("")
    try {
      const { data } = await api.post(`/clients/manutencao/${item.id}/voltar`)
      setItens(Array.isArray(data?.items) ? data.items : [])
      setPedir(null)
    } catch (err) {
      const parsed = parseError(err)
      setErro(parsed.friend || parsed.message || "Não foi possível devolver o aparelho ao estoque.")
    } finally {
      setVoltando("")
    }
  }

  return (
    <CadastroFrame>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="pdv-manutencao">
        <div className="pdv-cad-sheet pdv-cad-sheet-wide">
          <div className="cli-edit-head">
            <button className="pdv-cad-btn pdv-cad-btn-back pdv-voltar" type="button" onClick={() => navigate(-1)}>
              Voltar
            </button>
            <h1 id="pdv-manutencao">EM MANUTENÇÃO</h1>
          </div>
          {erro ? <p className="pdv-cad-error" role="alert">{erro}</p> : null}
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-num">Código</th>
                  <th className="pdv-col-texto">Produto</th>
                  <th className="pdv-col-texto">IMEI</th>
                  <th className="pdv-col-num">Qtd</th>
                  <th className="pdv-col-texto">Data</th>
                  <th className="pdv-col-num">Situação</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((item) => (
                  <tr key={item.id}>
                    <td className="pdv-col-num">{item.code || "—"}</td>
                    <td className="pdv-col-texto">{item.name || "—"}</td>
                    <td className="pdv-col-texto">{item.imei || "—"}</td>
                    <td className="pdv-col-num">{item.qty}</td>
                    <td className="pdv-col-texto">{dataTexto(item.createdAt)}</td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-cad-btn pdv-cad-btn-ink"
                        type="button"
                        disabled={voltando === item.id}
                        onClick={() => setPedir(item)}
                      >
                        Voltar ao estoque
                      </button>
                    </td>
                  </tr>
                ))}
                {itens.length || carregando ? null : (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={6}>Nenhum aparelho em manutenção.</td>
                  </tr>
                )}
                {carregando ? (
                  <tr>
                    <td className="pdv-cad-vazio" colSpan={6}>Carregando...</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {itens.length ? <p className="pdv-cad-kicker">Registro 1 a {itens.length}, total de {itens.length}</p> : null}
          {pedir ? (
            <div className="pdv-transf-modal" role="presentation" onClick={() => { if (!voltando) setPedir(null) }}>
              <div className="pdv-transf-dialog" role="dialog" aria-labelledby="pdv-manut-volta" onClick={(event) => event.stopPropagation()}>
                <h2 id="pdv-manut-volta">Voltar ao estoque</h2>
                <p>
                  {pedir.name || "Este aparelho"} volta para o estoque disponível. A coluna Manutenção diminui e o IMEI fica livre para venda.
                </p>
                <div>
                  <button className="pdv-cad-btn" type="button" disabled={Boolean(voltando)} onClick={() => setPedir(null)}>Cancelar</button>
                  <button className="pdv-cad-btn pdv-cad-btn-ink" type="button" disabled={Boolean(voltando)} onClick={() => void voltar(pedir)}>Confirmar</button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </CadastroFrame>
  )
}
