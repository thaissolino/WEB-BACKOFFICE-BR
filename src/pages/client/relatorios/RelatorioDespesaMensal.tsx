import { FormEvent, Fragment, useEffect, useMemo, useState } from "react"
import SearchableSelect from "../cadastros/produtos/SearchableSelect"
import { CadastroFrame } from "../cadastros/CadastroShell"
import { lancamentoDaLoja, lancamentoDoPainel, listCatalog, type CatalogItem } from "../cadastros/catalog/catalogApi"
import { usePdvSession } from "../dashboard/PdvShell"
import { api } from "../../../services/api"
import { useNomeEstoque } from "../../../services/nomeEstoque"
import GestaoShell from "../../gestor/GestaoShell"
import { classificarDespesa } from "../../gestor/classificarDespesa"
import "../../gestor/gestao-pages.css"

type Escopo = "backoffice" | "loja"

const ORDEM = [
  "CUSTO COM PESSOAL",
  "DESPESAS COMERCIAIS",
  "DESPESAS OPERACIONAIS",
  "DESPESAS BANCÁRIAS",
  "INVESTIMENTOS",
  "RETIRADA DOS SÓCIOS",
  "AJUSTES DE LUCROS",
]

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"]

type ContaRef = { codigo: string; nome: string; grupo: string; centro: string }
type Filtro = { inicio: string; fim: string; codigo: string; centro: string; despesa: string; loja: string }

function chave(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
}

function mesAtual() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

function mesesEntre(inicio: string, fim: string) {
  const a = inicio.slice(0, 7)
  const b = fim.slice(0, 7)
  if (!/^\d{4}-\d{2}$/.test(a) || !/^\d{4}-\d{2}$/.test(b)) return [mesAtual()]
  let [ano, mes] = (a <= b ? a : b).split("-").map(Number)
  const limite = a <= b ? b : a
  const lista: string[] = []
  while (lista.length < 24) {
    const ym = `${ano}-${String(mes).padStart(2, "0")}`
    lista.push(ym)
    if (ym === limite) break
    mes += 1
    if (mes > 12) {
      mes = 1
      ano += 1
    }
  }
  return lista
}

function rotuloMes(ym: string) {
  const [ano, mes] = ym.split("-")
  return `${MESES[Number(mes) - 1] || mes}/${(ano || "").slice(2)}`
}

function competencia(ym: string) {
  const [ano, mes] = ym.split("-")
  return `${mes}/${ano}`
}

function parseValor(value: unknown) {
  const raw = String(value ?? "").trim().replace(/[R$\s]/g, "")
  if (!raw) return 0
  const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw
  const number = Number(normalized)
  return Number.isFinite(number) ? number : 0
}

function valorDe(item: CatalogItem) {
  const numero = parseValor(item.payload?.total)
  return String(item.payload?.tipo || "despesa") === "receita" ? -Math.abs(numero) : Math.abs(numero)
}

function mesDoLancamento(item: CatalogItem) {
  const data = String(item.payload?.data || item.createdAt || "")
  const ym = data.slice(0, 7)
  return /^\d{4}-\d{2}$/.test(ym) ? ym : ""
}

function money(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function percent(parte: number, total: number) {
  const valor = total ? (parte / total) * 100 : 0
  return `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
}

function contasDoPlano(rows: CatalogItem[]) {
  const contas: ContaRef[] = []
  const porNome = new Map<string, ContaRef>()
  const porCodigo = new Map<string, ContaRef>()
  const porCentro = new Map<string, string>()
  for (const row of rows) {
    const centro = row.name.trim().toLocaleUpperCase("pt-BR")
    const grupo = String(row.payload?.grupo || centro).trim().toUpperCase()
    const canonico = ORDEM.find((nome) => chave(nome) === chave(grupo)) || grupo || "DESPESAS OPERACIONAIS"
    if (centro) porCentro.set(chave(centro), canonico)
    const lista = Array.isArray(row.payload?.contas) ? row.payload.contas : []
    for (const item of lista) {
      if (!item || typeof item !== "object") continue
      const nome = String((item as { nome?: unknown }).nome || "").trim().toLocaleUpperCase("pt-BR")
      const codigo = String((item as { codigo?: unknown }).codigo || "").trim()
      if (!nome) continue
      const conta = { codigo, nome, grupo: canonico, centro }
      contas.push(conta)
      porNome.set(`${chave(canonico)}|${chave(nome)}`, conta)
      if (!porNome.has(chave(nome))) porNome.set(chave(nome), conta)
      if (codigo) porCodigo.set(codigo.toLowerCase(), conta)
    }
  }
  return { contas, porNome, porCodigo, porCentro }
}

function grupoDoLancamento(item: CatalogItem, mapa: ReturnType<typeof contasDoPlano>) {
  const grupo = String(item.payload?.grupo || "").trim()
  const centro = String(item.payload?.centro || "").trim()
  const plano = String(item.payload?.plano || item.name || "").trim()
  const codigo = String(item.payload?.planoCodigo || "").trim()
  const classe = classificarDespesa(item)
  if (classe.pelaConta) return { grupo: classe.grupo, nome: (plano || item.name).toLocaleUpperCase("pt-BR") }
  const peloGrupo = ORDEM.find((nome) => chave(nome) === chave(grupo))
  if (peloGrupo) return { grupo: peloGrupo, nome: (plano || item.name).toLocaleUpperCase("pt-BR") }
  const peloCentro = mapa.porCentro.get(chave(centro)) || mapa.porCentro.get(chave(grupo)) || mapa.porCentro.get(chave(plano))
  if (peloCentro && (centro || !plano)) return { grupo: peloCentro, nome: (plano || centro).toLocaleUpperCase("pt-BR") }
  const pelaConta = (codigo && mapa.porCodigo.get(codigo.toLowerCase())) || mapa.porNome.get(chave(plano))
  if (pelaConta) return { grupo: pelaConta.grupo, nome: pelaConta.nome }
  if (peloCentro) return { grupo: peloCentro, nome: (plano || item.name).toLocaleUpperCase("pt-BR") }
  return { grupo: "DESPESAS OPERACIONAIS", nome: (plano || item.name || "Despesa").toLocaleUpperCase("pt-BR") }
}

function centroBate(filtro: string, grupo: string, mapa: ReturnType<typeof contasDoPlano>) {
  if (!filtro) return true
  if (chave(filtro) === chave(grupo)) return true
  const alvo = mapa.porCentro.get(chave(filtro))
  return Boolean(alvo && chave(alvo) === chave(grupo))
}

function casaCodigo(item: CatalogItem, texto: string) {
  const lista = texto.split(/[,;]/).map((parte) => parte.trim().toLowerCase()).filter(Boolean)
  if (!lista.length) return true
  const codigo = String(item.payload?.planoCodigo || "").trim().toLowerCase()
  return lista.some((termo) => codigo === termo)
}

export default function RelatorioDespesaMensal({ scope = "backoffice" }: { scope?: Escopo }) {
  const { storeId } = usePdvSession()
  const nomeEstoque = useNomeEstoque(scope === "loja" ? "loja" : "backoffice")
  const base = useMemo<Filtro>(() => ({ inicio: mesAtual(), fim: mesAtual(), codigo: "", centro: "", despesa: "", loja: "todas" }), [])
  const [draft, setDraft] = useState<Filtro>(base)
  const [filtros, setFiltros] = useState<Filtro>(base)
  const [lancamentos, setLancamentos] = useState<CatalogItem[]>([])
  const [plano, setPlano] = useState<CatalogItem[]>([])
  const [lojas, setLojas] = useState<Array<{ id: string; nome: string }>>([])
  const [pronto, setPronto] = useState(false)
  const [erro, setErro] = useState("")

  useEffect(() => {
    let ativo = true
    Promise.all([
      listCatalog("account_plan", true).catch(() => [] as CatalogItem[]),
      listCatalog("expense").catch(() => {
        setErro("Não foi possível carregar as despesas.")
        return [] as CatalogItem[]
      }),
    ]).then(([planos, gastos]) => {
      if (!ativo) return
      setPlano(planos)
      setLancamentos(gastos)
      setPronto(true)
    })
    if (scope !== "backoffice") {
      return () => { ativo = false }
    }
    api.get("/backoffice/stores")
      .then(({ data }) => {
        const rows = (data?.stores || []) as Array<{ id: string; name: string; status?: string }>
        setLojas(rows.filter((item) => item.id && String(item.status || "ACTIVE") !== "INACTIVE").map((item) => ({ id: item.id, nome: item.name })))
      })
      .catch(() => setLojas([]))
    return () => { ativo = false }
  }, [scope])

  const mapa = useMemo(() => contasDoPlano(plano), [plano])
  const meses = useMemo(() => mesesEntre(filtros.inicio, filtros.fim), [filtros.inicio, filtros.fim])
  const centros = useMemo(() => {
    const nomes = new Map<string, string>()
    for (const conta of mapa.contas) nomes.set(conta.grupo, conta.centro || conta.grupo)
    return ORDEM.map((grupo) => nomes.get(grupo) || grupo)
  }, [mapa])
  const despesas = useMemo(() => {
    const lista = mapa.contas.filter((conta) => !draft.centro || chave(conta.centro) === chave(draft.centro) || chave(conta.grupo) === chave(draft.centro))
    return [...new Set(lista.map((conta) => conta.nome))].sort((a, b) => a.localeCompare(b, "pt-BR"))
  }, [draft.centro, mapa])

  const relatorio = useMemo(() => {
    const grupos = new Map<string, Map<string, number[]>>()
    for (const item of lancamentos) {
      if (scope === "loja") {
        if (!lancamentoDaLoja(item, undefined, storeId)) continue
      } else if (filtros.loja === "estoque") {
        if (!lancamentoDoPainel(item)) continue
      } else if (filtros.loja !== "todas" && String(item.payload?.storeId || "") !== filtros.loja) {
        continue
      }
      const mes = mesDoLancamento(item)
      const coluna = meses.indexOf(mes)
      if (coluna < 0) continue
      if (!casaCodigo(item, filtros.codigo)) continue
      const destino = grupoDoLancamento(item, mapa)
      if (!centroBate(filtros.centro, destino.grupo, mapa)) continue
      if (filtros.despesa && chave(destino.nome) !== chave(filtros.despesa)) continue
      if (!grupos.has(destino.grupo)) grupos.set(destino.grupo, new Map())
      const contas = grupos.get(destino.grupo)!
      if (!contas.has(destino.nome)) contas.set(destino.nome, meses.map(() => 0))
      const valores = contas.get(destino.nome)!
      valores[coluna] += valorDe(item)
    }
    const ordem = [...ORDEM, ...[...grupos.keys()].filter((nome) => !ORDEM.includes(nome))]
    return ordem
      .filter((nome) => grupos.has(nome))
      .map((nome) => {
        const contas = [...(grupos.get(nome)?.entries() || [])]
          .map(([conta, valores]) => ({ nome: conta, valores, total: valores.reduce((soma, valor) => soma + valor, 0) }))
          .filter((conta) => conta.valores.some((valor) => valor !== 0))
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
        const valores = meses.map((_, index) => contas.reduce((soma, conta) => soma + conta.valores[index], 0))
        return { nome, contas, valores, total: valores.reduce((soma, valor) => soma + valor, 0) }
      })
      .filter((grupo) => grupo.contas.length)
  }, [filtros, lancamentos, mapa, meses, scope, storeId])

  const totais = meses.map((_, index) => relatorio.reduce((soma, grupo) => soma + grupo.valores[index], 0))
  const totalGeral = totais.reduce((soma, valor) => soma + valor, 0)

  function visualizar(event?: FormEvent) {
    event?.preventDefault()
    setFiltros(draft)
    setPronto(true)
  }

  function planilha() {
    const linhas = [["DESPESA", ...meses.map(rotuloMes), "TOTAL DESPESA"]]
    for (const grupo of relatorio) {
      linhas.push([grupo.nome, ...grupo.valores.map(() => ""), ""])
      for (const conta of grupo.contas) linhas.push([conta.nome, ...conta.valores.map((valor) => valor.toFixed(2).replace(".", ",")), conta.total.toFixed(2).replace(".", ",")])
      linhas.push([`Total ${grupo.nome}`, ...grupo.valores.map((valor) => valor.toFixed(2).replace(".", ",")), grupo.total.toFixed(2).replace(".", ",")])
    }
    linhas.push(["TOTAL DESPESAS", ...totais.map((valor) => valor.toFixed(2).replace(".", ",")), totalGeral.toFixed(2).replace(".", ",")])
    const csv = linhas.map((linha) => linha.map((celula) => `"${String(celula).replace(/"/g, '""')}"`).join(";")).join("\n")
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "despesa-mensal.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  const lojaNome = filtros.loja === "todas" ? "Todas" : filtros.loja === "estoque" ? nomeEstoque : lojas.find((item) => item.id === filtros.loja)?.nome || "Loja"
  const corpo = (
    <div className="desp-mensal">
      <form className="iv-filtros" onSubmit={visualizar}>
        <label>
          Início da competência
          <input type="month" value={draft.inicio} onChange={(event) => setDraft({ ...draft, inicio: event.target.value })} />
        </label>
        <label>
          Fim da competência
          <input type="month" value={draft.fim} onChange={(event) => setDraft({ ...draft, fim: event.target.value })} />
        </label>
        <label>
          Código da despesa
          <input value={draft.codigo} placeholder="33631, 33901" onChange={(event) => setDraft({ ...draft, codigo: event.target.value })} autoComplete="off" />
        </label>
        <label>
          Centro de custo
          <SearchableSelect
            value={draft.centro || "Todas"}
            emptyLabel="Todas"
            options={["Todas", ...centros]}
            onChange={(nome) => setDraft({ ...draft, centro: !nome || nome === "Todas" ? "" : nome, despesa: "" })}
          />
        </label>
        <label>
          Despesa
          <SearchableSelect
            value={draft.despesa || "Todas"}
            emptyLabel="Todas"
            options={["Todas", ...despesas]}
            onChange={(nome) => setDraft({ ...draft, despesa: !nome || nome === "Todas" ? "" : nome })}
          />
        </label>
        {scope === "backoffice" ? (
          <label>
            Loja lançamento
            <SearchableSelect
              value={draft.loja === "estoque" ? nomeEstoque : draft.loja === "todas" ? "Todas" : lojas.find((item) => item.id === draft.loja)?.nome || "Todas"}
              emptyLabel="Todas"
              options={["Todas", nomeEstoque, ...lojas.map((item) => item.nome)]}
              onChange={(nome) => {
                if (!nome || nome === "Todas") setDraft({ ...draft, loja: "todas" })
                else if (nome === nomeEstoque) setDraft({ ...draft, loja: "estoque" })
                else setDraft({ ...draft, loja: lojas.find((item) => item.nome === nome)?.id || "todas" })
              }}
            />
          </label>
        ) : null}
        <div className="iv-acoes">
          <button className="iv-limpar" type="button" onClick={() => { setDraft(base); setFiltros(base) }}>Limpar</button>
          <button type="submit">Visualizar relatório</button>
          <button type="button" onClick={planilha}>Planilha</button>
        </div>
      </form>
      <p className="desp-filtros">Competência: {competencia(meses[0] || filtros.inicio)} a {competencia(meses[meses.length - 1] || filtros.fim)} · Loja: {scope === "loja" ? "Esta loja" : lojaNome}</p>
      {erro ? <p className="pdv-prod-status" role="alert">{erro}</p> : null}
      {pronto && !erro && !relatorio.length ? <p className="pdv-cad-kicker">Nenhuma despesa lançada neste período.</p> : null}
      {relatorio.length ? (
        <div className="dre-sheet">
          <table>
            <thead>
              <tr>
                <th>Despesa</th>
                {meses.map((mes) => <th key={mes}>{rotuloMes(mes)}</th>)}
                <th>Total despesa</th>
              </tr>
            </thead>
            <tbody>
              {relatorio.map((grupo) => (
                <Fragment key={grupo.nome}>
                  <tr className="dre-group">
                    <th scope="row">{grupo.nome}</th>
                    {meses.map((mes) => <td key={mes} />)}
                    <td />
                  </tr>
                  {grupo.contas.map((conta) => (
                    <tr className="dre-conta" key={`${grupo.nome}-${conta.nome}`}>
                      <th scope="row">{conta.nome}</th>
                      {conta.valores.map((valor, index) => <td key={meses[index]} className={valor < 0 ? "dre-neg" : ""}>{money(valor)}</td>)}
                      <td className={conta.total < 0 ? "dre-neg" : ""}>{money(conta.total)}</td>
                    </tr>
                  ))}
                  <tr className="dre-subtotal">
                    <th scope="row">Total {grupo.nome}</th>
                    {grupo.valores.map((valor, index) => <td key={meses[index]} className={valor < 0 ? "dre-neg" : ""}>{money(valor)}</td>)}
                    <td className={grupo.total < 0 ? "dre-neg" : ""}>{money(grupo.total)}</td>
                  </tr>
                  <tr className="desp-pct">
                    <th scope="row" />
                    {grupo.valores.map((valor, index) => <td key={meses[index]}>{percent(valor, grupo.total)}</td>)}
                    <td>100,00%</td>
                  </tr>
                </Fragment>
              ))}
              <tr className="dre-strong">
                <th scope="row">Total despesas</th>
                {totais.map((valor, index) => <td key={meses[index]} className={valor < 0 ? "dre-neg" : ""}>{money(valor)}</td>)}
                <td className={totalGeral < 0 ? "dre-neg" : ""}>{money(totalGeral)}</td>
              </tr>
              <tr className="desp-pct">
                <th scope="row" />
                {totais.map((valor, index) => <td key={meses[index]}>{percent(valor, totalGeral)}</td>)}
                <td>100,00%</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )

  if (scope === "loja") {
    return (
      <CadastroFrame>
        <section className="pdv-cad-page pdv-cli-page" aria-labelledby="desp-mensal-titulo">
          <div className="pdv-cad-sheet">
            <h1 id="desp-mensal-titulo">Relatório de despesa mensal</h1>
            {corpo}
          </div>
        </section>
      </CadastroFrame>
    )
  }

  return (
    <GestaoShell title="Relatório de despesa mensal" subtitle="Soma o que foi lançado em despesas e receitas, por centro de custo e mês.">
      {corpo}
    </GestaoShell>
  )
}
