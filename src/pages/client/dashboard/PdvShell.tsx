import { Component, createContext, FormEvent, ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  Home,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  Store,
} from "lucide-react";
import { clienteSoCompras, useClientAuth } from "../../../hooks/clientAuth";
import { PageJumps } from "./PageJumps";
import { api, parseError } from "../../../services/api";
import { aquecerPadraoEtiqueta } from "../relatorios/etiquetaCliente";
import { usePdvLayoutMode } from "../../../store/pdvLayoutMode";
import { NENHUM_CAIXA, STORE_STORAGE_KEY, chaveDoCaixa, toStoreOption, type StoreOption } from "./mockData";
import MenuBar from "./MenuBar";
import ClassicDrawer from "./ClassicDrawer";
import PdvTip from "./PdvTip";
import ConfigModal from "./ConfigModal";
import SupportModal from "./SupportModal";
import LogoModal from "./LogoModal";
import { BankSwitchButton, BankSwitchOverlay, useBankSwitch } from "./BankSwitch";
import {
  EMPTY_PDV_UI_CONFIG,
  normalizePdvUiConfig,
  type PdvUiConfig,
} from "./pdvUiConfig";
import { observarLiberacaoLoja, openMenuHref, pedirLiberacaoLoja, searchMenus } from "./menuData";
import { arquivoDaMarca, chaveDaMarca, logoDaMarca } from "./logos";
import { aquecerCatalogoPedido, aquecerFinanceiroPedido } from "../vendas/pedidoCatalogo";
import { aquecerTransferencias } from "../movimentacoes/transferenciasCache";
import { aquecerCaixas } from "../cadastros/financeiro/caixaApi";
import { aquecerCatalogo, listCatalog, updateCatalog, type CatalogItem } from "../cadastros/catalog/catalogApi";
import { acessoDaSessao, bloqueioDaRota, carregarEventos, observarEventos, permissaoDaSessao, publicarSessao, sessaoDoCache, sessaoProntaPara, textoDoEventoBloqueado, usuarioDaConta } from "../cadastros/usuarios/acessoEvento";
import { EVENTO_PEDIR_LOJA, eventoPermitido } from "../cadastros/usuarios/groupEvents";
import "./dashboard.css";
import "./dashboard-classic.css";
import "./pdv-modals.css";

type PdvSession = {
  query: string;
  storeId: string;
  storeName: string;
  storeOwner: string;
  nomeUsuario: string;
  stores: StoreOption[];
  openStoreLogo: () => void;
  chooseStore: (id: string) => void;
};

const PdvSessionContext = createContext<PdvSession>({
  query: "",
  storeId: "",
  storeName: "",
  storeOwner: "",
  nomeUsuario: "",
  stores: [],
  openStoreLogo: () => undefined,
  chooseStore: () => undefined,
});

const PdvUiConfigContext = createContext<PdvUiConfig>(EMPTY_PDV_UI_CONFIG);

export function usePdvSession() {
  return useContext(PdvSessionContext);
}

export function usePdvUiConfig() {
  return useContext(PdvUiConfigContext);
}

export function PdvLoading() {
  const layoutMode = usePdvLayoutMode((state) => state.mode);
  return (
    <div className="pdv-root" data-surface="cream" data-layout={layoutMode} lang="pt-BR">
      <main className="pdv-main">
        <p className="pdv-welcome">Carregando…</p>
      </main>
    </div>
  );
}

function readStoredStoreId() {
  if (typeof sessionStorage === "undefined") return "";
  return sessionStorage.getItem(STORE_STORAGE_KEY) || "";
}

const LOJAS_CACHE = "gv-lojas-painel";
const PAINEL_CACHE = "gv-painel-inicial:";

type PainelGuardado = { storeId: string; stores: StoreOption[] };

function ordenarLojas(lista: StoreOption[]) {
  return [...lista].sort((a, b) => {
    const codigo = String(a.code || "").localeCompare(String(b.code || ""), "pt-BR", { numeric: true });
    if (codigo) return codigo;
    return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR", { sensitivity: "base" });
  });
}

function painelGuardado(clientId: string): PainelGuardado {
  if (!clientId || typeof localStorage === "undefined") return { storeId: "", stores: [] };
  try {
    const cru = JSON.parse(localStorage.getItem(PAINEL_CACHE + clientId) || "") as PainelGuardado;
    const stores = ordenarLojas(Array.isArray(cru?.stores) ? cru.stores.filter((item) => item?.id) : []);
    const storeId = stores.some((item) => item.id === cru?.storeId) ? cru.storeId : stores[0]?.id || "";
    return { storeId, stores };
  } catch {
    return { storeId: "", stores: [] };
  }
}

function guardarPainel(clientId: string, storeId: string, lista: StoreOption[]) {
  if (!clientId || !lista.length || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(PAINEL_CACHE + clientId, JSON.stringify({ storeId, stores: ordenarLojas(lista) }));
  } catch {
    /* sem espaço; a lista segue na memória */
  }
}

function lojasGuardadas(clientId: string): StoreOption[] {
  const painel = painelGuardado(clientId);
  if (painel.stores.length) return painel.stores;
  if (!clientId || typeof sessionStorage === "undefined") return [];
  try {
    const cru = JSON.parse(sessionStorage.getItem(LOJAS_CACHE) || "") as { clientId?: string; stores?: StoreOption[] };
    if (cru?.clientId !== clientId || !Array.isArray(cru.stores)) return [];
    return ordenarLojas(cru.stores.filter((item) => item?.id));
  } catch {
    return [];
  }
}

function guardarLojas(clientId: string, lista: StoreOption[], storeId = "") {
  if (!clientId || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(LOJAS_CACHE, JSON.stringify({ clientId, stores: ordenarLojas(lista) }));
  } catch {
    /* a sessão encheu; a lista segue na memória */
  }
  guardarPainel(clientId, storeId || painelGuardado(clientId).storeId, lista);
}

/** Aquecimento fora do caminho crítico: só depois da primeira tela pintar. */
function quandoOcioso(fn: () => void, espera = 1400) {
  const timer = window.setTimeout(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (idle) idle(fn);
    else fn();
  }, espera);
  return () => window.clearTimeout(timer);
}

function documentoLoja(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) {
    return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d.replace(/(\d{2})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function telefoneLoja(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d{1,4})$/, "$1-$2");
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{1,4})$/, "$1-$2");
}

function NovaLojaDialog({ onClose }: { onClose: () => void }) {
  const [nome, setNome] = useState("");
  const [documento, setDocumento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [cidade, setCidade] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [endereco, setEndereco] = useState("");
  const [aguardando, setAguardando] = useState("");
  const [status, setStatus] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    api.get("/clients/minha-loja")
      .then(({ data }) => {
        if (data?.aguardando) setAguardando(String(data.loja?.nome || "Nova loja"));
      })
      .catch(() => undefined)
      .finally(() => setPronto(true));
  }, []);

  async function enviar(event: FormEvent) {
    event.preventDefault();
    if (nome.trim().length < 2) {
      setStatus("Informe o nome da loja.");
      return;
    }
    setSalvando(true);
    setStatus("");
    try {
      const { data } = await api.post("/clients/minha-loja", {
        name: nome.trim(),
        document: documento.replace(/\D/g, "") || null,
        phone: telefone.trim() || null,
        email: email.trim() || null,
        city: cidade.trim() || null,
        manager: responsavel.trim() || null,
        address: endereco.trim() || null,
      });
      setAguardando(String(data?.loja?.nome || nome.trim()));
    } catch (err) {
      setStatus(parseError(err).friend || "Não foi possível enviar a loja.");
    } finally {
      setSalvando(false);
    }
  }

  return createPortal(
    <div className="pdv-confirm-scrim pdv-liberacao-scrim" onClick={onClose}>
      <div className="pdv-confirm-card pdv-loja-nova" role="dialog" aria-modal="true" aria-label={aguardando ? "Aguardando a central" : "Criar outra loja"} onClick={(event) => event.stopPropagation()}>
        {aguardando ? <p>{aguardando} fica no mesmo acesso. Ela entra nesta lista quando a central liberar no backoffice.</p> : null}
        {status ? <p className="pdv-prod-status" role="status">{status}</p> : null}
        {aguardando || !pronto ? null : (
          <form className="pdv-loja-nova-form" onSubmit={(event) => void enviar(event)}>
            <label>
              Nome da loja *
              <input value={nome} onChange={(event) => setNome(event.target.value)} autoComplete="organization" required />
            </label>
            <label>
              CNPJ / CPF
              <input value={documento} onChange={(event) => setDocumento(documentoLoja(event.target.value))} inputMode="numeric" autoComplete="off" />
            </label>
            <label>
              Telefone
              <input value={telefone} onChange={(event) => setTelefone(telefoneLoja(event.target.value))} inputMode="tel" autoComplete="tel" />
            </label>
            <label>
              E-mail
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </label>
            <label>
              Cidade
              <input value={cidade} onChange={(event) => setCidade(event.target.value)} autoComplete="address-level2" />
            </label>
            <label>
              Responsável
              <input value={responsavel} onChange={(event) => setResponsavel(event.target.value)} autoComplete="name" />
            </label>
            <label className="pdv-loja-nova-largo">
              Endereço
              <input value={endereco} onChange={(event) => setEndereco(event.target.value)} autoComplete="street-address" />
            </label>
            <div className="pdv-confirm-actions">
              <button className="pdv-loja-nova-cancel" type="button" onClick={onClose}>Cancelar</button>
              <button className="pdv-loja-nova-go" type="submit" disabled={salvando}>{salvando ? "Enviando..." : "Pedir loja"}</button>
            </div>
          </form>
        )}
        {aguardando ? (
          <div className="pdv-confirm-actions">
            <button className="pdv-loja-nova-go" type="button" onClick={onClose}>Entendi</button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/** Botão de nova loja na fileira fixa de ícones do topo, do mesmo
    tamanho dos outros (banco, carrinho, engrenagem, sair), sem mudar
    de lugar conforme a loja escolhida. */
function NovaLojaButton() {
  const { client } = useClientAuth();
  const [podeNovaLoja, setPodeNovaLoja] = useState(() =>
    client ? permissaoDaSessao(client.email, client.username, EVENTO_PEDIR_LOJA) === true : false,
  );
  const [novaLoja, setNovaLoja] = useState(false);

  useEffect(() => {
    if (!client) {
      setPodeNovaLoja(false);
      setNovaLoja(false);
      return;
    }
    const aplicar = () => {
      const pronto = permissaoDaSessao(client.email, client.username, EVENTO_PEDIR_LOJA);
      if (pronto !== null) setPodeNovaLoja(pronto);
    };
    aplicar();
    const parar = observarEventos(aplicar);
    let vivo = true;
    carregarEventos(client.email, client.username)
      .then((sessao) => {
        if (!vivo) return;
        const pode = !sessao.catalogo || eventoPermitido(sessao.eventos, EVENTO_PEDIR_LOJA);
        setPodeNovaLoja(pode);
        if (!pode) setNovaLoja(false);
      })
      .catch(() => {
        if (vivo && permissaoDaSessao(client.email, client.username, EVENTO_PEDIR_LOJA) !== true) {
          setPodeNovaLoja(false);
          setNovaLoja(false);
        }
      });
    return () => {
      vivo = false;
      parar();
    };
  }, [client]);

  if (!podeNovaLoja) return null;

  return (
    <>
      <PdvTip label="Nova loja" title="Nova loja" text="Peça outra loja no mesmo acesso. A central libera no backoffice.">
        <button
          className="pdv-ico pdv-ico-nova-loja"
          type="button"
          aria-label="Criar outra loja"
          onClick={() => setNovaLoja(true)}
        >
          <Store size={22} strokeWidth={2.2} aria-hidden="true" />
          <span className="pdv-ico-nova-loja-mais" aria-hidden="true">
            <Plus size={10} strokeWidth={3.2} aria-hidden="true" />
          </span>
        </button>
      </PdvTip>
      {novaLoja ? <NovaLojaDialog onClose={() => setNovaLoja(false)} /> : null}
    </>
  );
}

async function fotoDoArquivo(file: File) {
  const bitmap = await createImageBitmap(file);
  const lado = 160;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const escala = Math.max(lado / bitmap.width, lado / bitmap.height);
  const largura = bitmap.width * escala;
  const altura = bitmap.height * escala;
  ctx.drawImage(bitmap, (lado - largura) / 2, (lado - altura) / 2, largura, altura);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

function StoreCluster({
  stores,
  value,
  onChange,
  onHome,
  home = true,
  nomeUsuario = "",
}: {
  stores: StoreOption[];
  value: string;
  onChange: (id: string) => void;
  onHome: () => void;
  home?: boolean;
  nomeUsuario?: string;
}) {
  const { client } = useClientAuth();
  const [open, setOpen] = useState(false);
  const [foto, setFoto] = useState(() => {
    try {
      const salva = client?.id ? localStorage.getItem("gv-foto-cabeca:" + client.id) || "" : "";
      return salva.startsWith("data:image/") ? salva : "";
    } catch { return ""; }
  });
  const [usuarioFoto, setUsuarioFoto] = useState<CatalogItem | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fotoInput = useRef<HTMLInputElement>(null);
  const selected = stores.find((item) => item.id === value) ?? stores[0];
  const podeAbrir = stores.length > 1;
  const chaveFotoLocal = client?.id ? "gv-foto-cabeca:" + client.id : "";

  useEffect(() => {
    if (!client) {
      setFoto("");
      setUsuarioFoto(null);
      return;
    }
    let vivo = true;
    listCatalog("user", true)
      .then((users) => {
        if (!vivo) return;
        const user = usuarioDaConta(users, client.email, client.username) || null;
        setUsuarioFoto(user);
        const salva = user ? String(user.payload.foto || "") : (chaveFotoLocal ? localStorage.getItem(chaveFotoLocal) || "" : "");
        const fotoValida = salva.startsWith("data:image/") ? salva : "";
        setFoto(fotoValida);
        if (fotoValida && chaveFotoLocal) {
          try { localStorage.setItem(chaveFotoLocal, fotoValida); } catch { /* segue sem cache */ }
        }
      })
      .catch(() => {
        if (!vivo || !chaveFotoLocal) return;
        const salva = localStorage.getItem(chaveFotoLocal) || "";
        setFoto(salva.startsWith("data:image/") ? salva : "");
      });
    return () => {
      vivo = false;
    };
  }, [client, chaveFotoLocal]);

  async function gravarFoto(file: File) {
    try {
      const imagem = await fotoDoArquivo(file);
      if (!imagem.startsWith("data:image/")) return;
      if (usuarioFoto) {
        const salvo = await updateCatalog("user", usuarioFoto.code, { payload: { ...usuarioFoto.payload, foto: imagem } });
        setUsuarioFoto(salvo);
      } else if (!chaveFotoLocal) {
        return;
      }
      setFoto(imagem);
      if (chaveFotoLocal) {
        try { localStorage.setItem(chaveFotoLocal, imagem); } catch { /* segue sem cache */ }
      }
    } catch {
      /* a foto anterior continua */
    }
  }

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="pdv-shop" ref={wrapRef} data-open={open ? "true" : undefined}>
      {home ? (
        <button className="pdv-shop-home" type="button" aria-label="HOME" onClick={onHome}>
          <Home size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      ) : null}
      <div className="pdv-shop-pick">
        {nomeUsuario ? (
          <>
            <button
              className="pdv-user-avatar"
              type="button"
              title="Clique para colocar a foto"
              aria-label="Alterar foto"
              onClick={() => fotoInput.current?.click()}
            >
              {foto ? <img src={foto} alt="" /> : nomeUsuario.trim().charAt(0).toUpperCase()}
            </button>
            <input
              ref={fotoInput}
              className="pdv-user-foto-arquivo"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void gravarFoto(file);
              }}
            />
          </>
        ) : null}
        <PdvTip
          label={podeAbrir ? "Lista de lojas" : selected?.name || "Loja"}
          title={podeAbrir ? "Lista de lojas" : selected?.name || "Loja"}
          text={podeAbrir ? "Selecione a loja que desejar gerenciar" : "Loja atual"}
        >
          <button
            className="pdv-shop-trigger"
            type="button"
            aria-haspopup={podeAbrir ? "listbox" : undefined}
            aria-expanded={podeAbrir ? open : undefined}
            data-locked={podeAbrir ? undefined : "true"}
            title={podeAbrir ? "Lista de lojas" : selected?.name || "Loja"}
            aria-label={podeAbrir ? "Lista de lojas. Selecione a loja que desejar gerenciar" : selected?.name || "Loja"}
            onClick={() => {
              if (podeAbrir) setOpen((current) => !current);
            }}
          >
            {nomeUsuario ? (
              <span className="pdv-user-text">
                <strong>Olá, {nomeUsuario.trim().split(/\s+/)[0]}</strong>
                <small>{selected?.name || "Lista de lojas"}</small>
              </span>
            ) : (
              <span>{selected?.name || "Lista de lojas"}</span>
            )}
            {podeAbrir ? <ChevronDown className="pdv-shop-caret" size={16} strokeWidth={2} aria-hidden="true" /> : null}
          </button>
        </PdvTip>
      </div>
      {open && podeAbrir ? (
        <ul className="pdv-shop-list" role="listbox" aria-label="Lista de lojas">
          {stores.map((item) => (
            <li key={item.id} role="presentation">
              <button
                className="pdv-shop-option"
                type="button"
                role="option"
                aria-selected={item.id === selected?.id}
                onClick={() => {
                  onChange(item.id);
                  setOpen(false);
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export { PageJumps } from "./PageJumps";

type StoredLogo = { url: string; fileId: string };

const logoCache = new Map<string, StoredLogo>();
const LOGO_STORAGE = "pdv-store-logo:";
const NOME_STORAGE = "pdv-store-nome:";
const MARCA_STORAGE = "pdv-store-marca:";

function marcaGuardada(storeId: string) {
  if (!storeId || typeof localStorage === "undefined") return "";
  return arquivoDaMarca(localStorage.getItem(MARCA_STORAGE + storeId) || "");
}

function guardarMarca(storeId: string, nome: string, codigo = "") {
  if (!storeId || typeof localStorage === "undefined") return;
  const chave = chaveDaMarca(nome, codigo);
  if (!chave) {
    localStorage.removeItem(MARCA_STORAGE + storeId);
    return;
  }
  localStorage.setItem(MARCA_STORAGE + storeId, chave);
}

function nomeGuardado(storeId: string) {
  if (!storeId || typeof localStorage === "undefined") return "";
  return localStorage.getItem(NOME_STORAGE + storeId) || "";
}

function guardarNome(storeId: string, nome: string) {
  if (!storeId || !nome || typeof localStorage === "undefined") return;
  try { localStorage.setItem(NOME_STORAGE + storeId, nome); } catch { /* segue sem cache */ }
}

function rememberLogo(storeId: string): StoredLogo | null {
  if (!storeId) return null;
  const cached = logoCache.get(storeId);
  if (cached?.url) return cached;
  try {
    const raw = localStorage.getItem(LOGO_STORAGE + storeId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredLogo;
    if (!parsed?.url || !parsed.fileId) return null;
    logoCache.set(storeId, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function forgetLogo(storeId: string) {
  if (!storeId) return;
  logoCache.delete(storeId);
  try {
    localStorage.removeItem(LOGO_STORAGE + storeId);
  } catch {
    /* a tela segue sem a prévia antiga */
  }
}

function rememberLogoUrl(storeId: string) {
  return rememberLogo(storeId)?.url || null;
}

function shrinkLogo(blob: Blob) {
  return new Promise<string | null>((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const size = 96;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx || !img.width || !img.height) {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
        return;
      }
      const scale = Math.min(size / img.width, size / img.height);
      const width = img.width * scale;
      const height = img.height * scale;
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, (size - width) / 2, (size - height) / 2, width, height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL("image/webp", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

const ShellFrame = createContext<null | { setClassName: (value?: string) => void }>(null);

class TelaSegura extends Component<{ children: ReactNode; resetKey: string }, { erro: string }> {
  state = { erro: "" };

  static getDerivedStateFromError(error: unknown) {
    const texto = error instanceof Error ? error.message : "";
    return { erro: texto || "falha ao mostrar" };
  }

  componentDidUpdate(prev: { children: ReactNode; resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.erro) this.setState({ erro: "" });
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <p className="pdv-evento-aviso" role="alert">
        Essa tela parou ao mostrar o resultado. Atualize a página.
        <br />
        {this.state.erro}
      </p>
    );
  }
}

export default function PdvShell(props: {
  children: ReactNode;
  onClosePanels?: () => void;
  onHome?: () => void;
  variant?: "board" | "form";
  className?: string;
  showStrip?: boolean;
}) {
  const frame = useContext(ShellFrame);
  useEffect(() => {
    if (!frame) return;
    frame.setClassName(props.className);
    return () => frame.setClassName(undefined);
  }, [frame, props.className]);
  if (frame) return props.children;
  return <PdvShellHost {...props} />;
}

function PdvShellHost(props: {
  children: ReactNode;
  onClosePanels?: () => void;
  onHome?: () => void;
  variant?: "board" | "form";
  className?: string;
  showStrip?: boolean;
}) {
  const [pageClass, setPageClass] = useState<string | undefined>();
  const frame = useMemo(() => ({ setClassName: setPageClass }), []);
  const className = [props.className, pageClass].filter(Boolean).join(" ") || undefined;
  return (
    <ShellFrame.Provider value={frame}>
      <PdvShellView {...props} className={className} />
    </ShellFrame.Provider>
  );
}

function PdvShellView({
  children,
  onClosePanels,
  onHome,
  variant = "board",
  className,
  showStrip = true,
}: {
  children: ReactNode;
  onClosePanels?: () => void;
  onHome?: () => void;
  variant?: "board" | "form";
  className?: string;
  showStrip?: boolean;
}) {
  const { client, clientLogout } = useClientAuth();
  const soCompras = clienteSoCompras(client);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    if (location.pathname.startsWith("/gestao")) return
    aquecerPadraoEtiqueta()
  }, [location.pathname])
  useLayoutEffect(() => {
    const main = document.getElementById("pdv-main");
    if (main) main.scrollTop = 0;
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLFormElement>(null);
  const menuHits = useMemo(() => searchMenus(query), [query]);
  const [storeId, setStoreId] = useState(() => {
    // Loja guardada na aba pode ser de outra conta que usou o mesmo aparelho:
    // só vale se estiver entre as lojas guardadas desta conta.
    const painel = painelGuardado(client?.id || "");
    const guardada = readStoredStoreId();
    if (guardada && (!painel.stores.length || painel.stores.some((item) => item.id === guardada))) return guardada;
    return painel.storeId;
  });
  const [stores, setStores] = useState<StoreOption[]>(() => lojasGuardadas(client?.id || ""));
  const [pendingStoreId, setPendingStoreId] = useState<string | null>(null);
  const [chromeModal, setChromeModal] = useState<"config" | "support" | "logo" | null>(null);
  const bank = useBankSwitch();
  const [uiConfig, setUiConfig] = useState<PdvUiConfig>(() => {
    try {
      const cru = client?.id ? localStorage.getItem("gv-ui-config:" + client.id) : "";
      return cru ? normalizePdvUiConfig(JSON.parse(cru)) : EMPTY_PDV_UI_CONFIG;
    } catch { return EMPTY_PDV_UI_CONFIG; }
  });
  const [logoSrc, setLogoSrc] = useState<string | null>(() => {
    const id = readStoredStoreId() || painelGuardado(client?.id || "").storeId;
    return id ? rememberLogoUrl(id) : null;
  });
  const [logoConsulta, setLogoConsulta] = useState<"buscando" | "fim">("buscando");
  const [logoQuebrado, setLogoQuebrado] = useState("");
  const [logoTick, setLogoTick] = useState(0);
  const layoutMode = usePdvLayoutMode((state) => state.mode);
  const isClassic = layoutMode === "classic";
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [eventoTick, setEventoTick] = useState(0);
  const [nomeUsuario, setNomeUsuario] = useState(() => {
    if (!client) return "";
    try {
      const guardado = localStorage.getItem("gv-nome-cabeca:" + client.id) || "";
      if (guardado) return guardado;
    } catch { /* segue para o cache da sessão */ }
    return sessaoDoCache(client.email, client.username)?.nome || "";
  });

  useEffect(() => {
    const desobservar = observarEventos(() => setEventoTick((value) => value + 1));
    const cancelarAquecimento = quandoOcioso(() => {
      aquecerCatalogoPedido();
      void aquecerCatalogo("payment", true);
      void aquecerCatalogo("product_category", true);
    });
    return () => { desobservar(); cancelarAquecimento(); };
  }, []);

  useEffect(() => {
    if (!storeId) return;
    void import("../movimentacoes/LojaCompras").then((mod) => {
      mod.aquecerCompras(storeId);
    });
    void import("../relatorios/TrocasRecolher").then((mod) => {
      mod.aquecerTrocas(storeId);
    });
    return quandoOcioso(() => {
      void aquecerTransferencias(storeId);
      void aquecerCaixas(true, storeId);
      void aquecerCaixas(undefined, storeId);
      void import("../movimentacoes/LojaVendasPainel").then((mod) => {
        mod.aquecerVendasLoja(storeId);
        void mod.listPainelVendas();
      });
    });
  }, [storeId]);

  useEffect(() => {
    if (!client) return;
    if (soCompras) {
      aquecerFinanceiroPedido("");
      return;
    }
    if (!storeId) return;
    return quandoOcioso(() => aquecerFinanceiroPedido(storeId), 1800);
  }, [client, soCompras, storeId]);

  useEffect(() => {
    return quandoOcioso(() => {
      for (const loja of stores) {
        if (!loja.id || loja.id === storeId) continue;
        void aquecerCaixas(true, loja.id);
        void aquecerCaixas(undefined, loja.id);
      }
    }, 2600);
  }, [stores, storeId]);

  useEffect(() => {
    let ativo = true;
    if (!client) {
      setNomeUsuario("");
      publicarSessao({ pronto: true, catalogo: false, eventos: null, nome: "" });
      return;
    }
    const cache = sessaoDoCache(client.email, client.username);
    if (cache) {
      publicarSessao(cache);
      if (cache.nome) setNomeUsuario(cache.nome);
    }
    else if (!sessaoProntaPara(client.email, client.username)) {
      publicarSessao({ pronto: false, catalogo: false, eventos: null, nome: "" });
    }
    carregarEventos(client.email, client.username)
      .then((proxima) => {
        if (!ativo) return;
        publicarSessao(proxima);
        setNomeUsuario(proxima.nome || "");
        try {
          if (proxima.nome) localStorage.setItem("gv-nome-cabeca:" + client.id, proxima.nome);
          else localStorage.removeItem("gv-nome-cabeca:" + client.id);
        } catch { /* segue sem cache */ }
      })
      .catch(() => {
        if (!ativo) return;
        publicarSessao({
          pronto: true,
          catalogo: false,
          eventos: null,
          nome: "",
          email: client.email.trim().toLowerCase(),
          login: client.username.trim().toLowerCase(),
        });
        // Sem rede, o nome do cache continua no cabeçalho.
      });
    return () => {
      ativo = false;
    };
  }, [client]);

  const acessoLoja = useMemo(() => {
    void eventoTick;
    return acessoDaSessao(client?.email || "", client?.username || "");
  }, [eventoTick, client?.email, client?.username]);
  const lojasNaTela = useMemo(() => {
    if (!stores.length) return stores;
    if (!acessoLoja.pronto || acessoLoja.pode) return ordenarLojas(stores);
    const marcada = stores.filter((item) => {
      if (acessoLoja.storeId && item.id === acessoLoja.storeId) return true;
      return Boolean(acessoLoja.loja) && item.name.localeCompare(acessoLoja.loja, "pt-BR", { sensitivity: "accent" }) === 0;
    });
    if (marcada.length) return [marcada[0]];
    const atual = stores.find((item) => item.id === storeId);
    return atual ? [atual] : [stores[0]];
  }, [acessoLoja, stores, storeId]);
  const currentStore = lojasNaTela.find((item) => item.id === storeId) ?? lojasNaTela[0];
  const storeName = currentStore?.name || nomeGuardado(storeId);
  const storeCode = currentStore?.code || "";
  const storeOwner = currentStore?.owner ?? "";
  const pendingStore = lojasNaTela.find((item) => item.id === pendingStoreId);

  useEffect(() => {
    if (lojasNaTela.length !== 1) return;
    const unica = lojasNaTela[0].id;
    if (unica && unica !== storeId) setStoreId(unica);
  }, [lojasNaTela, storeId]);

  useEffect(() => {
    let active = true;
    const guardadas = lojasGuardadas(client?.id || "");
    if (guardadas.length) setStores(guardadas);
    setStoreId((current) => (guardadas.some((item) => item.id === current) ? current : painelGuardado(client?.id || "").storeId));
    setLojasProntas(false);
    api
      .get("/clients/stores")
      .then(async ({ data }) => {
        if (!active) return;
        const raw = Array.isArray(data?.stores) ? data.stores : Array.isArray(data) ? data : [];
        const list = (
          raw as Array<{ id: string; name: string; storeCode?: string | null; code?: string | null }>
        )
          .filter((item) => item?.id)
          .map(toStoreOption);
        const lista = ordenarLojas(list);
        setStores(lista);
        if (client?.id) guardarLojas(client.id, lista);
        lista.forEach((item) => guardarMarca(item.id, item.name, item.code));
        setStoreId((current) => {
          if (current && lista.some((item) => item.id === current)) return current;
          return lista[0]?.id ?? "";
        });
        const named = await Promise.all(lista.map(async (item, indice) => {
          if (indice > 0) await new Promise((resolve) => window.setTimeout(resolve, 1200));
          try {
            const loja = await api.get(`/clients/stores/${item.id}/loja`);
            const fantasia = String(loja.data?.store?.dados?.geral?.fantasia || "").trim();
            if (!fantasia) return item;
            guardarMarca(item.id, fantasia, item.code);
            return toStoreOption({ id: item.id, name: item.name, storeCode: item.code, fantasia, owner: item.owner });
          } catch {
            return item;
          }
        }));
        if (!active) return;
        const lojasNomeadas = ordenarLojas(named);
        setStores(lojasNomeadas);
        if (client?.id) guardarLojas(client.id, lojasNomeadas);
        setLojasProntas(true);
      })
      .catch(() => {
        if (active) {
          // Sem rede/API, mantém lojas e logo do cache em vez de esvaziar a tela.
          if (!lojasGuardadas(client?.id || "").length) setStores([]);
          setLojasProntas(true);
        }
      });
    return () => {
      active = false;
    };
  }, [client?.id]);

  useEffect(() => {
    if (storeId) sessionStorage.setItem(STORE_STORAGE_KEY, storeId);
    if (storeId && client?.id && stores.length) guardarPainel(client.id, storeId, stores);
    if (storeId && currentStore?.name) {
      guardarNome(storeId, currentStore.name);
      guardarMarca(storeId, currentStore.name, currentStore.code);
    }
  }, [storeId, currentStore?.name, currentStore?.code, client?.id, stores]);

  useEffect(() => {
    function onStoreName(event: Event) {
      const detail = (event as CustomEvent<{ id?: string; name?: string }>).detail;
      const id = detail?.id;
      const fantasia = String(detail?.name || "").trim();
      if (!id || !fantasia) return;
      setStores((current) => current.map((item) => (
        item.id === id ? toStoreOption({ id: item.id, name: fantasia, storeCode: item.code, fantasia, owner: item.owner }) : item
      )));
    }
    window.addEventListener("pdv-store-name", onStoreName);
    return () => window.removeEventListener("pdv-store-name", onStoreName);
  }, []);

  useEffect(() => {
    if (!storeId) {
      setLogoSrc(null);
      setLogoConsulta("fim");
      return;
    }
    setLogoConsulta("buscando");
    const remembered = rememberLogo(storeId);
    setLogoSrc(remembered?.url || null);
    let active = true;

    api
      .get("/clients/store-logo/current", {
        params: { storeKey: storeId },
        responseType: "blob",
      })
      .then(async (response) => {
        if (!active) return;
        const fileId = String(response.headers?.["x-logo-file"] || "");
        const blob = response.data as Blob;
        if (response.status === 204 || !blob?.size) {
          forgetLogo(storeId);
          setLogoSrc(null);
          return;
        }
        const cached = logoCache.get(storeId);
        if (cached?.fileId && fileId && cached.fileId === fileId && cached.url.startsWith("blob:")) {
          setLogoSrc(cached.url);
          return;
        }
        const url = URL.createObjectURL(blob);
        logoCache.set(storeId, { url, fileId: fileId || cached?.fileId || "atual" });
        setLogoSrc(url);
        const preview = await shrinkLogo(blob);
        if (!active || !preview) return;
        try {
          localStorage.setItem(LOGO_STORAGE + storeId, JSON.stringify({ url: preview, fileId: fileId || "atual" }));
        } catch {
          /* a prévia fica só nesta sessão */
        }
      })
      .catch(() => {
        if (active && !rememberLogo(storeId)) setLogoSrc(null);
      })
      .finally(() => {
        if (active) setLogoConsulta("fim");
      });

    return () => {
      active = false;
    };
  }, [storeId, logoTick]);

  useEffect(() => {
    let active = true;
    let loaded = false;

    function applyFromDb() {
      api
        .get("/clients/ui-config")
        .then(({ data }) => {
          if (!active) return;
          loaded = true;
          setUiConfig(normalizePdvUiConfig(data));
          try { if (client?.id) localStorage.setItem("gv-ui-config:" + client.id, JSON.stringify(data)); } catch { /* segue */ }
        })
        .catch(() => {
          // Mantém a configuração do cache; só usa o padrão sem cache.
          if (!active || loaded) return;
        });
    }

    applyFromDb();

    function onVisibility() {
      if (document.visibilityState === "visible") applyFromDb();
    }

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", applyFromDb);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", applyFromDb);
    };
  }, [client?.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "F1") {
        if (chromeModal || location.pathname === "/client/pdv" || location.pathname === "/client/movimentacoes/vendas/pdv") return;
        event.preventDefault();
        document.getElementById("pdv-q")?.focus();
      }
      if (event.key === "Escape" && pendingStoreId) {
        setPendingStoreId(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingStoreId, chromeModal, location.pathname]);

  function closePanels() {
    document.getElementById("pdv-main")?.querySelectorAll("details[open]").forEach((el) => {
      el.removeAttribute("open");
    });
    onClosePanels?.();
  }

  const [liberacaoAberta, setLiberacaoAberta] = useState(false);
  const [lojaEnviada, setLojaEnviada] = useState(false);
  const [lojasProntas, setLojasProntas] = useState(false);

  useEffect(() => observarLiberacaoLoja(() => setLiberacaoAberta(true)), []);

  useEffect(() => {
    if (!soCompras) return;
    function bloquear(event: MouseEvent) {
      // Gestão de pedidos é liberada para quem só compra: nunca travar aqui,
      // nem nos modais dela (portal fora de .loja-pedidos, ex. Fechar pedido).
      if (window.location.pathname.startsWith("/client/pedidos")) return;
      const alvo = event.target as HTMLElement | null;
      if (!alvo) return;
      if (alvo.closest(".pdv-liberacao-card, .aviso-trava, .aviso-celular, #pdv-main, .loja-pedidos, .loja-confirm, .loja-back, [aria-label='Sair']")) return;
      const interativo = alvo.closest("a, button, input, select, textarea, label, [role='button']");
      if (!interativo || interativo.closest(".pdv-liberacao-card, .aviso-trava, .aviso-celular, #pdv-main, .loja-pedidos, .loja-confirm")) return;
      event.preventDefault();
      event.stopPropagation();
      setLiberacaoAberta(true);
    }
    document.addEventListener("click", bloquear, true);
    return () => document.removeEventListener("click", bloquear, true);
  }, [soCompras]);

  useEffect(() => {
    const estado = location.state as { liberacao?: boolean } | null;
    if (location.pathname.startsWith("/client/pedidos")) setLiberacaoAberta(false);
    else if (estado?.liberacao) setLiberacaoAberta(true);
  }, [location.key, location.pathname, location.state]);

  useEffect(() => {
    if (!liberacaoAberta) return;
    api.get("/clients/minha-loja")
      .then(({ data }) => setLojaEnviada(Boolean(data?.aguardando)))
      .catch(() => setLojaEnviada(false));
  }, [liberacaoAberta]);

  useEffect(() => {
    if (!lojasProntas || stores.length) return;
    if (location.pathname !== "/client/dashboard") return;
    navigate("/client/pedidos", { replace: true });
  }, [lojasProntas, location.pathname, navigate, stores.length]);

  function travarAcesso() {
    if (!soCompras) return false;
    pedirLiberacaoLoja();
    return true;
  }

  const casa = soCompras ? "/client/pedidos" : "/client/dashboard";
  const emCasa = soCompras
    ? location.pathname === "/client/pedidos" || location.pathname === "/client/pedidos/"
    : location.pathname === "/client/dashboard";

  function handleHome() {
    setQuery("");
    closePanels();
    onHome?.();
    if (!emCasa) {
      navigate(casa);
      return;
    }
    window.scrollTo(0, 0);
  }

  function onLogoClick() {
    setQuery("");
    closePanels();
    onHome?.();
    if (!emCasa) {
      navigate(casa);
      return;
    }
    if (soCompras) {
      window.scrollTo(0, 0);
      return;
    }
    window.location.reload();
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const first = menuHits[0];
    if (!first) return;
    setQuery("");
    setSearchOpen(false);
    openMenuHref(first.href, navigate);
  }

  function openMenuHit(href: string) {
    setQuery("");
    setSearchOpen(false);
    openMenuHref(href, navigate);
  }

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!searchRef.current?.contains(event.target as Node)) setSearchOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, []);

  function requestStoreChange(nextId: string) {
    if (!acessoLoja.pode) return;
    if (!lojasNaTela.some((item) => item.id === nextId)) return;
    if (nextId === storeId) return;
    setPendingStoreId(nextId);
  }

  function confirmStoreChange() {
    if (pendingStoreId) {
      try { sessionStorage.setItem(STORE_STORAGE_KEY, pendingStoreId); } catch { /* a troca segue na memória */ }
      setStoreId(pendingStoreId);
    }
    setPendingStoreId(null);
  }

  function goCaixa() {
    if (travarAcesso()) return;
    const caixa = typeof sessionStorage === "undefined" ? "" : sessionStorage.getItem(chaveDoCaixa(storeId)) || "";
    if (caixa && caixa !== NENHUM_CAIXA) navigate("/client/pdv");
    else navigate("/client/caixa");
  }

  const lojaDestaConta = stores.some((item) => item.id === storeId);
  const marca = storeName && lojaDestaConta ? logoDaMarca(storeName, storeCode) : marcaGuardada(storeId);
  const logoCandidato = marca || logoSrc;
  const logoVisivel = logoCandidato && logoCandidato !== logoQuebrado ? logoCandidato : "";
  const mostrarVazio = !logoVisivel && logoConsulta === "fim";
  const onDashboard = location.pathname === "/client/dashboard";
  const onSale = location.pathname === "/client/pdv" || location.pathname === "/client/movimentacoes/vendas/pdv" || location.pathname.startsWith("/client/movimentacoes/compras/nova");
  const showMenu = showStrip && !isClassic && !onSale;

  // Fechar demonstrativo e o filtro de período ficam fora da tela por enquanto.
  // const showCloseDemo = isDashboardVisible(uiConfig, "close-demo");
  // const showPeriod = isDashboardVisible(uiConfig, "period");
  // const closeDemoButton = showCloseDemo ? (
  //   <PdvTip label="Clique aqui para fechar todas as caixas.">
  //     <button className="pdv-close-demo" onClick={closePanels} type="button">
  //       Fechar demonstrativo
  //     </button>
  //   </PdvTip>
  // ) : null;
  // const periodControl = showPeriod ? <div className="pdv-period">Período</div> : null;
  const closeDemoButton = null;
  const periodControl = null;

  return (
    <PdvUiConfigContext.Provider value={uiConfig}>
    <PdvSessionContext.Provider value={{ query, storeId, storeName, storeOwner, nomeUsuario, stores: lojasNaTela, openStoreLogo: () => setChromeModal("logo"), chooseStore: requestStoreChange }}>
      <div
        className={className ? `pdv-root ${className}` : "pdv-root"}
        data-surface="cream"
        data-layout={layoutMode}
        data-pdv={onSale ? "sale" : undefined}
        lang="pt-BR"
      >
        <a className="pdv-skip" href="#pdv-main">
          Ir para o conteúdo
        </a>

        {onSale ? null : (
        <header className="pdv-header">
          <div className="pdv-brand">
            {isClassic ? (
              <PdvTip label="Menu">
                <button
                  className="pdv-burger"
                  type="button"
                  aria-label="Abrir menu"
                  aria-haspopup="dialog"
                  aria-expanded={drawerOpen}
                  onClick={() => setDrawerOpen(true)}
                >
                  <Menu size={20} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </PdvTip>
            ) : null}
            <div className="pdv-logo-wrap">
              <button
                className="pdv-store-logo"
                type="button"
                aria-label={soCompras ? (emCasa ? "Gestão de pedidos" : "Voltar à gestão de pedidos") : onDashboard ? "Recarregar painel" : "Voltar ao painel"}
                data-has-logo={logoVisivel ? "true" : undefined}
                data-marca={marca ? "true" : undefined}
                data-aguardando={!logoVisivel && !mostrarVazio ? "true" : undefined}
                onClick={onLogoClick}
              >
                {logoVisivel ? <img className="pdv-store-logo-img" src={logoVisivel} alt="" fetchPriority="high" decoding="sync" onError={() => setLogoQuebrado(logoVisivel)} /> : mostrarVazio ? <span className="pdv-store-logo-empty">Coloque sua<br />logo aqui</span> : <span className="pdv-store-logo-text">{storeName || "GestorVix"}</span>}
              </button>
            </div>
            {showMenu ? <MenuBar uiConfig={uiConfig} /> : null}
            {isClassic ? (
              <StoreCluster
                stores={lojasNaTela}
                value={storeId}
                onChange={requestStoreChange}
                onHome={handleHome}
                home={false}
              />
            ) : null}
          </div>

          <form className="pdv-search" onSubmit={onSearch} role="search" ref={searchRef}>
            <label htmlFor="pdv-q" className="pdv-search-head">Pesquisa de Menu</label>
            <div className="pdv-search-row">
              <Search className="pdv-search-icon" size={16} aria-hidden="true" />
              <input
                id="pdv-q"
                className="pdv-search-input"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                type="search"
                autoComplete="off"
                aria-expanded={searchOpen && query.trim() ? true : undefined}
                aria-controls="pdv-menu-results"
                placeholder="Pesquisa de Menu"
              />
              {searchOpen && query.trim() ? (
                <div className="pdv-search-results" id="pdv-menu-results">
                  {menuHits.length === 0 ? (
                    <p className="pdv-search-empty">Nada encontrado no menu.</p>
                  ) : (
                    <ul>
                      {menuHits.map((hit) => {
                        const aviso = bloqueioDaRota(hit.href);
                        const evento = aviso ? textoDoEventoBloqueado(hit.href) : "";
                        return (
                        <li key={hit.id}>
                          <button type="button" className="pdv-search-hit" title={aviso || undefined} data-locked={aviso ? "true" : undefined} aria-label={evento ? `${hit.label}. Não dá para abrir. ${evento}.` : undefined} onClick={() => { if (!aviso) openMenuHit(hit.href); }}>
                            <strong>{hit.label}</strong>
                            {evento ? <small>{evento}</small> : hit.trail ? <small>{hit.trail}</small> : null}
                          </button>
                        </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
          </form>

          <div className="pdv-header-side">
          {showMenu ? (
            <StoreCluster
              stores={lojasNaTela}
              value={storeId}
              onChange={requestStoreChange}
              onHome={handleHome}
              home={false}
              nomeUsuario={nomeUsuario}
            />
          ) : null}
          <nav className="pdv-icons" aria-label="Atalhos">
            {showMenu || isClassic ? <NovaLojaButton /> : null}
            <BankSwitchButton onClick={() => { if (!travarAcesso()) bank.goToBank(); }} />
            {!isClassic ? (
              <>
                <PdvTip label="Carrinho">
                  <button
                    className="pdv-ico pdv-ico-cart"
                    type="button"
                    aria-label="Carrinho"
                    aria-current={location.pathname === "/client/caixa" || location.pathname === "/client/pdv" ? "page" : undefined}
                    onClick={goCaixa}
                  >
                    <ShoppingCart size={22} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </PdvTip>
                <PdvTip label="Configure seu sistema">
                  <button
                    className="pdv-ico pdv-ico-gear"
                    type="button"
                    aria-label="Configure seu sistema"
                    aria-haspopup="dialog"
                    aria-expanded={chromeModal === "config"}
                    data-open={chromeModal === "config" ? "true" : undefined}
                    onClick={() => { if (!travarAcesso()) setChromeModal("config"); }}
                  >
                    <Settings size={22} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </PdvTip>
              </>
            ) : null}
            <PdvTip label="Sair">
              <button
                className="pdv-ico pdv-ico-exit"
                onClick={clientLogout}
                type="button"
                aria-label="Sair"
              >
                <LogOut size={22} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </PdvTip>
          </nav>
          </div>
        </header>
        )}

        {/* No PDV (/client/pdv) o menu Cadastros, Movimentações, Relatórios e a lista de lojas ficam fora. */}
        {showStrip && onDashboard && (closeDemoButton || periodControl) ? (
          <div className="pdvc-tools">
            {closeDemoButton}
            {periodControl}
          </div>
        ) : null}

        <main
          className={variant === "form" ? "pdv-main pdv-main-form" : "pdv-main"}
          id="pdv-main"
        >
          {(() => {
            const aqui = `${location.pathname}${location.search}`;
            const trava = eventoTick >= 0 ? bloqueioDaRota(aqui) : "";
            if (trava) return <p className="pdv-evento-aviso">{trava}</p>;
            return <TelaSegura resetKey={aqui}>{children}</TelaSegura>;
          })()}
        </main>
        <PageJumps />

        <ClassicDrawer
          open={isClassic && drawerOpen}
          storeName={storeName}
          uiConfig={uiConfig}
          onClose={() => setDrawerOpen(false)}
          onCart={goCaixa}
          onBank={bank.goToBank}
          onConfig={() => setChromeModal("config")}
          onSupport={() => setChromeModal("support")}
        />

        <ConfigModal
          open={chromeModal === "config"}
          onClose={() => setChromeModal(null)}
          uiConfig={uiConfig}
        />
        <SupportModal open={chromeModal === "support"} onClose={() => setChromeModal(null)} />
        <LogoModal
          open={chromeModal === "logo"}
          storeKey={storeId}
          storeName={storeName}
          onClose={() => setChromeModal(null)}
          onSaved={() => setLogoTick((value) => value + 1)}
        />

        {bank.phase === "run" || bank.phase === "error" ? (
          <BankSwitchOverlay phase={bank.phase} message={bank.message} onClose={bank.close} />
        ) : null}

        {liberacaoAberta ? (
          <div className="pdv-confirm-scrim pdv-liberacao-scrim" onClick={() => setLiberacaoAberta(false)}>
            <div
              className="pdv-confirm-card pdv-liberacao-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="liberacao-loja-titulo"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="pdv-liberacao-kicker">Liberação do cadastro</p>
              <p id="liberacao-loja-titulo"><strong>{soCompras ? "Solicite a liberação do suporte" : lojaEnviada ? "Sua loja aguarda a central" : "Solicite a liberação da sua loja"}</strong></p>
              <p>{soCompras
                ? "Seu cadastro ainda não foi liberado. Peça ao suporte para liberar o acesso. A gestão de pedidos continua aberta. O restante do sistema fica fechado até a liberação."
                : lojaEnviada
                ? "O cadastro já foi enviado. Quando a central liberar, a loja entra no PDV, no estoque e no caixa."
                : "Esta função entra no sistema completo de gestão. Cadastre a loja neste acesso. A central libera e ela entra no ar."}</p>
              {soCompras ? null : <p>Com a loja liberada, você vende no PDV, controla estoque e caixa, cadastra clientes e fornecedores e acompanha os relatórios. A gestão de pedidos continua aberta para comprar mercadoria.</p>}
              <div className="pdv-confirm-actions">
                {lojaEnviada && !soCompras ? null : (
                  <button className="pdv-liberacao-go" type="button" onClick={() => { setLiberacaoAberta(false); navigate("/client/minha-loja"); }}>
                    {soCompras ? "Abrir uma loja" : "Cadastrar loja"}
                  </button>
                )}
                <button type="button" onClick={() => setLiberacaoAberta(false)}>{soCompras ? "Ver pedidos" : "Entendi"}</button>
              </div>
            </div>
          </div>
        ) : null}

        {pendingStore ? (
          <div className="pdv-confirm-scrim" onClick={() => setPendingStoreId(null)}>
            <div
              className="pdv-confirm-card pdv-troca-card"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="pdv-store-confirm-title"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="pdv-troca-kicker">Trocar de loja</p>
              <p id="pdv-store-confirm-title">
                Sair de <strong>{currentStore?.name}</strong> e entrar em <strong>{pendingStore.name}</strong>?
              </p>
              <div className="pdv-confirm-actions">
                <button type="button" onClick={() => setPendingStoreId(null)}>
                  Cancelar
                </button>
                <button className="pdv-troca-entrar" type="button" onClick={confirmStoreChange}>
                  Entrar
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </PdvSessionContext.Provider>
    </PdvUiConfigContext.Provider>
  );
}
