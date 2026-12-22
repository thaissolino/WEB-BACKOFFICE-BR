import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import CadastroShell from "../CadastroShell"
import { getCatalog, updateCatalog } from "../catalog/catalogApi"
import { parseError } from "../../../../services/api"
import { avisarSalvo } from "../../avisoSalvo"
import { CHAVES_DE_TELA } from "./acessoEvento"
import { EVENTO_ALTERAR_LOJA, EVENTO_ALTERAR_PRECO, EVENTO_ALTERAR_PRODUTO_COMPRA, EVENTO_ATUALIZAR_ESTOQUE, EVENTO_ATUALIZAR_ESTOQUE_FIXO, EVENTO_ATUALIZAR_PESO, EVENTO_ATUALIZAR_PRODUTO, EVENTO_CONFIGURAR_TAXAS, EVENTO_CRIAR_CAIXA, EVENTO_DESCONTO, EVENTO_EDITAR_CAIXA, EVENTO_EXCLUIR_CAIXA, EVENTO_EDITAR_LISTA, EVENTO_ESTOQUE_LISTA, EVENTO_ESTORNAR_COMPRA, EVENTO_ESTORNAR_VENDA, EVENTO_PEDIR_LOJA, EVENTO_VER_CUSTO, EVENTO_VER_ESTOQUE_OUTRAS, EVENTO_VER_LUCRO_PAINEL, EVENTO_VER_PAINEL, EVENTO_VER_RANKING, EVENTO_VER_VENDA, EVENTO_TABELA_PRECOS, GROUP_EVENT_AREAS, GROUP_EVENTS, regraDoEvento } from "./groupEvents"

const EVENTOS_LIGADOS = new Set([
  ...CHAVES_DE_TELA,
  EVENTO_DESCONTO,
  EVENTO_CRIAR_CAIXA,
  EVENTO_EDITAR_CAIXA,
  EVENTO_EXCLUIR_CAIXA,
  EVENTO_VER_CUSTO,
  EVENTO_VER_VENDA,
  EVENTO_ALTERAR_PRECO,
  EVENTO_ATUALIZAR_ESTOQUE,
  EVENTO_ESTOQUE_LISTA,
  EVENTO_ATUALIZAR_ESTOQUE_FIXO,
  EVENTO_ATUALIZAR_PESO,
  EVENTO_ATUALIZAR_PRODUTO,
  EVENTO_EDITAR_LISTA,
  EVENTO_ESTORNAR_VENDA,
  EVENTO_ESTORNAR_COMPRA,
  EVENTO_ALTERAR_PRODUTO_COMPRA,
  EVENTO_ALTERAR_LOJA,
  EVENTO_CONFIGURAR_TAXAS,
  EVENTO_PEDIR_LOJA,
  EVENTO_VER_ESTOQUE_OUTRAS,
  EVENTO_VER_PAINEL,
  EVENTO_VER_LUCRO_PAINEL,
  EVENTO_VER_RANKING,
  EVENTO_TABELA_PRECOS,
  "wm10.249",
])

export default function GroupEventosPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const code = Number(params.get("id") || 0)
  const [groupName, setGroupName] = useState("")
  const [rules, setRules] = useState<Record<string, string>>({})
  const [filtro, setFiltro] = useState("")
  const [status, setStatus] = useState("")
  const [salvando, setSalvando] = useState(false)
  const regras = useRef<Record<string, string>>({})
  const grupo = useRef<{ name: string; active: boolean; payload: Record<string, unknown> } | null>(null)

  useEffect(() => {
    if (!code) return
    getCatalog("group", code)
      .then((item) => {
        setGroupName(item.name.toLocaleUpperCase("pt-BR"))
        grupo.current = { name: item.name, active: item.active, payload: item.payload }
        const next: Record<string, string> = {}
        for (const event of GROUP_EVENTS) next[event.key] = regraDoEvento(item.payload.eventos, event)
        regras.current = next
        setRules(next)
      })
      .catch(() => setStatus("Não foi possível carregar o grupo."))
  }, [code])

  const termo = filtro.trim().toLocaleLowerCase("pt-BR")
  // Só evento com função real aparece: evento sem função não é liberável.
  const visiveis = useMemo(
    () => GROUP_EVENTS.filter((event) => EVENTOS_LIGADOS.has(event.key) && (!termo || `${event.code} ${event.label} ${event.area}`.toLocaleLowerCase("pt-BR").includes(termo))),
    [termo],
  )

  async function gravar(next: Record<string, string>, avisar = false) {
    const atual = grupo.current
    if (!code || !atual || salvando) return
    setSalvando(true)
    try {
      const eventosReais = Object.fromEntries(Object.entries(next).filter(([key]) => EVENTOS_LIGADOS.has(key)))
      await updateCatalog("group", code, {
        name: atual.name,
        active: atual.active,
        payload: { ...atual.payload, eventos: eventosReais },
      })
      atual.payload = { ...atual.payload, eventos: eventosReais }
      setStatus("")
      if (avisar) avisarSalvo("Eventos salvos.")
    } catch (err) {
      setStatus(parseError(err).friend || "Não foi possível gravar.")
    } finally {
      setSalvando(false)
    }
  }

  function aplicar(next: Record<string, string>) {
    regras.current = next
    setRules(next)
    setStatus("")
  }

  function marcar(key: string, ligado: boolean) {
    aplicar({ ...regras.current, [key]: ligado ? "permitir" : "bloquear" })
  }

  function marcarArea(area: string, ligado: boolean) {
    const next = { ...regras.current }
    for (const event of GROUP_EVENTS) {
      if (event.area === area && EVENTOS_LIGADOS.has(event.key)) next[event.key] = ligado ? "permitir" : "bloquear"
    }
    aplicar(next)
  }

  if (!code) {
    return (
      <CadastroShell>
        <section className="pdv-cad-page">
          <p className="pdv-prod-status">Grupo inválido.</p>
        </section>
      </CadastroShell>
    )
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-group-events-page" aria-labelledby="grp-ev-page-title">
        <div className="wm-ev">
          <header className="wm-ev-head">
            <h1 id="grp-ev-page-title">Eventos do grupo {groupName || "…"}</h1>
            <p className="wm-ev-legenda">Só aparecem eventos que já fazem alguma coisa no sistema.</p>
            <div className="wm-ev-tools">
              <button className="pdv-cad-btn wm-ev-back" type="button" onClick={() => navigate("/client/usuarios/grupos")}>
                Voltar
              </button>
              <label className="wm-ev-search">
                Pesquisar
                <input value={filtro} onChange={(event) => setFiltro(event.target.value)} autoComplete="off" />
              </label>
            </div>
          </header>
          <div className="wm-ev-scroll">
          <div className="wm-ev-grid">
            {GROUP_EVENT_AREAS.map((area) => {
              const itens = visiveis.filter((event) => event.area === area)
              if (!itens.length) return null
              const todos = GROUP_EVENTS.filter((event) => event.area === area && EVENTOS_LIGADOS.has(event.key)).every((event) => rules[event.key] === "permitir")
              const algum = GROUP_EVENTS.filter((event) => event.area === area && EVENTOS_LIGADOS.has(event.key)).some((event) => rules[event.key] === "permitir")
              return (
                <div key={area} className="wm-ev-bloco">
                  <label className="wm-ev-sec">
                    <input
                      type="checkbox"
                      checked={todos}
                      ref={(el) => {
                        if (el) el.indeterminate = algum && !todos
                      }}
                      onChange={(event) => marcarArea(area, event.target.checked)}
                    />
                    {area}
                  </label>
                  <div className="wm-ev-itens">
                    {itens.map((event) => {
                      const ligado = rules[event.key] === "permitir"
                      return (
                        <label key={event.key} className={["wm-ev-item", EVENTOS_LIGADOS.has(event.key) ? "ligado" : ""].filter(Boolean).join(" ")} title={EVENTOS_LIGADOS.has(event.key) ? "Este evento já faz alguma coisa no sistema." : "Este evento ainda é só o nome. Ainda não faz nada."}>
                          <input type="checkbox" checked={ligado} onChange={(input) => marcar(event.key, input.target.checked)} />
                          <span>{event.code ? `${event.code} - ${event.label}` : event.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          {visiveis.length === 0 ? <p className="wm-ev-empty">Nenhum evento com esse nome.</p> : null}
          </div>
          <footer className="wm-ev-foot">
            {status ? <p className="wm-ev-status" role="status">{status}</p> : null}
            <button className="pdv-cad-btn pdv-cad-btn-green" type="button" disabled={salvando || !groupName} onClick={() => void gravar(regras.current, true)}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </footer>
        </div>
      </section>
    </CadastroShell>
  )
}
