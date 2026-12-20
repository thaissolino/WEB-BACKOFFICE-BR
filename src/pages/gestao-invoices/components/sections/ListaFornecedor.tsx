import { startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { formatMoneyRs } from "../../../client/cadastros/produtos/types";

export type ItemLista = { cor: string; preco: number | null };
export type BlocoLista = { secao: "lacrados" | "cpo" | "seminovos" | "outros"; modelo: string; itens: ItemLista[] };
export type ListaFornecedorDados = { lugar: string; quando: string; blocos: BlocoLista[]; moeda?: "usd" | "brl" };
export type ProdutoVinculo = { id: string; name: string; code: string; category?: string; lojaName?: string };

function semAcento(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function resumoModelo(modelo: string) {
  const base = semAcento(modelo)
    .replace(/\biphones?\b/g, " ")
    .replace(/\bapple\b/g, " ")
    .replace(/\b17\s+e\b/g, "17e")
    .replace(/\b16\s+e\b/g, "16e")
    .replace(/\be-?sim\b/g, " ")
    .replace(/\be\s*sims?\b/g, " ")
    .replace(/\bamerican[oa]s?\b/g, " ")
    .replace(/\bindian[oa]s?\b/g, " ")
    .replace(/\banatel\b/g, " ")
    .replace(/\b\d*chips?\b/g, " ")
    .replace(/\bchipi\b/g, " ")
    .replace(/\bfisic[oa]s?\b/g, " ")
    .replace(/\b\d*virtuals?\b/g, " ")
    .replace(/\blla\b/g, " ")
    .replace(/[()]/g, " ")
    .replace(/\bpromax\b/g, "pro max")
    .replace(/(\d+)\s*gb\b/g, "$1gb")
    .replace(/(\d+)\s*g\b/g, "$1gb")
    .replace(/(\d+)\s*tb\b/g, "$1tb")
    .replace(/\s+/g, " ")
    .trim();
  const capacidade = (base.match(/\d+(?:gb|tb)/) || [""])[0];
  const relogio = /\bwatch\b/.test(base)
    ? [
        /\bultra\s*(\d)\b/.test(base) ? `ultra ${base.match(/\bultra\s*(\d)\b/)?.[1]}` : /\bultra\b/.test(base) ? "ultra" : "",
        /\b(?:series|serie|s)\s*(\d{1,2})\b/.test(base) ? `series ${base.match(/\b(?:series|serie|s)\s*(\d{1,2})\b/)?.[1]}` : "",
        /\bse\b/.test(base) ? "se" : "",
        base.match(/\b(3\d|4\d)\s*mm\b/)?.[1] || "",
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  const chip = base.match(/\b(m[1-9](?:\s*(?:pro|max|ultra))?|a1[0-9][a-z]?)\b/)?.[1] || "";
  const geracao = relogio || base.match(/\b1[1-8]e?\b/)?.[0] || chip;
  const familia = base.match(/\b(iphone|ipad|imac|macbook|airpods|watch)\b/)?.[0] || "";
  const linha = /\bduo\b/.test(base)
    ? "duo"
    : /\bpro max\b/.test(base)
      ? "pro max"
      : /\bmini\b/.test(base)
        ? "mini"
        : /\bpro\b/.test(base)
          ? "pro"
          : /\bplus\b/.test(base)
            ? "plus"
            : /\bair\b/.test(base)
              ? "air"
              : "";
  const ativado = /\bativado\b/.test(base) ? "ativado" : "";
  const cpo = /\bcpo\b/.test(base) ? "cpo" : "";
  const resumo = `${familia} ${geracao} ${linha} ${capacidade} ${ativado} ${cpo}`.replace(/\s+/g, " ").trim();
  return geracao || familia ? resumo : semAcento(modelo);
}

export function blocoExcluido(excluidos: Set<string>, lugar: string, modelo: string, secao: string) {
  const base = chaveModeloLista(lugar, modelo);
  if (excluidos.has(`${base}|${secao}`)) return true;
  if (secao === "lacrados") return false;
  return excluidos.has(base);
}

export function chaveModeloLista(lugar: string, modelo: string) {
  return `${semAcento(lugar)}|${resumoModelo(modelo)}`;
}

export function migrarChaveVinculo(chave: string) {
  const [lugar, modelo, cor, secao] = chave.split("|");
  if (!lugar || !modelo) return chave;
  const resumo = resumoModelo(modelo);
  if (!cor) return `${lugar}|${resumo}`;
  return `${lugar}|${resumo}|${cor}${secao ? `|${secao}` : ""}`;
}

export function chaveItemLista(lugar: string, modelo: string, cor: string, secao: string) {
  return `${chaveModeloLista(lugar, modelo)}|${semAcento(cor)}|${secao}`;
}

type IndiceBusca = {
  id: string;
  code: string;
  name: string;
  codigo: string;
  tokens: string[];
  seminovo: boolean;
  mix: boolean;
};

function montarIndiceBusca(produtos: ProdutoVinculo[]): IndiceBusca[] {
  return produtos.map((item) => {
    const texto = `${item.name} ${item.lojaName || ""} ${item.category || ""}`;
    return {
      id: item.id,
      code: item.code,
      name: item.name,
      codigo: semAcento(item.code || ""),
      tokens: tokensDeBusca(texto),
      seminovo: semAcento(texto).includes("seminovo"),
      mix: /(^|\s)mix$/i.test(item.name.trim()),
    };
  });
}

function buscarVinculo(indice: IndiceBusca[], termo: string, seminovos: boolean, lacrado: boolean) {
  const pedidos = tokensDeBusca(termo);
  if (!pedidos.length) return [];
  const pedidosSet = new Set(pedidos);
  if (pedidosSet.has("watch")) return ranquearRelogio(indice, pedidos, seminovos, lacrado);
  const achados: { item: IndiceBusca; nota: number; folga: number }[] = [];
  for (const item of indice) {
    const confere = pedidos.every((pedido) => pedido === item.codigo || item.tokens.some((token) => tokenConfere(pedido, token)));
    if (!confere) continue;
    const nota = lacrado && item.seminovo ? 1 : seminovos && !item.seminovo ? 1 : 0;
    const folga = ["max", "plus", "mini", "air", "ultra"].filter((palavra) => item.tokens.includes(palavra) && !pedidosSet.has(palavra)).length;
    achados.push({ item, nota, folga });
  }
  achados.sort((a, b) => a.nota - b.nota || Number(a.item.mix) - Number(b.item.mix) || a.folga - b.folga || a.item.name.localeCompare(b.item.name, "pt-BR"));
  return achados.slice(0, 8).map((entrada) => entrada.item);
}

function BuscaVinculo({
  inicial,
  indice,
  seminovos,
  lacrado,
  onEscolher,
  onFechar,
}: {
  inicial: string;
  indice: IndiceBusca[];
  seminovos: boolean;
  lacrado: boolean;
  onEscolher: (produto: IndiceBusca) => void;
  onFechar: () => void;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const [termo, setTermo] = useState(inicial);
  const [caixa, setCaixa] = useState({ top: 0, left: 0, width: 280 });
  const sugestoes = useMemo(() => buscarVinculo(indice, termo, seminovos, lacrado), [indice, termo, seminovos, lacrado]);

  useEffect(() => {
    function tecla(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onFechar();
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  useLayoutEffect(() => {
    function lugar() {
      const el = campo.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const proxima = { top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 280) };
      setCaixa((atual) => (atual.top === proxima.top && atual.left === proxima.left && atual.width === proxima.width ? atual : proxima));
    }
    lugar();
    window.addEventListener("resize", lugar);
    window.addEventListener("scroll", lugar, true);
    return () => {
      window.removeEventListener("resize", lugar);
      window.removeEventListener("scroll", lugar, true);
    };
  }, [sugestoes.length]);

  return (
    <>
      <input
        ref={campo}
        value={termo}
        onChange={(event) => setTermo(event.target.value)}
        placeholder="Nome do produto no estoque"
        className="w-full rounded-md border border-gray-300 bg-white p-1"
        autoFocus
      />
      {createPortal(
        <ul className="lf-picker-list" style={{ top: caixa.top, left: caixa.left, width: caixa.width }}>
          {sugestoes.map((produto) => (
            <li key={produto.id}>
              <button
                type="button"
                className="lf-picker-hit"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onEscolher(produto)}
              >
                <span className="lf-picker-code">{produto.code || "—"}</span>
                <span>{produto.name}</span>
              </button>
            </li>
          ))}
          {sugestoes.length === 0 ? <li className="lf-picker-empty">Nenhum produto</li> : null}
        </ul>,
        document.body,
      )}
    </>
  );
}

function ranquearRelogio(indice: IndiceBusca[], pedidos: string[], seminovos: boolean, lacrado: boolean) {
  const ruido = new Set(["apple", "watch", "series", "serie", "gps", "cellular", "cell", "mm", "lacrado", "lacrados"]);
  const numeros = pedidos.filter((pedido) => /^\d+$/.test(pedido));
  const serie = numeros.find((numero) => Number(numero) >= 1 && Number(numero) <= 20) || "";
  const tamanho = numeros.find((numero) => Number(numero) >= 38 && Number(numero) <= 49) || "";
  const ultra = pedidos.includes("ultra");
  const se = pedidos.includes("se");
  const cores = pedidos.filter((pedido) => !ruido.has(pedido) && pedido !== serie && pedido !== tamanho && pedido !== "ultra" && pedido !== "se");
  const pontos = indice.filter((item) => item.tokens.includes("watch")).map((item) => {
    let nota = 0;
    if (serie && item.tokens.includes(serie)) nota += 5;
    if (tamanho && item.tokens.includes(tamanho)) nota += 4;
    if (ultra && item.tokens.includes("ultra")) nota += 5;
    if (ultra && !item.tokens.includes("ultra")) nota -= 3;
    if (!ultra && item.tokens.includes("ultra")) nota -= 2;
    if (se && item.tokens.includes("se")) nota += 4;
    for (const cor of cores) {
      if (item.tokens.some((token) => tokenConfere(cor, token))) nota += 2;
    }
    if (lacrado && item.seminovo) nota -= 1;
    if (seminovos && !item.seminovo) nota -= 1;
    return { item, nota };
  });
  pontos.sort((a, b) => b.nota - a.nota || a.item.name.localeCompare(b.item.name, "pt-BR"));
  const comNota = pontos.filter((ponto) => ponto.nota > 0);
  return (comNota.length ? comNota : pontos).slice(0, 8).map((ponto) => ponto.item);
}

function textoDeBusca(texto: string) {
  return semAcento(texto)
    .replace(/(\d+)\s*mm\b/g, "$1")
    .replace(/series(\d{1,2})\b/g, "series $1")
    .replace(/\bs(\d{1,2})\b/g, "series $1")
    .replace(/\brelogios?\b/g, "watch")
    .replace(/\bsmartwatch\b/g, "watch")
    .replace(/\bserie\b/g, "series")
    .replace(/\bblack\b/g, "preto")
    .replace(/\bmidnight\b/g, "meia noite")
    .replace(/\bwhite\b/g, "branco")
    .replace(/\bsilver\b/g, "prata")
    .replace(/\bgold\b/g, "dourado")
    .replace(/\bstarlight\b/g, "estelar");
}

function tokensDeBusca(texto: string) {
  return textoDeBusca(texto)
    .replace(/(\d+)\s*(gb|tb|g)\b/g, (_, numero: string, unidade: string) => `${numero}${unidade === "g" ? "gb" : unidade}`)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function tokenConfere(pedido: string, token: string) {
  if (pedido === token) return true;
  if (/^\d+$/.test(pedido)) return token === `${pedido}gb` || token === `${pedido}tb`;
  if (/^\d+(gb|tb)$/.test(pedido)) return false;
  return token.startsWith(pedido);
}

const PALAVRA_SEM_COR = /^(sem|com|entrada|troca|ativado|ativados|nao|poucas?|pecas?|unidades?|saldo|lacrado|lacrados|cpo|grade|as|is)$/;

export function linhaSemCor(cor: string) {
  const texto = semAcento(cor);
  if (!texto || texto === "sem cor" || texto === "unico") return true;
  const palavras = texto.split(" ").filter(Boolean);
  return palavras.length > 0 && palavras.every((palavra) => PALAVRA_SEM_COR.test(palavra));
}

function corDeBusca(cor: string) {
  if (linhaSemCor(cor)) return "";
  return cor.trim();
}

function dicaBusca(modelo: string, cor: string) {
  const base = semAcento(modelo).replace(/[()*]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
  const corUtil = corDeBusca(cor);
  if (/\b(macbook|ipad|imac|airpods|watch|mac\s*mini)\b/.test(base)) {
    const semTela = base.replace(/\b1[1-6]\b(?!\s*(gb|tb))/g, " ").replace(/\bs(\d{1,2})\b/g, "series $1");
    return `${semTela} ${corUtil}`.replace(/\s+/g, " ").trim();
  }
  const semMarca = base.replace(/\b(iphones?|lacrados?)\b/g, " ").replace(/\s+/g, " ").trim();
  const geracao = semMarca.match(/\b1[1-8]e?\b/)?.[0] || "";
  const capacidade = (semMarca.match(/\d+\s*(?:gb|tb)/) || [""])[0].replace(/\s+/g, "");
  const linha = /\bpro max\b/.test(semMarca) ? "pro max" : /\bpro\b/.test(semMarca) ? "pro" : /\bair\b/.test(semMarca) ? "air" : /\bplus\b/.test(semMarca) ? "plus" : /\bmini\b/.test(semMarca) ? "mini" : "";
  const usados = new Set(`${geracao} ${linha} ${capacidade}`.split(/\s+/).filter(Boolean));
  const extras = semMarca.split(" ").filter((token) => token && !usados.has(token) && !/^\d+(gb|tb)$/.test(token));
  const marca = /\biphones?\b/.test(base) ? "iphone" : "";
  return `${marca} ${geracao} ${linha} ${extras.join(" ")} ${capacidade} ${corUtil}`.replace(/\s+/g, " ").trim();
}

const FORNECEDORES = [
  { nome: "Fire cell", chave: "fire cel" },
  { nome: "MB Shop", chave: "mb shop" },
  { nome: "Ny-cell", chave: "ny-cell" },
  { nome: "HD Eletrônicos", chave: "hd eletr" },
  { nome: "Tm Natach 2", chave: "tm natach" },
] as const;

const FORNECEDORES_PY = [
  { nome: "Nissei", chave: "nissei" },
  { nome: "Mega Eletrônicos", chave: "mega" },
  { nome: "Cellshop", chave: "cellshop" },
  { nome: "Mario Cell", chave: "mario" },
  { nome: "Mundo do Celular", chave: "mundo" },
] as const;

const GRUPOS_FORNECEDOR = [
  { titulo: "São Paulo", itens: FORNECEDORES },
  { titulo: "Paraguai", itens: FORNECEDORES_PY },
] as const;

export function ehIphone(modelo: string) {
  const base = semAcento(modelo);
  if (/\b(realme|poco|xiaomi|redmi|notes?)\b/.test(base)) return false;
  return /\biphones?\b/.test(base);
}

export function modeloAtivado(modelo: string) {
  const base = semAcento(modelo);
  if (/\bnao\s+ativados?\b/.test(base)) return false;
  return /\bativados?\b/.test(base);
}

export function corMarcadorAtivado(cor: string) {
  const base = semAcento(cor).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  if (/\bnao\s+ativados?\b/.test(base)) return false;
  return base === "ativado" || base === "ativados";
}

export function blocoAtivado(bloco: { modelo: string; itens: { cor: string; preco?: number | null }[] }) {
  if (modeloAtivado(bloco.modelo)) return true;
  return bloco.itens.some((item) => corMarcadorAtivado(item.cor) && item.preco == null);
}

function nomeVisivel(modelo: string) {
  const semMarca = modelo.replace(/^\s*iphones?\s+/i, "").trim();
  const base = semAcento(semMarca);
  if (/\b(macbooks?|ipads?|imacs?|airpods?|watch|mac\s*mini)\b/.test(base)) return semMarca;
  return modelo;
}

function soIphones(blocos: BlocoLista[]) {
  return blocos.filter((bloco) => {
    const base = semAcento(bloco.modelo);
    if (/\b(realme|poco|xiaomi|redmi|notes?)\b/.test(base)) return false;
    return /\b(iphones?|ipads?|macbooks?|imacs?|airpods?|watch|mac\s*mini)\b/.test(base);
  });
}

const ORDEM_CATEGORIA = ["iPhone", "iPad", "MacBook", "iMac", "Mac mini", "Apple Watch", "AirPods", "Outros"];

function categoriaDoModelo(modelo: string) {
  const base = semAcento(modelo);
  if (/\bwatch\b/.test(base)) return "Apple Watch";
  if (/\bmacbooks?\b/.test(base)) return "MacBook";
  if (/\bmac\s*mini\b/.test(base)) return "Mac mini";
  if (/\bimacs?\b/.test(base)) return "iMac";
  if (/\bipads?\b/.test(base)) return "iPad";
  if (/\bairpods?\b/.test(base)) return "AirPods";
  if (/\biphones?\b/.test(base)) return "iPhone";
  return "Outros";
}

function corDeTipo(cor: string) {
  const base = semAcento(cor).replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!base) return false;
  return base.split(" ").every((palavra) => /^(gradea?|asis|as|is|a+)$/.test(palavra));
}

function juntarCores(itens: ItemLista[]) {
  const saida: ItemLista[] = [];
  for (const item of itens) {
    if (corDeTipo(item.cor)) continue;
    if (linhaSemCor(item.cor) && item.preco != null) {
      const anterior = saida[saida.length - 1];
      if (anterior && anterior.preco == null && !linhaSemCor(anterior.cor)) {
        anterior.preco = item.preco;
        continue;
      }
    }
    const cor = semAcento(item.cor);
    const ja = saida.find((atual) => semAcento(atual.cor) === cor);
    if (!ja) saida.push({ ...item });
    else if (item.preco != null) ja.preco = item.preco;
  }
  return saida;
}

function juntarBlocos(blocos: BlocoLista[]) {
  const ordem: BlocoLista[] = [];
  const indice = new Map<string, number>();
  for (const bloco of blocos) {
    const id = `${bloco.secao}|${semAcento(bloco.modelo)}`;
    const pos = indice.get(id);
    if (pos == null) {
      indice.set(id, ordem.length);
      ordem.push({ ...bloco, itens: juntarCores(bloco.itens) });
      continue;
    }
    const destino = ordem[pos];
    for (const item of bloco.itens) {
      if (corDeTipo(item.cor)) continue;
      const cor = semAcento(item.cor);
      const ja = destino.itens.find((atual) => semAcento(atual.cor) === cor);
      if (!ja) destino.itens.push({ ...item });
      else if (item.preco != null) ja.preco = item.preco;
    }
  }
  return ordem;
}

function chaveDoCard(lugar: string, bloco: BlocoLista) {
  return `${chaveModeloLista(lugar, bloco.modelo)}|${bloco.secao}|${bloco.modelo}`;
}

function chavesDoBloco(lugar: string, modelo: string, secao: string) {
  const base = chaveModeloLista(lugar, modelo);
  const chaves = [`${base}|${secao}`];
  if (secao !== "lacrados") chaves.push(base);
  return chaves;
}

function coresDoBloco(bloco: BlocoLista) {
  return bloco.itens.filter((item) => item.cor && item.cor !== "único" && !corDeTipo(item.cor) && !(corMarcadorAtivado(item.cor) && item.preco == null));
}

function corMarcada(fora: Set<string>, lugar: string, bloco: BlocoLista, cor: string, temVinculo: boolean) {
  if (temVinculo) return false;
  if (fora.has(chaveItemLista(lugar, bloco.modelo, cor, bloco.secao))) return true;
  return blocoExcluido(fora, lugar, bloco.modelo, bloco.secao);
}

function ajusteDaCor(fora: Set<string>, lugar: string, bloco: BlocoLista, cor: string, quererFora: boolean) {
  const item = chaveItemLista(lugar, bloco.modelo, cor, bloco.secao);
  const herdadas = chavesDoBloco(lugar, bloco.modelo, bloco.secao).filter((chave) => fora.has(chave));
  const outras = coresDoBloco(bloco)
    .filter((entrada) => semAcento(entrada.cor) !== semAcento(cor))
    .map((entrada) => chaveItemLista(lugar, bloco.modelo, entrada.cor, bloco.secao));
  if (herdadas.length) {
    const por = outras.filter((chave) => !fora.has(chave));
    if (quererFora) por.push(item);
    return { tirar: [...herdadas, item], por };
  }
  if (quererFora) return { tirar: [] as string[], por: fora.has(item) ? [] : [item] };
  return { tirar: fora.has(item) ? [item] : [], por: [] as string[] };
}

function fornecedorDaLista(lugar: string) {
  const base = semAcento(lugar).replace(/-/g, " ");
  const sp = FORNECEDORES.find((fornecedor) => base.includes(semAcento(fornecedor.chave).replace(/-/g, " ")));
  if (sp) return sp.nome;
  return FORNECEDORES_PY.find((fornecedor) => base.includes(semAcento(fornecedor.chave)))?.nome || "";
}

function textoPreco(preco: number | null, moeda?: "usd" | "brl") {
  if (preco == null) return "não vende";
  if (moeda === "usd") return `US$ ${preco.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return formatMoneyRs(preco);
}

const ROTULO_SECAO: Record<BlocoLista["secao"], string> = {
  lacrados: "Lacrado",
  cpo: "CPO",
  seminovos: "Seminovo",
  outros: "Outros",
};

type Filtro = "vincular" | "completa" | "concluidos" | "excluidos";

const NOMES_FORNECEDOR = new Set<string>([...FORNECEDORES, ...FORNECEDORES_PY].map((item) => item.nome));

function fornecedorDaUrl(valor: string | null) {
  if (valor && NOMES_FORNECEDOR.has(valor)) return valor;
  return FORNECEDORES[0].nome;
}

function filtroDaUrl(valor: string | null): Filtro {
  if (valor === "vincular" || valor === "completa" || valor === "concluidos" || valor === "excluidos") return valor;
  return "vincular";
}

function linhaNoFiltro(filtro: Filtro, linha: { excluida: boolean; ligada: boolean; pendente: boolean }) {
  if (filtro === "excluidos") return linha.excluida;
  if (filtro === "concluidos") return linha.ligada;
  if (filtro === "vincular") return linha.pendente;
  return !linha.ligada;
}

type Props = {
  listas: ListaFornecedorDados[];
  produtos: ProdutoVinculo[];
  excluidos: string[];
  vinculos: Record<string, string>;
  casar: (modelo: string, cor: string, secao: BlocoLista["secao"]) => ProdutoVinculo | null;
  onExcluir: (tirar: string[], por: string[]) => void;
  onVincular: (chave: string, produtoId: string | null) => void;
};

export function ListaFornecedor({ listas, produtos, excluidos, vinculos, casar, onExcluir, onVincular }: Props) {
  const [, setSearchParams] = useSearchParams();
  const [fornecedor, setFornecedor] = useState<string>(() => fornecedorDaUrl(new URLSearchParams(window.location.search).get("lista")));
  const [filtro, setFiltro] = useState<Filtro>(() => filtroDaUrl(new URLSearchParams(window.location.search).get("filtro")));
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState("");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const fora = useMemo(() => new Set(excluidos), [excluidos]);
  const listasUnicas = useMemo(
    () => listas.map((lista) => ({ ...lista, blocos: juntarBlocos(lista.blocos) })),
    [listas],
  );
  const indiceBusca = useMemo(() => montarIndiceBusca(produtos), [produtos]);
  const produtoPorId = useMemo(() => new Map(produtos.map((item) => [item.id, item])), [produtos]);

  const termoBusca = busca.trim().toLocaleLowerCase("pt-BR");

  function classificar(lugar: string, bloco: BlocoLista, cor: string, preco: number | null) {
    const chave = chaveItemLista(lugar, bloco.modelo, cor, bloco.secao);
    const manual = produtoPorId.get(vinculos[chave]);
    const excluida = corMarcada(fora, lugar, bloco, cor, Boolean(manual));
    const automatico =
      preco == null || manual || excluida || bloco.secao === "cpo" || blocoAtivado(bloco)
        ? undefined
        : casar(bloco.modelo, cor, bloco.secao);
    const ligada = Boolean(manual || automatico);
    const pendente = !ligada && !excluida && preco != null;
    return { chave, manual, automatico, excluida, ligada, pendente };
  }

  const visiveis = useMemo(() => {
    const chaves: string[] = [];
    for (const lista of listasUnicas) {
      if (fornecedorDaLista(lista.lugar) !== fornecedor) continue;
      for (const bloco of soIphones(lista.blocos)) {
        if (termoBusca && !`${bloco.modelo} ${bloco.itens.map((item) => item.cor).join(" ")}`.toLocaleLowerCase("pt-BR").includes(termoBusca)) continue;
        for (const item of coresDoBloco(bloco)) {
          const linha = classificar(lista.lugar, bloco, item.cor, item.preco);
          if (linhaNoFiltro(filtro, linha)) chaves.push(linha.chave);
        }
      }
    }
    return chaves;
  }, [listasUnicas, fornecedor, fora, termoBusca, filtro, vinculos, casar, produtoPorId]);

  useEffect(() => {
    setSelecionados([]);
    setAberto("");
  }, [fornecedor, filtro]);

  const marcados = selecionados.filter((chave) => visiveis.includes(chave));
  const todosMarcados = visiveis.length > 0 && marcados.length === visiveis.length;

  function marcarVisiveis() {
    setSelecionados(todosMarcados ? [] : visiveis);
  }

  function aplicarSelecao(quererFora: boolean) {
    if (marcados.length === 0) return;
    const alvo = new Set(marcados);
    const tirar = new Set<string>();
    const por = new Set<string>();
    for (const lista of listasUnicas) {
      for (const bloco of soIphones(lista.blocos)) {
        const cores = coresDoBloco(bloco);
        const chaves = cores.map((item) => chaveItemLista(lista.lugar, bloco.modelo, item.cor, bloco.secao));
        if (!chaves.some((chave) => alvo.has(chave))) continue;
        const herdadas = chavesDoBloco(lista.lugar, bloco.modelo, bloco.secao).filter((chave) => fora.has(chave));
        herdadas.forEach((chave) => tirar.add(chave));
        for (const chave of chaves) {
          const marcada = herdadas.length > 0 || fora.has(chave);
          const ficaFora = alvo.has(chave) ? quererFora : marcada;
          if (ficaFora) por.add(chave);
          else if (fora.has(chave)) tirar.add(chave);
        }
      }
    }
    onExcluir([...tirar], [...por].filter((chave) => !tirar.has(chave)));
    setSelecionados([]);
  }

  function gravarLista(mudancas: Record<string, string | null>) {
    setSearchParams((atual) => {
      const params = new URLSearchParams(atual);
      for (const [chave, valor] of Object.entries(mudancas)) {
        if (valor) params.set(chave, valor);
        else params.delete(chave);
      }
      return params;
    }, { replace: true });
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 border-b border-gray-200 pb-3">
        {GRUPOS_FORNECEDOR.map((grupo) => (
          <div key={grupo.titulo} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="w-24 text-xs font-semibold uppercase tracking-wide text-gray-400">{grupo.titulo}</span>
            {grupo.itens.map((item) => (
              <button
                key={item.nome}
                type="button"
                onClick={() => {
                  startTransition(() => setFornecedor(item.nome));
                  gravarLista({ lista: item.nome === FORNECEDORES[0].nome ? null : item.nome });
                }}
                className={`pb-1 text-base font-semibold ${fornecedor === item.nome ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
              >
                {item.nome}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="mb-4 text-sm text-gray-600">
        iPhones da {fornecedor}. A cor vinculada sai desta lista e fica em Concluídos. A que não trabalham fica em Não trabalhamos.
      </p>
      <div className="mb-4 flex flex-wrap gap-2">
        {(
            [
            ["vincular", "Falta vincular"],
            ["excluidos", "Não trabalhamos"],
            ["completa", "Lista completa"],
            ["concluidos", "Concluídos"],
          ] as const
        ).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setFiltro(id);
              gravarLista({ filtro: id === "vincular" ? null : id });
            }}
            className={`rounded-full px-3 py-1 text-sm ${filtro === id ? "bg-blue-700 text-white" : "bg-gray-100 text-gray-600"}`}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <input
        value={busca}
        onChange={(event) => setBusca(event.target.value)}
        placeholder="Buscar na lista do fornecedor..."
        className="mb-4 w-full rounded-md border border-gray-300 p-2"
      />
      {visiveis.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2 text-gray-700">
            <input type="checkbox" checked={todosMarcados} onChange={marcarVisiveis} />
            Selecionar os desta lista
          </label>
          {marcados.length > 0 ? (
            <>
              <span className="text-gray-500">{marcados.length} selecionado(s)</span>
              {filtro === "excluidos" ? (
                <button type="button" onClick={() => aplicarSelecao(false)} className="rounded-md bg-blue-700 px-3 py-1 text-white">
                  Trabalhamos com estes
                </button>
              ) : (
                <button type="button" onClick={() => aplicarSelecao(true)} className="rounded-md bg-blue-700 px-3 py-1 text-white">
                  Não trabalhamos
                </button>
              )}
              <button type="button" onClick={() => setSelecionados([])} className="text-blue-700">
                Limpar
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {listasUnicas.filter((lista) => fornecedorDaLista(lista.lugar) === fornecedor).length === 0 ? (
        <p className="text-sm text-gray-500">A lista de hoje da {fornecedor} ainda não chegou.</p>
      ) : null}
      {listasUnicas.filter((lista) => fornecedorDaLista(lista.lugar) === fornecedor).map((lista) => (
        <section key={`${lista.lugar}-${lista.quando}`} className="mb-6">
          <h3 className="mb-3 text-base font-semibold text-gray-800">
            {lista.lugar}
            {lista.quando ? <span className="ml-2 text-sm font-normal text-gray-500">{lista.quando}</span> : null}
          </h3>
          <div className="space-y-5">
            {(() => {
              const preparados = soIphones(lista.blocos).flatMap((bloco) => {
                if (termoBusca && !`${bloco.modelo} ${bloco.itens.map((item) => item.cor).join(" ")}`.toLocaleLowerCase("pt-BR").includes(termoBusca)) return [];
                const linhas = coresDoBloco(bloco)
                  .map((item) => ({ item, ...classificar(lista.lugar, bloco, item.cor, item.preco) }))
                  .filter((linha) => linhaNoFiltro(filtro, linha));
                return linhas.length ? [{ bloco, linhas }] : [];
              });
              const grupos = filtro === "excluidos"
                ? ORDEM_CATEGORIA.map((nome) => ({ nome, itens: preparados.filter((item) => categoriaDoModelo(item.bloco.modelo) === nome) })).filter((grupo) => grupo.itens.length)
                : [{ nome: "", itens: preparados }];
              return grupos.map((grupo) => (
                <div key={grupo.nome || "ordem"} className="space-y-3">
                  {grupo.nome ? <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{grupo.nome}</h4> : null}
                  {grupo.itens.map(({ bloco, linhas }) => {
              const chavesCard = linhas.map((linha) => linha.chave);
              const cardMarcado = chavesCard.every((chave) => selecionados.includes(chave));
              return (
                <article key={chaveDoCard(lista.lugar, bloco)} className="rounded-xl border border-gray-200">
                  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-3 py-2">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={cardMarcado}
                        onChange={() => {
                          setSelecionados((atual) =>
                            cardMarcado ? atual.filter((chave) => !chavesCard.includes(chave)) : [...new Set([...atual, ...chavesCard])],
                          );
                        }}
                      />
                      <span>
                        <span className="mr-2 text-xs font-semibold uppercase text-gray-400">{blocoAtivado(bloco) ? "Ativado" : ROTULO_SECAO[bloco.secao]}</span>
                        <span className="font-medium text-gray-800">{nomeVisivel(bloco.modelo)}</span>
                      </span>
                    </label>
                  </header>
                  <table className="min-w-full text-sm">
                    <tbody>
                      {linhas.map((linha, indiceLinha) => {
                        const chaveLinha = linha.chave;
                        const chaveAberta = `${chaveLinha}|${indiceLinha}`;
                        const ligado = linha.manual || linha.automatico;
                        const abrir = () => setAberto(chaveAberta);
                        const marcar = (quererFora: boolean) => {
                          const ajuste = ajusteDaCor(fora, lista.lugar, bloco, linha.item.cor, quererFora);
                          startTransition(() => {
                            if (ajuste.tirar.length || ajuste.por.length) onExcluir(ajuste.tirar, ajuste.por);
                            if (quererFora && linha.manual) onVincular(linha.chave, null);
                          });
                        };
                        return (
                          <tr key={chaveAberta} className="border-t border-gray-50">
                            <td className="px-3 py-2 capitalize text-gray-800">{linhaSemCor(linha.item.cor) ? "Sem cor" : linha.item.cor}</td>
                            <td className="px-3 py-2 text-center tabular-nums text-gray-700">
                              {textoPreco(linha.item.preco, lista.moeda)}
                            </td>
                            <td className="px-3 py-2 text-left">
                              {aberto === chaveAberta ? (
                                <BuscaVinculo
                                  inicial={dicaBusca(bloco.modelo, linha.item.cor)}
                                  indice={indiceBusca}
                                  seminovos={bloco.secao === "seminovos"}
                                  lacrado={bloco.secao === "lacrados" && !blocoAtivado(bloco)}
                                  onEscolher={(produto) => {
                                    setAberto("");
                                    const ajuste = ajusteDaCor(fora, lista.lugar, bloco, linha.item.cor, false);
                                    startTransition(() => {
                                      if (ajuste.tirar.length || ajuste.por.length) onExcluir(ajuste.tirar, ajuste.por);
                                      onVincular(linha.chave, produto.id);
                                    });
                                  }}
                                  onFechar={() => setAberto("")}
                                />
                              ) : ligado && linhaSemCor(linha.item.cor) ? (
                                <span className="text-gray-700">
                                  Nas cores do modelo
                                  <button type="button" className="ml-2 text-xs text-blue-700" onClick={abrir}>
                                    trocar
                                  </button>
                                </span>
                              ) : ligado ? (
                                <span className="text-gray-700">
                                  {linha.manual ? "Vinculado: " : "No estoque: "}
                                  <span className="font-medium">{ligado.name}</span>
                                  <button type="button" className="ml-2 text-xs text-blue-700" onClick={abrir}>
                                    trocar
                                  </button>
                                  {linha.manual ? (
                                    <button type="button" className="ml-2 text-xs text-blue-700" onClick={() => onVincular(linha.chave, null)}>
                                      desfazer
                                    </button>
                                  ) : null}
                                </span>
                              ) : (
                                <button type="button" className="text-blue-700" onClick={abrir}>
                                  Vincular
                                </button>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => marcar(!linha.excluida)}
                                className="rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-600"
                              >
                                {linha.excluida ? "Trabalhamos com este" : "Não trabalhamos"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </article>
                  );
                  })}
                </div>
              ));
            })()}
          </div>
        </section>
      ))}
    </div>
  );
}
