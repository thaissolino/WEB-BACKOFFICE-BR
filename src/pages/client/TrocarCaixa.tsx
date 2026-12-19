import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useClientAuth } from "../../hooks/clientAuth";
import { usuarioDaConta } from "./cadastros/usuarios/acessoEvento";
import { aquecerCatalogo, catalogoPronto } from "./cadastros/catalog/catalogApi";
import { useCaixaPermissao } from "./cadastros/financeiro/useCaixaPermissao";
import PdvShell, { PdvLoading, usePdvSession } from "./dashboard/PdvShell";
import { chaveDoCaixa, chaveDoCaixaSnap } from "./dashboard/mockData";
import { caixasGuardados, listLojaCaixas, type LojaCaixa } from "./cadastros/financeiro/caixaApi";
import { CaixaParametrosModal } from "./cadastros/financeiro/CaixaParametros";
import { api, parseError } from "../../services/api";

const CORES_CAIXA = ["amarelo", "verde", "azul", "rosa"] as const;

function nomesDoOperador(valor: unknown) {
  if (!Array.isArray(valor)) return [];
  return valor.map((item) => String(item).trim().toLocaleUpperCase("pt-BR")).filter(Boolean);
}

function nomesDaSessao(email: string, username: string) {
  const users = catalogoPronto("user", true);
  if (!users) return undefined;
  const user = usuarioDaConta(users, email, username);
  const grupo = String(user?.payload.grupo || "").trim().toLocaleUpperCase("pt-BR");
  if (!user || grupo === "DIRETOR" || grupo === "SUPERVISOR") return null;
  return nomesDoOperador(user.payload.operadorCaixa);
}

function TrocarCaixaBoard() {
  const navigate = useNavigate();
  const { client } = useClientAuth();
  const { storeId, stores } = usePdvSession();
  const { criar: podeCriar, editar: podeEditar, excluir: podeExcluir } = useCaixaPermissao();
  const veTodos = podeCriar || podeEditar || podeExcluir;
  const [pickedCode, setPickedCode] = useState(0);
  const [activeCode, setActiveCode] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [novo, setNovo] = useState("");
  const [configurar, setConfigurar] = useState(false);
  const [rows, setRows] = useState<LojaCaixa[]>(() => (storeId ? caixasGuardados(true, storeId) || [] : []));
  const [pronto, setPronto] = useState(() => Boolean(storeId && caixasGuardados(true, storeId)));
  const filtroGuardado = client ? nomesDaSessao(client.email || "", client.username || "") : undefined;
  const [nomesPermitidos, setNomesPermitidos] = useState<string[] | null>(filtroGuardado === undefined ? null : filtroGuardado);
  const [passAsk, setPassAsk] = useState(false);
  const [passInput, setPassInput] = useState("");
  const [pendingAction, setPendingAction] = useState<"select" | "pdv" | null>(null);
  const lojaAtual = useRef(storeId);
  lojaAtual.current = storeId;

  function aplicarCaixas(items: LojaCaixa[], prefer?: string) {
    setRows(items);
    const stored =
      typeof sessionStorage === "undefined" ? "" : sessionStorage.getItem(chaveDoCaixa(storeId)) || "";
    let snapCode = 0;
    try {
      const snap = JSON.parse(sessionStorage.getItem(chaveDoCaixaSnap(storeId)) || "") as { code?: number };
      snapCode = Number(snap?.code) || 0;
    } catch {
      snapCode = 0;
    }
    const pedido = (prefer || stored).toLocaleUpperCase("pt-BR");
    const peloCodigo = !prefer && snapCode ? items.find((item) => item.code === snapCode) : undefined;
    const peloNome = items.find((item) => item.name.toLocaleUpperCase("pt-BR") === pedido && String(item.payload.storeId || "") === storeId)
      || items.find((item) => item.name.toLocaleUpperCase("pt-BR") === pedido);
    const current = peloCodigo || peloNome;
    setPickedCode(current?.code || 0);
    if (!prefer) setActiveCode(current?.code || 0);
    if (!current) {
      sessionStorage.removeItem(chaveDoCaixa(storeId));
      sessionStorage.removeItem(chaveDoCaixaSnap(storeId));
    }
    setError("");
    setPronto(true);
  }

  function loadCaixas(prefer?: string) {
    if (!storeId) {
      setRows([]);
      setPickedCode(0);
      setActiveCode(0);
      setPronto(false);
      return;
    }
    const loja = storeId;
    const guardados = caixasGuardados(true, loja);
    if (guardados) aplicarCaixas(guardados, prefer);
    else {
      setRows([]);
      setPickedCode(0);
      setActiveCode(0);
      setPronto(false);
    }
    listLojaCaixas(true, loja)
      .then((items) => {
        if (lojaAtual.current !== loja) return;
        aplicarCaixas(items, prefer);
      })
      .catch((err) => {
        if (lojaAtual.current !== loja) return;
        if (!guardados) setRows([]);
        setError(parseError(err).friend || "Não foi possível carregar os caixas.");
        setPronto(true);
      });
  }

  useLayoutEffect(() => {
    if (!storeId) return;
    const guardados = caixasGuardados(true, storeId);
    if (!guardados || !guardados.length) return;
    setRows(guardados);
    setPronto(true);
  }, [storeId]);

  useEffect(() => {
    loadCaixas();
    void aquecerCatalogo("user", true);
    void aquecerCatalogo("payment", true);
  }, [storeId, veTodos]);

  useEffect(() => {
    if (!client) return;
    let vivo = true;
    api.get("/clients/catalog/user", {
      params: { ativo: "1", _: Date.now() },
    })
      .then(({ data }) => {
        if (!vivo) return;
        const users = (data.items || []) as Array<{ payload: Record<string, unknown> }>;
        const user = usuarioDaConta(users, client.email || "", client.username || "");
        const grupo = String(user?.payload.grupo || "").trim().toLocaleUpperCase("pt-BR");
        if (!user || grupo === "DIRETOR" || grupo === "SUPERVISOR") setNomesPermitidos(null);
        else setNomesPermitidos(nomesDoOperador(user.payload.operadorCaixa));
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [client]);

  function caixaVisivel(item: LojaCaixa) {
    const marcado = String(item.payload.storeId || "").trim();
    if (marcado && marcado !== storeId) return false;
    if (!nomesPermitidos || !nomesPermitidos.length) return true;
    return nomesPermitidos.includes(item.name.toLocaleUpperCase("pt-BR"));
  }

  function abrirNovoCaixa(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (!podeCriar || !storeId) return;
    setConfigurar(true);
  }

  function caixaPorCodigo(code: number) {
    return rows.find((row) => row.code === code);
  }

  function applyCaixa(code: number, persist = true) {
    const item = caixaPorCodigo(code);
    if (!item) {
      setNotice("Selecione um caixa.");
      return false;
    }
    if (persist) {
      setActiveCode(item.code);
      sessionStorage.setItem(chaveDoCaixa(storeId), item.name);
      const payload = { ...item.payload };
      delete payload.senhaAcesso;
      sessionStorage.setItem(chaveDoCaixaSnap(storeId), JSON.stringify({ code: item.code, name: item.name, payload }));
      setNotice("");
    }
    return true;
  }

  function caixaSenha(code: number) {
    return String(caixaPorCodigo(code)?.payload?.senhaAcesso || "").trim();
  }

  function runAfterAuth(code: number, action: "select" | "pdv") {
    if (!applyCaixa(code)) return;
    if (action === "select") return;
    navigate("/client/pdv");
  }

  function requestAction(code: number, action: "select" | "pdv") {
    setPickedCode(code);
    if (!applyCaixa(code, false)) return;
    const senha = caixaSenha(code);
    if (senha) {
      setPendingAction(action);
      setPassInput("");
      setPassAsk(true);
      return;
    }
    runAfterAuth(code, action);
  }

  function confirmPass() {
    const senha = caixaSenha(pickedCode);
    if (passInput.trim() !== senha) {
      setError("Senha do caixa incorreta.");
      return;
    }
    setError("");
    setPendingAction(null);
    if (!applyCaixa(pickedCode)) return;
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

        {!pronto && rows.filter(caixaVisivel).length === 0 ? (
          <div className="pdv-caixa-grade pdv-caixa-espera" aria-hidden="true" />
        ) : rows.filter(caixaVisivel).length === 0 ? (
          <p className="pdv-caixa-vazio">{podeCriar ? "Nenhum caixa nesta loja. Crie o primeiro aqui embaixo." : "Nenhum caixa nesta loja."}</p>
        ) : (
          <div className="pdv-caixa-grade">
            {rows.filter(caixaVisivel).map((item, index) => {
              const nome = item.name.toLocaleUpperCase("pt-BR");
              const cor = CORES_CAIXA[index % CORES_CAIXA.length];
              const emUso = activeCode === item.code;
              const loja = stores.find((itemLoja) => itemLoja.id === String(item.payload.storeId || ""))?.name || "";
              return (
                <button
                  key={item.code}
                  className={`pdv-caixa-tile pdv-caixa-tile-${cor}${pickedCode === item.code ? " is-on" : ""}`}
                  type="button"
                  onClick={() => requestAction(item.code, "pdv")}
                >
                  <span>{loja || "Caixa"}</span>
                  <strong>{nome}</strong>
                  <em>{emUso ? "Em uso · tocar para abrir" : "Tocar para abrir"}</em>
                </button>
              );
            })}
          </div>
        )}

        {podeCriar ? (
          <section className="pdv-caixa-store" aria-labelledby="pdv-caixa-store-title">
            <h2 id="pdv-caixa-store-title">Novo caixa</h2>
            <form className="pdv-caixa-create" onSubmit={abrirNovoCaixa}>
              <input
                id="pdv-caixa-novo"
                value={novo}
                onChange={(event) => setNovo(event.target.value.toLocaleUpperCase("pt-BR"))}
                autoComplete="off"
                placeholder="Nome do caixa"
                aria-label="Nome do caixa"
              />
              <button className="pdv-wm-btn pdv-caixa-criar" type="submit">
                Criar
              </button>
            </form>
          </section>
        ) : null}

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
                <p className="cx-open-sub">{caixaPorCodigo(pickedCode)?.name || ""}</p>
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
                <button className="pdv-cad-btn" type="button" onClick={() => { setPassAsk(false); setPendingAction(null); setPickedCode(activeCode) }}>Cancelar</button>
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
