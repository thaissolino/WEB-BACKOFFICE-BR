import { ChangeEvent, FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronRight, ImagePlus, RefreshCw, Search, X } from "lucide-react";
import { api, parseError } from "../../../../services/api";
import { avisarSalvo } from "../../avisoSalvo";
import CadastroShell from "../CadastroShell";
import { formatMoneyBr, parseMoneyBr, type PdvProduct, type PdvProductCategory } from "./types";
import { useProductPhotoUrl } from "./GradePhotoThumb";
import { usePdvSession } from "../../dashboard/PdvShell";

export default function AlterarEstoque() {
  const { categoryId } = useParams();
  if (categoryId) return <EstoqueProdutos categoryId={categoryId} />;
  return <EstoqueCategorias />;
}

function EstoqueCategorias() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<PdvProductCategory[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const allSelected = rows.length > 0 && rows.every((item) => selected[item.id]);
  const picked = rows.some((item) => selected[item.id]);

  function load() {
    setLoading(true);
    api
      .get("/clients/products/categories")
      .then(({ data }) => {
        setRows((data.categories as PdvProductCategory[]) ?? []);
        setError("");
      })
      .catch((err) => {
        const parsed = parseError(err);
        setError(parsed.friend || parsed.message || "Não foi possível carregar as categorias.");
        setRows([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = {};
    rows.forEach((item) => {
      next[item.id] = checked;
    });
    setSelected(next);
  }

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="pdv-est-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-est-title">ALTERAR ESTOQUE</h1>
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-red"
              type="button"
              disabled={!picked}
              onClick={() => setToast("Inativação em lote de categoria ainda não persiste (use o produto).")}
            >
              <X size={15} strokeWidth={2.4} aria-hidden="true" />
              Inativar
            </button>
          </div>
          {error ? <p className="pdv-cad-error">{error}</p> : null}
          {loading ? <p className="pdv-cad-kicker">Carregando…</p> : null}
          {!loading && rows.length === 0 ? (
            <p className="pdv-cad-kicker">Nenhum produto para alterar estoque.</p>
          ) : null}
          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-num">Produtos</th>
                  <th className="pdv-col-texto">Nome</th>
                  <th className="pdv-col-num">Atualizar</th>
                  <th className="pdv-col-mark">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(event) => toggleAll(event.target.checked)}
                      aria-label="Selecionar todos"
                    />
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-mais"
                        type="button"
                        title="Produtos"
                        aria-label={`Abrir produtos de ${item.name}`}
                        onClick={() => navigate(`/client/produtos/estoque/${encodeURIComponent(item.id)}`)}
                      >
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-texto">
                      {item.name} ({item.productCount})
                    </td>
                    <td className="pdv-col-num">
                      <button
                        className="pdv-prod-gear"
                        type="button"
                        title="Atualizar"
                        aria-label={`Atualizar ${item.name}`}
                        onClick={() => {
                          load();
                          setToast(`Categoria ${item.name} atualizada.`);
                        }}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                      </button>
                    </td>
                    <td className="pdv-col-mark">
                      <input
                        type="checkbox"
                        checked={Boolean(selected[item.id])}
                        onChange={(event) => setSelected({ ...selected, [item.id]: event.target.checked })}
                        aria-label={`Inativar ${item.name}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pdv-cad-record">
            Registro 1 de {rows.length} total de {rows.length}
          </p>
          <p className="pdv-sr" aria-live="polite">
            {toast}
          </p>
        </div>
      </section>
    </CadastroShell>
  );
}

function EstoqueProdutos({ categoryId }: { categoryId: string }) {
  const navigate = useNavigate();
  const { storeId, storeName } = usePdvSession();
  const [imeiOpenId, setImeiOpenId] = useState<string | null>(null);
  const [imeiText, setImeiText] = useState("");
  const [imeiFinal, setImeiFinal] = useState("");
  const [imeiBusy, setImeiBusy] = useState(false);
  const [imeiResults, setImeiResults] = useState<Array<{ imei: string; texto: string; ok: boolean }>>([]);
  const [categoryName, setCategoryName] = useState(categoryId);
  const [draft, setDraft] = useState({ code: "", grade: "", name: "" });
  const [applied, setApplied] = useState(draft);
  const [rows, setRows] = useState<PdvProduct[]>([]);
  const [stock, setStock] = useState<Record<string, string>>({});
  const [photoProductId, setPhotoProductId] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    Promise.all([
      api.get("/clients/products", {
        params: { ativo: "1", categoryId, storeId: storeId || undefined, stockField: "loja" },
      }),
      api.get("/clients/products/categories"),
    ])
      .then(([productsRes, catsRes]) => {
        const products = (productsRes.data.products as PdvProduct[]) ?? [];
        setRows(products);
        const nextStock: Record<string, string> = {};
        products.forEach((item) => {
          nextStock[item.id] = String(item.lojaStock ?? item.stockQuantity).replace(".", ",");
        });
        setStock(nextStock);
        const cat = ((catsRes.data.categories as PdvProductCategory[]) ?? []).find(
          (item) => item.id === categoryId,
        );
        setCategoryName(cat?.name ?? categoryId);
        setError("");
      })
      .catch((err) => {
        const parsed = parseError(err);
        setError(parsed.friend || parsed.message || "Não foi possível carregar o estoque.");
        setRows([]);
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, storeId]);

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const remotePhotoId = photoFile ? "" : rows.find((item) => item.id === photoProductId)?.photoFileId;
  const photoRemoteSrc = useProductPhotoUrl(remotePhotoId);

  const visible = useMemo(() => {
    const qCode = applied.code.trim();
    const qName = applied.name.trim().toLowerCase();
    return rows.filter((item) => {
      if (qCode && !item.code.includes(qCode)) return false;
      if (qName && !item.name.toLowerCase().includes(qName)) return false;
      return true;
    });
  }, [applied, rows]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    setApplied(draft);
    load();
  }

  async function saveStock(productId: string, value: string) {
    const qty = parseMoneyBr(value);
    try {
      const { data } = await api.patch(`/clients/products/${productId}/stock`, {
        stockQuantity: qty,
        storeId: storeId || undefined,
      });
      const product = data.product as PdvProduct;
      setRows((current) => current.map((item) => (item.id === productId ? product : item)));
      setStock((current) => ({
        ...current,
        [productId]: String(product.lojaStock ?? product.stockQuantity).replace(".", ","),
      }));
      setToast("Estoque atualizado.");
      avisarSalvo("Estoque salvo.");
    } catch (err) {
      const parsed = parseError(err);
      setToast(parsed.friend || parsed.message || "Falha ao atualizar estoque.");
    }
  }

  function abrirImeis(item: PdvProduct) {
    if (imeiOpenId === item.id) return;
    setImeiOpenId(item.id);
    setImeiText("");
    setImeiResults([]);
    setImeiFinal(stock[item.id] ?? String(item.lojaStock ?? item.stockQuantity).replace(".", ","));
  }

  async function ligarImeis(item: PdvProduct) {
    const lista = Array.from(
      new Set(
        imeiText
          .split(/[\s,;]+/)
          .map((parte) => parte.replace(/\D/g, ""))
          .filter(Boolean),
      ),
    );
    if (!lista.length) {
      setToast("Cole pelo menos um IMEI, um por linha.");
      return;
    }
    if (!storeId) {
      setToast("Escolha a loja no topo antes de ligar os IMEIs.");
      return;
    }
    const final = parseMoneyBr(imeiFinal);
    if (!Number.isFinite(final) || final < 0) {
      setToast("Informe o estoque final exato da loja.");
      return;
    }
    setImeiBusy(true);
    const resultados: Array<{ imei: string; texto: string; ok: boolean }> = [];
    for (const imei of lista) {
      if (imei.length < 8 || imei.length > 40) {
        resultados.push({ imei, texto: "IMEI inválido, não entrou.", ok: false });
        setImeiResults([...resultados]);
        continue;
      }
      try {
        const { data } = await api.post(`/clients/products/${item.id}/imeis`, { imei, storeId });
        resultados.push({
          imei,
          texto: data?.jaEstava ? "Já estava ligado neste produto." : "Ligado agora.",
          ok: true,
        });
      } catch (err) {
        const parsed = parseError(err);
        resultados.push({ imei, texto: parsed.friend || parsed.message || "Não entrou.", ok: false });
      }
      setImeiResults([...resultados]);
    }
    try {
      const { data } = await api.patch(`/clients/products/${item.id}/stock`, {
        stockQuantity: final,
        storeId,
      });
      const product = data.product as PdvProduct;
      setRows((current) => current.map((row) => (row.id === item.id ? product : row)));
      setStock((current) => ({
        ...current,
        [item.id]: String(product.lojaStock ?? product.stockQuantity).replace(".", ","),
      }));
      const ligados = resultados.filter((r) => r.ok).length;
      setToast(
        `IMEIs: ${ligados} de ${lista.length} ligados. Estoque da loja ficou em ${String(final).replace(".", ",")}.`,
      );
      avisarSalvo("IMEIs e estoque salvos.");
    } catch (err) {
      const parsed = parseError(err);
      setToast(
        parsed.friend ||
          parsed.message ||
          "IMEIs ligados, mas não consegui deixar o estoque final exato. Confira o estoque.",
      );
    } finally {
      setImeiBusy(false);
    }
  }

  function onPickPhoto(event: ChangeEvent<HTMLInputElement>) {
    setPhotoFile(event.target.files?.[0] ?? null);
  }

  async function uploadPhoto() {
    if (!photoProductId) {
      setToast("Selecione um produto para vincular a foto.");
      return;
    }
    if (!photoFile) {
      setToast("Selecione uma imagem PNG, JPG, WEBP, GIF ou SVG.");
      return;
    }
    setPhotoBusy(true);
    const hadPhoto = Boolean(photoProduct?.photoFileId);
    try {
      const body = new FormData();
      body.append("file", photoFile);
      const { data } = await api.post(`/clients/products/${photoProductId}/photo`, body);
      const product = data.product as PdvProduct;
      setRows((current) => current.map((item) => (item.id === product.id ? product : item)));
      setToast(
        hadPhoto
          ? "Foto substituída. Arquivo anterior removido do bucket."
          : "Foto enviada ao bucket Geninfra.",
      );
      avisarSalvo("Foto salva.");
      setPhotoFile(null);
    } catch (err) {
      const parsed = parseError(err);
      setToast(parsed.friend || parsed.message || "Não foi possível enviar a foto.");
    } finally {
      setPhotoBusy(false);
    }
  }

  const total = visible.reduce((sum, item) => {
    const value = parseMoneyBr(stock[item.id] ?? String(item.stockQuantity));
    return sum + value;
  }, 0);

  const photoProduct = rows.find((item) => item.id === photoProductId) ?? null;

  return (
    <CadastroShell>
      <section className="pdv-cad-page pdv-cli-page pdv-padrao-lista" aria-labelledby="pdv-est-prod-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-est-prod-title">ALTERAR ESTOQUE</h1>
          <div className="pdv-cad-toolbar">
            <button
              className="pdv-cad-btn pdv-cad-btn-back pdv-voltar"
              type="button"
              onClick={() => navigate("/client/produtos/estoque")}
            >
              Voltar
            </button>
          </div>
          <p className="pdv-cad-kicker">{categoryName}</p>
          {error ? <p className="pdv-cad-error">{error}</p> : null}

          <form className="pdv-cad-filters pdv-cad-filters-stock" onSubmit={onSearch}>
            <label>
              Cod Produto
              <input
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                autoComplete="off"
              />
            </label>
            <label>
              Cod Grade
              <input
                value={draft.grade}
                onChange={(event) => setDraft({ ...draft, grade: event.target.value })}
                autoComplete="off"
              />
            </label>
            <label>
              Nome Produto:
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                autoComplete="off"
              />
            </label>
            <div className="pdv-cad-filters-go">
              <button className="pdv-cad-btn pdv-cad-btn-ink" type="submit">
                <Search size={15} aria-hidden="true" />
                Buscar
              </button>
            </div>
          </form>

          <div className="pdv-prod-photo-panel" aria-labelledby="pdv-prod-photo-title">
            <h2 id="pdv-prod-photo-title">
              <ImagePlus size={16} aria-hidden="true" /> Foto do produto (Geninfra)
            </h2>
            <p className="pdv-cad-kicker">
              Vincule ou troque a foto. A foto anterior do mesmo produto é substituída.
            </p>
            <div className="pdv-prod-photo-grid">
              <label>
                Produto
                <select
                  value={photoProductId ?? ""}
                  onChange={(event) => {
                    setPhotoProductId(event.target.value || null);
                    setPhotoFile(null);
                  }}
                >
                  <option value="">Selecione</option>
                  {rows.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} — {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Arquivo
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" onChange={onPickPhoto} />
              </label>
              <button
                className="pdv-cad-btn pdv-cad-btn-ink"
                type="button"
                disabled={photoBusy}
                onClick={() => void uploadPhoto()}
              >
                {photoBusy ? "Enviando…" : "Salvar foto no bucket"}
              </button>
            </div>
            <div className="pdv-prod-photo-preview">
              {photoPreview ? <img src={photoPreview} alt="Pré-visualização da foto" /> : null}
              {!photoPreview && photoRemoteSrc ? (
                <img src={photoRemoteSrc} alt={`Foto de ${photoProduct?.name ?? "produto"}`} />
              ) : null}
              {!photoPreview && !photoRemoteSrc ? (
                <p className="pdv-cad-kicker">Nenhuma foto selecionada.</p>
              ) : null}
            </div>
          </div>

          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-texto">Nome</th>
                  <th className="pdv-col-num">Estoque</th>
                  <th className="pdv-col-texto">Última compra</th>
                  <th className="pdv-col-num">Venda</th>
                  <th className="pdv-col-num">Alterar estoque</th>
                  <th className="pdv-col-num">Foto</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <Fragment key={item.id}>
                    <tr>
                      <td className="pdv-col-texto">
                        {item.code} - {item.name}
                      </td>
                      <td className="pdv-col-num">{stock[item.id] ?? String(item.stockQuantity)}</td>
                      <td className="pdv-col-texto">—</td>
                      <td className="pdv-col-num">{formatMoneyBr(item.lojaSalePrice || 0)}</td>
                      <td className="pdv-col-num">
                        <input
                          className="pdv-cad-stock-num"
                          value={stock[item.id] ?? String(item.stockQuantity)}
                          onChange={(event) => setStock({ ...stock, [item.id]: event.target.value })}
                          onFocus={() => abrirImeis(item)}
                          onBlur={(event) => {
                            if (parseMoneyBr(event.target.value) !== (item.lojaStock ?? item.stockQuantity)) {
                              void saveStock(item.id, event.target.value);
                            }
                          }}
                          inputMode="decimal"
                          aria-label={`Alterar estoque de ${item.name}`}
                        />
                      </td>
                      <td className="pdv-col-num">
                        <button
                          className="pdv-prod-senha"
                          type="button"
                          title={item.photoFileId ? "Trocar foto" : "Vincular foto"}
                          aria-label={`Vincular foto de ${item.name}`}
                          onClick={() => {
                            setPhotoProductId(item.id);
                            setPhotoFile(null);
                          }}
                        >
                          <ImagePlus size={15} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    {imeiOpenId === item.id ? (
                      <tr>
                        <td colSpan={6} style={{ background: "#fffdf8", padding: "12px" }}>
                          <div style={{ display: "grid", gap: "10px", maxWidth: "640px" }}>
                            <strong>
                              IMEIs de {item.code} - {item.name}
                              {storeName ? ` na loja ${storeName}` : ""}
                            </strong>
                            <label style={{ display: "grid", gap: "6px" }}>
                              Cole os IMEIs, um por linha
                              <textarea
                                value={imeiText}
                                onChange={(event) => setImeiText(event.target.value)}
                                rows={6}
                                inputMode="numeric"
                                placeholder={"3567...\n3567..."}
                                style={{
                                  width: "100%",
                                  boxSizing: "border-box",
                                  border: "1px solid #cfc6b8",
                                  borderRadius: "10px",
                                  padding: "10px",
                                  background: "#fff",
                                  color: "#1a1511",
                                }}
                              />
                            </label>
                            <label style={{ display: "grid", gap: "6px", maxWidth: "220px" }}>
                              Estoque final exato da loja
                              <input
                                value={imeiFinal}
                                onChange={(event) => setImeiFinal(event.target.value)}
                                inputMode="decimal"
                                style={{
                                  border: "1px solid #cfc6b8",
                                  borderRadius: "10px",
                                  padding: "10px",
                                  background: "#fff",
                                  color: "#1a1511",
                                }}
                              />
                            </label>
                            <p className="pdv-cad-kicker" style={{ margin: 0 }}>
                              Ligar IMEI não dobra o estoque: no fim ele fica exatamente no número
                              acima. IMEI que já estiver ligado não entra de novo.
                            </p>
                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                              <button
                                className="pdv-cad-btn pdv-cad-btn-ink"
                                type="button"
                                disabled={imeiBusy}
                                onClick={() => void ligarImeis(item)}
                              >
                                {imeiBusy ? "Ligando IMEIs…" : "Ligar IMEIs e deixar o estoque exato"}
                              </button>
                              <button
                                className="pdv-cad-btn"
                                type="button"
                                disabled={imeiBusy}
                                onClick={() => setImeiOpenId(null)}
                              >
                                Fechar
                              </button>
                            </div>
                            {imeiResults.length ? (
                              <ul style={{ margin: 0, paddingLeft: "18px", display: "grid", gap: "4px" }}>
                                {imeiResults.map((resultado) => (
                                  <li key={resultado.imei} style={{ color: resultado.ok ? "#1a1511" : "#9b1c1c" }}>
                                    {resultado.imei} — {resultado.texto}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pdv-cad-record">
            <strong>Total:</strong> {String(total).replace(".", ",")}
          </p>
          <p className="pdv-sr" aria-live="polite">
            {toast}
          </p>
        </div>
      </section>
    </CadastroShell>
  );
}
