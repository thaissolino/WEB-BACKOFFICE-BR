import { FormEvent, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eraser, Eye, FolderPlus, Plus, RefreshCw, Search, X } from "lucide-react";
import CadastroShell from "../CadastroShell";
import "../cadastros.css";
import "../../../gestor/gestao-pages.css";
import { aquecerCatalogo, catalogoPronto, updateCatalog } from "../catalog/catalogApi";
import { api, parseError } from "../../../../services/api";
import { useCategoryCover } from "./categoryCover";
import { useProductPhotoUrl } from "./GradePhotoThumb";
import { marcarCategoriaPedido } from "../../vendas/pedidoCatalogo";
import {
  categoryDepth,
  categoryFromCatalog,
  categoryPaths,
  clearProductCategoryCache,
  sortCategoryTree,
  type ProductCategory,
} from "./categoryModel";

function CategoryCapa({
  code,
  name,
  coverFileId,
  fallbackPhotoId,
}: {
  code: number;
  name: string;
  coverFileId: string | null;
  fallbackPhotoId: string | null;
}) {
  const cover = useCategoryCover(code, coverFileId);
  const product = useProductPhotoUrl(coverFileId ? null : fallbackPhotoId);
  const src = cover || product || (/ipad/i.test(name) ? "/capa-ipad.jpg" : "");
  return (
    <span className="pdv-cat-cover-preview">
      {src ? <img src={src} alt="" /> : <span>Foto</span>}
    </span>
  );
}

export default function ListarCategorias({ inactive = false }: { inactive?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const paths = categoryPaths(location.pathname);
  const [showInactive, setShowInactive] = useState(inactive || location.pathname.endsWith("/inativas"));
  const [draft, setDraft] = useState({ code: "", name: "" });
  const [applied, setApplied] = useState(draft);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [all, setAll] = useState<ProductCategory[]>(() => (catalogoPronto("product_category") || []).map(categoryFromCatalog));
  const [fallbackPhoto, setFallbackPhoto] = useState<Record<string, string>>({});

  function load() {
    aquecerCatalogo("product_category")
      .then((items) => {
        setAll(items.map(categoryFromCatalog));
        setError("");
      })
      .catch((err) => {
        setError(parseError(err).friend || "Não foi possível carregar as categorias.");
        setAll([]);
      });
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    api
      .get("/clients/products", { params: { ativo: "1" } })
      .then(({ data }) => {
        const list = (data?.products || data || []) as Array<{ category?: string; categoryId?: string; photoFileId?: string | null }>;
        const map: Record<string, string> = {};
        for (const product of list) {
          const photo = product.photoFileId ? String(product.photoFileId) : "";
          if (!photo) continue;
          for (const key of [product.categoryId, product.category]) {
            const name = String(key || "").trim();
            if (name && !map[name]) map[name] = photo;
          }
        }
        setFallbackPhoto(map);
      })
      .catch(() => setFallbackPhoto({}));
  }, []);

  const rows = useMemo(() => {
    const base = all.filter((item) => item.active === !showInactive);
    const code = applied.code.replace(/\D/g, "");
    const name = applied.name.trim().toLowerCase();
    const filtered = base.filter((item) => {
      if (code && !String(item.code).includes(code)) return false;
      if (name && !item.name.toLowerCase().includes(name)) return false;
      return true;
    });
    return sortCategoryTree(filtered);
  }, [all, applied, showInactive]);

  const allSelected = rows.length > 0 && rows.every((item) => selected[item.id]);
  const temMarcadas = rows.some((item) => selected[item.id]);

  function onFilter(event: FormEvent) {
    event.preventDefault();
    setApplied(draft);
  }

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = {};
    rows.forEach((item) => {
      next[item.id] = checked;
    });
    setSelected(next);
  }

  async function onCover(item: ProductCategory, file: File | undefined) {
    if (!file) return;
    const body = new FormData();
    body.append("file", file);
    try {
      const { data } = await api.post(`/clients/catalog/product_category/${item.code}/cover`, body);
      const coverFileId = String(data?.coverFileId || "");
      setAll((current) => current.map((row) => (row.code === item.code ? { ...row, coverFileId } : row)));
      setToast("Foto da capa salva.");
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível enviar a foto.");
    }
  }

  async function toggleSerial(item: ProductCategory) {
    const requireSerial = !item.requireSerial;
    try {
      await updateCatalog("product_category", item.code, { payload: { requireSerial } });
      clearProductCategoryCache();
      setAll((current) => current.map((row) => (row.code === item.code ? { ...row, requireSerial } : row)));
      setToast(requireSerial ? `${item.name}: serial/IMEI obrigatório.` : `${item.name}: serial/IMEI não obrigatório.`);
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível salvar a categoria.");
    }
  }

  async function togglePedido(item: ProductCategory) {
    const mostraPedido = !item.mostraPedido;
    try {
      const saved = await updateCatalog("product_category", item.code, { payload: { mostraPedido } });
      const gravado = categoryFromCatalog(saved).mostraPedido;
      clearProductCategoryCache();
      marcarCategoriaPedido(item.code, gravado);
      setAll((current) => current.map((row) => (row.code === item.code ? { ...row, mostraPedido: gravado } : row)));
      if (gravado !== mostraPedido) {
        setError("A categoria não guardou a escolha.");
        return;
      }
      setToast(mostraPedido ? `${item.name}: aparece em gestão de pedidos.` : `${item.name}: oculta em gestão de pedidos.`);
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível salvar a categoria.");
    }
  }

  async function toggleSelectedActive() {
    const picked = rows.filter((item) => selected[item.id]);
    if (!picked.length) {
      setToast("Selecione ao menos uma categoria.");
      return;
    }
    try {
      await Promise.all(
        picked.map((item) => updateCatalog("product_category", item.code, { active: showInactive })),
      );
      setSelected({});
      setToast(showInactive ? "Categorias ativadas." : "Categorias inativadas.");
      load();
    } catch (err) {
      setError(parseError(err).friend || "Não foi possível atualizar.");
    }
  }

  const page = (
      <section className="pdv-cad-page pdv-cli-page pdv-cat-page pdv-padrao-lista" aria-labelledby="pdv-cat-title">
        <div className="pdv-cad-sheet">
          <h1 id="pdv-cat-title">CATEGORIAS</h1>
          {error ? <p className="pdv-cad-error">{error}</p> : null}
          <div className="pdv-cad-actions">
            <button
              className="pdv-cad-btn pdv-cad-btn-green"
              type="button"
              onClick={() => navigate(paths.create)}
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
              Cadastrar Categoria
            </button>
            <button
              className={showInactive ? "pdv-cad-btn pdv-cad-btn-green" : "pdv-cad-btn pdv-cad-btn-red"}
              type="button"
              onClick={() => {
                setShowInactive((current) => !current);
                setSelected({});
              }}
            >
              {showInactive ? "Mostrar ativas" : "Mostrar inativas"}
            </button>
            <button
              className="pdv-cad-btn pdv-cad-btn-blue"
              type="button"
              onClick={() => navigate(paths.adjust)}
            >
              Reajuste
            </button>
            <button
              className={showInactive ? "pdv-cad-btn pdv-cad-btn-green" : "pdv-cad-btn pdv-cad-btn-red"}
              type="button"
              disabled={!temMarcadas}
              onClick={() => void toggleSelectedActive()}
            >
              <X size={16} strokeWidth={2.4} aria-hidden="true" />
              {showInactive ? "Ativar" : "Inativar"}
            </button>
          </div>

          <form className="pdv-cad-filters pdv-cad-filters-cat" onSubmit={onFilter}>
            <label>
              Cod. Categoria
              <input
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                inputMode="numeric"
                autoComplete="off"
              />
            </label>
            <label>
              Nome
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                autoComplete="off"
              />
            </label>
            <div className="pdv-cad-filters-go">
              <button
                className="pdv-cad-btn pdv-cad-btn-ghost"
                type="button"
                onClick={() => {
                  const empty = { code: "", name: "" };
                  setDraft(empty);
                  setApplied(empty);
                }}
              >
                <Eraser size={15} aria-hidden="true" />
                Limpar
              </button>
              <button className="pdv-cad-btn pdv-cad-btn-blue" type="submit">
                <Search size={15} strokeWidth={2.2} aria-hidden="true" />
                Filtrar
              </button>
            </div>
          </form>

          <div className="pdv-cad-table-wrap">
            <table className="pdv-cad-table">
              <thead>
                <tr>
                  <th className="pdv-col-num">Capa</th>
                  <th className="pdv-col-num">Cod. Categoria</th>
                  <th className="pdv-col-texto">Categoria</th>
                  <th className="pdv-col-texto">Grade</th>
                  <th className="pdv-col-num">Comissão %</th>
                  <th className="pdv-col-num">Desconto %</th>
                  <th className="pdv-col-num">Lucro %</th>
                  <th className="pdv-col-num">Serial/IMEI</th>
                  <th className="pdv-col-num">No pedido</th>
                  <th className="pdv-col-num">Produtos</th>
                  <th className="pdv-col-num">Atualizar</th>
                  <th className="pdv-col-num">Subcategoria</th>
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
                {rows.map((item) => {
                  const depth = categoryDepth(item, all);
                  return (
                    <tr key={item.id}>
                      <td className="pdv-col-num">
                        <label className="pdv-cat-cover">
                          <CategoryCapa
                            code={item.code}
                            name={item.name}
                            coverFileId={item.coverFileId}
                            fallbackPhotoId={fallbackPhoto[item.id] || fallbackPhoto[item.name] || null}
                          />
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            aria-label={`Foto da capa de ${item.name}`}
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              event.target.value = "";
                              void onCover(item, file);
                            }}
                          />
                        </label>
                      </td>
                      <td className="pdv-col-num">{item.code}</td>
                      <td className="pdv-col-texto">
                        <span className="pdv-cad-tree-name" style={{ paddingLeft: depth * 16 }}>
                          {item.name}
                        </span>
                      </td>
                      <td className="pdv-col-texto">{item.grade}</td>
                      <td className="pdv-col-num">{item.commission}</td>
                      <td className="pdv-col-num">{item.discount}</td>
                      <td className="pdv-col-num">{item.profit}</td>
                      <td className="pdv-col-num">
                        <button
                          className="pdv-prod-toggle"
                          type="button"
                          role="switch"
                          aria-checked={item.requireSerial}
                          aria-label={item.requireSerial ? `Serial/IMEI obrigatório em ${item.name}` : `Serial/IMEI não obrigatório em ${item.name}`}
                          onClick={() => void toggleSerial(item)}
                        >
                          {item.requireSerial ? "Obrigatório" : "Não"}
                        </button>
                      </td>
                      <td className="pdv-col-num">
                        <button
                          className="pdv-prod-toggle"
                          type="button"
                          role="switch"
                          aria-checked={item.mostraPedido}
                          aria-label={item.mostraPedido ? `${item.name} aparece em gestão de pedidos` : `${item.name} oculta em gestão de pedidos`}
                          onClick={() => void togglePedido(item)}
                        >
                          {item.mostraPedido ? "Mostra" : "Não"}
                        </button>
                      </td>
                      <td className="pdv-col-num">
                        <button
                          className="pdv-prod-senha"
                          type="button"
                          aria-label={`Visualizar Produtos ${item.name}`}
                          title="Visualizar Produtos"
                          onClick={() => {
                            const sep = paths.products.includes("?") ? "&" : "?";
                            navigate(`${paths.products}${sep}categoria=${encodeURIComponent(item.id)}&categoriaNome=${encodeURIComponent(item.name)}`);
                          }}
                        >
                          <Eye size={15} aria-hidden="true" />
                        </button>
                      </td>
                      <td className="pdv-col-num">
                        <button
                          className="pdv-prod-gear"
                          type="button"
                          aria-label={`Atualizar Categoria ${item.name}`}
                          title="Atualizar Categoria"
                          onClick={() => navigate(`${paths.create}?id=${item.code}`)}
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                        </button>
                      </td>
                      <td className="pdv-col-num">
                        <button
                          className="pdv-prod-mais"
                          type="button"
                          aria-label={`Adicionar SubCategoria em ${item.name}`}
                          title="Adicionar subcategoria"
                          onClick={() => navigate(`${paths.create}?pai=${item.code}`)}
                        >
                          <FolderPlus size={15} aria-hidden="true" />
                        </button>
                      </td>
                      <td className="pdv-col-mark">
                        <input
                          type="checkbox"
                          checked={Boolean(selected[item.id])}
                          onChange={(event) =>
                            setSelected({ ...selected, [item.id]: event.target.checked })
                          }
                          aria-label={`Selecionar ${item.name}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="pdv-sr" aria-live="polite">
            {toast}
          </p>
        </div>
      </section>
  );
  return paths.office ? page : <CadastroShell>{page}</CadastroShell>;
}
