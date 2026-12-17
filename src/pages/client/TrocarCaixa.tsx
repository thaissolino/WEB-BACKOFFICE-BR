import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useClientAuth } from "../../hooks/clientAuth";
import { CODIGO_CRIAR_CAIXA, EVENTO_CRIAR_CAIXA, eventoPermitido } from "./cadastros/usuarios/groupEvents";
import { listCatalog } from "./cadastros/catalog/catalogApi";
import PdvShell, { PdvLoading, usePdvSession } from "./dashboard/PdvShell";
import { NENHUM_CAIXA, chaveDoCaixa, chaveDoCaixaSnap } from "./dashboard/mockData";
import { listLojaCaixas, type LojaCaixa } from "./cadastros/financeiro/caixaApi";
import { CaixaParametrosModal } from "./cadastros/financeiro/CaixaParametros";
import { parseError } from "../../services/api";

const CORES_CAIXA = ["amarelo", "verde", "azul", "rosa"] as const;

function TrocarCaixaBoard() {
  const navigate = useNavigate();
  const { client } = useClientAuth();
  const { storeId } = usePdvSession();
  const [podeCriar, setPodeCriar] = useState(false);
  const [names, setNames] = useState<string[]>([NENHUM_CAIXA]);
  const [picked, setPicked] = useState(NENHUM_CAIXA);
  const [active, setActive] = useState(NENHUM_CAIXA);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [novo, setNovo] = useState("");
  const [configurar, setConfigurar] = useState(false);
  const [rows, setRows] = useState<LojaCaixa[]>([]);
  const [passAsk, setPassAsk] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [pendingAction, setPendingAction] = useState<"select" | "pdv" | null>(null);

  function loadCaixas(prefer?: string) {
    if (!storeId) {
      setRows([]);
      setNames([NENHUM_CAIXA]);
      setPicked(NENHUM_CAIXA);
      setActive(NENHUM_CAIXA);
      return;
    }
    listLojaCaixas(true, storeId)
      .then((items) => {
        setRows(items);
        const next = [NENHUM_CAIXA, ...items.map((item) => item.name.toLocaleUpperCase("pt-BR"))];
        setNames(next);
        const stored =
          typeof sessionStorage === "undefined" ? "" : sessionStorage.getItem(chaveDoCaixa(storeId)) || "";
        const pedido = (prefer || stored).toLocaleUpperCase("pt-BR");
        const current = next.find((item) => item.toLocaleUpperCase("pt-BR") === pedido) || NENHUM_CAIXA;
        setPicked(current);
        if (!prefer) setActive(current);
        if (current === NENHUM_CAIXA) {
          sessionStorage.removeItem(chaveDoCaixa(storeId));
          sessionStorage.removeItem(chaveDoCaixaSnap(storeId));
        }
        setError("");
      })
      .catch((err) => {
        setError(parseError(err).friend || "Não foi possível carregar os caixas.");
      });
  }

  useEffect(() => {
    loadCaixas();
  }, [storeId]);

  useEffect(() => {
    if (!client) return;
    let ativo = true;
    Promise.all([listCatalog("user", true), listCatalog("group", true)])
      .then(([users, groups]) => {
        if (!ativo) return;
        const email = client.email.trim().toLowerCase();
        const username = client.username.trim().toLowerCase();
        const user = users.find((item) => {
          const mail = String(item.payload.email || "").trim().toLowerCase();
          const login = String(item.payload.usuario || "").trim().toLowerCase();
          return (email && mail === email) || (username && login === username);
        });
        if (!user) {
          setPodeCriar(false);
          return;
        }
        const group = groups.find((item) => item.name === String(user.payload.grupo || ""));
        setPodeCriar(eventoPermitido(group?.payload.eventos, EVENTO_CRIAR_CAIXA));
      })
      .catch(() => {
        if (ativo) setPodeCriar(false);
      });
    return () => {
      ativo = false;
    };
  }, [client]);

  function abrirNovoCaixa(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (!podeCriar || !storeId) return;
    setConfigurar(true);
  }

  function applyCaixa(name: string, persist = true) {
    if (name === NENHUM_CAIXA) {
      setNotice("Selecione um caixa.");
      return false;
    }
    if (persist) {
      setActive(name);
      sessionStorage.setItem(chaveDoCaixa(storeId), name);
      const item = rows.find((row) => row.name === name);
      if (item) {
        const payload = { ...item.payload };
        delete payload.senhaAcesso;
        sessionStorage.setItem(chaveDoCaixaSnap(storeId), JSON.stringify({ code: item.code, name: item.name, payload }));
      }
      setNotice("");
    }
    return true;
  }

  function caixaSenha(name: string) {
    const item = rows.find((row) => row.name === name);
    return String(item?.payload?.senhaAcesso || "").trim();
  }

  function runAfterAuth(name: string, action: "select" | "pdv") {
    if (!applyCaixa(name)) return;
    if (action === "select") return;
    navigate("/client/pdv");
  }

  function requestAction(name: string, action: "select" | "pdv") {
    setPicked(name);
    if (!applyCaixa(name, false)) return;
    const senha = caixaSenha(name);
    if (senha) {
      setPendingAction(action);
      setPassInput("");
      setPassAsk(true);
      return;
    }
    runAfterAuth(name, action);
  }

  function confirmPass() {
    const senha = caixaSenha(picked);
    if (passInput.trim() !== senha) {
      setError("Senha do caixa incorreta.");
      return;
    }
    setError("");
    setPendingAction(null);
    if (!applyCaixa(picked)) return;
    setPassAsk(false);
    navigate("/client/pdv");
  }

  return (
    <section className="pdv-caixa-page" aria-labelledby="pdv-caixa-title">
      <div className="pdv-caixa-sheet">
        <header className="pdv-caixa-abrir-head">
          <h1 id="pdv-caixa-title">Abrir caixa</h1>
          <p>Toque no caixa desta loja para entrar no PDV.</p>
        </header>

        {rows.length === 0 ? (
          <p className="pdv-caixa-vazio">Nenhum caixa nesta loja. Crie o primeiro aqui embaixo.</p>
        ) : (
          <div className="pdv-caixa-grade">
            {rows.map((item, index) => {
              const nome = item.name.toLocaleUpperCase("pt-BR");
              const cor = CORES_CAIXA[index % CORES_CAIXA.length];
              const emUso = active === nome;
              return (
                <button
                  key={item.code}
                  className={`pdv-caixa-tile pdv-caixa-tile-${cor}${picked === nome ? " is-on" : ""}`}
                  type="button"
                  onClick={() => requestAction(nome, "pdv")}
                >
                  <span>Caixa {item.code}</span>
                  <strong>{nome}</strong>
                  <em>{emUso ? "Em uso · tocar para abrir" : "Tocar para abrir"}</em>
                </button>
              );
            })}
          </div>
        )}

        <section className="pdv-caixa-store" aria-labelledby="pdv-caixa-store-title">
          <h2 id="pdv-caixa-store-title">Novo caixa</h2>
          <span className={podeCriar ? "pdv-caixa-create-tip" : "pdv-tip pdv-caixa-create-tip"}>
            <form
              className="pdv-caixa-create"
              onSubmit={abrirNovoCaixa}
            >
              <input
                id="pdv-caixa-novo"
                value={novo}
                onChange={(event) => setNovo(event.target.value.toLocaleUpperCase("pt-BR"))}
                autoComplete="off"
                placeholder="Nome do caixa"
                aria-label="Nome do caixa"
                disabled={!podeCriar}
              />
              <button
                className="pdv-wm-btn pdv-caixa-criar"
                type="submit"
                disabled={!podeCriar}
              >
                Criar
              </button>
            </form>
            {podeCriar ? null : (
              <span className="pdv-tip-bubble" role="tooltip">
                Para liberar, permita o evento {CODIGO_CRIAR_CAIXA} em Funções do grupo, na área PDV.
              </span>
            )}
          </span>
        </section>

        {error ? (
          <p className="pdv-caixa-notice" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="pdv-caixa-notice" role="status">
            {notice}
          </p>
        ) : null}
      </div>

      {configurar ? (
        <CaixaParametrosModal
          mode="criar"
          caixa={null}
          nomeInicial={novo}
          storeId={storeId}
          onClose={() => setConfigurar(false)}
          onSaved={(item) => {
            setConfigurar(false);
            setNovo("");
            setNotice(`Caixa ${item.name} criado.`);
            loadCaixas(item.name);
          }}
        />
      ) : null}

      {passAsk ? (
        <div className="pdv-caixa-confirm">
          <div className="pdv-caixa-confirm-card cx-open-modal pdv-caixa-pass-card" role="dialog" aria-modal="true" aria-labelledby="pdv-caixa-pass-title">
            <header className="cx-open-head">
              <div>
                <h2 id="pdv-caixa-pass-title">Acesso ao caixa</h2>
                <p className="cx-open-sub">{picked}</p>
              </div>
            </header>
            <form
              className="cx-client-modal-form"
              onSubmit={(event) => {
                event.preventDefault();
                confirmPass();
              }}
            >
              <label>
                Senha de acesso
                <input
                  type="password"
                  value={passInput}
                  autoComplete="off"
                  autoFocus
                  onChange={(event) => setPassInput(event.target.value)}
                />
              </label>
              <div className="pdv-caixa-confirm-actions">
                <button className="pdv-cad-btn" type="button" onClick={() => { setPassAsk(false); setPendingAction(null); setPicked(active) }}>Cancelar</button>
                <button className="pdv-cad-btn pdv-cad-btn-green" type="submit">Entrar no caixa</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export default function TrocarCaixa() {
  const { client, loadingClient } = useClientAuth();

  if (loadingClient) return <PdvLoading />;
  if (!client) return <Navigate to="/signin/lojista" replace />;

  return (
    <PdvShell variant="form">
      <TrocarCaixaBoard />
    </PdvShell>
  );
}
