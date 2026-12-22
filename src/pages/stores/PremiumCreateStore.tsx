import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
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

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="pdv-loja-cad-row">
      <span>{rotulo}</span>
      <div className="pdv-loja-cad-campo">{children}</div>
    </div>
  );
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
      <div className="pdv-lojistas-page pdv-loja-cad">
        {toast.open ? (
          <div className="pdv-loj-alert" role="alert">
            {toast.message}
          </div>
        ) : null}
        <form className="pdv-loj-card pdv-loja-cad-form" onSubmit={handleSubmit}>
          <Linha rotulo="Lojista *">
            <select required value={form.clientId} onChange={(e) => setField("clientId", e.target.value)}>
              <option value="">Selecione o lojista</option>
              {lojistas.map((lojista) => (
                <option key={lojista.id} value={lojista.id}>
                  {lojista.name}
                  {lojista.email ? ` — ${lojista.email}` : ""}
                </option>
              ))}
            </select>
            <span className="pdv-loj-hint">Obrigatório. Não existe loja sem lojista.</span>
          </Linha>
          <Linha rotulo="Nome da loja *">
            <input required value={form.name} onChange={(e) => setField("name", e.target.value)} />
          </Linha>
          <Linha rotulo="CNPJ / CPF">
            <input value={form.document} onChange={(e) => setField("document", formatCpfCnpj(e.target.value))} inputMode="numeric" />
          </Linha>
          <Linha rotulo="Telefone">
            <input value={form.phone} onChange={(e) => setField("phone", formatPhone(e.target.value))} inputMode="tel" />
          </Linha>
          <Linha rotulo="E-mail">
            <input type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} />
          </Linha>
          <Linha rotulo="Cidade">
            <input value={form.city} onChange={(e) => setField("city", e.target.value)} />
          </Linha>
          <Linha rotulo="Responsável">
            <input value={form.manager} onChange={(e) => setField("manager", e.target.value)} />
          </Linha>
          <Linha rotulo="Endereço">
            <input value={form.address} onChange={(e) => setField("address", e.target.value)} />
          </Linha>
          <Linha rotulo="Slug">
            <input placeholder="opcional" value={form.slug} onChange={(e) => setField("slug", e.target.value)} />
          </Linha>
          <Linha rotulo="Situação">
            <select value={form.status} onChange={(e) => setField("status", e.target.value)}>
              <option value="ACTIVE">Ativa</option>
              <option value="INACTIVE">Inativa</option>
            </select>
          </Linha>
          <div className="pdv-loja-cad-row">
            <span />
            <div className="pdv-loja-cad-campo">
              <button className="pdv-loj-btn pdv-loj-btn-ink" type="submit" disabled={saving}>
                {saving ? "Gravando..." : "Cadastrar loja"}
              </button>
            </div>
          </div>
        </form>
        <section className="pdv-loj-card pdv-loja-cad-lista">
          <h2>
            {loadingStores
              ? "Lojas cadastradas"
              : `${stores.length} loja${stores.length === 1 ? "" : "s"} cadastrada${stores.length === 1 ? "" : "s"}`}
          </h2>
          {loadingStores ? (
            <p className="pdv-loja-cad-vazio">Carregando lojas...</p>
          ) : stores.length === 0 ? (
            <p className="pdv-loja-cad-vazio">Nenhuma loja cadastrada ainda.</p>
          ) : (
            <div className="pdv-loja-cad-scroll">
              <table>
                <thead>
                  <tr>
                    <th className="pdv-col-texto">Lojista</th>
                    <th className="pdv-col-texto">Loja</th>
                    <th className="pdv-col-texto">Cidade</th>
                    <th className="pdv-col-texto">Telefone</th>
                    <th className="pdv-col-num">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {ordenarLojas(stores).map((store) => (
                    <tr key={store.id}>
                      <td className="pdv-col-texto">{nomeUsuario(store)}</td>
                      <td className="pdv-col-texto">
                        <button className="pdv-loja-cad-nome" type="button" onClick={() => navigate(`/lojas/${store.id}`)}>
                          {store.storeCode ? `${store.storeCode} — ` : ""}
                          {store.name}
                        </button>
                      </td>
                      <td className="pdv-col-texto">{store.city || "—"}</td>
                      <td className="pdv-col-texto">{store.phone || "—"}</td>
                      <td className="pdv-col-num">
                        <span className="pdv-loj-chip">{store.status === "ACTIVE" ? "Ativa" : "Inativa"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </GestaoShell>
  );
}
