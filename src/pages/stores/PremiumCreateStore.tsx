import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Store as StoreIcon, X } from "lucide-react";
import GestaoShell from "../gestor/GestaoShell";
import { api, parseError } from "../../services/api";
import type { Store, StoreStatus } from "./types";

type LojistaOption = {
  id: string;
  name: string;
  email: string;
};

function formatCpfCnpj(value: string) {
  const d = (value || "").replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

function nomeUsuario(store: Store) {
  return (store.clientName || store.commercialClientName || "Sem lojista").trim() || "Sem lojista";
}

function compararTexto(a?: string | null, b?: string | null) {
  return String(a || "").localeCompare(String(b || ""), "pt-BR", { sensitivity: "base" });
}

function ordenarLojas(lista: Store[]) {
  return [...lista].sort((a, b) => {
    const usuario = compararTexto(nomeUsuario(a), nomeUsuario(b));
    if (usuario !== 0) return usuario;
    return compararTexto(a.name, b.name);
  });
}

function gruposDeLojas(lista: Store[]) {
  const grupos: Array<[string, Store[]]> = [];
  for (const store of ordenarLojas(lista)) {
    const usuario = nomeUsuario(store);
    const atual = grupos[grupos.length - 1];
    if (atual && atual[0] === usuario) atual[1].push(store);
    else grupos.push([usuario, [store]]);
  }
  return grupos;
}

function formatPhone(value: string) {
  const d = (value || "").replace(/\D/g, "").slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d{1,4})$/, "$1-$2");
  }
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{1,4})$/, "$1-$2");
}

export default function PremiumCreateStore() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const lojistaInicial = searchParams.get("lojista") || "";
  const [saving, setSaving] = useState(false);
  const [lojistas, setLojistas] = useState<LojistaOption[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [loadingStores, setLoadingStores] = useState(true);
  const [novoAberto, setNovoAberto] = useState(Boolean(lojistaInicial));
  const [toast, setToast] = useState({ open: false, message: "" });
  const [form, setForm] = useState({
    name: "",
    slug: "",
    document: "",
    phone: "",
    email: "",
    status: "ACTIVE" as StoreStatus,
    address: "",
    city: "",
    manager: "",
    clientId: lojistaInicial,
  });

  function setField(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  useEffect(() => {
    api
      .get("/backoffice/lojistas")
      .then(({ data }) => setLojistas(data.lojistas || []))
      .catch(() => setLojistas([]));
    api
      .get("/backoffice/stores")
      .then(({ data }) => {
        setStores(ordenarLojas((data.stores || []) as Store[]));
      })
      .catch(() => setStores([]))
      .finally(() => setLoadingStores(false));
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form.name.trim()) {
      setToast({ open: true, message: "Informe o nome da loja." });
      return;
    }
    if (!form.clientId) {
      setToast({ open: true, message: "Selecione o lojista. Não existe loja sem lojista." });
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.post("/backoffice/stores", {
        name: form.name.trim(),
        slug: form.slug.trim() || undefined,
        document: form.document.replace(/\D/g, "") || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        status: form.status,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        manager: form.manager.trim() || null,
        clientId: form.clientId || null,
      });
      navigate(`/lojas/${data.store.id}`);
    } catch (err) {
      const parsed = parseError(err);
      setToast({ open: true, message: parsed.friend || parsed.message || "Não foi possível cadastrar." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <GestaoShell
      title="Cadastrar loja"
      subtitle="Nome, CNPJ/CPF, telefone, e-mail e o lojista dono da loja."
    >
      <div className="pdv-lojistas-page">
        <div className="pdv-loj-barra">
          <p>
            <strong>
              {loadingStores
                ? "Lojas"
                : `${stores.length} loja${stores.length === 1 ? "" : "s"} cadastrada${stores.length === 1 ? "" : "s"}`}
            </strong>
          </p>
          <button className="pdv-loj-btn pdv-loj-btn-ink shrink-0" type="button" onClick={() => setNovoAberto((aberto) => !aberto)}>
            {novoAberto ? <X size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
            {novoAberto ? "Fechar" : "Nova loja"}
          </button>
        </div>
        {toast.open ? (
          <div className="pdv-loj-alert" role="alert">
            {toast.message}
          </div>
        ) : null}
        {novoAberto ? (
        <form className="pdv-loj-card pdv-loj-form" onSubmit={handleSubmit}>
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
            <StoreIcon size={18} aria-hidden />
            Dados da loja
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="pdv-loj-field sm:col-span-2">
              Nome loja *
              <input
                className="mt-1 w-full px-3"
                required
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
              />
            </label>
            <label className="pdv-loj-field">
              CNPJ / CPF
              <input
                className="mt-1 w-full px-3"
                value={form.document}
                onChange={(e) => setField("document", formatCpfCnpj(e.target.value))}
                inputMode="numeric"
              />
            </label>
            <label className="pdv-loj-field">
              Telefone
              <input
                className="mt-1 w-full px-3"
                value={form.phone}
                onChange={(e) => setField("phone", formatPhone(e.target.value))}
                inputMode="tel"
              />
            </label>
            <label className="pdv-loj-field sm:col-span-2">
              E-mail
              <input
                className="mt-1 w-full px-3"
                type="email"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
              />
            </label>
            <label className="pdv-loj-field sm:col-span-2">
              Vincular lojista *
              <select
                className="mt-1 w-full px-3"
                required
                value={form.clientId}
                onChange={(e) => setField("clientId", e.target.value)}
              >
                <option value="">Selecione o lojista</option>
                {lojistas.map((lojista) => (
                  <option key={lojista.id} value={lojista.id}>
                    {lojista.name}
                    {lojista.email ? ` — ${lojista.email}` : ""}
                  </option>
                ))}
              </select>
              <span className="pdv-loj-hint">Obrigatório. Não existe loja sem lojista.</span>
            </label>
            <label className="pdv-loj-field">
              Slug
              <input
                className="mt-1 w-full px-3"
                placeholder="opcional"
                value={form.slug}
                onChange={(e) => setField("slug", e.target.value)}
              />
            </label>
            <label className="pdv-loj-field">
              Status
              <select
                className="mt-1 w-full px-3"
                value={form.status}
                onChange={(e) => setField("status", e.target.value)}
              >
                <option value="ACTIVE">Ativa</option>
                <option value="INACTIVE">Inativa</option>
              </select>
            </label>
            <label className="pdv-loj-field">
              Cidade
              <input className="mt-1 w-full px-3" value={form.city} onChange={(e) => setField("city", e.target.value)} />
            </label>
            <label className="pdv-loj-field">
              Responsável
              <input
                className="mt-1 w-full px-3"
                value={form.manager}
                onChange={(e) => setField("manager", e.target.value)}
              />
            </label>
            <label className="pdv-loj-field sm:col-span-2">
              Endereço
              <input
                className="mt-1 w-full px-3"
                value={form.address}
                onChange={(e) => setField("address", e.target.value)}
              />
            </label>
          </div>
          <div className="mt-4">
            <button className="pdv-loj-btn pdv-loj-btn-ink" type="submit" disabled={saving}>
              {saving ? "Gravando..." : "Cadastrar loja"}
            </button>
          </div>
        </form>
        ) : null}
        {loadingStores ? (
          <p>Carregando lojas...</p>
        ) : stores.length === 0 ? (
          <p className="pdv-loj-card">Nenhuma loja cadastrada ainda.</p>
        ) : (
          <div className="pdv-loj-grupos">
            {gruposDeLojas(stores).map(([usuario, lojas]) => (
              <section key={usuario}>
                <h3 className="pdv-loj-grupo">{usuario}</h3>
                <ul className="pdv-loj-lista">
                  {lojas.map((store) => (
                    <li key={store.id} className="pdv-loj-row pdv-loj-row-loja">
                      <button className="pdv-loj-loja-link" type="button" onClick={() => navigate(`/lojas/${store.id}`)}>
                        <span className="pdv-loj-nome">
                          {store.storeCode ? `${store.storeCode} — ` : ""}
                          {store.name}
                        </span>
                        {[store.city, store.phone].filter(Boolean).length ? (
                          <span className="pdv-loj-meta">{[store.city, store.phone].filter(Boolean).join(" · ")}</span>
                        ) : null}
                      </button>
                      <span className="pdv-loj-chip">{store.status === "ACTIVE" ? "Ativa" : "Inativa"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </GestaoShell>
  );
}
