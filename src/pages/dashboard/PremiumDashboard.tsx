import { FormEvent, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { BarChart3, Calculator, Clock3, LayoutGrid, List, Megaphone, Package, Receipt, RotateCcw, Search, ShoppingBag, Sparkles, Store, TrendingUp, Truck, Users, Wallet } from "lucide-react"
import { parseError } from "../../services/api"
import { salvarNomeEstoque, useNomeEstoque } from "../../services/nomeEstoque"
import { useHomePainel, type HomeVendasLoja } from "./useDashboardData"
import LiberacoesPainel from "./LiberacoesPainel"
import "./premium.css"

function NomeDaLoja() {
  const atual = useNomeEstoque("backoffice")
  const [nome, setNome] = useState(atual)
  const [status, setStatus] = useState("")
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    setNome(atual)
  }, [atual])

  async function salvar(event: FormEvent) {
    event.preventDefault()
    const limpo = nome.trim()
    if (limpo.length < 2) {
      setStatus("Escreva o nome da loja.")
      return
    }
    setSalvando(true)
    setStatus("")
    try {
      const salvo = await salvarNomeEstoque(limpo)
      setNome(salvo)
      setStatus("Nome salvo. O caixa, os relatórios e o lojista passam a usar esse nome.")
    } catch (err) {
      setStatus(parseError(err).friend || "Não foi possível salvar o nome.")
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="pdv-board-section pdv-home-config" aria-labelledby="home-loja-nome">
      <div className="pdv-board-section-head">
        <h2 id="home-loja-nome">Configuração da loja</h2>
      </div>
      <form className="pdv-home-loja" onSubmit={(event) => void salvar(event)}>
        <label htmlFor="home-nome-loja">
          Nome da loja
          <input
            id="home-nome-loja"
            value={nome}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setNome(event.target.value)}
          />
        </label>
        <button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar nome"}</button>
        <p>Esse nome aparece no caixa, nas vendas, no DRE e na consulta de estoque do lojista.</p>
        {status ? <p role="status">{status}</p> : null}
      </form>
    </section>
  )
}

function reais(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
}

function quando(iso: string) {
  if (!iso) return "—"
  const data = new Date(iso)
  if (Number.isNaN(data.getTime())) return "—"
  return data.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
}

function statusLabel(status: string) {
  if (status === "espera") return "Em aberto"
  if (status === "estornada") return "Estornada"
  return "Concluída"
}

function numero(loading: boolean, value: number | undefined) {
  if (loading || value === undefined) return "—"
  return value.toLocaleString("pt-BR")
}


const ACESSO_RAPIDO = [
  { to: "/gestao/movimentacoes/vendas/todas", label: "Vendas", icon: Receipt, feature: "esq" },
  { to: "/gestao/compras", label: "Compras", icon: ShoppingBag, feature: "dir" },
  { to: "/lojas", label: "Lojas", icon: Store },
  { to: "/cadastro-lojistas", label: "Lojistas", icon: Users },
  { to: "/cadastro-produtos", label: "Produtos", icon: List },
  { to: "/cadastro-fornecedores", label: "Fornecedores", icon: Truck },
  { to: "/gestao/caixas", label: "Caixas", icon: Wallet },
  { to: "/operators-management", label: "Operadores", icon: Users },
] as const

const FERRAMENTAS = [
  { to: "/gestao/relatorios/imei", label: "Buscar IMEI", texto: "Rastreio completo do aparelho", icon: Search },
  { to: "/gestao/compras?aba=melhores-precos", label: "Melhores Preços", texto: "Comparar fornecedores e trânsito", icon: Calculator },
  { to: "/gestao/caixas?aba=caixas-lojas", label: "Caixas das lojas", texto: "Conferir caixas liberados", icon: Package },
  { to: "/backoffice/avisos", label: "Avisos", texto: "Avisos para os clientes", icon: Megaphone },
] as const

function Variacao({ atual, anterior }: { atual: number; anterior: number }) {
  if (!(anterior > 0)) return <small className="adm-vendas-var neutro">sem base de comparação</small>
  const v = ((atual - anterior) / anterior) * 100
  return (
    <small className={`adm-vendas-var ${v >= 0 ? "sobe" : "desce"}`}>
      {v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1).replace(".", ",")}% vs. período anterior
    </small>
  )
}

function whatsHref(fone: string) {
  const digitos = fone.replace(/\D/g, "")
  if (!digitos) return ""
  return `https://wa.me/${digitos.startsWith("55") ? digitos : `55${digitos}`}`
}

function Grafico14({ dias }: { dias: HomeVendasLoja["dias14"] }) {
  const largura = 720
  const altura = 190
  const margem = { topo: 18, direita: 14, baixo: 30, esquerda: 52 }
  const maior = Math.max(1, ...dias.map((item) => item.total))
  const teto = maior * 1.15
  const x = (i: number) => margem.esquerda + (i * (largura - margem.esquerda - margem.direita)) / Math.max(1, dias.length - 1)
  const y = (valor: number) => margem.topo + (1 - valor / teto) * (altura - margem.topo - margem.baixo)
  const pontos = dias.map((item, i) => `${x(i)},${y(item.total)}`).join(" ")
  const area = `${margem.esquerda},${y(0)} ${pontos} ${x(dias.length - 1)},${y(0)}`
  const rotulo = (valor: number) => (valor >= 1000 ? `${Math.round(valor / 1000)}k` : String(Math.round(valor)))
  return (
    <svg className="adm-vendas-grafico" viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label="Vendas dos últimos 14 dias">
      {[0, 0.25, 0.5, 0.75, 1].map((fracao) => (
        <g key={fracao}>
          <line x1={margem.esquerda} x2={largura - margem.direita} y1={y(teto * fracao)} y2={y(teto * fracao)} className="adm-vendas-grade" />
          <text x={margem.esquerda - 8} y={y(teto * fracao) + 4} textAnchor="end" className="adm-vendas-eixo">{rotulo(teto * fracao)}</text>
        </g>
      ))}
      <polygon points={area} className="adm-vendas-area" />
      <polyline points={pontos} className="adm-vendas-linha" />
      {dias.map((item, i) => (
        <g key={item.dia}>
          <circle cx={x(i)} cy={y(item.total)} r="4" className="adm-vendas-ponto">
            <title>{`${item.dia.slice(8, 10)}/${item.dia.slice(5, 7)} · ${reais(item.total)}`}</title>
          </circle>
          {i % 2 === 0 ? (
            <text x={x(i)} y={altura - 8} textAnchor="middle" className="adm-vendas-eixo">
              {item.dia.slice(8, 10)}/{item.dia.slice(5, 7)}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  )
}

function VendasDaLoja({ dados, loading }: { dados?: HomeVendasLoja | null; loading: boolean }) {
  const hoje = new Date()
  const diasRestantes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate() - hoje.getDate()
  const mesNome = hoje.toLocaleDateString("pt-BR", { month: "long" })
  const topo = (dados?.rankingVendedores || []).slice(0, 5)
  const podio = topo.length >= 5
    ? [topo[3], topo[1], topo[0], topo[2], topo[4]]
    : topo.length === 4
      ? [topo[3], topo[1], topo[0], topo[2]]
      : topo.length === 3
        ? [topo[1], topo[0], topo[2]]
        : topo
  const demais = (dados?.rankingVendedores || []).slice(5)
  const maiorDemais = Math.max(1, ...demais.map((item) => item.total))
  const total14 = (dados?.dias14 || []).reduce((soma, item) => soma + item.total, 0)
  const media14 = dados?.dias14.length ? total14 / dados.dias14.length : 0
  const melhor14 = (dados?.dias14 || []).reduce(
    (melhor, item) => (item.total > melhor.total ? item : melhor),
    { dia: "", total: 0 },
  )
  const valor = (n?: number) => (loading || !dados ? "…" : reais(n || 0))

  return (
    <section className="adm-vendas" aria-labelledby="adm-vendas-titulo">
      <h2 id="adm-vendas-titulo" className="adm-vendas-titulo">Vendas da loja</h2>
      <p className="adm-vendas-sub">Somando todas as lojas e lojistas, igual ao painel deles.</p>

      <div className="adm-vendas-kpis">
        <article className="tom-hoje">
          <span>Vendas de hoje</span>
          <b>{valor(dados?.hoje.total)}</b>
          {dados ? <Variacao atual={dados.hoje.total} anterior={dados.ontem.total} /> : null}
          <small>{dados ? `${dados.hoje.qtd} venda(s) · ontem ${reais(dados.ontem.total)}` : " "}</small>
        </article>
        <article className="tom-ticket">
          <span>Ticket médio de hoje</span>
          <b>{valor(dados?.hoje.ticket)}</b>
          {dados ? <Variacao atual={dados.hoje.ticket} anterior={dados.ontem.ticket} /> : null}
          <small>{dados ? `ontem ${reais(dados.ontem.ticket)}` : " "}</small>
        </article>
        <article className="tom-mes">
          <span>Vendas do mês</span>
          <b>{valor(dados?.mes.total)}</b>
          {dados ? <Variacao atual={dados.mes.total} anterior={dados.mesAnterior.total} /> : null}
          <small>{dados ? `${diasRestantes} dia(s) restante(s) · mesmo período do mês passado ${reais(dados.mesAnterior.total)}` : " "}</small>
        </article>
        <article className="tom-lucro">
          <span>Lucro do mês</span>
          <b className={dados && dados.lucroMes < 0 ? "desce" : "sobe"}>{valor(dados?.lucroMes)}</b>
          {dados ? <Variacao atual={dados.lucroMes} anterior={dados.lucroMesAnterior} /> : null}
          <small>{dados ? `${dados.comCustoMes} item(ns) com custo neste mês` : " "}</small>
        </article>
      </div>

      <article className="adm-vendas-painel adm-vendas-rank">
        <header className="adm-vendas-rank-cabeca">
          <span aria-hidden="true">🏆</span>
          <div>
            <h3>Ranking de vendedores</h3>
            <p>Pódio do mês - {mesNome} {hoje.getFullYear()}</p>
          </div>
        </header>
        {loading ? <p className="pdv-empty">Carregando ranking...</p> : null}
        {!loading && podio.length === 0 ? <p className="pdv-empty">Nenhum vendedor vendeu neste mês.</p> : null}
        {podio.length ? (
          <div className={`adm-vendas-podio${podio.length > 3 ? " cinco" : ""}`}>
            {podio.map((item) => {
              const pos = topo.indexOf(item) + 1
              return (
                <div className={`adm-vendas-lugar p${pos}`} key={`${item.nome}-${item.lojista}`}>
                  {pos === 1 ? <span className="adm-vendas-coroa" aria-hidden="true">👑</span> : <span className="adm-vendas-coroa-vazia" aria-hidden="true" />}
                  <span className="adm-vendas-foto" aria-hidden="true">{item.nome.slice(0, 1).toUpperCase()}</span>
                  <div className="adm-vendas-bloco">
                    <em>{pos}º</em>
                    <b>{item.nome}</b>
                    {item.lojista ? <small>{item.lojista}</small> : null}
                    <small>{reais(item.total)}</small>
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}
        {demais.length ? (
          <ul className="adm-vendas-demais">
            {demais.map((item, indice) => (
              <li key={`${item.nome}-${item.lojista}`}>
                <span>{indice + 6}º {item.nome}{item.lojista ? ` · ${item.lojista}` : ""}</span>
                <i><b style={{ width: `${Math.max(4, (item.total / maiorDemais) * 100)}%` }} /></i>
                <strong>{reais(item.total)}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="adm-vendas-grafico-bloco">
          <h4>Vendas dos últimos 14 dias</h4>
          {dados?.dias14.length ? <Grafico14 dias={dados.dias14} /> : <p className="pdv-empty">Carregando gráfico...</p>}
          {dados ? (
            <p className="adm-vendas-resumo">
              Média 14 dias: {reais(media14)} • Melhor dia: {melhor14.dia ? `${melhor14.dia.slice(8, 10)}/${melhor14.dia.slice(5, 7)}` : "—"} {reais(melhor14.total)}
            </p>
          ) : null}
        </div>
      </article>

      <div className="adm-vendas-cards">
        <article className="adm-vendas-painel tom-estoque">
          <h3>Estoque acabando</h3>
          <p className="adm-vendas-dica">Os mais vendidos deste mês com 3 unidades ou menos.</p>
          {dados && dados.estoqueAcabando.length === 0 ? <p className="pdv-empty">Nenhum dos mais vendidos está com 3 unidades ou menos.</p> : null}
          {(dados?.estoqueAcabando || []).map((item) => (
            <div className="adm-vendas-linha" key={item.nome}>
              <span>{item.nome}</span>
              <b className={item.qtd <= 1 ? "critico" : "baixo"}>{item.qtd} un. · {item.qtd <= 1 ? "Crítico" : "Baixo"}</b>
            </div>
          ))}
        </article>
        <article className="adm-vendas-painel tom-niver">
          <h3>Aniversariantes</h3>
          <p className="adm-vendas-dica">Hoje e os próximos 7 dias.</p>
          {dados && dados.aniversariantes.length === 0 ? <p className="pdv-empty">Nenhum aniversário nesta semana.</p> : null}
          {(dados?.aniversariantes || []).map((item) => (
            <div className="adm-vendas-linha" key={`${item.nome}-${item.dia}`}>
              <span>{item.nome} · {item.dia}</span>
              {whatsHref(item.fone) ? <a href={whatsHref(item.fone)} target="_blank" rel="noreferrer">WhatsApp</a> : <small>sem telefone</small>}
            </div>
          ))}
        </article>
        <article className="adm-vendas-painel tom-sumidos">
          <h3>Clientes sumidos</h3>
          <p className="adm-vendas-dica">{dados ? `${dados.clientesSumidosTotal} cliente(s) sem compra há 60 dias ou mais.` : " "}</p>
          {dados && dados.clientesSumidos.length === 0 ? <p className="pdv-empty">Ninguém nessa lista.</p> : null}
          {(dados?.clientesSumidos || []).map((item) => (
            <div className="adm-vendas-linha" key={item.nome}>
              <span>{item.nome} · {item.dias} dias</span>
              {whatsHref(item.fone) ? <a href={whatsHref(item.fone)} target="_blank" rel="noreferrer">WhatsApp</a> : <small>sem telefone</small>}
            </div>
          ))}
        </article>
        <article className="adm-vendas-painel tom-vendidos">
          <h3>Produtos mais vendidos</h3>
          <p className="adm-vendas-dica">As 5 categorias que mais venderam neste mês.</p>
          {dados && dados.maisVendidos.length === 0 ? <p className="pdv-empty">Nenhuma venda neste mês.</p> : null}
          {(dados?.maisVendidos || []).map((item) => (
            <div key={item.nome}>
              <div className="adm-vendas-linha">
                <span><b>{item.nome}</b></span>
                <b>{item.qtd} un.</b>
              </div>
              {item.produtos.map((produto) => (
                <div className="adm-vendas-linha adm-vendas-sub-linha" key={produto.nome}>
                  <span>{produto.nome}</span>
                  <b>{produto.qtd} un.</b>
                </div>
              ))}
            </div>
          ))}
        </article>
        <article className="adm-vendas-painel tom-trocas">
          <h3>Melhores trocas</h3>
          <p className="adm-vendas-dica">Os 5 aparelhos que mais entraram na troca neste mês.</p>
          {dados && dados.melhoresTrocas.length === 0 ? <p className="pdv-empty">Nenhuma troca neste mês.</p> : null}
          {(dados?.melhoresTrocas || []).map((item) => (
            <div className="adm-vendas-linha" key={item.nome}>
              <span>{item.nome}</span>
              <b>{item.qtd} un.</b>
            </div>
          ))}
        </article>
        <article className="adm-vendas-painel tom-clientes">
          <h3>Clientes que mais compram</h3>
          <p className="adm-vendas-dica">Os 5 clientes com mais produtos neste mês.</p>
          {dados && dados.clientesQueMaisCompram.length === 0 ? <p className="pdv-empty">Nenhum cliente identificado neste mês.</p> : null}
          {(dados?.clientesQueMaisCompram || []).map((item) => (
            <div className="adm-vendas-linha" key={item.nome}>
              <span>{item.nome}</span>
              <b>{item.qtd} un.</b>
            </div>
          ))}
        </article>
      </div>
    </section>
  )
}

export default function PremiumDashboard() {
  const { painel, loading, error } = useHomePainel()
  const hoje = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })
  const maior = Math.max(1, ...(painel?.ranking.map((item) => item.total) || [1]))

  const cards: Array<{
    to: string
    label: string
    value: string
    note: string
    tone: string
    icon: typeof Store
  }> = [
    {
      to: "/lojas",
      label: "Lojas",
      value: numero(loading, painel?.lojasAtivas),
      note: painel ? `${painel.lojasInativas.toLocaleString("pt-BR")} inativa${painel.lojasInativas === 1 ? "" : "s"}` : "Ativas no cadastro",
      tone: "loja",
      icon: Store,
    },
    {
      to: "/cadastro-lojistas",
      label: "Lojistas",
      value: numero(loading, painel?.lojistas),
      note: "Contas do PDV",
      tone: "pessoa",
      icon: Users,
    },
    {
      to: "/gestao/movimentacoes/vendas/concluidas",
      label: "Vendas hoje",
      value: numero(loading, painel?.vendasHoje),
      note: painel ? reais(painel.faturamentoHoje) : "Faturamento do dia",
      tone: "hoje",
      icon: TrendingUp,
    },
    {
      to: "/gestao/movimentacoes/vendas/concluidas",
      label: "Vendas no mês",
      value: numero(loading, painel?.vendasMes),
      note: painel ? reais(painel.faturamentoMes) : "Faturamento do mês",
      tone: "mes",
      icon: BarChart3,
    },
    {
      to: "/gestao/movimentacoes/vendas/abertas",
      label: "Em aberto",
      value: numero(loading, painel?.abertas),
      note: painel ? `${painel.concluidas.toLocaleString("pt-BR")} concluídas` : "Ainda no caixa",
      tone: "aberta",
      icon: Clock3,
    },
    {
      to: "/gestao/movimentacoes/vendas/estornadas",
      label: "Estornadas",
      value: numero(loading, painel?.estornadas),
      note: painel ? `Ticket médio ${reais(painel.ticketMedio)}` : "Ticket do mês",
      tone: "ticket",
      icon: RotateCcw,
    },
  ]

  return (
    <div className="pdv-board pdv-home">
      <div className="pdv-board-inner">
        <header className="pdv-home-head">
          <div>
            <h1 className="pdv-board-title">Visão geral</h1>
            <p className="pdv-board-lede">{hoje}</p>
            <Link className="pdv-home-more" to="/backoffice/avisos">Avisos para os clientes</Link>
          </div>
        </header>

        {error ? <p className="pdv-error" role="alert">{error}</p> : null}

        <nav className="adm-home-shortcuts" aria-label="Acesso rápido do backoffice">
          <div className="adm-home-secao">
            <LayoutGrid size={18} strokeWidth={1.8} aria-hidden="true" />
            <p>Acesso rápido</p>
            <span>Atalhos para as principais ações</span>
          </div>
          <div className="adm-home-shortcuts-grid">
            {ACESSO_RAPIDO.map((item) => {
              const Icon = item.icon
              const feature = "feature" in item ? item.feature : ""
              return (
                <Link key={item.label} className={feature ? `adm-home-shortcut adm-home-feature adm-home-lado-${feature}` : "adm-home-shortcut"} to={item.to}>
                  <span className="adm-home-shortcut-icon" aria-hidden="true"><Icon size={26} strokeWidth={1.75} /></span>
                  <span className="adm-home-shortcut-label">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </nav>

        <nav className="adm-home-ferramentas" aria-label="Ferramentas do backoffice">
          <div className="adm-home-secao">
            <Sparkles size={18} strokeWidth={1.8} aria-hidden="true" />
            <p>Ferramentas</p>
            <span>Utilitários rápidos para o dia a dia</span>
          </div>
          <div className="adm-home-ferramentas-grid">
            {FERRAMENTAS.map((item) => {
              const Icon = item.icon
              return (
                <Link key={item.label} className="adm-home-ferramenta" to={item.to}>
                  <span className="adm-home-ferramenta-icon" aria-hidden="true"><Icon size={34} strokeWidth={1.6} /></span>
                  <span className="adm-home-shortcut-label">{item.label}</span>
                  <span className="adm-home-ferramenta-texto">{item.texto}</span>
                </Link>
              )
            })}
          </div>
        </nav>

        <LiberacoesPainel />

        <div className="pdv-home-grid">
          {cards.map((card) => {
            const Icon = card.icon
            return (
              <Link key={card.label} className="pdv-home-card" to={card.to} data-tone={card.tone}>
                <span className="pdv-home-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.8} /></span>
                <span className="pdv-home-label">{card.label}</span>
                <strong>{card.value}</strong>
                <em>{card.note}</em>
              </Link>
            )
          })}
        </div>

        <NomeDaLoja />

        <div className="pdv-home-split">
          <section className="pdv-board-section" aria-labelledby="home-lojas">
            <div className="pdv-board-section-head">
              <h2 id="home-lojas">Lojas no mês</h2>
            </div>
            {loading ? <p className="pdv-empty">Carregando lojas...</p> : null}
            {!loading && !(painel?.ranking.length) ? <p className="pdv-empty">Nenhuma venda concluída neste mês.</p> : null}
            <ul className="pdv-home-rank">
              {(painel?.ranking || []).map((item) => (
                <li key={`${item.loja}-${item.lojista}`}>
                  <div>
                    <strong>{item.loja}</strong>
                    <span>{item.vendas.toLocaleString("pt-BR")} {item.vendas === 1 ? "venda" : "vendas"} · {reais(item.total)}</span>
                  </div>
                  <i style={{ width: `${Math.max(8, Math.round((item.total / maior) * 100))}%` }} />
                </li>
              ))}
            </ul>
          </section>

          <section className="pdv-board-section" aria-labelledby="home-vendas">
            <div className="pdv-board-section-head">
              <h2 id="home-vendas">Últimas vendas</h2>
              <Link className="pdv-home-more" to="/gestao/movimentacoes/vendas/todas">Ver todas</Link>
            </div>
            {loading ? <p className="pdv-empty">Carregando vendas...</p> : null}
            {!loading && !(painel?.recentes.length) ? <p className="pdv-empty">Nenhuma venda registrada.</p> : null}
            {painel?.recentes.length ? (
              <table className="pdv-board-table pdv-home-table">
                <thead>
                  <tr>
                    <th>Venda</th>
                    <th>Loja</th>
                    <th>Cliente</th>
                    <th>Quando</th>
                    <th>Total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {painel.recentes.map((venda) => (
                    <tr key={`${venda.code}-${venda.criada}`}>
                      <td>{venda.code}</td>
                      <td>{venda.loja}</td>
                      <td>{venda.cliente || "—"}</td>
                      <td>{quando(venda.criada)}</td>
                      <td>{reais(venda.total)}</td>
                      <td><span className="pdv-home-status" data-status={venda.status}>{statusLabel(venda.status)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </section>
        </div>

        <VendasDaLoja dados={painel?.vendasLoja} loading={loading} />
      </div>
    </div>
  )
}
