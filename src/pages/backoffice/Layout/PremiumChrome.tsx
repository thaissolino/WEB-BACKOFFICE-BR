import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  BadgeCheck,
  Bell,
  DatabaseBackup,
  FilePenLine,
  KeyRound,
  List,
  LogOut,
  Menu,
  Moon,
  ShoppingCart,
  Sun,
  Tag,
  UserRound,
  Wallet,
  BarChart3,
  X,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "@mui/material/styles";
import { ColorModeContext } from "../../../theme";
import { ModesPopover } from "../../../components/ui-mode/ModesPopover";
import { LEGACY_GROUP_LABEL, useBackofficeNavItems, type BackofficeNavChild } from "../../../store/useBackofficeNavItems";
import { useAuthBackoffice } from "../../../hooks/authBackoffice";
import { api } from "../../../services/api";
import "./premium-chrome.css";
import { PageJumps } from "../../client/dashboard/PageJumps";
import { aquecerEtiquetas } from "../../gestao-invoices/components/sections/etiquetaCache";
import { aquecerRelatorio } from "../../gestao-invoices/components/sections/relatorioCache";
import { aquecerVendas } from "../../gestor/vendasCache";
import { aquecerVendasGestao } from "../../client/movimentacoes/LojaVendasPainel";
import { aquecerCatalogo } from "../../client/cadastros/catalog/catalogApi";
import { aquecerOperadores } from "../../form-operators/operadoresCache";
import { ESTOQUE_DOIS, estoqueAtual, gravarEstoqueAtual } from "../../../services/estoqueAtual";

const NAV_ICONS: Record<string, LucideIcon> = {
  "gestao-cadastro": FilePenLine,
  "gestao-compras": ShoppingCart,
  "gestao-movimentacoes": ArrowLeftRight,
  "gestao-caixas": Wallet,
  "gestao-relatorios": BarChart3,
  "gerenciar-lojistas": UserRound,
  "vendas-concluidas": BadgeCheck,
  "etiquetas-entrada": Tag,
};

function SeletorEstoque() {
  const { user } = useAuthBackoffice();
  const podeDois = user?.role !== "OPERATOR" || user?.permissions?.GERENCIAR_INVOICES?.ALTERAR_ENTRE_LOJAS === true;
  const [estoques, setEstoques] = useState<Array<{ id: string; nome: string }>>([]);
  const [atual, setAtual] = useState(estoqueAtual);
  const visiveis = podeDois ? estoques : estoques.filter((item) => item.id !== ESTOQUE_DOIS);

  useEffect(() => {
    api.get("/backoffice/estoques")
      .then(({ data }) => {
        const lista = (data.estoques || []) as Array<{ id: string; nome: string }>;
        setEstoques(lista);
        if (!lista.some((item) => item.id === estoqueAtual()) && lista[0]) {
          gravarEstoqueAtual(lista[0].id);
          setAtual(lista[0].id);
        }
      })
      .catch(() => undefined);
    function ouvir() { setAtual(estoqueAtual()); }
    window.addEventListener("br-estoque", ouvir);
    return () => window.removeEventListener("br-estoque", ouvir);
  }, []);

  useEffect(() => {
    if (podeDois || estoqueAtual() !== ESTOQUE_DOIS) return;
    const geral = visiveis[0];
    if (!geral) return;
    gravarEstoqueAtual(geral.id);
    setAtual(geral.id);
  }, [podeDois, visiveis]);

  if (!visiveis.length) return null;
  return (
    <label className="pdv-chrome-estoque">
      Estoque
      <select
        value={visiveis.some((item) => item.id === atual) ? atual : visiveis[0].id}
        onChange={(event) => {
          gravarEstoqueAtual(event.target.value);
          setAtual(event.target.value);
        }}
      >
        {visiveis.map((item) => (
          <option key={item.id} value={item.id}>{item.nome}</option>
        ))}
      </select>
    </label>
  );
}

function NavGlyph({ id }: { id: string }) {
  const Icon = NAV_ICONS[id];
  if (!Icon) return null;
  return <Icon size={18} strokeWidth={1.8} aria-hidden />;
}

function branchActive(item: { to?: string; children?: BackofficeNavChild[] }, active: (to: string) => boolean): boolean {
  if (item.to && active(item.to)) return true;
  return item.children?.some((child) => branchActive(child, active)) ?? false;
}

function NavBranch({
  item,
  active,
  nested = false,
}: {
  item: { id: string; label: string; to?: string; children?: BackofficeNavChild[] };
  active: (to: string) => boolean;
  nested?: boolean;
}) {
  const current = branchActive(item, active);
  const [open, setOpen] = useState(current);
  const rootRef = useRef<HTMLDetailsElement>(null);
  const wasCurrent = useRef(current);

  useEffect(() => {
    if (current) setOpen(true);
    else if (wasCurrent.current) setOpen(false);
    wasCurrent.current = current;
  }, [current]);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (el && el.open !== open) el.open = open;
  }, [open]);

  useEffect(() => {
    if (!open || nested || current) return;
    function onClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open, nested, current]);

  return (
    <details
      ref={rootRef}
      className={nested ? "pdv-chrome-sub pdv-chrome-sub-nested" : "pdv-chrome-sub"}
      open={open}
      onToggle={(event) => event.stopPropagation()}
    >
      <summary
        className={current ? "is-current" : undefined}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        <NavGlyph id={item.id} />
        {item.label}
      </summary>
      <div className="pdv-chrome-sub-list">
        {item.children?.map((child) =>
          child.children?.length ? (
            <NavBranch key={child.id} item={child} active={active} nested />
          ) : (
            <Link key={child.id} to={child.to || "#"} aria-current={child.to && active(child.to) ? "page" : undefined}>
              {child.label}
            </Link>
          ),
        )}
      </div>
    </details>
  );
}

function LegacyNav({
  items,
  active,
}: {
  items: Array<{ id: string; label: string; to: string }>;
  active: (to: string) => boolean;
}) {
  const current = items.some((item) => active(item.to));
  const [open, setOpen] = useState(current);
  const rootRef = useRef<HTMLDetailsElement>(null);
  const wasCurrent = useRef(current);

  useEffect(() => {
    if (current) setOpen(true);
    else if (wasCurrent.current) setOpen(false);
    wasCurrent.current = current;
  }, [current]);

  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);

  return (
    <details ref={rootRef} className="pdv-chrome-legacy" open={open} style={{ marginTop: 12, opacity: 0.72 }}>
      <summary
        className="pdv-chrome-group"
        style={{ cursor: "pointer", listStyle: "revert", margin: 0 }}
        onClick={(event) => {
          event.preventDefault();
          setOpen((value) => !value);
        }}
      >
        {LEGACY_GROUP_LABEL}
      </summary>
      {items.map((item) => (
        <div key={item.id}>
          <Link to={item.to} aria-current={active(item.to) ? "page" : undefined}>
            {item.label}
          </Link>
        </div>
      ))}
    </details>
  );
}

export function PremiumChrome() {
  const { items, roleLabel, onLogout, canBackup, podeAlterarSenha, isActive } = useBackofficeNavItems();
  const mainItems = items.filter((item) => !item.legacy);
  const legacyItems = items.filter((item) => item.legacy);
  const colorMode = useContext(ColorModeContext);
  const theme = useTheme();
  const isDark = theme.palette.mode !== "light";
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [snapshotEmail, setSnapshotEmail] = useState("");
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [snapshotMessage, setSnapshotMessage] = useState("");

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    function sairSeFora() {
      if (estoqueAtual() !== ESTOQUE_DOIS) return;
      const path = location.pathname;
      if (path.startsWith("/gestao/cadastro") || path.includes("/transferencias")) return;
      const destino = items.find((item) => item.to.includes("/transferencias"))?.to
        || items.find((item) => item.id === "gestao-cadastro")?.to;
      if (destino) navigate(destino);
    }
    sairSeFora();
    window.addEventListener("br-estoque", sairSeFora);
    return () => window.removeEventListener("br-estoque", sairSeFora);
  }, [location.pathname, items, navigate]);

  useEffect(() => {
    aquecerEtiquetas();
    aquecerRelatorio();
    aquecerVendas();
    aquecerOperadores();
    void aquecerVendasGestao().catch(() => undefined);
    void aquecerCatalogo("account_plan", true).catch(() => undefined);
    void aquecerCatalogo("expense").catch(() => undefined);
    void aquecerCatalogo("product_category").catch(() => undefined);
  }, []);

  useLayoutEffect(() => {
    const main = document.querySelector<HTMLElement>(".pdv-chrome-main");
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  async function handleLogout() {
    onLogout();
    navigate("/");
  }

  async function handleBackup() {
    if (!snapshotEmail.trim()) {
      setSnapshotMessage("Informe um e-mail.");
      return;
    }
    try {
      await api.post("/backoffice/database/create-snapshot-and-send-email", {
        email: snapshotEmail.trim(),
      });
      setSnapshotMessage("Snapshot pedido. Confira o e-mail.");
      setBackupOpen(false);
    } catch {
      setSnapshotMessage("Não foi possível criar o snapshot.");
    }
  }

  async function handleList() {
    try {
      const { data } = await api.get("/backoffice/database/list-snapshots");
      setSnapshots(data.snapshots || []);
      setListOpen(true);
    } catch {
      setSnapshotMessage("Não foi possível listar snapshots.");
    }
  }

  const nav = (
    <aside className="pdv-chrome-aside" aria-label="Navegação do backoffice">
      <div className="pdv-chrome-brand">
        <img
          className="pdv-chrome-avatar"
          alt="profile-user"
          src="/assets/user.png"
          width={72}
          height={72}
        />
        <p className="pdv-chrome-kicker">Gestor · Admin</p>
        <strong>Black Rabbit</strong>
      </div>
      <nav className="pdv-chrome-nav">
        {mainItems.map((item, index) => {
          const showGroup = item.group && item.group !== mainItems[index - 1]?.group;
          return (
            <div key={item.id}>
              {item.moduleStart ? <div className="pdv-chrome-module" role="separator" /> : null}
              {showGroup ? <p className="pdv-chrome-group">{item.group}</p> : null}
              {item.children?.length ? (
                <NavBranch item={item} active={isActive} />
              ) : (
                <Link to={item.to} aria-current={isActive(item.to) ? "page" : undefined}>
                  <NavGlyph id={item.id} />
                  {item.label}
                </Link>
              )}
            </div>
          );
        })}
        {legacyItems.length > 0 ? (
          <LegacyNav items={legacyItems} active={isActive} />
        ) : null}
        {canBackup ? (
          <div className="pdv-chrome-snapshot">
            <button type="button" onClick={() => setBackupOpen(true)}>
              <DatabaseBackup size={18} aria-hidden />
              Backup BD
            </button>
            <button type="button" onClick={handleList}>
              <List size={18} aria-hidden />
              Listar
            </button>
          </div>
        ) : null}
      </nav>
      <div className="pdv-chrome-foot">
        <p className="pdv-chrome-kicker">{roleLabel}</p>
        {podeAlterarSenha ? (
          <Link className="pdv-chrome-tool" to="/backoffice/minha-senha">
            <KeyRound size={16} /> Alterar senha
          </Link>
        ) : null}
        <button className="pdv-chrome-tool" type="button" onClick={handleLogout}>
          <LogOut size={16} /> Sair
        </button>
      </div>
    </aside>
  );

  return (
    <div className="pdv-chrome" data-theme={isDark ? "dark" : "light"}>
      <div className="pdv-chrome-menu-desktop">{nav}</div>
      {drawerOpen ? (
        <div className="pdv-chrome-drawer">
          <button
            className="pdv-chrome-scrim"
            type="button"
            aria-label="Fechar menu"
            onClick={() => setDrawerOpen(false)}
          />
          {nav}
        </div>
      ) : null}
      <div className="pdv-chrome-body" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <div className="pdv-chrome-main">
          <header className="pdv-chrome-header">
            <div className="pdv-chrome-header-left">
              <button
                className="pdv-chrome-icon pdv-chrome-mobile-toggle"
                type="button"
                aria-label={drawerOpen ? "Fechar menu" : "Abrir menu"}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((open) => !open)}
              >
                {drawerOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
            <div className="pdv-chrome-header-actions">
              <SeletorEstoque />
              <button
                className="pdv-chrome-icon"
                type="button"
                aria-label={isDark ? "Ativar tema claro" : "Ativar tema escuro"}
                onClick={colorMode.toggleColorMode}
              >
                {isDark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              <button className="pdv-chrome-icon" type="button" aria-label="Notificações">
                <Bell size={18} />
              </button>
              <ModesPopover variant="premium" />
            </div>
          </header>
          <Outlet />
          <PageJumps />
        </div>
      </div>

      {backupOpen ? (
        <div className="pdv-chrome-dialog" role="dialog" aria-labelledby="backup-title">
          <div className="pdv-chrome-dialog-card">
            <h2 id="backup-title">Backup do banco</h2>
            <label>
              E-mail para receber o snapshot
              <input
                type="email"
                value={snapshotEmail}
                onChange={(event) => setSnapshotEmail(event.target.value)}
              />
            </label>
            <div className="pdv-chrome-dialog-actions">
              <button className="ghost" type="button" onClick={() => setBackupOpen(false)}>
                Cancelar
              </button>
              <button className="primary" type="button" onClick={handleBackup}>
                Criar snapshot
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {listOpen ? (
        <div className="pdv-chrome-dialog" role="dialog" aria-labelledby="list-title">
          <div className="pdv-chrome-dialog-card">
            <h2 id="list-title">Snapshots</h2>
            {snapshots.length === 0 ? <p>Nenhum snapshot encontrado.</p> : null}
            <ul>
              {snapshots.map((item, index) => (
                <li key={item.name || index}>
                  {item.modifiedFormatted || item.name} — {item.sizeInMB} MB
                </li>
              ))}
            </ul>
            <div className="pdv-chrome-dialog-actions">
              <button className="ghost" type="button" onClick={() => setListOpen(false)}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {snapshotMessage ? (
        <p className="pdv-chrome-kicker" style={{ position: "fixed", bottom: 16, right: 16 }}>
          {snapshotMessage}
        </p>
      ) : null}
    </div>
  );
}
