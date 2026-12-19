import { useEffect, useMemo, useState } from "react"
import { listPainelVendas, type LojaPdvPayment, type LojaPdvSale } from "../movimentacoes/LojaVendasPainel"
import { usePainelVendas } from "../cadastros/usuarios/useVerCusto"
import { usePdvSession } from "./PdvShell"
import { useClientAuth } from "../../../hooks/clientAuth"

const PERIODOS = ["hoje", "ontem", "7", "mes", "passado", "30", "ano"] as const
const ROTULO: Record<(typeof PERIODOS)[number], string> = {
  hoje: "Hoje",
  ontem: "Ontem",
  "7": "7 dias",
  mes: "Este mês",
  passado: "Mês passado",
  "30": "30 dias",
  ano: "Este ano",
}

const CATEGORIAS = ["Celular", "Acessório", "JBL", "Alexa", "Assistência"] as const
const ICONE: Record<string, string> = { Celular: "📱", Acessório: "🎧", JBL: "🔊", Alexa: "🔵", Assistência: "🛠️" }
const COR: Record<string, string> = {
  Celular: "#9a4e24",
  Acessório: "#8d7355",
  JBL: "#c4a574",
  Alexa: "#6d5a7a",
  Assistência: "#b08968",
}

function iso(data: Date) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`
}

function intervalo(chave: (typeof PERIODOS)[number]) {
  const hoje = new Date()
  const fim = iso(hoje)
  if (chave === "hoje") return { inicio: fim, fim }
  if (chave === "ontem") {
    const dia = new Date(hoje)
    dia.setDate(dia.getDate() - 1)
    return { inicio: iso(dia), fim: iso(dia) }
  }
  if (chave === "7" || chave === "30") {
    const dia = new Date(hoje)
    dia.setDate(dia.getDate() - (chave === "7" ? 6 : 29))
    return { inicio: iso(dia), fim }
  }
  if (chave === "passado") {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)
    const fimMes = new Date(hoje.getFullYear(), hoje.getMonth(), 0)
    return { inicio: iso(ini), fim: iso(fimMes) }
  }
  if (chave === "ano") return { inicio: `${hoje.getFullYear()}-01-01`, fim: `${hoje.getFullYear()}-12-31` }
  return { inicio: iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), fim }
}

function anteriorDe(inicio: string, fim: string) {
  const ini = new Date(`${inicio}T12:00:00`)
  const end = new Date(`${fim}T12:00:00`)
  const dias = Math.round((end.getTime() - ini.getTime()) / 86400000) + 1
  const fimAnt = new Date(ini)
  fimAnt.setDate(fimAnt.getDate() - 1)
  const iniAnt = new Date(fimAnt)
  iniAnt.setDate(iniAnt.getDate() - (dias - 1))
  return { inicio: iso(iniAnt), fim: iso(fimAnt) }
}

function diaDaVenda(venda: LojaPdvSale) {
  return (venda.finalizedAt || venda.createdAt || "").slice(0, 10)
}

function brl(valor: number) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function curto(dia: string) {
  return dia.slice(8, 10) + "/" + dia.slice(5, 7)
}

function categoriaDaLinha(nome: string, categoria?: string) {
  const texto = `${categoria || ""} ${nome}`.toUpperCase()
  if (/ASSIST|REPARO|MANUTEN|CONSERTO/.test(texto)) return "Assistência"
  if (/IPHONE|SAMSUNG|XIAOMI|MOTOROLA|CELULAR|SEMINOVO|REDMI|POCO/.test(texto)) return "Celular"
  if (/JBL/.test(texto)) return "JBL"
  if (/ALEXA/.test(texto)) return "Alexa"
  return "Acessório"
}

function linhaValor(qty: number, price: number, discount: number) {
  return Math.max(0, qty) * Math.max(0, price - discount)
}

function nomeForma(forma: string) {
  return forma === "Upgrade" || /troca/i.test(forma) ? "Troca (abatido no aparelho)" : forma
}

function partes(pagamento: LojaPdvPayment) {
  return { forma: pagamento.method || "Não informada", valor: Number(pagamento.amount) || 0, troca: pagamento.troca }
}

function Variacao({ atual, anterior }: { atual: number; anterior: number }) {
  if (!(anterior > 0)) return <small className="pdv-dv-var neutro">sem base de comparação</small>
  const v = ((atual - anterior) / anterior) * 100
  return <small className={`pdv-dv-var ${v >= 0 ? "sobe" : "desce"}`}>{v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1).replace(".", ",")}% vs. período anterior</small>
}

function Grafico({ inicio, fim, mapa }: { inicio: string; fim: string; mapa: Record<string, number> }) {
  const dias: string[] = []
  const cursor = new Date(`${inicio}T12:00:00`)
  const limite = new Date(`${fim}T12:00:00`)
  while (cursor <= limite && dias.length < 370) {
    dias.push(iso(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  const porSemana = dias.length > 62
  const barras: { rotulo: string; valor: number }[] = []
  if (!porSemana) dias.forEach((dia) => barras.push({ rotulo: dia, valor: mapa[dia] || 0 }))
  else {
    for (let i = 0; i < dias.length; i += 7) {
      const fatia = dias.slice(i, i + 7)
      barras.push({ rotulo: fatia[0], valor: fatia.reduce((soma, dia) => soma + (mapa[dia] || 0), 0) })
    }
  }
  const max = Math.max(1, ...barras.map((barra) => barra.valor))
  const largura = 640
  const altura = 150
  const w = largura / Math.max(barras.length, 1)
  const pico = Math.max(0, ...barras.map((barra) => barra.valor))
  return (
    <div className="pdv-dv-grafico">
      <svg viewBox={`0 0 ${largura} ${altura + 22}`} role="img" aria-label="Vendas por dia">
        {[0.25, 0.5, 0.75, 1].map((p) => <line key={p} x1="0" x2={largura} y1={altura - altura * p} y2={altura - altura * p} className="pdv-dv-grade" />)}
        {barras.map((barra, indice) => {
          const h = (barra.valor / max) * altura
          return (
            <rect key={`${barra.rotulo}-${indice}`} x={indice * w + w * 0.18} y={altura - h} width={Math.max(2, w * 0.64)} height={Math.max(h, barra.valor > 0 ? 3 : 0)} rx={Math.min(5, w * 0.3)} className="pdv-dv-barra">
              <title>{`${curto(barra.rotulo)}: ${brl(barra.valor)}`}</title>
            </rect>
          )
        })}
        <text x="0" y={altura + 16} className="pdv-dv-eixo">{curto(inicio)}</text>
        <text x={largura} y={altura + 16} textAnchor="end" className="pdv-dv-eixo">{curto(fim)}</text>
      </svg>
      <p>Pico: <b>{brl(pico)}</b>{porSemana ? " por semana" : " em um dia"}</p>
    </div>
  )
}

type ItemVenda = {
  id: string
  dia: string
  nome: string
  categoria: string
  valor: number
  qty: number
  vendedor: string
  cliente: string
  formas: string
  trocas: { nome: string; valor: number; imei?: string }[]
}

export default function PainelVendasHome() {
  const acesso = usePainelVendas()
  const verPainel = acesso?.painel === true
  const verLucro = acesso?.lucro === true
  const verRanking = acesso?.ranking === true || verPainel
  const soRanking = verRanking && !verPainel
  const { storeName, stores } = usePdvSession()
  const { client } = useClientAuth()
  const cacheChave = client?.id ? "gv-painel-vendas:" + client.id : ""
  const guardado = useMemo(() => {
    try {
      if (!cacheChave) return null
      const cru = JSON.parse(localStorage.getItem(cacheChave) || "") as { em?: number; sales?: LojaPdvSale[]; lojas?: Array<{ id: string; name: string }> }
      if (!cru?.em || Date.now() - cru.em > 24 * 60 * 60 * 1000 || !Array.isArray(cru.sales)) return null
      return cru
    } catch { return null }
  }, [cacheChave])
  const [periodo, setPeriodo] = useState<(typeof PERIODOS)[number]>("mes")
  const [categoria, setCategoria] = useState<"todas" | (typeof CATEGORIAS)[number]>("todas")
  const [vendas, setVendas] = useState<LojaPdvSale[]>(() => guardado?.sales || [])
  const [lojasPainel, setLojasPainel] = useState<Array<{ id: string; name: string }>>(() => guardado?.lojas || [])
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro">(() => (guardado ? "ok" : "carregando"))

  useEffect(() => {
    if (!acesso || (!acesso.painel && !acesso.ranking)) return
    let vivo = true
    // Com cache, mostra na hora e revalida em segundo plano sem piscar.
    if (!guardado) setEstado("carregando")
    listPainelVendas()
      .then((painel) => {
        if (!vivo) return
        setVendas(painel.sales)
        setLojasPainel(painel.lojas)
        setEstado("ok")
        try {
          if (cacheChave) {
            const texto = JSON.stringify({ em: Date.now(), sales: painel.sales, lojas: painel.lojas })
            if (texto.length < 1500000) localStorage.setItem(cacheChave, texto)
          }
        } catch { /* sem espaço; segue sem cache */ }
      })
      .catch(() => {
        if (vivo && !guardado) setEstado("erro")
      })
    return () => {
      vivo = false
    }
  }, [acesso, cacheChave])

  const resumo = useMemo(() => {
    const { inicio, fim } = intervalo(periodo)
    const antes = anteriorDe(inicio, fim)
    const noIntervalo = (venda: LojaPdvSale, ini: string, end: string) => {
      const dia = diaDaVenda(venda)
      return dia >= ini && dia <= end
    }
    const baseLojas = lojasPainel.length ? lojasPainel : stores
    const lojas = (baseLojas.length ? baseLojas : estado === "carregando" ? [] : [{ id: storeName || "loja", name: storeName || "Esta loja" }]).map((loja) => ({
      id: loja.id,
      name: loja.name || "Loja",
    }))
    const idDaLoja = (venda: LojaPdvSale) => {
      const marcado = (venda.storeId || "").trim()
      if (marcado && lojas.some((loja) => loja.id === marcado)) return marcado
      const nome = (venda.lojaNome || venda.caixaName || "").trim()
      const achou = lojas.find((loja) => loja.name && nome && loja.name.localeCompare(nome, "pt-BR", { sensitivity: "accent" }) === 0)
      if (achou) return achou.id
      if (lojas.length === 1) return lojas[0].id
      return ""
    }
    const ler = (ini: string, end: string, fonte: LojaPdvSale[] = vendas) => {
      const mapa: Record<string, number> = {}
      const categorias: Record<string, { qtd: number; total: number }> = {}
      const formas: Record<string, number> = {}
      const vendedores: Record<string, { nome: string; qtd: number; total: number }> = {}
      const itens: ItemVenda[] = []
      const trocas: { nome: string; valor: number; dia: string; imei?: string }[] = []
      let celulares = 0
      let qtdVendas = 0
      let lucro = 0
      let custo = 0
      let comCusto = 0
      let total = 0
      for (const venda of fonte.filter((item) => noIntervalo(item, ini, end))) {
        const dia = diaDaVenda(venda)
        const vendedor = venda.sellerName?.trim() || "Sem vendedor"
        if (!vendedores[vendedor]) vendedores[vendedor] = { nome: vendedor, qtd: 0, total: 0 }
        const pagamentos = (venda.payments || []).map(partes)
        const textoFormas = pagamentos.map((parte) => `${nomeForma(parte.forma)} ${brl(parte.valor)}`).join(" + ")
        const trocasDaVenda: ItemVenda["trocas"] = []
        for (const parte of pagamentos) {
          formas[parte.forma] = (formas[parte.forma] || 0) + parte.valor
          if (parte.troca?.name || parte.troca?.imei) {
            const troca = { nome: parte.troca.name || "Aparelho", valor: parte.valor, dia, imei: parte.troca.imei }
            trocas.push(troca)
            trocasDaVenda.push(troca)
          }
        }
        let totalVendaFiltrado = 0
        for (const linha of venda.lines || []) {
          const cat = categoriaDaLinha(linha.name, linha.category)
          if (categoria !== "todas" && cat !== categoria) continue
          const valor = linhaValor(linha.qty, linha.price, linha.discount)
          if (!categorias[cat]) categorias[cat] = { qtd: 0, total: 0 }
          categorias[cat].qtd += linha.qty
          categorias[cat].total += valor
          totalVendaFiltrado += valor
          if (cat === "Celular") {
            celulares += linha.qty
            vendedores[vendedor].qtd += linha.qty
          }
          vendedores[vendedor].total += valor
          const custoLinha = Number((linha as { cost?: number }).cost) || 0
          if (custoLinha > 0) {
            custo += custoLinha * Math.max(0, linha.qty)
            lucro += valor - custoLinha * Math.max(0, linha.qty)
            comCusto += linha.qty
          }
          itens.push({
            id: `${venda.id}-${linha.code}-${itens.length}`,
            dia,
            nome: linha.name,
            categoria: cat,
            valor,
            qty: linha.qty,
            vendedor,
            cliente: venda.customerName || "Consumidor",
            formas: textoFormas,
            trocas: trocasDaVenda,
          })
        }
        if (categoria === "todas" && (venda.lines || []).length === 0) totalVendaFiltrado = Number(venda.total) || 0
        total += categoria === "todas" ? Number(venda.total) || totalVendaFiltrado : totalVendaFiltrado
        mapa[dia] = (mapa[dia] || 0) + (categoria === "todas" ? Number(venda.total) || 0 : totalVendaFiltrado)
        if (totalVendaFiltrado > 0 || (categoria === "todas" && (Number(venda.total) || 0) > 0)) qtdVendas += 1
      }
      return { mapa, categorias, formas, vendedores, itens, trocas, celulares, lucro, custo, comCusto, total, qtdVendas }
    }
    const atual = ler(inicio, fim)
    const passado = ler(antes.inicio, antes.fim)
    const ranking = Object.values(atual.vendedores).filter((item) => item.total > 0 || item.qtd > 0).sort((a, b) => b.qtd - a.qtd || b.total - a.total)
    const porLoja = lojas.map((loja) => ({
      ...loja,
      ...ler(inicio, fim, vendas.filter((venda) => idDaLoja(venda) === loja.id)),
    }))
    const lugares = [...porLoja].sort((a, b) => b.total - a.total)
    return { inicio, fim, ...atual, anterior: passado.total, ranking, vendasCaixa: vendas.length, porLoja, lugares }
  }, [vendas, periodo, categoria, stores, lojasPainel, storeName, estado])

  const ticket = resumo.qtdVendas ? resumo.total / resumo.qtdVendas : 0
  const topo = resumo.ranking.slice(0, 3)
  const podio = topo.length === 3 ? [topo[1], topo[0], topo[2]] : topo
  const maiorRank = Math.max(1, ...resumo.ranking.map((item) => item.qtd || item.total))

  if (!acesso || (!verPainel && !verRanking)) return null

  return (
    <section className="pdv-bi pdv-dv" id="pdv-bi" aria-labelledby="pdv-bi-titulo">
      <div className="pdv-bi-topo">
        <div>
          <p className="pdv-home-shortcuts-title">Uso interno · Vendas</p>
          <h2 id="pdv-bi-titulo">{soRanking ? "Ranking de vendedores" : "Dashboard de vendas"}</h2>
          <p className="pdv-dv-sub">{soRanking ? "Quem mais vendeu em todas as lojas neste período." : "Vendas por categoria, com comparação ao período anterior."}</p>
        </div>
      </div>
      <div className="pdv-dv-filtros">
        <div>
          <span>Período</span>
          <div className="pdv-bi-chips">
            {PERIODOS.map((item) => (
              <button key={item} type="button" className={periodo === item ? "on" : ""} onClick={() => setPeriodo(item)}>{ROTULO[item]}</button>
            ))}
          </div>
        </div>
        {soRanking ? null : (
        <div>
          <span>Categoria</span>
          <div className="pdv-bi-chips">
            <button type="button" className={categoria === "todas" ? "on" : ""} onClick={() => setCategoria("todas")}>Todas</button>
            {CATEGORIAS.map((item) => (
              <button key={item} type="button" className={categoria === item ? "on" : ""} onClick={() => setCategoria(item)}>{ICONE[item]} {item}</button>
            ))}
          </div>
        </div>
        )}
      </div>

      {estado === "carregando" && stores.length === 0 && lojasPainel.length === 0 ? <p className="pdv-bi-vazio">Carregando as lojas…</p> : null}
      {estado === "erro" ? <p className="pdv-bi-vazio">Não consegui ler o caixa. Atualize a página.</p> : null}
      {estado === "ok" || stores.length > 0 || lojasPainel.length > 0 ? (
        <>
          {verPainel ? (
          <div className="pdv-dv-kpis">
            <article>
              <span>Total vendido</span>
              <b>{brl(resumo.total)}</b>
              <Variacao atual={resumo.total} anterior={resumo.anterior} />
            </article>
            <article>
              <span>📱 Celulares vendidos</span>
              <b>{resumo.celulares}</b>
              <small>aparelhos no período</small>
            </article>
            <article>
              <span>Ticket médio</span>
              <b>{brl(ticket)}</b>
              <small>{resumo.itens.length} item(ns) · {curto(resumo.inicio)} a {curto(resumo.fim)}</small>
            </article>
            {verLucro ? (
              <article>
                <span>💰 Lucro dos aparelhos vendidos</span>
                <b className={resumo.lucro >= 0 ? "sobe" : "desce"}>{brl(resumo.lucro)}</b>
                <small>{resumo.comCusto > 0 ? `Média ${brl(resumo.lucro / resumo.comCusto)} por item · ` : ""}{resumo.comCusto} item(ns) com custo</small>
              </article>
            ) : null}
          </div>
          ) : null}

          {verPainel && verLucro ? (
            <article className="pdv-dv-painel pdv-dv-lucro">
              <span>💰 Lucro dos itens que têm custo lançado</span>
              <b className={resumo.lucro >= 0 ? "sobe" : "desce"}>{brl(resumo.lucro)}</b>
              <small>
                {CATEGORIAS.filter((nome) => resumo.categorias[nome]).map((nome) => `${ICONE[nome]} ${nome} ${brl(resumo.categorias[nome].total)}`).join(" · ") || "Sem venda no período."}
                {resumo.comCusto > 0 && resumo.custo + resumo.lucro > 0 ? ` · margem ${((resumo.lucro / (resumo.custo + resumo.lucro)) * 100).toFixed(1).replace(".", ",")}%` : ""}
              </small>
            </article>
          ) : null}

          {verPainel ? (
          <article className="pdv-dv-painel">
            <h3>Evolução no período</h3>
            <Grafico inicio={resumo.inicio} fim={resumo.fim} mapa={resumo.mapa} />
          </article>
          ) : null}

          {verPainel ? (
          <div className="pdv-dv-lojas">
            {resumo.porLoja.map((loja) => {
              const lugar = resumo.lugares.findIndex((item) => item.id === loja.id) + 1
              return (
                <article className="pdv-dv-painel pdv-dv-loja" key={loja.id}>
                  <div className="pdv-dv-loja-topo">
                    <div>
                      <strong><i />{loja.name}</strong>
                      <small>{curto(resumo.inicio)} a {curto(resumo.fim)}</small>
                      <small>{loja.qtdVendas} venda(s) desta loja</small>
                    </div>
                    <div className="pdv-dv-loja-total">
                      <b>{estado === "carregando" ? "…" : brl(loja.total)}</b>
                      {verLucro && loja.comCusto > 0 ? (
                        <small>💰 Lucro {brl(loja.lucro)} · média {brl(loja.lucro / loja.comCusto)}</small>
                      ) : null}
                      {loja.total > 0 ? <em>{lugar}º lugar</em> : null}
                    </div>
                  </div>
                  {CATEGORIAS.map((nome) => {
                    const item = loja.categorias[nome] || { qtd: 0, total: 0 }
                    return (
                      <div className="pdv-dv-meta" key={nome}>
                        <div><span>{ICONE[nome]} {nome}</span><b>{brl(item.total)}{nome === "Celular" ? ` · ${item.qtd} un.` : ""}</b></div>
                        <div className="pdv-dv-trilho"><i style={{ width: item.total > 0 ? "100%" : "0%", background: COR[nome] }} /></div>
                      </div>
                    )
                  })}
                </article>
              )
            })}
          </div>
          ) : null}

          {verRanking ? (
          <article className="pdv-dv-painel">
            <h3>🏆 Ranking de vendedores</h3>
            <p className="pdv-dv-hint">Quem mais vendeu aparelhos em todas as lojas neste período. No empate, vale o total vendido.</p>
            {podio.length === 0 ? <p className="pdv-bi-vazio">Nenhuma venda neste período.</p> : (
              <div className="pdv-dv-podio">
                {podio.map((item) => {
                  const pos = topo.indexOf(item) + 1
                  return (
                    <div className={`pdv-dv-lugar p${pos}`} key={item.nome}>
                      <span>{item.nome.slice(0, 1).toUpperCase()}<em>{pos === 1 ? "🥇" : pos === 2 ? "🥈" : "🥉"}</em></span>
                      <b>{item.nome}</b>
                      <small>{item.qtd} aparelho(s)</small>
                      <strong>{brl(item.total)}</strong>
                      <i style={{ height: `${36 + ((item.qtd || item.total) / maiorRank) * 52}px` }} />
                    </div>
                  )
                })}
              </div>
            )}
            {resumo.ranking.slice(3).map((item, indice) => (
              <div className="pdv-dv-rank" key={item.nome}>
                <span>{indice + 4}º {item.nome}</span>
                <i><b style={{ width: `${Math.max(4, ((item.qtd || item.total) / maiorRank) * 100)}%` }} /></i>
                <strong>{item.qtd} aparelho(s) · {brl(item.total)}</strong>
              </div>
            ))}
          </article>
          ) : null}

          {verPainel ? (
          <div className="pdv-dv-grade">
            <article className="pdv-dv-painel">
              <h3>Formas de pagamento</h3>
              {Object.keys(resumo.formas).length === 0 ? <p className="pdv-bi-vazio">Sem pagamentos no período.</p> : Object.entries(resumo.formas).sort((a, b) => b[1] - a[1]).map(([nome, valor]) => (
                <div className="pdv-dv-linha" key={nome}><span>{nomeForma(nome)}</span><b>{brl(valor)}</b></div>
              ))}
              <h3>Trocas</h3>
              {resumo.trocas.length === 0 ? <p className="pdv-bi-vazio">Nenhuma troca neste período.</p> : resumo.trocas.slice(0, 6).map((item, indice) => (
                <div className="pdv-dv-linha" key={`${item.nome}-${indice}`}><span>{curto(item.dia)} · {item.nome}</span><b>{brl(item.valor)}</b></div>
              ))}
            </article>
          </div>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
