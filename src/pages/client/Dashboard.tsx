import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import {
  Activity,
  BadgeCheck,
  Banknote,
  Cake,
  ChevronDown,
  Clock,
  CreditCard,
  MapPin,
  Newspaper,
  Package,
  PackageMinus,
  Play,
  Share2,
  ShieldAlert,
  Star,
  Users,
  Truck,
  ShoppingBag,
  List,
  ClipboardList,
  Receipt,
  Smartphone,
  ArrowLeftRight,
  Search,
  Wallet,
} from "lucide-react";
import { useClientAuth, type ClientUser } from "../../hooks/clientAuth";
import {
  NEWS,
  PLAN,
  SOCIAL_VIDEOS,
  periodLabels,
} from "./dashboard/mockData";
import { DASHBOARD_SHORTCUTS } from "./dashboard/menuData";
import { bloqueioDaRota, textoDoEventoBloqueado } from "./cadastros/usuarios/acessoEvento";
import PdvShell, { PdvLoading, usePdvSession, usePdvUiConfig } from "./dashboard/PdvShell";
import { accordionWidgetId, isDashboardVisible } from "./dashboard/pdvUiConfig";
import { usePdvLayoutMode } from "../../store/pdvLayoutMode";
import PainelVendasHome from "./dashboard/PainelVendasHome";
import CalculadoraTaxas from "./dashboard/CalculadoraTaxas";

const SHORTCUT_ICONS: Record<string, ReactNode> = {
  "cadastro-clientes": <Users size={26} strokeWidth={1.75} aria-hidden="true" />,
  "cadastro-fornecedores": <Truck size={26} strokeWidth={1.75} aria-hidden="true" />,
  compras: <ShoppingBag size={26} strokeWidth={1.75} aria-hidden="true" />,
  "produtos-listar": <List size={26} strokeWidth={1.75} aria-hidden="true" />,
  "meus-pedidos": <ClipboardList size={26} strokeWidth={1.75} aria-hidden="true" />,
  pdv: <Banknote size={26} strokeWidth={1.75} aria-hidden="true" />,
  vendas: <Receipt size={26} strokeWidth={1.75} aria-hidden="true" />,
  financeiro: <Wallet size={26} strokeWidth={1.75} aria-hidden="true" />,
  imei: <Smartphone size={26} strokeWidth={1.75} aria-hidden="true" />,
  upgrade: <ArrowLeftRight size={26} strokeWidth={1.75} aria-hidden="true" />,
  "imei-rota": <Search size={26} strokeWidth={1.75} aria-hidden="true" />,
  taxas: <CreditCard size={26} strokeWidth={1.75} aria-hidden="true" />,
};

const SHORTCUT_COPY: Record<string, string> = {
  "cadastro-clientes": "Quem compra na loja.",
  "cadastro-fornecedores": "Quem abastece a loja.",
  compras: "Entrada de mercadoria da loja.",
  "produtos-listar": "Catálogo e estoque.",
  "meus-pedidos": "Abrir, acompanhar e fechar os pedidos da loja.",
  pdv: "Abre a venda da loja.",
  vendas: "Vendas feitas na loja.",
  financeiro: "Receitas e despesas.",
};

const ARTES: Record<string, string> = {
  "meus-pedidos": "/atalhos/gestao.jpg?v=3",
  pdv: "/atalhos/pdv.jpg?v=3",
  "produtos-listar": "/atalhos/produtos.jpg?v=3",
  "cadastro-clientes": "/atalhos/clientes.jpg?v=3",
  vendas: "/atalhos/vendas.jpg?v=3",
  "cadastro-fornecedores": "/atalhos/fornecedores.jpg?v=3",
  compras: "/atalhos/compras.jpg?v=3",
  financeiro: "/atalhos/financeiro.jpg?v=3",
  imei: "/atalhos/imei.jpg?v=3",
  upgrade: "/atalhos/upgrade.jpg?v=3",
  "imei-rota": "/atalhos/buscar.jpg?v=3",
  taxas: "/atalhos/taxas.jpg?v=4",
};

const FERRAMENTAS_HOME = [
  { id: "imei", titulo: "Consulta de IMEI", texto: "iCloud, blacklist e operadora.", href: "/client/ferramentas/imei" },
  { id: "upgrade", titulo: "Calculadora de upgrade", texto: "Avalia o usado e calcula a troca.", href: "/client/ferramentas/upgrade" },
  { id: "imei-rota", titulo: "Buscar IMEI", texto: "De onde veio e para quem foi vendido.", href: "/client/relatorios/imei" },
  { id: "taxas", titulo: "Calculadora taxas", texto: "Digite o valor e veja quanto fica em cada vez.", href: "/client/ferramentas/taxas" },
] as const;

function PopupTaxas({ onFechar }: { onFechar: () => void }) {
  useEffect(() => {
    function fechar(event: KeyboardEvent) {
      if (event.key === "Escape") onFechar()
    }
    window.addEventListener("keydown", fechar)
    return () => window.removeEventListener("keydown", fechar)
  }, [onFechar])
  return (
    <div className="pdv-caixa-confirm">
      <div className="pdv-caixa-confirm-card cx-taxa-popup" role="dialog" aria-modal="true" aria-labelledby="home-taxa-calc-title">
        <div className="cx-taxa-popup-head">
          <h2 id="home-taxa-calc-title">Calculadora taxas</h2>
          <button className="cx-taxa-fechar" type="button" onClick={onFechar}>Fechar</button>
        </div>
        <CalculadoraTaxas />
      </div>
    </div>
  )
}

// Se a foto do atalho falhar (asset fora do deploy, cache de 404 etc.), o card
// volta ao modo só-ícone com título legível em vez de ficar em branco.
function arteQuebrou(event: { currentTarget: HTMLImageElement }) {
  const img = event.currentTarget;
  img.style.display = "none";
  img.closest("button")?.classList.add("sem-arte");
}

function FerramentasHome({ onIr, onTaxas }: { onIr: (href: string) => void; onTaxas: () => void }) {
  return (
    <nav className="pdv-home-ferramentas" aria-label="Ferramentas da loja">
      <p className="pdv-home-shortcuts-title">Ferramentas</p>
      <div className="pdv-home-ferramentas-grid">
        {FERRAMENTAS_HOME.map((item) => {
          const aviso = item.id === "taxas" ? "" : bloqueioDaRota(item.href);
          const evento = aviso ? textoDoEventoBloqueado(item.href) : "";
          return (
          <button
            key={item.id}
            type="button"
            className={`pdv-home-shortcut pdv-home-atalho-icone tom-${item.id} tem-arte`}
            title={aviso || undefined}
            data-locked={aviso ? "true" : undefined}
            aria-disabled={aviso ? true : undefined}
            aria-label={evento ? `${item.titulo}. Não dá para abrir. ${evento}.` : undefined}
            onClick={() => {
              if (aviso) return;
              if (item.id === "taxas") onTaxas();
              else onIr(item.href);
            }}
          >
            <img className="pdv-home-shortcut-photo" src={ARTES[item.id]} alt="" loading="lazy" decoding="async" onError={arteQuebrou} />
            <span className="pdv-home-atalho-marca">{SHORTCUT_ICONS[item.id]}</span>
            <span className="pdv-home-shortcut-label">{item.titulo}</span>
            <span className="pdv-home-shortcut-copy">{item.texto}</span>
            {evento ? <span className="pdv-home-shortcut-evento">{evento}</span> : null}
          </button>
          );
        })}
      </div>
    </nav>
  );
}

const MODULES = [
  "Novidades do Sistema",
  "Meu Plano",
  "Aniversariante do Dia",
  "Estoque mínimo",
  "Clientes que mais compraram nos últimos 30 dias",
  "Consignado Vencidos",
  "Todos os Consignado(s)",
  "Crediários em Aberto",
  "$ Total de Contas a Receber",
  "$ Total de Contas a Pagar",
  "Faturamento",
  "Localização de Todos os Clientes",
  "Atividades",
  "MÍDIAS SOCIAIS",
] as const;

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function calendarCells(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const first = new Date(year, month, 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevDays = new Date(year, month, 0).getDate();
  const cells: { day: number; muted?: boolean; today?: boolean }[] = [];
  for (let i = startPad - 1; i >= 0; i -= 1) {
    cells.push({ day: prevDays - i, muted: true });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ day, today: day === now.getDate() });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: cells.length - (startPad + daysInMonth) + 1, muted: true });
  }
  return cells;
}

const ZERO_MONEY = { total: "R$ 0,00", today: "0,00", week: "0,00", month: "0,00" };

function matches(query: string, title: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = title.toLowerCase();
  return words.every((word) => hay.includes(word));
}

function Module({
  id,
  icon,
  title,
  visible,
  tone,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  visible: boolean;
  tone?: "warn" | "ok";
  children: ReactNode;
}) {
  if (!visible) return null;

  return (
    <details className="pdv-module" data-tone={tone} id={id}>
      <summary className="pdv-module-head">
        <span className="pdv-icon" aria-hidden="true">
          {icon}
        </span>
        <h3>{title}</h3>
        <ChevronDown className="pdv-caret" size={22} aria-hidden="true" />
      </summary>
      <div className="pdv-module-body">{children}</div>
    </details>
  );
}

function MoreLink({ label }: { label: string }) {
  return (
    <button className="pdv-more" type="button">
      ▶ {label}
    </button>
  );
}

function Ring({ color, label }: { color: string; label: string }) {
  return (
    <div className="pdv-ring">
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="30" fill="none" stroke="#e8e0d4" strokeWidth="8" />
        <circle
          cx="40"
          cy="40"
          r="30"
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          transform="rotate(-90 40 40)"
        />
        <text x="40" y="45" textAnchor="middle" fontSize="13" fontWeight="700" fill="#1c1814">
          ∞
        </text>
      </svg>
      <span>
        <i className="pdv-dot" style={{ background: color }} />
        {label}
      </span>
    </div>
  );
}

function MoneyPeriods({
  total,
  today,
  week,
  month,
}: {
  total: string;
  today: string;
  week: string;
  month: string;
}) {
  const labels = periodLabels();
  return (
    <>
      <div className="pdv-money-head">
        <span>Total</span>
        <b>{total}</b>
      </div>
      <div className="pdv-periods">
        <div className="pdv-period-col">
          <small>{labels.today}</small>
          <strong>{today}</strong>
        </div>
        <div className="pdv-period-col">
          <small>{labels.week}</small>
          <strong>{week}</strong>
        </div>
        <div className="pdv-period-col">
          <small>{labels.month}</small>
          <strong>{month}</strong>
        </div>
      </div>
    </>
  );
}

function BillingChart() {
  const now = new Date();
  const days = Array.from({ length: 12 }, (_, i) => i + 1);
  const x0 = 56;
  const x1 = 628;
  const y0 = 18;
  const y1 = 198;
  const max = 600000;
  const xs = days.map((_, i) => x0 + (i / 11) * (x1 - x0));
  const ys = days.map(() => y1);
  const line = xs.map((x, i) => `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(" ");
  const area = `${line} L ${x1} ${y1} L ${x0} ${y1} Z`;
  const month = String(now.getMonth() + 1).padStart(2, "0");

  return (
    <figure>
      <svg
        className="pdv-chart"
        viewBox="0 0 640 240"
        role="img"
        aria-label="Faturamento zerado: ainda não há vendas persistidas."
      >
        <rect width="640" height="240" fill="#fffdf8" />
        {[0, 200000, 400000, 600000].map((tick) => {
          const y = y1 - (tick / max) * (y1 - y0);
          return (
            <g key={tick}>
              <line x1={x0} x2={x1} y1={y} y2={y} stroke="#e8e0d4" />
              <text x={x0 - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#4a433c">
                {tick === 0 ? "R$ 0" : tick.toLocaleString("pt-BR")}
              </text>
            </g>
          );
        })}
        {xs.map((x, i) => (
          <text key={i} x={x} y={228} textAnchor="middle" fontSize="11" fill="#4a433c">
            {String(i + 1).padStart(2, "0")}/{month}
          </text>
        ))}
        <path d={area} fill="rgba(234, 88, 12, 0.08)" />
        <path d={line} fill="none" stroke="#ea580c" strokeWidth="2.5" />
      </svg>
      <ul className="pdv-legend">
        <li>
          <i style={{ background: "#ea580c" }} />
          Faturamento (sem vendas gravadas)
        </li>
      </ul>
    </figure>
  );
}

function ActivitiesCalendar() {
  const now = new Date();
  const [view, setView] = useState<"mes" | "semana" | "dia">("mes");
  const cells = calendarCells(now);
  const visible =
    view === "dia"
      ? cells.filter((cell) => cell.today)
      : view === "semana"
        ? cells.slice(0, 7)
        : cells;
  const monthTitle = now.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

  return (
    <div>
      <div className="pdv-cal-toolbar">
        <p className="pdv-cal-title">{monthTitle}</p>
        <button className="pdv-cal-hoje" type="button">
          Hoje
        </button>
        <div className="pdv-cal-views" role="group" aria-label="Visualização">
          <button type="button" aria-pressed={view === "mes"} onClick={() => setView("mes")}>
            Mês
          </button>
          <button type="button" aria-pressed={view === "semana"} onClick={() => setView("semana")}>
            Semana
          </button>
          <button type="button" aria-pressed={view === "dia"} onClick={() => setView("dia")}>
            Dia
          </button>
        </div>
      </div>
      <div className="pdv-cal-grid">
        {WEEKDAYS.map((day) => (
          <b key={day}>{day}</b>
        ))}
        {visible.map((cell, index) => (
          <span
            key={`${cell.day}-${index}`}
            className={cell.today ? "pdv-cal-today" : cell.muted ? "pdv-cal-muted" : undefined}
          >
            {cell.day}
          </span>
        ))}
      </div>
    </div>
  );
}

function DashboardBoard({ client }: { client: ClientUser }) {
  const navigate = useNavigate();
  const { query, nomeUsuario } = usePdvSession();
  const lojista = nomeUsuario || client.name || client.username;
  const uiConfig = usePdvUiConfig();
  const boardRef = useRef<HTMLDivElement>(null);

  // Demonstrativo: lógica de visibilidade dos widgets (mantida para reativar depois).
  const visible = useMemo(() => {
    return Object.fromEntries(
      MODULES.map((title) => {
        const widgetId = accordionWidgetId(title);
        const allowed = !widgetId || isDashboardVisible(uiConfig, widgetId);
        return [title, allowed && matches(query, title)];
      }),
    ) as Record<(typeof MODULES)[number], boolean>;
  }, [query, uiConfig]);

  const visibleCount = Object.values(visible).filter(Boolean).length;
  const showWelcome = isDashboardVisible(uiConfig, "welcome");
  const showCertificate = isDashboardVisible(uiConfig, "certificate-alert");

  const shortcuts = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const ordem = ["pdv", "produtos-listar", "cadastro-clientes", "vendas", "cadastro-fornecedores", "compras", "financeiro", "meus-pedidos"];
    const porId = new Map(
      [
        ...DASHBOARD_SHORTCUTS,
        { id: "pdv", label: "PDV", href: "/client/movimentacoes/vendas/pdv" },
        { id: "vendas", label: "Vendas", href: "/client/movimentacoes/vendas/todas" },
        { id: "financeiro", label: "Financeiro", href: "/client/movimentacoes/financeiro/despesas" },
      ].map((item) => [item.id, item]),
    );
    return ordem
      .map((id) => porId.get(id))
      .filter((item): item is { id: string; label: string; href: string } => Boolean(item))
      .filter((item) => words.every((word) => item.label.toLowerCase().includes(word)));
  }, [query]);

  const [calcTaxa, setCalcTaxa] = useState(false)
  const fecharTaxa = () => setCalcTaxa(false)
  const layoutMode = usePdvLayoutMode((state) => state.mode);
  // Layout "Clássico" (temporário): estrutura invoices-like com a paleta premium.
  if (layoutMode === "classic") {
    return (
      <div className="pdvc-board">
        {showWelcome ? (
          <header className="pdvc-page-head">
            <h1 className="pdvc-page-title">Seja bem vindo, {lojista}</h1>
          </header>
        ) : null}

        <nav className="pdvc-card" aria-label="Atalhos do painel">
          <div className="pdvc-card-head">
            <h2 className="pdvc-card-title">Acesso rápido</h2>
            <p className="pdvc-card-sub">Atalhos para os cadastros mais usados da loja</p>
          </div>
          <div className="pdvc-shortcut-grid">
            {shortcuts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="pdvc-shortcut"
                  onClick={() => navigate(item.href)}
                >
                  <span className="pdvc-shortcut-icon" aria-hidden="true">
                    {SHORTCUT_ICONS[item.id]}
                  </span>
                  <span className="pdvc-shortcut-label">{item.label}</span>
                </button>
            ))}
          </div>
          {shortcuts.length === 0 ? <p className="pdvc-empty">Nada encontrado.</p> : null}
        </nav>
        <FerramentasHome onIr={navigate} onTaxas={() => setCalcTaxa(true)} />
        <PainelVendasHome />
        {calcTaxa ? <PopupTaxas onFechar={fecharTaxa} /> : null}
      </div>
    );
  }

  return (
    <>
        {/* Demonstrativo: alerta de certificado oculto até o cliente pedir de volta */}
        {false && showCertificate ? (
        <section className="pdv-notice" role="alert" aria-labelledby="pdv-cert-title">
          <ShieldAlert size={22} aria-hidden="true" />
          <p>
            <strong id="pdv-cert-title">ATENÇÃO!</strong> Certificado Digital A1 / NFS-e não está
            conectado à autoridade certificadora. Upload real e validade ficam estáticos até haver
            integração.{" "}
            <button className="pdv-renew" type="button">
              Clique aqui e renove...
            </button>
          </p>
        </section>
        ) : null}

        {showWelcome ? (
        <div className="pdv-welcome-block">
          <p className="pdv-welcome">Seja bem vindo, {lojista}</p>
        </div>
        ) : null}

        <nav className="pdv-home-shortcuts" aria-label="Atalhos do painel">
          <p className="pdv-home-shortcuts-title">Acesso rápido</p>
          <div className="pdv-home-shortcuts-grid">
            {shortcuts.map((item, indice) => {
              const lado = item.id === "meus-pedidos" ? "esq" : item.id === "pdv" ? "dir" : "";
              const aviso = bloqueioDaRota(item.href);
              const evento = aviso ? textoDoEventoBloqueado(item.href) : "";
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${lado ? `pdv-home-shortcut pdv-home-shortcut-feature pdv-home-lado-${lado}` : `pdv-home-shortcut pdv-home-atalho-icone tom-${item.id}`}${ARTES[item.id] ? " tem-arte" : ""}`}
                  title={aviso || undefined}
                  data-locked={aviso ? "true" : undefined}
                  aria-disabled={aviso ? true : undefined}
                  aria-label={evento ? `${item.label}. Não dá para abrir. ${evento}.` : undefined}
                  onClick={() => {
                    if (aviso) return;
                    navigate(item.href);
                  }}
                >
                  {ARTES[item.id] ? <img className="pdv-home-shortcut-photo" src={ARTES[item.id]} alt="" loading={indice < 4 ? "eager" : "lazy"} fetchPriority={indice < 4 ? "high" : "low"} decoding="async" onError={arteQuebrou} /> : null}
                  <span className="pdv-home-atalho-marca" aria-hidden="true">
                    {SHORTCUT_ICONS[item.id]}
                  </span>
                  <span className="pdv-home-shortcut-label">{item.label}</span>
                  <span className="pdv-home-shortcut-copy">{SHORTCUT_COPY[item.id]}</span>
                  {evento ? <span className="pdv-home-shortcut-evento">{evento}</span> : null}
                </button>
              );
            })}
          </div>
          {shortcuts.length === 0 ? <p className="pdv-empty">Nada encontrado.</p> : null}
        </nav>
        <FerramentasHome onIr={navigate} onTaxas={() => setCalcTaxa(true)} />
        <PainelVendasHome />
        {calcTaxa ? <PopupTaxas onFechar={fecharTaxa} /> : null}

        {/* Demonstrativo: widgets/cards ocultos — reativar (trocar false por true) quando o cliente definir o conteúdo */}
        {false &&
          (visibleCount === 0 ? (
          <p className="pdv-empty">Nada encontrado.</p>
        ) : (
          <div className="pdv-modules" ref={boardRef}>
            <Module
              id="pdv-news"
              icon={<Newspaper size={20} />}
              title="Novidades do Sistema"
              visible={visible["Novidades do Sistema"]}
            >
              <ul className="pdv-zebra">
                {NEWS.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <MoreLink label="Ver todas" />
            </Module>

            <Module
              id="pdv-plan"
              icon={<BadgeCheck size={20} />}
              title="Meu Plano"
              visible={visible["Meu Plano"]}
              tone="ok"
            >
              <div className="pdv-plan">
                <div className="pdv-rings">
                  <Ring color="#ea7a2f" label="Produto" />
                  <Ring color="#7dd3fc" label="Usuário" />
                  <Ring color="#a3e635" label="PDV" />
                </div>
                <ul className="pdv-facts">
                  <li>
                    <span>Código da loja para suporte</span>
                    <strong>{PLAN.storeCode}</strong>
                  </li>
                  <li>
                    <span>Plano</span>
                    <strong>{PLAN.name}</strong>
                  </li>
                  <li>
                    <span>Produto</span>
                    <strong>{PLAN.product}</strong>
                  </li>
                  <li>
                    <span>Usuário</span>
                    <strong>{PLAN.user}</strong>
                  </li>
                  <li>
                    <span>PDV</span>
                    <strong>{PLAN.pdv}</strong>
                  </li>
                  <li>
                    <span>Armazenamento</span>
                    <strong>{PLAN.storage}</strong>
                  </li>
                  <li>
                    <span>Arquivos</span>
                    <strong>{PLAN.files}</strong>
                  </li>
                  <li>
                    <span>Ultimo Pagto</span>
                    <strong>{PLAN.lastPayment}</strong>
                  </li>
                  <li>
                    <span>Mensalidade</span>
                    <strong>{PLAN.monthly}</strong>
                  </li>
                </ul>
                <MoreLink label="Saiba Mais" />
              </div>
            </Module>

            <Module
              id="pdv-birthdays"
              icon={<Cake size={20} />}
              title="Aniversariante do Dia"
              visible={visible["Aniversariante do Dia"]}
            >
              <div className="pdv-vacant">
                <p>Nenhum aniversariante hoje.</p>
              </div>
            </Module>

            <Module
              id="pdv-stock"
              icon={<PackageMinus size={20} />}
              title="Estoque mínimo"
              visible={visible["Estoque mínimo"]}
              tone="warn"
            >
              <div className="pdv-table-wrap">
                <table className="pdv-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Produto</th>
                      <th>Estoque mínimo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td colSpan={3}>Nenhum produto com estoque mínimo configurado.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <MoreLink label="Ver tudo" />
            </Module>

            <Module
              id="pdv-buyers"
              icon={<CreditCard size={20} />}
              title="Clientes que mais compraram nos últimos 30 dias"
              visible={visible["Clientes que mais compraram nos últimos 30 dias"]}
            >
              <ul className="pdv-zebra pdv-buyers">
                <li>
                  <span className="pdv-buyer-name">Nenhuma venda nos últimos 30 dias.</span>
                  <strong className="pdv-buyer-val">R$ 0,00</strong>
                </li>
              </ul>
            </Module>

            <Module
              id="pdv-overdue"
              icon={<Clock size={20} />}
              title="Consignado Vencidos"
              visible={visible["Consignado Vencidos"]}
              tone="warn"
            >
              <div className="pdv-vacant">
                <p>Nenhum cliente em Consignado</p>
              </div>
              <MoreLink label="Ver Todos" />
            </Module>

            <Module
              id="pdv-consignments"
              icon={<Package size={20} />}
              title="Todos os Consignado(s)"
              visible={visible["Todos os Consignado(s)"]}
            >
              <div className="pdv-vacant">
                <p>Nenhum cliente em Consignado</p>
              </div>
              <MoreLink label="Ver Todos" />
            </Module>

            <Module
              id="pdv-credit"
              icon={<Wallet size={20} />}
              title="Crediários em Aberto"
              visible={visible["Crediários em Aberto"]}
            >
              <div className="pdv-vacant">
                <p>Nenhum cliente</p>
              </div>
              <MoreLink label="Ver Todos" />
            </Module>

            <Module
              id="pdv-receive"
              icon={<Banknote size={20} />}
              title="$ Total de Contas a Receber"
              visible={visible["$ Total de Contas a Receber"]}
            >
              <MoneyPeriods
                total={ZERO_MONEY.total}
                today={ZERO_MONEY.today}
                week={ZERO_MONEY.week}
                month={ZERO_MONEY.month}
              />
            </Module>

            <Module
              id="pdv-pay"
              icon={<Banknote size={20} />}
              title="$ Total de Contas a Pagar"
              visible={visible["$ Total de Contas a Pagar"]}
            >
              <MoneyPeriods
                total={ZERO_MONEY.total}
                today={ZERO_MONEY.today}
                week={ZERO_MONEY.week}
                month={ZERO_MONEY.month}
              />
            </Module>

            <Module
              id="pdv-billing"
              icon={<Banknote size={20} />}
              title="Faturamento"
              visible={visible.Faturamento}
            >
              <BillingChart />
            </Module>

            <Module
              id="pdv-map"
              icon={<MapPin size={20} />}
              title="Localização de Todos os Clientes"
              visible={visible["Localização de Todos os Clientes"]}
            >
              <div className="pdv-map-empty">
                <MapPin className="pdv-pin" size={72} strokeWidth={1.6} aria-hidden="true" />
                <p>Configure sua API Key do Google Maps para exibir a localização dos clientes.</p>
                <div className="pdv-map-actions">
                  <button type="button" onClick={() => navigate("/client/loja?tab=integracoes")}>
                    Configurar API Key
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        "https://developers.google.com/maps/documentation/javascript/get-api-key",
                        "_blank",
                        "noreferrer",
                      )
                    }
                  >
                    Como obter a API Key
                  </button>
                </div>
              </div>
            </Module>

            <Module
              id="pdv-activities"
              icon={<Activity size={20} />}
              title="Atividades"
              visible={visible.Atividades}
            >
              <ActivitiesCalendar />
            </Module>

            <Module
              id="pdv-social"
              icon={<Share2 size={20} />}
              title="MÍDIAS SOCIAIS"
              visible={visible["MÍDIAS SOCIAIS"]}
            >
              <div className="pdv-social-grid">
                <section className="pdv-social-block">
                  <h4>
                    <Star size={16} aria-hidden="true" />
                    Vídeo Destaque do nosso Canal
                  </h4>
                  <div className="pdv-video">
                    <div className="pdv-thumb">
                      <span className="pdv-play" aria-hidden="true">
                        <Play size={22} fill="currentColor" />
                      </span>
                    </div>
                    <p>{SOCIAL_VIDEOS.featured}</p>
                  </div>
                </section>
                <section className="pdv-social-block">
                  <h4>Últimos vídeos do nosso Canal</h4>
                  <div className="pdv-video">
                    <div className="pdv-thumb">
                      <span className="pdv-play" aria-hidden="true">
                        <Play size={22} fill="currentColor" />
                      </span>
                    </div>
                    <p>{SOCIAL_VIDEOS.latest}</p>
                  </div>
                </section>
              </div>
            </Module>
          </div>
        ))}
    </>
  );
}

export default function ClientDashboard() {
  const { client, loadingClient } = useClientAuth();

  if (loadingClient) return <PdvLoading />;
  if (!client) return <Navigate to="/signin/lojista" replace />;

  return (
    <PdvShell>
      <DashboardBoard client={client} />
    </PdvShell>
  );
}
