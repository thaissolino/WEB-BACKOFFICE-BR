import { useMemo, useState } from "react";
import { api, parseError } from "../../../services/api";
import { textoPrecoLojas } from "../avisoSalvo";
import CadastroShell from "./CadastroShell";
import { usePdvSession } from "../dashboard/PdvShell";

type Item = Record<string, unknown>;
type Resultado = Record<string, unknown>;

const EXEMPLO = `modelo;cor;gb;condicao;bateria;imei;precoCompra;precoVenda
18 Pro Max;Bordo;256;novo;NOVO;000000000000000;8740;0`;

function parseCsv(texto: string): Item[] {
  const linhas = texto.trim().split(/\r?\n/).filter(Boolean);
  if (linhas.length < 2) return [];
  const sep = linhas[0].includes(";") ? ";" : ",";
  const cab = linhas[0].split(sep).map((c) => c.trim());
  return linhas.slice(1).map((linha) => {
    const cols: string[] = [];
    let atual = "";
    let aspas = false;
    for (const ch of linha) {
      if (ch === '"') aspas = !aspas;
      else if (ch === sep && !aspas) { cols.push(atual.trim()); atual = ""; }
      else atual += ch;
    }
    cols.push(atual.trim());
    const item: Item = {};
    cab.forEach((c, i) => { if (cols[i] !== undefined && cols[i] !== "") item[c] = cols[i]; });
    return item;
  });
}

function parseItens(texto: string): Item[] {
  const t = texto.trim();
  if (!t) return [];
  if (t.startsWith("[") || t.startsWith("{")) {
    const dados = JSON.parse(t);
    if (Array.isArray(dados)) return dados;
    if (Array.isArray(dados?.itens)) return dados.itens;
    if (Array.isArray(dados?.items)) return dados.items;
    throw new Error("JSON precisa ser uma lista de itens ou { itens: [...] }.");
  }
  return parseCsv(t);
}

const CONTADORES: Array<[string, string]> = [
  ["totalPlanilha", "Total na planilha"],
  ["jaEstavam", "Já estavam"],
  ["entradas", "Entradas novas"],
  ["movidosDeProduto", "Movidos de produto"],
  ["reabertosAposVenda", "Reabertos após venda"],
  ["removidosForaDaLista", "Removidos fora da lista"],
  ["reservadosMantidos", "Reservados mantidos"],
  ["acessoriosMantidos", "Acessórios mantidos"],
];

function valorContador(v: unknown): string {
  if (Array.isArray(v)) return String(v.length);
  if (v && typeof v === "object") return String(Object.keys(v).length);
  return String(v ?? 0);
}

export default function ImportarEstoquePlanilha() {
  const { storeId, storeName } = usePdvSession();
  const [texto, setTexto] = useState("");
  const [criarProdutos, setCriarProdutos] = useState(false);
  const [removerForaDaLista, setRemoverForaDaLista] = useState(true);
  const [zerarAparelhosForaDaLista, setZerarAparelhosForaDaLista] = useState(true);
  const [rodando, setRodando] = useState<"dry" | "real" | "">("");
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [foiDry, setFoiDry] = useState(false);

  const totalColado = useMemo(() => {
    try { return parseItens(texto).length; } catch { return 0; }
  }, [texto]);

  async function executar(dryRun: boolean) {
    setErro("");
    let itens: Item[];
    try {
      itens = parseItens(texto);
    } catch (e: any) {
      setErro(e?.message || "Não consegui ler os itens colados.");
      return;
    }
    if (!itens.length) { setErro("Cole os itens em JSON ou CSV antes de continuar."); return; }
    if (!dryRun && !window.confirm(`Importar de verdade ${itens.length} itens${storeName ? ` na loja ${storeName}` : ""}? A planilha passa a ser a verdade do estoque de aparelhos.`)) return;
    setRodando(dryRun ? "dry" : "real");
    try {
      const { data } = await api.post("/clients/estoque/importar-planilha", {
        storeId: storeId || undefined,
        criarProdutos,
        removerForaDaLista,
        zerarAparelhosForaDaLista,
        dryRun,
        itens,
      });
      setResultado(data || {});
      setFoiDry(dryRun);
    } catch (e: any) {
      const p = parseError(e);
      setErro(p.message || p.friend || "Não consegui importar agora.");
    } finally {
      setRodando("");
    }
  }

  const listas: Array<[string, string]> = [
    ["produtosCriados", "Produtos criados"],
    ["naoImportados", "Não importados"],
    ["invalidos", "Inválidos"],
    ["duplicadosNaPlanilha", "Duplicados na planilha"],
    ["aparelhosZerados", "Aparelhos zerados"],
    ["ajustesEstoque", "Ajustes de estoque"],
    ["erros", "Erros"],
  ];

  return (
    <CadastroShell>
      <div style={{ maxWidth: 980, margin: "0 auto", padding: 16, color: "#1a1511" }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: "8px 0 4px" }}>Importar planilha estoque</h1>
        <p style={{ margin: "0 0 16px", color: "#5c5245" }}>
          Cole os itens em JSON ou CSV (modelo, cor, gb, condicao, bateria, imei, precoCompra, precoVenda).
          {storeName ? <> Loja aberta: <strong>{storeName}</strong>.</> : null} Simule antes de importar de verdade.
        </p>

        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={EXEMPLO}
          rows={14}
          style={{ width: "100%", boxSizing: "border-box", border: "1px solid #cfc6b8", borderRadius: 12, padding: 12, background: "#fffdf8", fontFamily: "monospace", fontSize: 13 }}
        />
        <div style={{ margin: "6px 0 14px", color: "#5c5245" }}>{totalColado} itens lidos</div>

        <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
          <label><input type="checkbox" checked={criarProdutos} onChange={(e) => setCriarProdutos(e.target.checked)} /> Criar produto que não existe</label>
          <label><input type="checkbox" checked={removerForaDaLista} onChange={(e) => setRemoverForaDaLista(e.target.checked)} /> Remover IMEI livre fora da lista (vendido fica)</label>
          <label><input type="checkbox" checked={zerarAparelhosForaDaLista} onChange={(e) => setZerarAparelhosForaDaLista(e.target.checked)} /> Zerar aparelhos fora da lista (acessórios ficam)</label>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" disabled={!!rodando} onClick={() => executar(true)} style={{ padding: "12px 18px", borderRadius: 999, border: "1px solid #8a6d1f", background: "#fffdf8", color: "#8a6d1f", fontWeight: 800 }}>
            {rodando === "dry" ? "Simulando..." : "Simular (dryRun)"}
          </button>
          <button type="button" disabled={!!rodando} onClick={() => executar(false)} style={{ padding: "12px 18px", borderRadius: 999, border: "none", background: "#8a6d1f", color: "#fff", fontWeight: 800 }}>
            {rodando === "real" ? "Importando..." : "Importar de verdade"}
          </button>
        </div>

        {erro ? <div style={{ marginTop: 16, padding: 12, borderRadius: 12, background: "#fdecec", color: "#8b1a1a" }}>{erro}</div> : null}

        {resultado ? (
          <div style={{ marginTop: 20, padding: 16, borderRadius: 16, border: "1px solid #cfc6b8", background: "#fffdf8" }}>
            <h2 style={{ margin: "0 0 12px", fontSize: 18, fontWeight: 800 }}>{foiDry ? "Resultado da simulação" : "Importação concluída"}</h2>
            {textoPrecoLojas(resultado.lojasPreco) ? (
              <p style={{ margin: "0 0 12px", fontWeight: 800 }}>{textoPrecoLojas(resultado.lojasPreco)}</p>
            ) : null}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
              {CONTADORES.map(([chave, rotulo]) => (
                <div key={chave} style={{ padding: 12, borderRadius: 12, background: "#f4f1ea" }}>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{valorContador(resultado[chave])}</div>
                  <div style={{ color: "#5c5245", fontSize: 13 }}>{rotulo}</div>
                </div>
              ))}
            </div>
            {listas.map(([chave, rotulo]) => {
              const v = resultado[chave];
              const n = Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0;
              if (!n) return null;
              return (
                <details key={chave} style={{ marginTop: 12 }}>
                  <summary style={{ fontWeight: 700, cursor: "pointer" }}>{rotulo}: {n}</summary>
                  <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 12, background: "#f4f1ea", padding: 12, borderRadius: 12 }}>{JSON.stringify(v, null, 2)}</pre>
                </details>
              );
            })}
            {resultado.estoqueFinal !== undefined ? (
              <details style={{ marginTop: 12 }}>
                <summary style={{ fontWeight: 700, cursor: "pointer" }}>Estoque final</summary>
                <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 12, background: "#f4f1ea", padding: 12, borderRadius: 12 }}>{JSON.stringify(resultado.estoqueFinal, null, 2)}</pre>
              </details>
            ) : null}
          </div>
        ) : null}
      </div>
    </CadastroShell>
  );
}
