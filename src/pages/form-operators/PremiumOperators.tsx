import { FormEvent, useEffect, useMemo, useState } from "react";
import { ChevronDown, Check, Eye, EyeOff } from "lucide-react";
import { api } from "../../services/api";
import { buscarOperadores, guardarOperadores, lerOperadores } from "./operadoresCache";
import "./operators.css";

type Operator = {
  id: string;
  name: string;
  email: string;
  password: string;
  accessPassword: string;
  role: "OPERATOR" | "ADMIN" | "MASTER";
  status: "active" | "inactive" | "pending";
  lastAccess: string | null;
  createdAt: string;
  updatedAt: string;
  permissions: Record<string, any>;
};

type SubPermission = { id: string; label: string; type?: "boolean"; options?: string[] };
type Permission = { id: string; name: string; description: string; category: string; bucket?: "invoices"; kind?: "list"; subPermissions?: SubPermission[] };

const CATEGORY_ORDER = ["Cadastro", "Compras", "Movimentações", "Caixas", "Relatórios", "Equipe"];

const defaultPermissions = {
  CRIAR_USUARIO: { enabled: false },
  GERENCIAR_GRUPOS: { enabled: false },
  GERENCIAR_USUARIOS: { enabled: false },
  GERENCIAR_OPERADORES: { enabled: false },
  GERENCIAR_PLANILHAS: { enabled: false },
  GERENCIAR_INVOICES: {
    enabled: false, INVOICES: false, PRODUTOS: false, FORNECEDORES: false, FRETEIROS: false, OUTROS: false, LOJISTAS: false, TABELA_PRECO: false,
    MEDIA_DOLAR: false, RELATORIOS: false, MELHORES_PRECOS: false, LISTAS_COMPRAS: false, PERDIDOS: false, BUSCAR_IMEI: false, ETIQUETAS: false,
    PLANO_CONTAS: false, DESPESAS: false, TRANSFERENCIAS: false, ALTERAR_ENTRE_LOJAS: false, VER_PRECO_CUSTO: false, RELATORIO_DRE: false, RELATORIO_DESPESA: false, RELATORIO_ITENS: false, RELATORIO_AUDITORIA: false, RELATORIO_ESTOQUE: false, RELATORIO_ETIQUETAS: false, RELATORIO_IMEI: false,
    CAIXAS: [], CAIXAS_BR: [], CAIXAS_LOJAS: [], CAIXAS_PERMITIDOS: [], CAIXAS_BR_PERMITIDOS: [], CAIXAS_LOJAS_PERMITIDOS: [],
  },
  GERENCIAR_TOKENS: { enabled: false, FORNECEDORES: [], RECOLHEDORES: [], OPERAÇÕES: false, LUCROS: false, LUCROS_RECOLHEDORES: false },
  GERENCIAR_BOLETOS: { enabled: false },
  GERENCIAR_OPERACOES: { enabled: false },
  VENDAS_CONCLUIDAS: { enabled: false },
  ALTERAR_SENHA: { enabled: false },
};

const emptyForm = {
  id: "",
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
  accessPassword: "",
  status: "active" as "active" | "inactive" | "pending",
};

function statusLabel(status: string) {
  if (status === "active") return "Ativo";
  if (status === "inactive") return "Inativo";
  if (status === "pending") return "Pendente";
  return status;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "OP";
}

const ABERTOS_ANTIGOS = ["MELHORES_PRECOS", "LISTAS_COMPRAS", "PERDIDOS", "BUSCAR_IMEI", "TABELA_PRECO", "PLANO_CONTAS", "DESPESAS", "RELATORIO_DRE", "RELATORIO_DESPESA", "RELATORIO_ITENS", "RELATORIO_AUDITORIA", "RELATORIO_ESTOQUE", "RELATORIO_IMEI", "ETIQUETAS"];

function normalizarPermissoes(saved?: Record<string, any>) {
  const base = structuredClone(defaultPermissions);
  const atual = saved || {};
  const invoices = { ...base.GERENCIAR_INVOICES, ...(atual.GERENCIAR_INVOICES || {}) };
  if (!invoices.CAIXAS_PERMITIDOS?.length && invoices.CAIXAS?.length) invoices.CAIXAS_PERMITIDOS = invoices.CAIXAS;
  if (!invoices.CAIXAS_BR_PERMITIDOS?.length && invoices.CAIXAS_BR?.length) invoices.CAIXAS_BR_PERMITIDOS = invoices.CAIXAS_BR;
  if (!invoices.CAIXAS_LOJAS_PERMITIDOS?.length && invoices.CAIXAS_LOJAS?.length) invoices.CAIXAS_LOJAS_PERMITIDOS = invoices.CAIXAS_LOJAS;
  if (invoices.ALTERAR_ENTRE_LOJAS !== true) invoices.ALTERAR_ENTRE_LOJAS = false;
  if (invoices.VER_PRECO_CUSTO !== true) invoices.VER_PRECO_CUSTO = false;
  if (atual.GERENCIAR_INVOICES?.enabled && typeof atual.GERENCIAR_INVOICES?.MELHORES_PRECOS !== "boolean") {
    ABERTOS_ANTIGOS.forEach((chave) => { invoices[chave] = true; });
  }
  return {
    ...base,
    ...atual,
    GERENCIAR_INVOICES: invoices,
    GERENCIAR_PLANILHAS: atual.GERENCIAR_PLANILHAS || { enabled: false },
    GERENCIAR_BOLETOS: atual.GERENCIAR_BOLETOS || { enabled: false },
    GERENCIAR_OPERACOES: atual.GERENCIAR_OPERACOES || { enabled: false },
    VENDAS_CONCLUIDAS: atual.VENDAS_CONCLUIDAS || { enabled: false },
    ALTERAR_SENHA: atual.ALTERAR_SENHA || { enabled: false },
  };
}

function normalizarCaixa(nome: unknown) {
  return String(nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").replace(/\s*[-–]\s*/g, " — ").trim().toLocaleUpperCase("pt-BR");
}
// JAIR BOLSONARO e JESSICA DIAS soltos nao existem nas liberacoes:
// o caixa real entra como "VILASTORE — JESSICA DIAS".
function semCaixaSolto(nomes: string[]) {
  return nomes.filter((nome) => {
    const normalizado = normalizarCaixa(nome);
    return normalizado !== "JAIR BOLSONARO" && normalizado !== "JESSICA DIAS" && normalizado !== "NOVO";
  });
}
function canonizarCaixas(escolhidos: unknown, validos: string[]) {
  if (!Array.isArray(escolhidos) || !validos.length) return escolhidos;
  const resultado: string[] = [];
  for (const bruto of escolhidos) {
    const nome = normalizarCaixa(bruto);
    if (!nome || nome === "JAIR BOLSONARO") continue;
    let canonico = validos.find((valido) => normalizarCaixa(valido) === nome);
    if (!canonico) {
      const candidatos = validos.filter((valido) => normalizarCaixa(valido).endsWith(` — ${nome}`));
      if (candidatos.length === 1) canonico = candidatos[0];
    }
    if (canonico && !resultado.includes(canonico)) resultado.push(canonico);
  }
  return resultado;
}

function permissoesParaSalvar(perms: Record<string, any>, caixa: string[] = [], caixaBR: string[] = [], caixaLojas: string[] = []) {
  const invoices = { ...(perms.GERENCIAR_INVOICES || {}) };
  // Caixa antigo/inexistente nao salva; nome solto antigo vira o rotulo
  // com loja quando unico, sem apagar liberacao ja feita.
  invoices.CAIXAS_PERMITIDOS = canonizarCaixas(invoices.CAIXAS_PERMITIDOS, caixa);
  invoices.CAIXAS_BR_PERMITIDOS = canonizarCaixas(invoices.CAIXAS_BR_PERMITIDOS, caixaBR);
  invoices.CAIXAS_LOJAS_PERMITIDOS = canonizarCaixas(invoices.CAIXAS_LOJAS_PERMITIDOS, caixaLojas);
  const algum = Object.entries(invoices).some(([chave, valor]) => chave !== "enabled" && chave !== "CAIXAS" && chave !== "CAIXAS_BR" && chave !== "CAIXAS_LOJAS" && (valor === true || (Array.isArray(valor) && valor.length > 0)));
  invoices.enabled = algum;
  return { ...perms, GERENCIAR_INVOICES: invoices };
}

function errorText(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { friend?: string; message?: string } } })?.response?.data;
  if (typeof data?.friend === "string" && data.friend.trim()) return data.friend;
  if (typeof data?.message === "string" && data.message.trim() && data.message !== "Internal server error.") return data.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

// Caixas das liberacoes guardados no navegador: a ficha ja abre preenchida
// com a ultima lista e a busca nova atualiza atras, sem tela vazia.
const CAIXAS_CACHE = "@operadores:caixas";
type ListasCaixasCache = { caixas: string[]; caixasBR: string[]; caixasLojas: string[] };
function lerCaixasGuardadas(): ListasCaixasCache {
  try {
    const bruto = JSON.parse(localStorage.getItem(CAIXAS_CACHE) || "{}");
    const lista = (valor: unknown) => Array.isArray(valor) ? valor.filter((item) => typeof item === "string") : [];
    return { caixas: semCaixaSolto(lista(bruto.caixas)), caixasBR: semCaixaSolto(lista(bruto.caixasBR)), caixasLojas: semCaixaSolto(lista(bruto.caixasLojas)) };
  } catch { return { caixas: [], caixasBR: [], caixasLojas: [] }; }
}
function guardarCaixas(listas: ListasCaixasCache) {
  try { localStorage.setItem(CAIXAS_CACHE, JSON.stringify(listas)); } catch { /* sem cache, segue */ }
}

export default function PremiumOperators() {
  const [fornecedores, setFornecedores] = useState<string[]>([]);
  const [recolhedores, setRecolhedores] = useState<string[]>([]);
  const caixasGuardadas = lerCaixasGuardadas();
  const [caixa, setCaixa] = useState<string[]>(caixasGuardadas.caixas);
  const [caixaBR, setCaixaBR] = useState<string[]>(caixasGuardadas.caixasBR);
  const [caixaLojas, setCaixaLojas] = useState<string[]>(caixasGuardadas.caixasLojas);
  const [carregandoCaixas, setCarregandoCaixas] = useState(true);
  const equipeInicial = lerOperadores() as Operator[];
  const [operators, setOperators] = useState<Operator[]>(equipeInicial);
  const [currentOperator, setCurrentOperator] = useState<Operator | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<Record<string, any>>(structuredClone(defaultPermissions));
  const [searchTerm, setSearchTerm] = useState("");
  const [listQuery, setListQuery] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(equipeInicial.length === 0);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [avisoSenha, setAvisoSenha] = useState("");
  const [lojas, setLojas] = useState<Array<{ id: string; name: string; lojista: string }>>([]);
  const [gruposLoja, setGruposLoja] = useState<string[]>([]);
  const [acessoLoja, setAcessoLoja] = useState({ ligado: false, storeIds: [] as string[], grupo: "" });
  const [toast, setToast] = useState({ open: false, message: "" });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formData, setFormData] = useState(emptyForm);
  const [fichaAberta, setFichaAberta] = useState(false);
  const [gruposAbertos, setGruposAbertos] = useState<Record<string, boolean>>({});

  const availablePermissions: Permission[] = [
    { id: "LOJISTAS", name: "Lojistas", description: "Cadastro de lojistas", category: "Cadastro", bucket: "invoices" },
    { id: "FORNECEDORES", name: "Fornecedores", description: "Cadastro de fornecedores", category: "Cadastro", bucket: "invoices" },
    { id: "PRODUTOS", name: "Produtos", description: "Listar, lote e categorias", category: "Cadastro", bucket: "invoices" },
    { id: "GERENCIAR_OPERADORES", name: "Operadores", description: "Esta tela e as permissões", category: "Cadastro" },
    { id: "FRETEIROS", name: "Freteiros", description: "Cadastro de freteiros", category: "Cadastro", bucket: "invoices" },
    { id: "OUTROS", name: "Outros", description: "Cadastro de outros parceiros", category: "Cadastro", bucket: "invoices" },
    { id: "TABELA_PRECO", name: "Tabela de preços", description: "Tabelas de preço do cadastro", category: "Cadastro", bucket: "invoices" },
    { id: "INVOICES", name: "Invoices", description: "Compras e invoices", category: "Compras", bucket: "invoices" },
    { id: "MEDIA_DOLAR", name: "Média dólar", description: "Média do dólar nas compras", category: "Compras", bucket: "invoices" },
    { id: "RELATORIOS", name: "Relatórios da compra", description: "Relatórios dentro de compras", category: "Compras", bucket: "invoices" },
    { id: "MELHORES_PRECOS", name: "Melhores preços", description: "Preços SP e Paraguai", category: "Compras", bucket: "invoices" },
    { id: "LISTAS_COMPRAS", name: "Listas de compras", description: "Listas do fornecedor", category: "Compras", bucket: "invoices" },
    { id: "PERDIDOS", name: "Perdidos", description: "Produtos perdidos", category: "Compras", bucket: "invoices" },
    { id: "BUSCAR_IMEI", name: "Buscar IMEI", description: "Busca de IMEI", category: "Compras", bucket: "invoices" },
    { id: "ETIQUETAS", name: "Etiquetas da entrada", description: "Impressão da etiqueta de entrada", category: "Compras", bucket: "invoices" },
    { id: "VENDAS_CONCLUIDAS", name: "Vendas concluídas", description: "Vendas concluídas e etiqueta da venda", category: "Movimentações" },
    { id: "PLANO_CONTAS", name: "Plano de contas", description: "Financeiro, plano de contas", category: "Movimentações", bucket: "invoices" },
    { id: "DESPESAS", name: "Despesas e receitas", description: "Listar e cadastrar despesas e receitas", category: "Movimentações", bucket: "invoices" },
    { id: "TRANSFERENCIAS", name: "Transferências", description: "Enviar e receber transferência entre estoques", category: "Movimentações", bucket: "invoices" },
    { id: "ALTERAR_ENTRE_LOJAS", name: "Alterar entre lojas", description: "Permite ir para o estoque 2", category: "Movimentações", bucket: "invoices" },
    { id: "CAIXAS_PERMITIDOS", name: "Caixas", description: "Quais caixas esta pessoa abre", category: "Caixas", bucket: "invoices", kind: "list", subPermissions: [{ id: "CAIXAS_PERMITIDOS", label: "Caixas", options: caixa }] },
    { id: "CAIXAS_BR_PERMITIDOS", name: "Caixas BR", description: "Quais caixas BR esta pessoa abre", category: "Caixas", bucket: "invoices", kind: "list", subPermissions: [{ id: "CAIXAS_BR_PERMITIDOS", label: "Caixas BR", options: caixaBR }] },
    { id: "CAIXAS_LOJAS_PERMITIDOS", name: "Caixas Lojas", description: "Quais caixas das lojas esta pessoa abre", category: "Caixas", bucket: "invoices", kind: "list", subPermissions: [{ id: "CAIXAS_LOJAS_PERMITIDOS", label: "Caixas Lojas", options: caixaLojas }] },
    { id: "VER_PRECO_CUSTO", name: "Visualizar preço de custo", description: "Mostra custo e lucro nos relatórios. Desmarcado, some.", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_DRE", name: "DRE gerencial", description: "Relatório DRE", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_DESPESA", name: "Despesa mensal", description: "Relatório de despesa por mês e centro de custo", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_ITENS", name: "Itens das vendas", description: "Relatório de itens das vendas", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_AUDITORIA", name: "Auditoria estoque", description: "Auditoria de estoque", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_ESTOQUE", name: "Estoque", description: "Relatório de estoque", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_ETIQUETAS", name: "Etiquetas", description: "Gerar etiquetas de produto", category: "Relatórios", bucket: "invoices" },
    { id: "RELATORIO_IMEI", name: "Buscar IMEI", description: "Movimentação do IMEI no estoque", category: "Relatórios", bucket: "invoices" },
    { id: "CRIAR_USUARIO", name: "Criar usuário", description: "Cadastro antigo de usuário", category: "Equipe" },
    { id: "GERENCIAR_GRUPOS", name: "Gerenciar grupos", description: "Grupos da mensageria", category: "Equipe" },
    { id: "GERENCIAR_USUARIOS", name: "Gerenciar usuários", description: "Usuários da mensageria", category: "Equipe" },
    { id: "ALTERAR_SENHA", name: "Alterar a própria senha", description: "A pessoa troca a senha dela dentro do painel", category: "Equipe" },
    {
      id: "GERENCIAR_TOKENS", name: "Gerenciar tokens", description: "Tokens, fornecedores e lucros", category: "Equipe",
      subPermissions: [
        { id: "FORNECEDORES_PERMITIDOS", label: "Fornecedores", options: fornecedores },
        { id: "RECOLHEDORES_PERMITIDOS", label: "Recolhedores", options: recolhedores },
        { id: "OPERAÇÕES", label: "Operações", type: "boolean" },
        { id: "LUCROS", label: "Lucros", type: "boolean" },
        { id: "LUCROS_RECOLHEDORES", label: "Lucros dos recolhedores", type: "boolean" },
      ],
    },
  ];

  async function loadOperatorsFromDB() {
    const jaTem = lerOperadores().length > 0
    if (!jaTem) setLoading(true)
    const lista = buscarOperadores()
    const apoios = Promise.all([
      api.get("/suppliers/list_suppliers").then(({ data }) => setFornecedores(data.map((item: { name: string }) => item.name))).catch(() => undefined),
      api.get("/collectors/list_collectors").then(({ data }) => setRecolhedores(data.map((item: { name: string }) => item.name))).catch(() => undefined),
    ])
    void api.get("/operadores/lojas").then(({ data }) => setLojas(data.lojas || [])).catch(() => undefined)
    void api.get("/operadores/grupos").then(({ data }) => setGruposLoja(data.grupos || [])).catch(() => undefined)
    try {
      const rows = await lista
      setOperators(rows as Operator[])
      return rows as Operator[]
    } catch {
      if (!jaTem) setOperators([])
      return [] as Operator[]
    } finally {
      setLoading(false)
      void apoios
    }
  }

  useEffect(() => {
    loadOperatorsFromDB();
  }, []);

  useEffect(() => {
    const ids = acessoLoja.storeIds;
    let vivo = true;
    api.get("/operadores/caixas", { params: { storeIds: ids.join(",") } })
      .then(({ data }) => {
        if (!vivo) return;
        const listas = { caixas: semCaixaSolto(data.caixas || []), caixasBR: semCaixaSolto(data.caixasBR || []), caixasLojas: semCaixaSolto(data.caixasLojas || []) };
        setCaixa(listas.caixas); setCaixaBR(listas.caixasBR); setCaixaLojas(listas.caixasLojas);
        guardarCaixas(listas);
      })
      .catch(() => undefined)
      .finally(() => { if (vivo) setCarregandoCaixas(false); });
    return () => { vivo = false; };
  }, [acessoLoja.storeIds.join(",")]);

  useEffect(() => {
    if (!avisoSenha) return;
    const timer = window.setTimeout(() => setAvisoSenha(""), 4000);
    return () => window.clearTimeout(timer);
  }, [avisoSenha]);

  useEffect(() => {
    if (!toast.open) return;
    const timer = window.setTimeout(() => setToast({ open: false, message: "" }), 4000);
    return () => window.clearTimeout(timer);
  }, [toast.open, toast.message]);

  useEffect(() => {
    if (!confirmOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setConfirmOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen]);

  function loadOperator(operator: Operator) {
    setFichaAberta(true);
    setGruposAbertos({});
    setCurrentOperator(operator);
    setShowPassword(false);
    setAvisoSenha("");
    setFormData({
      id: operator.id,
      name: operator.name,
      email: operator.email,
      password: "",
      confirmPassword: "",
      accessPassword: "",
      status: operator.status.toLocaleLowerCase() as "active" | "inactive" | "pending",
    });
    setSelectedPermissions(normalizarPermissoes(operator.permissions));
    const acesso = operator.permissions?.ACESSO_LOJA || {};
    const ids = Array.isArray(acesso.storeIds) ? acesso.storeIds.map(String) : acesso.storeId ? [String(acesso.storeId)] : [];
    setAcessoLoja({
      ligado: acesso.enabled === true,
      storeIds: ids,
      grupo: String(acesso.grupo || ""),
    });
  }

  function newOperator() {
    setFichaAberta(true);
    setGruposAbertos({});
    setCurrentOperator(null);
    setShowPassword(false);
    setAvisoSenha("");
    setFormData({ ...emptyForm });
    setSelectedPermissions(structuredClone(defaultPermissions));
    setAcessoLoja({ ligado: false, storeIds: [], grupo: "" });
  }

  async function saveOperator() {
    const { name, email, password, confirmPassword, status, accessPassword } = formData;
    const isNew = !formData.id;
    if (!name || !email) { setToast({ open: true, message: "Preencha nome e e-mail." }); return; }
    if (!isNew && password && password !== confirmPassword) { setToast({ open: true, message: "As senhas não coincidem." }); return; }
    if (acessoLoja.ligado && (!acessoLoja.storeIds.length || !acessoLoja.grupo)) {
      setToast({ open: true, message: "Escolha ao menos uma loja e o grupo." });
      return;
    }
    setSaving(true);
    let responseEmailSent = false;
    try {
      if (isNew) {
        const createdResponse = await api.post("/users_operators", {
          id: "", name, email, status, lastAccess: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          permissions: permissoesParaSalvar({
            ...JSON.parse(JSON.stringify(selectedPermissions)),
            ACESSO_LOJA: acessoLoja.ligado
              ? { enabled: true, storeIds: acessoLoja.storeIds, storeId: acessoLoja.storeIds[0] || "", grupo: acessoLoja.grupo }
              : { enabled: false, storeIds: [], storeId: "", grupo: "" },
          }, caixa, caixaBR, caixaLojas),
        });
        responseEmailSent = createdResponse.data?.emailSent === true;
      } else {
        const operatorIndex = operators.findIndex((op) => op.id.toString() === formData.id);
        if (operatorIndex === -1) throw new Error("Operador não encontrado");
        const updatedResponse = await api.patch(`/users_operators/${operators[operatorIndex].id}`, {
          id: operators[operatorIndex].id, name, email, status, lastAccess: null,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          permissions: permissoesParaSalvar({
            ...JSON.parse(JSON.stringify(selectedPermissions)),
            ACESSO_LOJA: acessoLoja.ligado
              ? { enabled: true, storeIds: acessoLoja.storeIds, storeId: acessoLoja.storeIds[0] || "", grupo: acessoLoja.grupo }
              : { enabled: false, storeIds: [], storeId: "", grupo: "" },
          }, caixa, caixaBR, caixaLojas),
          ...(password ? { password } : {}), ...(accessPassword ? { accessPassword } : {}),
        });
        responseEmailSent = updatedResponse.data?.emailSent === true;
        setFormData((prev) => ({ ...prev, password: "", confirmPassword: "", accessPassword: "" }));
      }
      if (isNew) {
        setAvisoSenha("");
      } else if (password) {
        setAvisoSenha(responseEmailSent ? `Senha nova enviada para ${email}.` : "Senha nova salva. O e-mail não saiu.");
      } else {
        setAvisoSenha("");
      }
      setToast({
        open: true,
        message: isNew
          ? responseEmailSent
            ? "Cadastro efetuado. A senha foi enviada por e-mail."
            : "Cadastro efetuado. O e-mail não saiu."
          : password
            ? responseEmailSent
              ? "Senha nova enviada."
              : "Senha nova salva. O e-mail não saiu."
            : "Salvo.",
      });
    } catch (error) {
      setToast({ open: true, message: errorText(error, "Não foi possível salvar o operador.") });
      return;
    } finally {
      setSaving(false);
    }
    const fresh = await loadOperatorsFromDB();
    if (isNew) {
      const created = fresh.find((item) => item.email.toLowerCase() === email.toLowerCase());
      if (created) loadOperator(created);
    }
  }

  async function deleteOperator() {
    if (!currentOperator) return;
    setSaving(true);
    try {
      await api.delete(`/users_operators/${currentOperator.id}`);
      const updatedOperators = operators.filter((op) => op.id !== currentOperator.id);
      setOperators(updatedOperators);
      guardarOperadores(updatedOperators);
      setToast({ open: true, message: "Operador excluído." });
      setFichaAberta(false);
      setGruposAbertos({});
      setCurrentOperator(null);
      setFormData({ ...emptyForm });
      setSelectedPermissions(structuredClone(defaultPermissions));
    } catch (error) {
      setToast({ open: true, message: errorText(error, "Não foi possível excluir o operador.") });
    } finally {
      setSaving(false);
      setConfirmOpen(false);
    }
  }

  function togglePermission(permissionId: string, enabled: boolean) {
    setSelectedPermissions((prev) => {
      const next = { ...prev };
      const permission = availablePermissions.find((item) => item.id === permissionId);
      const previous = { ...(prev[permissionId] || {}) };
      previous.enabled = enabled;
      if (enabled && permission?.subPermissions) {
        permission.subPermissions.forEach((sub) => {
          if (previous[sub.id] === undefined) previous[sub.id] = sub.type === "boolean" ? false : [];
        });
      }
      next[permissionId] = previous;
      return next;
    });
  }

  function updateSubPermission(permissionId: string, subPermissionId: string, value: unknown) {
    setSelectedPermissions((prev) => {
      const current = { ...(prev[permissionId] || { enabled: true }) };
      current[subPermissionId] = value;
      current.enabled = true;
      return { ...prev, [permissionId]: current };
    });
  }

  async function generatePassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let password = "";
    for (let i = 0; i < 10; i++) password += chars.charAt(Math.floor(Math.random() * chars.length));
    setShowPassword(false);
    setFormData((prev) => ({ ...prev, password, confirmPassword: password }));
    if (!formData.id) {
      setAvisoSenha("Senha gerada. Clique em Salvar para enviar ao e-mail.");
      return;
    }
    setSaving(true);
    setAvisoSenha("");
    try {
      const response = await api.patch(`/users_operators/${formData.id}`, { password });
      setAvisoSenha(response.data?.emailSent === true ? `Senha nova enviada para ${formData.email}.` : "Senha nova salva. O e-mail não saiu.");
    } catch (error) {
      setAvisoSenha("");
      setToast({ open: true, message: errorText(error, "Não foi possível enviar a senha nova.") });
    } finally {
      setSaving(false);
    }
  }

  const visibleOperators = operators
    .filter((operator) => !searchTerm || operator.name.toLowerCase().includes(searchTerm.toLowerCase()) || operator.email.toLowerCase().includes(searchTerm.toLowerCase()));

  function acessoLigado(item: Permission) {
    if (item.bucket === "invoices") {
      const valor = selectedPermissions.GERENCIAR_INVOICES?.[item.id];
      if (!Array.isArray(valor)) return Boolean(valor);
      const opcoes = item.subPermissions?.[0]?.options;
      return opcoes ? valor.some((nome: string) => opcoes.includes(nome)) : valor.length > 0;
    }
    return Boolean(selectedPermissions[item.id]?.enabled);
  }

  function alternarAcesso(item: Permission, enabled: boolean) {
    if (item.bucket === "invoices") {
      setSelectedPermissions((prev) => ({
        ...prev,
        GERENCIAR_INVOICES: { ...(prev.GERENCIAR_INVOICES || {}), [item.id]: enabled },
      }));
      return;
    }
    togglePermission(item.id, enabled);
  }

  const enabledTotal = availablePermissions.filter((item) => acessoLigado(item)).length;

  const grouped = useMemo(() => {
    const map = new Map<string, Permission[]>();
    availablePermissions.forEach((item) => {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    });
    return CATEGORY_ORDER.filter((name) => map.has(name)).map((name) => ({ name, items: map.get(name)! }));
  }, [fornecedores, recolhedores, caixa, caixaBR, caixaLojas]);

  return (
    <div className="op-page">
      <header className="op-head">
        <div>
          <h1>Operadores</h1>
          <p>Quem entra no painel e o que cada pessoa pode abrir.</p>
        </div>
        <button className="op-btn op-btn-ink op-novo" type="button" onClick={newOperator}>Novo operador</button>
      </header>

      <div className="op-split">
        {fichaAberta ? (
        <form className="op-card" onSubmit={(event: FormEvent) => { event.preventDefault(); saveOperator(); }}>
            <h2>{formData.id ? "Ficha do operador" : "Novo operador"}</h2>
            <div className="op-grid">
              <label className="op-field">
                <span>Nome</span>
                <input required value={formData.name} onChange={(event) => setFormData((current) => ({ ...current, name: event.target.value }))} />
              </label>
              <label className="op-field">
                <span>E-mail</span>
                <input type="email" required value={formData.email} onChange={(event) => setFormData((current) => ({ ...current, email: event.target.value }))} />
              </label>
              <label className="op-field">
                <span>Situação</span>
                <select value={formData.status} onChange={(event) => setFormData((current) => ({ ...current, status: event.target.value as typeof formData.status }))}>
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                  <option value="pending">Pendente</option>
                </select>
              </label>
              {formData.id ? (
                <>
                  <label className="op-field">
                    <span>Senha</span>
                    <span className="op-secret">
                      <input type={showPassword ? "text" : "password"} value={formData.password} autoComplete="new-password" onChange={(event) => setFormData((current) => ({ ...current, password: event.target.value }))} />
                      <button className="op-eye" type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword((current) => !current)}>
                        {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                    </span>
                  </label>
                  <label className="op-field">
                    <span>Confirmar senha</span>
                    <span className="op-secret">
                      <input type={showPassword ? "text" : "password"} value={formData.confirmPassword} autoComplete="new-password" onChange={(event) => setFormData((current) => ({ ...current, confirmPassword: event.target.value }))} />
                      <button className="op-eye" type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword((current) => !current)}>
                        {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                    </span>
                  </label>
                  <label className="op-field">
                    <span>Senha de acesso</span>
                    <span className="op-secret">
                      <input type={showPassword ? "text" : "password"} value={formData.accessPassword} autoComplete="new-password" onChange={(event) => setFormData((current) => ({ ...current, accessPassword: event.target.value }))} />
                      <button className="op-eye" type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword((current) => !current)}>
                        {showPassword ? <Eye size={16} /> : <EyeOff size={16} />}
                      </button>
                    </span>
                  </label>
                </>
              ) : null}
            </div>
            <p className="op-hint">{formData.id ? "Gerar senha grava e envia para o e-mail. Campo em branco mantém a senha atual." : "A senha aleatória vai para o e-mail. No primeiro acesso ele coloca a senha dele."}</p>
            <section className="op-loja">
              <h3>Acesso à loja</h3>
              <label className="op-loja-check">
                <input
                  type="checkbox"
                  checked={acessoLoja.ligado}
                  onChange={(event) => setAcessoLoja((atual) => ({ ...atual, ligado: event.target.checked }))}
                />
                <span>Também entra em lojas</span>
              </label>
              <p>{acessoLoja.ligado ? "Mesmo e-mail e mesma senha. Toque nas lojas e no grupo." : "Desmarcado, entra só no backoffice."}</p>
              {acessoLoja.ligado ? (
                <div className="op-loja-linha">
                  <div className="op-loja-bloco">
                    <span>Lojas</span>
                    <div className="op-chips">
                      {lojas.map((loja) => {
                        const marcada = acessoLoja.storeIds.includes(loja.id);
                        const dono = loja.lojista && loja.lojista.trim().toLowerCase() !== loja.name.trim().toLowerCase() ? loja.lojista : "";
                        return (
                          <button
                            key={loja.id}
                            className="op-chip"
                            type="button"
                            data-on={marcada ? "true" : "false"}
                            onClick={() => setAcessoLoja((atual) => ({
                              ...atual,
                              storeIds: marcada ? atual.storeIds.filter((id) => id !== loja.id) : [...atual.storeIds, loja.id],
                            }))}
                          >
                            {loja.name}
                            {dono ? <small>{dono}</small> : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="op-loja-bloco">
                    <span>Grupo</span>
                    <div className="op-chips">
                      {gruposLoja.map((grupo) => (
                        <button
                          key={grupo}
                          className="op-chip"
                          type="button"
                          data-on={acessoLoja.grupo === grupo ? "true" : "false"}
                          onClick={() => setAcessoLoja((atual) => ({ ...atual, grupo }))}
                        >
                          {grupo}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </section>
            {avisoSenha ? <p className="op-senha-ok" role="status">{avisoSenha}</p> : null}
            <div className="op-actions">
              {formData.id ? <button className="op-btn" type="button" onClick={generatePassword} disabled={saving}>Gerar senha</button> : null}
              <button className="op-btn op-btn-ink" type="submit" disabled={saving}>Salvar</button>
              {formData.id ? <button className="op-btn op-btn-red" type="button" onClick={() => setConfirmOpen(true)}>Excluir</button> : null}
            </div>
            <p className="op-note">{enabledTotal} de {availablePermissions.length} acessos ligados nesta ficha.</p>
            <h2 className="op-liberacoes">Liberações</h2>
          <div className="op-groups">
            {grouped.map((group) => {
              const ligados = group.items.filter((item) => acessoLigado(item)).length;
              return (
              <section className="op-grupo" key={group.name} data-open={gruposAbertos[group.name] ? "true" : "false"}>
                <button className="op-grupo-head" type="button" aria-expanded={gruposAbertos[group.name] ? "true" : "false"} onClick={() => setGruposAbertos((atual) => ({ ...atual, [group.name]: !atual[group.name] }))}>
                  <strong>{group.name}</strong>
                  <span>{ligados} de {group.items.length}</span>
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                <div className="op-grupo-body">
                {group.items.map((permission) => {
                  const enabled = permission.kind === "list" ? true : acessoLigado(permission);
                  const permissionId = permission.bucket === "invoices" ? "GERENCIAR_INVOICES" : permission.id;
                  return (
                    <div className="op-perm" key={permission.id}>
                      {permission.kind === "list" ? (
                        <div className="op-switch">
                          <span>
                            <strong>{permission.name}</strong>
                            <small>{permission.description}</small>
                          </span>
                        </div>
                      ) : (
                        <label className="op-switch">
                          <input type="checkbox" checked={enabled} onChange={(event) => alternarAcesso(permission, event.target.checked)} />
                          <span>
                            <strong>{permission.name}</strong>
                            <small>{permission.description}</small>
                          </span>
                        </label>
                      )}
                      {enabled && permission.subPermissions ? (
                        <div className="op-subs">
                          {permission.subPermissions.map((sub) => {
                            const value = selectedPermissions[permissionId]?.[sub.id];
                            if (sub.options) {
                              const ehCaixa = sub.id === "CAIXAS_PERMITIDOS" || sub.id === "CAIXAS_BR_PERMITIDOS" || sub.id === "CAIXAS_LOJAS_PERMITIDOS";
                              const selected = (Array.isArray(value) ? value : []).filter((item: string) => !ehCaixa || sub.options!.includes(item));
                              const query = (listQuery[sub.id] || "").trim().toLowerCase();
                              const todas = ehCaixa ? sub.options : Array.from(new Set([...selected, ...sub.options]));
                              const options = todas.filter((item) => !query || item.toLowerCase().includes(query));
                              return (
                                <div key={sub.id}>
                                  <div className="op-inline">
                                    <strong>{sub.label}</strong>
                                    <span className="op-pill">{selected.length} escolhidos</span>
                                    <button className="op-btn" type="button" onClick={() => updateSubPermission(permissionId, sub.id, Array.from(new Set([...selected, ...options])))}>Marcar estes</button>
                                    <button className="op-btn" type="button" onClick={() => updateSubPermission(permissionId, sub.id, [])}>Limpar</button>
                                  </div>
                                  <input className="op-filter" value={listQuery[sub.id] || ""} onChange={(event) => setListQuery((current) => ({ ...current, [sub.id]: event.target.value }))} placeholder={`Buscar em ${sub.label.toLowerCase()}`} />
                                  <div className="op-options">
                                    {options.length === 0 ? <p className="op-empty">{query ? "Nada com esse nome." : carregandoCaixas ? "Carregando caixas..." : "Nenhum caixa encontrado."}</p> : null}
                                    {options.map((opt) => (
                                      <label className="op-check" key={opt}>
                                        <input
                                          type="checkbox"
                                          checked={selected.includes(opt)}
                                          onChange={(event) => updateSubPermission(permissionId, sub.id, event.target.checked ? [...selected, opt] : selected.filter((item) => item !== opt))}
                                        />
                                        {opt}
                                      </label>
                                    ))}
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <label className="op-check" key={sub.id}>
                                <input type="checkbox" checked={Boolean(value)} onChange={(event) => updateSubPermission(permissionId, sub.id, event.target.checked)} />
                                {sub.label}
                              </label>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                </div>
              </section>
              );
            })}
            <div className="op-actions op-actions-end">
              <button className="op-btn op-btn-ink" type="submit" disabled={saving}>Salvar</button>
            </div>
          </div>
        </form>
        ) : (
          <section className="op-card">
            <h2>Cadastro</h2>
            <p className="op-empty">Nenhum operador selecionado. Clique em Novo operador para cadastrar, ou escolha alguém na lista.</p>
          </section>
        )}

        <aside className="op-card op-side">
          <h2>Operadores</h2>
          <input className="op-search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Buscar por nome ou e-mail" />
          {loading ? <p className="op-empty">Carregando a equipe…</p> : null}
          {!loading && visibleOperators.length === 0 ? <p className="op-empty">Nenhum operador com esse filtro.</p> : null}
          <div className="op-list">
            {visibleOperators.map((operator) => {
              const acesso = normalizarPermissoes(operator.permissions);
              const count = availablePermissions.filter((item) => {
                if (item.bucket === "invoices") {
                  const valor = acesso.GERENCIAR_INVOICES?.[item.id];
                  return Array.isArray(valor) ? valor.length > 0 : Boolean(valor);
                }
                return Boolean(acesso[item.id]?.enabled);
              }).length;
              return (
                <button key={operator.id} type="button" className="op-person" data-active={currentOperator?.id === operator.id ? "true" : "false"} onClick={() => loadOperator(operator)}>
                  <span className="op-avatar">{initials(operator.name)}</span>
                  <span className="op-person-main">
                    <strong>{operator.name}</strong>
                    <small>{operator.email}</small>
                    <small>
                      <span className="op-pill" data-on={operator.status === "active" ? "true" : "false"}>{statusLabel(operator.status)}</span>
                      {" · "}
                      {count} {count === 1 ? "acesso" : "acessos"}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
      {confirmOpen ? (
        <div className="op-dialog" role="dialog" aria-modal="true" aria-labelledby="excluir-op" onClick={() => setConfirmOpen(false)}>
          <div className="op-dialog-card" onClick={(event) => event.stopPropagation()}>
            <h2 id="excluir-op">Excluir operador</h2>
            <p>{currentOperator?.name} sai da equipe e perde o acesso.</p>
            <div className="op-actions">
              <button className="op-btn" type="button" onClick={() => setConfirmOpen(false)}>Cancelar</button>
              <button className="op-btn op-btn-red" type="button" onClick={deleteOperator} disabled={saving}>Excluir</button>
            </div>
          </div>
        </div>
      ) : null}

      {toast.open && (toast.message === "Salvo." || toast.message.startsWith("Cadastro efetuado")) ? (
        <div className="op-dialog" role="dialog" aria-modal="true" aria-labelledby="op-salvo" onClick={() => setToast({ open: false, message: "" })}>
          <div className="op-dialog-card op-salvo-card" onClick={(event) => event.stopPropagation()}>
            <span className="op-salvo-marca" aria-hidden="true"><Check size={22} /></span>
            <h2 id="op-salvo">{toast.message.startsWith("Cadastro efetuado") ? "Cadastro efetuado" : "Salvo"}</h2>
            <p>{toast.message.startsWith("Cadastro efetuado") ? (toast.message.includes("não saiu") ? "O e-mail não saiu." : "A senha foi enviada por e-mail.") : "A ficha deste operador foi gravada."}</p>
            <button className="op-btn op-btn-ink" type="button" onClick={() => setToast({ open: false, message: "" })}>Ok</button>
          </div>
        </div>
      ) : toast.open ? (
        <p className="op-toast" role="status">
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast({ open: false, message: "" })} aria-label="Fechar aviso">×</button>
        </p>
      ) : null}
    </div>
  );
}
