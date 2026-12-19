import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "../services/api";

export type ClientUser = {
  id: string;
  name: string;
  email: string;
  username: string;
  document: string;
  age: number;
  sex: string;
  createdAt: string;
  updatedAt: string;
  /** true = senha provisória gerada pela Central; PDV exige troca no 1º acesso. */
  mustChangePassword?: boolean;
  /** true = entra só na gestão de pedidos. */
  somenteCompras?: boolean;
};

export function clienteSoCompras(client: { somenteCompras?: boolean | number | string } | null | undefined) {
  const valor = client?.somenteCompras;
  return valor === true || valor === 1 || valor === "true" || valor === "1";
}

export function casaDoCliente(client: { mustChangePassword?: boolean; somenteCompras?: boolean | number | string } | null | undefined) {
  if (client?.mustChangePassword) return "/client/trocar-senha";
  if (clienteSoCompras(client)) return "/client/pedidos";
  return "/client/dashboard";
}

type RegisterClientParams = {
  name?: string;
  email?: string;
  password: string;
  username?: string;
  document?: string;
  age?: number;
  sex?: "MASCULINO" | "FEMININO" | "OUTRO";
};

type ClientAuthContextData = {
  isClientAuthenticated: boolean;
  client: ClientUser | null;
  loadingClient: boolean;
  clientSignIn: (params: { identifier: string; password: string }) => Promise<ClientUser>;
  clientRegister: (params: RegisterClientParams) => Promise<void>;
  clientForgotPassword: (email: string) => Promise<void>;
  clientLogout: () => void;
  markPasswordChanged: () => void;
  refreshClient: () => Promise<void>;
};

const CLIENT_TOKEN_KEY = "@client:token";
const CLIENT_USER_KEY = "@client:user";

function clienteGuardado(): ClientUser | null {
  try {
    const token = localStorage.getItem(CLIENT_TOKEN_KEY);
    const raw = localStorage.getItem(CLIENT_USER_KEY);
    if (!token || !raw) return null;
    const parsed = JSON.parse(raw) as ClientUser;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function limparCachesDoPainel() {
  // Cache de entrada é por lojista: nada de logo/loja/vendas de outro no aparelho.
  try {
    const apagar: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const chave = localStorage.key(i);
      if (!chave) continue;
      if (
        chave.startsWith("gv-painel-inicial:") ||
        chave.startsWith("gv-ui-config:") ||
        chave.startsWith("gv-painel-vendas:") ||
        chave.startsWith("pdv-store-logo:") ||
        chave.startsWith("pdv-store-marca:") ||
        chave.startsWith("pdv-store-nome:")
      ) apagar.push(chave);
    }
    apagar.forEach((chave) => localStorage.removeItem(chave));
  } catch { /* segue o logout */ }
}

function limparLojaDaSessao() {
  limparCachesDoPainel();
  try {
    const apagar: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const chave = sessionStorage.key(i);
      if (!chave) continue;
      if (
        chave === "pdv-store-id" ||
        chave === "gv-lojas-painel" ||
        chave === "gv-caixas" ||
        chave === "gv-catalogo" ||
        chave.startsWith("pdv-store-nome:") ||
        chave.startsWith("pdv-selected-caixa") ||
        chave === "pdv-loja-rotulo" ||
        chave.startsWith("gv:pedido-historico") ||
        chave.startsWith("gv:pedido-conta")
      ) {
        apagar.push(chave);
      }
    }
    apagar.forEach((chave) => sessionStorage.removeItem(chave));
  } catch {
    /* a próxima entrada busca a loja de novo */
  }
}

const ClientAuthContext = createContext({} as ClientAuthContextData);

export function ClientAuthProvider({ children }: { children: React.ReactNode }) {
  const guardado = clienteGuardado();
  const [client, setClient] = useState<ClientUser | null>(guardado);
  const [loadingClient, setLoadingClient] = useState(false);

  const clientLogout = useCallback(() => {
    localStorage.removeItem(CLIENT_TOKEN_KEY);
    localStorage.removeItem(CLIENT_USER_KEY);
    limparLojaDaSessao();
    setClient(null);
  }, []);

  const clientSignIn = useCallback(
    async ({ identifier, password }: { identifier: string; password: string }) => {
      const { data } = await api.post("/clients/login", { identifier, password });
      limparLojaDaSessao();
      localStorage.setItem(CLIENT_TOKEN_KEY, data.token);
      localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(data.client));
      setClient(data.client);
      return data.client as ClientUser;
    },
    []
  );

  const clientRegister = useCallback(async (params: RegisterClientParams) => {
    await api.post("/clients/register", params);
  }, []);

  const clientForgotPassword = useCallback(async (email: string) => {
    await api.post("/clients/forgot-password", { email });
  }, []);

  const markPasswordChanged = useCallback(() => {
    setClient((current) => {
      if (!current) return current;
      const next = { ...current, mustChangePassword: false };
      localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const refreshClient = useCallback(async () => {
    const token = localStorage.getItem(CLIENT_TOKEN_KEY);
    if (!token) {
      setClient(null);
      return;
    }
    const { data } = await api.get("/clients/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(data.client));
    setClient(data.client);
  }, []);

  const loadClient = useCallback(async () => {
    const token = localStorage.getItem(CLIENT_TOKEN_KEY);
    const cachedClient = localStorage.getItem(CLIENT_USER_KEY);

    if (!token || !cachedClient) {
      setClient(null);
      setLoadingClient(false);
      return;
    }

    try {
      setClient(JSON.parse(cachedClient));
    } catch {
      setClient(null);
    }
    setLoadingClient(false);

    try {
      const { data } = await api.get("/clients/me", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(data.client));
      setClient(data.client);
    } catch (error: any) {
      const status = error?.response?.status;
      if (status === 401) {
        clientLogout();
      } else {
        try {
          setClient(JSON.parse(cachedClient));
        } catch {
          clientLogout();
        }
      }
    } finally {
      setLoadingClient(false);
    }
  }, [clientLogout]);

  useEffect(() => {
    loadClient();
  }, [loadClient]);

  const value = useMemo(
    () => ({
      isClientAuthenticated: !!client,
      client,
      loadingClient,
      clientSignIn,
      clientRegister,
      clientForgotPassword,
      clientLogout,
      markPasswordChanged,
      refreshClient,
    }),
    [client, loadingClient, clientSignIn, clientRegister, clientForgotPassword, clientLogout, markPasswordChanged, refreshClient]
  );

  return <ClientAuthContext.Provider value={value}>{children}</ClientAuthContext.Provider>;
}

export function useClientAuth() {
  const context = useContext(ClientAuthContext);

  if (!context) {
    throw new Error("useClientAuth must be used inside ClientAuthProvider");
  }

  return context;
}
