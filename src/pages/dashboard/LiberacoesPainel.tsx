import { useEffect, useState } from "react"
import { api, parseError } from "../../services/api"

type Acesso = { id: string; nome: string; criadoEm: string }
type Loja = { id: string; nome: string; cidade: string; dono: string; criadoEm: string }

function quando(iso: string) {
  if (!iso) return ""
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return ""
  return data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
}

export default function LiberacoesPainel() {
  const [acessos, setAcessos] = useState<Acesso[]>([])
  const [lojas, setLojas] = useState<Loja[]>([])
  const [erro, setErro] = useState("")
  const [ocupado, setOcupado] = useState("")

  function carregar() {
    api.get("/backoffice/liberacoes")
      .then(({ data }) => {
        setAcessos(data?.acessos || [])
        setLojas(data?.lojas || [])
        setErro("")
      })
      .catch((err) => setErro(parseError(err).friend || "Não foi possível carregar as liberações."))
  }

  useEffect(() => {
    carregar()
  }, [])

  async function liberar(tipo: "acessos" | "lojas", id: string) {
    setOcupado(id)
    setErro("")
    try {
      await api.post(`/backoffice/liberacoes/${tipo}/${id}`)
      if (tipo === "acessos") setAcessos((lista) => lista.filter((item) => item.id !== id))
      else setLojas((lista) => lista.filter((item) => item.id !== id))
    } catch (err) {
      setErro(parseError(err).friend || "Não foi possível liberar.")
    } finally {
      setOcupado("")
    }
  }

  const vazio = !acessos.length && !lojas.length

  return (
    <section className="pdv-board-section pdv-liberacoes" aria-labelledby="home-liberacoes">
      <div className="pdv-board-section-head">
        <h2 id="home-liberacoes">Liberações</h2>
      </div>
      {erro ? <p className="pdv-error" role="alert">{erro}</p> : null}
      {vazio ? <p className="pdv-empty">Nenhuma liberação pendente.</p> : null}
      {acessos.length ? (
        <ul className="pdv-liberacao-lista">
          {acessos.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.nome}</strong>
                <span>Acesso de lojista · só compras · {quando(item.criadoEm)}</span>
              </div>
              <button type="button" disabled={ocupado === item.id} onClick={() => void liberar("acessos", item.id)}>
                {ocupado === item.id ? "Liberando..." : "Liberar"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {lojas.length ? (
        <ul className="pdv-liberacao-lista">
          {lojas.map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.nome}</strong>
                <span>Loja de {item.dono || "lojista"}{item.cidade ? ` · ${item.cidade}` : ""} · {quando(item.criadoEm)}</span>
              </div>
              <button type="button" disabled={ocupado === item.id} onClick={() => void liberar("lojas", item.id)}>
                {ocupado === item.id ? "Liberando..." : "Liberar"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
