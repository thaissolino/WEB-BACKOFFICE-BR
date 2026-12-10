import { startTransition, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../../../services/api";
import { loadProductCategories, openCategoryRank, slugifyCategory, toFlatOptions } from "../../../client/cadastros/produtos/categoryModel";
import { formatMoneyBr, moneyWidthCh } from "../../../client/cadastros/produtos/types";
import {
  blocoExcluido,
  chaveItemLista,
  ListaFornecedor,
  migrarChaveVinculo,
  modeloAtivado,
  ehIphone,
  type ListaFornecedorDados,
} from "./ListaFornecedor";

/** Colunas na ordem pedida. A chave casa com o nome do grupo no WhatsApp. */
const LISTAS_SP = [
  { nome: "Fire cell", chave: "fire cel" },
  { nome: "MB Shop", chave: "mb shop" },
  { nome: "Ny-cell", chave: "ny-cell" },
  { nome: "HD Eletrônicos", chave: "hd eletron" },
  { nome: "Tm Natach 2", chave: "tm natach" },
] as const;

/** As cinco lojas do Paraguai, na ordem pedida. A chave casa com o nome no site. */
const LOJAS_PY = [
  { nome: "Nissei", chaves: ["nissei"] },
  { nome: "Mega Eletrônicos", chaves: ["mega"] },
  { nome: "Cellshop", chaves: ["cellshop", "celshop"] },
  { nome: "Mario Cell", chaves: ["mario"] },
  { nome: "Mundo do Celular", chaves: ["mundo do celular", "mundo celular", "mundocelular"] },
] as const;

function listasDasLojasPy(painel: PainelParaguai): ListaFornecedorDados[] {
  return LOJAS_PY.map((coluna) => {
    const blocos: ListaFornecedorDados["blocos"] = [];
    for (const modelo of painel.modelos || []) {
      const itens: ListaFornecedorDados["blocos"][number]["itens"] = [];
      for (const cor of modelo.cores || []) {
        if (!cor.cor) continue;
        const nomeCor = semAcento(cor.cor) === "sem cor" ? "Cor não identificada" : cor.cor;
        let preco: number | null = null;
        for (const loja of cor.lojas || []) {
          const base = semAcento(loja.loja);
          const junto = base.replace(/\s+/g, "");
          const casa = coluna.chaves.some((chave) => base.includes(chave) || junto.includes(chave.replace(/\s+/g, "")));
          if (!casa || !Number.isFinite(loja.preco)) continue;
          if (preco == null || loja.preco < preco) preco = loja.preco;
        }
        if (preco != null) itens.push({ cor: nomeCor, preco });
      }
      if (!itens.length) continue;
      const nome = modelo.modelo.trim();
      blocos.push({ secao: "lacrados", modelo: /^iphone\b/i.test(nome) ? nome : `iPhone ${nome}`, itens });
    }
    return { lugar: coluna.nome, quando: "", blocos, moeda: "usd" };
  });
}

const MODELOS = [
  "18 pro max 2tb",
  "18 pro max 1tb",
  "18 pro max 512gb",
  "18 pro max 256gb",
  "17 pro max 2tb",
  "17 pro max 1tb",
  "17 pro max 512gb",
  "17 pro max 256gb",
  "18 pro 512gb",
  "18 pro 256gb",
  "17 pro 1tb",
  "17 pro 512gb",
  "17 pro 256gb",
  "17 air 256gb",
  "17e 256gb",
  "17 e 256gb",
  "watch ultra 4",
  "17 256gb",
  "16 pro max 1tb",
  "16 pro max 512gb",
  "16 pro max 256gb",
  "16 pro 1tb",
  "16 pro 512gb",
  "16 pro 256gb",
  "16 pro 128gb",
  "16 plus 256gb",
  "16 plus 128gb",
  "16e 128gb",
  "16 256gb",
  "16 128gb",
  "15 pro max 1tb",
  "15 pro max 512gb",
  "15 pro max 256gb",
  "15 pro 1tb",
  "15 pro 512gb",
  "15 pro 256gb",
  "15 pro 128gb",
  "15 plus 256gb",
  "15 plus 128gb",
  "15 256gb",
  "15 128gb",
  "14 pro max 1tb",
  "14 pro max 512gb",
  "14 pro max 256gb",
  "14 pro max 128gb",
  "14 pro 1tb",
  "14 pro 512gb",
  "14 pro 256gb",
  "14 pro 128gb",
  "14 plus 256gb",
  "14 plus 128gb",
  "14 256gb",
  "14 128gb",
  "13 pro max 1tb",
  "13 pro max 512gb",
  "13 pro max 256gb",
  "13 pro max 128gb",
  "13 pro 1tb",
  "13 pro 512gb",
  "13 pro 256gb",
  "13 pro 128gb",
  "13 mini 256gb",
  "13 mini 128gb",
  "13 256gb",
  "13 128gb",
  "12 pro max 256gb",
  "12 pro max 128gb",
  "12 pro 256gb",
  "12 pro 128gb",
  "12 mini 128gb",
  "12 256gb",
  "12 128gb",
  "duo 512gb",
  "duo 256gb",
];

const CORES: [string, string][] = [
  ["titanio natural", "titânio natural"],
  ["titanio preto", "titânio preto"],
  ["titanio branco", "titânio branco"],
  ["titanio azul", "titânio azul"],
  ["titanio deserto", "titânio deserto"],
  ["laranja cosmico", "laranja"],
  ["preto espacial", "preto"],
  ["branco estelar", "branco"],
  ["meia noite", "meia-noite"],
  ["ultramarino", "ultramarino"],
  ["ultramarine", "ultramarino"],
  ["verde azulado", "verde"],
  ["verde agua", "verde"],
  ["mist blue", "azul"],
  ["glacier", "azul"],
  ["burgundy", "bordô"],
  ["bordo", "bordô"],
  ["vinho", "bordô"],
  ["grafite", "grafite"],
  ["deserto", "deserto"],
  ["laranja", "laranja"],
  ["amarelo", "amarelo"],
  ["dourado", "dourado"],
  ["vermelho", "vermelho"],
  ["silver", "prata"],
  ["prata", "prata"],
  ["branco", "branco"],
  ["preto", "preto"],
  ["salvia", "verde"],
  ["sage", "verde"],
  ["verde", "verde"],
  ["teal", "verde"],
  ["green", "verde"],
  ["lavender", "roxo"],
  ["lavanda", "roxo"],
  ["roxo", "roxo"],
  ["rosa", "rosa"],
  ["glacial", "azul"],
  ["clacier", "azul"],
  ["night sky", "night sky"],
  ["ceu noturno", "night sky"],
  ["lavander", "roxo"],
  ["lilas", "roxo"],
  ["burgandy", "bordô"],
  ["burgu", "bordô"],
  ["prateado", "prata"],
  ["negro", "preto"],
  ["cosmica", "laranja"],
  ["blue", "azul"],
  ["black", "preto"],
  ["white", "branco"],
  ["pink", "rosa"],
  ["rose", "rosa"],
  ["yellow", "amarelo"],
  ["purple", "roxo"],
  ["orange", "laranja"],
  ["gold", "dourado"],
  ["azul", "azul"],
  ["natural", "titânio natural"],
];

function semAcento(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function chaveModelo(texto: string) {
  return semAcento(texto)
    .replace(/[()*·•|*.]/g, " ")
    .replace(/promax/g, "pro max")
    .replace(/(\d)(pro|plus|mini|air)\b/g, "$1 $2")
    .replace(/\biphones?(?=\d)/g, "iphone ")
    .replace(/\bapple\b/g, " ")
    .replace(/\biphones?\b/g, " ")
    .replace(/\b17\s+e\b/g, "17e")
    .replace(/\b16\s+e\b/g, "16e")
    .replace(/\b\d*chips?\b/g, " ")
    .replace(/\bchipi\b/g, " ")
    .replace(/\bfisic[oa]s?\b/g, " ")
    .replace(/\b\d*virtuals?\b/g, " ")
    .replace(/\be\s*sims?\b/g, " ")
    .replace(/\besims?\b/g, " ")
    .replace(/\banatel\b/g, " ")
    .replace(/\bindian[oa]s?\b/g, " ")
    .replace(/\bamerican[oa]s?\b/g, " ")
    .replace(/\bjapones\b/g, " ")
    .replace(/\b(ll|lla)\b/g, " ")
    .replace(/(\d+)\s*g(?:b)?\b/g, "$1gb")
    .replace(/(\d+)\s*tb\b/g, "$1tb")
    .replace(/gb\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bordaPalavra(texto: string, inicio: number, fim: number) {
  const antes = inicio > 0 ? texto[inicio - 1] : " ";
  const depois = fim < texto.length ? texto[fim] : " ";
  return !/[a-z0-9]/.test(antes) && !/[a-z0-9]/.test(depois);
}

function modeloDoNome(nome: string) {
  if (/\b(realme|poco|xiaomi|redmi|notes?)\b/.test(semAcento(nome))) return null;
  const base = chaveModelo(nome);
  const modelo = [...MODELOS]
    .sort((a, b) => chaveModelo(b).length - chaveModelo(a).length)
    .find((item) => {
      const alvo = chaveModelo(item);
      let desde = 0;
      while (desde < base.length) {
        const indice = base.indexOf(alvo, desde);
        if (indice < 0) return false;
        if (bordaPalavra(base, indice, indice + alvo.length)) return true;
        desde = indice + 1;
      }
      return false;
    });
  if (modelo) return modelo;
  if (/\bultra 4\b/.test(base)) return "watch ultra 4";
  return null;
}

function corDoNome(nome: string) {
  const texto = semAcento(nome);
  const aliases = [...CORES].sort((a, b) => b[0].length - a[0].length);
  for (const [alias, cor] of aliases) {
    let desde = 0;
    while (desde < texto.length) {
      const indice = texto.indexOf(alias, desde);
      if (indice < 0) break;
      if (bordaPalavra(texto, indice, indice + alias.length)) return cor;
      desde = indice + 1;
    }
  }
  return null;
}

function identificar(nome: string) {
  const produto = modeloDoNome(nome);
  const cor = corDoNome(nome);
  if (!produto || !cor) return null;
  return { produto, cor };
}

function coresAceitas(cor: string) {
  const base = semAcento(cor);
  const grupo = new Set<string>([cor, base]);
  if (cor === "branco" || cor === "prata" || base === "branco" || base === "prata") {
    grupo.add("branco");
    grupo.add("prata");
  }
  if (cor === "bordô" || base === "bordo") {
    grupo.add("bordô");
    grupo.add("vinho");
  }
  if (cor === "verde" || base === "verde") {
    grupo.add("verde");
    grupo.add("teal");
    grupo.add("green");
  }
  for (const [alias, canon] of CORES) {
    if (canon === cor || semAcento(canon) === base) grupo.add(canon);
    if (alias === base) grupo.add(canon);
  }
  return [...grupo];
}

function nomeDoProduto(produto: Catalogo) {
  return [produto.name, produto.lojaName].filter((parte) => parte && parte.trim()).join(" ");
}

function ehSeminovo(produto: Catalogo) {
  return semAcento(`${produto.category || ""} ${nomeDoProduto(produto)}`).includes("seminovo");
}

function foraDaListaSeminovo(produto: Catalogo) {
  const nome = semAcento(nomeDoProduto(produto)).replace(/\s+/g, " ").trim();
  if (/\btestando\b/.test(nome)) return true;
  if (/(^|\s)mix$/.test(nome)) return true;
  if (nome === "seminovo 12 128gb azul" || nome === "seminovo 12 256gb roxo") return true;
  return false;
}

function mesmaLinha(listaModelo: string, nomeProduto: string) {
  const alvo = modeloDoNome(listaModelo);
  const deles = modeloDoNome(nomeProduto);
  if (!alvo || deles !== alvo) return false;
  const extra = ["plus", "pro", "max", "mini", "air"];
  const lista = chaveModelo(listaModelo);
  const produto = chaveModelo(nomeProduto);
  for (const palavra of extra) {
    if (new RegExp(`\\b${palavra}\\b`).test(produto) !== new RegExp(`\\b${palavra}\\b`).test(lista)) return false;
  }
  if (/\b16e\b/.test(produto) !== /\b16e\b/.test(lista)) return false;
  if (/\b17e\b/.test(produto) !== /\b17e\b/.test(lista)) return false;
  return true;
}

function posicaoCategoria(nome: string) {
  const slug = slugifyCategory(nome);
  if (slug.includes("seminovo")) return 1;
  if (slug.includes("novo")) return 0;
  const aberta = openCategoryRank("", nome);
  if (aberta >= 0) return 10 + aberta;
  if (nome === "Sem categoria") return 1000;
  return 100;
}

function listaDoLugar(lugar: string) {
  const base = semAcento(lugar);
  return LISTAS_SP.find((lista) => base.includes(semAcento(lista.chave)))?.nome || "";
}

function diaDe(valor: string) {
  const brasileiro = valor.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (brasileiro) return `${brasileiro[3]}-${brasileiro[2]}-${brasileiro[1]}`;
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "";
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${data.getFullYear()}-${mes}-${dia}`;
}

function diaDeHoje() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function minutoEmSaoPaulo() {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const hora = Number(partes.find((parte) => parte.type === "hour")?.value || 0);
  const minuto = Number(partes.find((parte) => parte.type === "minute")?.value || 0);
  return hora * 60 + minuto;
}

function listasDoDiaProntas(listas: ListaFornecedorDados[], hoje: string) {
  const nomes = new Set(listas.filter((lista) => diaDe(lista.quando) === hoje).map((lista) => listaDoLugar(lista.lugar)).filter(Boolean));
  return LISTAS_SP.every((lista) => nomes.has(lista.nome));
}

type CotacaoBruta = { produto: string; cor: string; preco: number; lugar: string };

function encaixar(produtos: Catalogo[], brutas: CotacaoBruta[]): Cotacao[] {
  const porProduto = new Map<string, CotacaoBruta[]>();
  for (const item of brutas) {
    if (!Number.isFinite(item.preco)) continue;
    const lista = porProduto.get(item.produto);
    if (lista) lista.push(item);
    else porProduto.set(item.produto, [item]);
  }
  const saida: Cotacao[] = [];
  for (const produto of produtos) {
    if (ehSeminovo(produto)) continue;
    const id = identificar(nomeDoProduto(produto));
    if (!id) continue;
    const candidatos = porProduto.get(id.produto);
    if (!candidatos) continue;
    const cores = coresAceitas(id.cor);
    for (const item of candidatos) {
      if (!cores.includes(item.cor)) continue;
      const lista = listaDoLugar(item.lugar);
      if (!lista) continue;
      saida.push({ produtoId: produto.id, lista, preco: item.preco });
    }
  }
  return saida;
}

type Catalogo = {
  id: string;
  name: string;
  code: string;
  category?: string;
  lojaName?: string;
  salePrice?: number;
  stockQuantity?: number;
  custoMedio?: number | null;
};

type Cotacao = {
  produtoId: string;
  lista: string;
  preco: number;
};

type PreferenciaLista = {
  excluidos: string[];
  vinculos: Record<string, string>;
};

const PREFERENCIA_VAZIA: PreferenciaLista = { excluidos: [], vinculos: {} };

function exclusaoSeminovo17(chave: string) {
  const partes = chave.split("|");
  const modelo = partes[1] || "";
  if (!/^17(?:e| pro max| pro| air)? \d/.test(modelo)) return false;
  if (partes.length === 2) return true;
  return partes[partes.length - 1] === "seminovos";
}

function lerPreferencia(): PreferenciaLista {
  try {
    const salvo = JSON.parse(localStorage.getItem("@gestorvix:lista-vinculos") || "");
    const excluidos = Array.isArray(salvo?.excluidos)
      ? [...new Set(salvo.excluidos.filter((item: unknown) => typeof item === "string").map((item: string) => migrarChaveVinculo(item)))]
          .filter((chave) => !exclusaoSeminovo17(chave))
      : [];
    const vinculos: Record<string, string> = {};
    if (salvo?.vinculos && typeof salvo.vinculos === "object") {
      for (const [chave, produtoId] of Object.entries(salvo.vinculos as Record<string, unknown>)) {
        if (typeof produtoId === "string") vinculos[migrarChaveVinculo(chave)] = produtoId;
      }
    }
    const preferencia = { excluidos, vinculos };
    localStorage.setItem("@gestorvix:lista-vinculos", JSON.stringify(preferencia));
    return preferencia;
  } catch {
    return PREFERENCIA_VAZIA;
  }
}

function produtoDaLista(produtos: Catalogo[], modelo: string, cor: string, secao?: string) {
  const escolhidos = produtosDaLista(produtos, modelo, cor, secao);
  return escolhidos[0] || null;
}

const indicePorProdutos = new WeakMap<Catalogo[], Map<string, Catalogo[]>>();

function indiceCatalogo(produtos: Catalogo[]) {
  const ja = indicePorProdutos.get(produtos);
  if (ja) return ja;
  const mapa = new Map<string, Catalogo[]>();
  for (const produto of produtos) {
    const modelo = modeloDoNome(nomeDoProduto(produto));
    if (!modelo) continue;
    const chave = chaveModelo(modelo);
    const lista = mapa.get(chave) || [];
    lista.push(produto);
    mapa.set(chave, lista);
  }
  indicePorProdutos.set(produtos, mapa);
  return mapa;
}

function produtosDaLista(produtos: Catalogo[], modelo: string, cor: string, secao?: string) {
  const corAlvo = corDoNome(cor) || corDoNome(`${modelo} ${cor}`);
  if (!corAlvo) return [];
  const aceitas = new Set(coresAceitas(corAlvo).map((item) => semAcento(item)));
  const chave = modeloDoNome(modelo);
  const base = chave ? indiceCatalogo(produtos).get(chaveModelo(chave)) || [] : produtos;
  const candidatos = base.filter((produto) => {
    if (!mesmaLinha(modelo, nomeDoProduto(produto))) return false;
    const deles = corDoNome(nomeDoProduto(produto));
    return !!deles && aceitas.has(semAcento(deles));
  });
  if (secao === "seminovos") return candidatos.filter((produto) => ehSeminovo(produto));
  const novos = candidatos.filter((produto) => !ehSeminovo(produto));
  if (secao === "lacrados") return novos.length ? novos : [];
  return novos;
}

function montarCotacoes(
  produtos: Catalogo[],
  brutas: CotacaoBruta[],
  listas: ListaFornecedorDados[],
  preferencia: PreferenciaLista,
): Cotacao[] {
  const oficiais = new Set(
    listas
      .filter((lista) => lista.blocos.some((bloco) => bloco.itens.some((item) => item.preco != null)))
      .map((lista) => listaDoLugar(lista.lugar))
      .filter(Boolean),
  );
  const saida = encaixar(
    produtos,
    brutas.filter((item) => !oficiais.has(listaDoLugar(item.lugar))),
  );
  const fora = new Set(preferencia.excluidos);
  for (const lista of listas) {
    const nome = listaDoLugar(lista.lugar);
    if (!nome) continue;
    for (const bloco of lista.blocos) {
      if (!ehIphone(bloco.modelo)) continue;
      const excluidoBloco = blocoExcluido(fora, lista.lugar, bloco.modelo, bloco.secao);
      for (const item of bloco.itens) {
        if (item.preco == null) continue;
        const chaveItem = chaveItemLista(lista.lugar, bloco.modelo, item.cor, bloco.secao);
        const manual = preferencia.vinculos[chaveItem];
        const corFora = Boolean(!manual && (fora.has(chaveItem) || excluidoBloco));
        if (corFora) continue;
        if (bloco.secao === "cpo" || modeloAtivado(bloco.modelo)) {
          if (manual) saida.push({ produtoId: manual, lista: nome, preco: item.preco });
          continue;
        }
        const automaticos = produtosDaLista(produtos, bloco.modelo, item.cor, bloco.secao);
        const ligados = new Set(automaticos.map((produto) => produto.id));
        if (manual && !ligados.has(manual)) {
          const apontado = produtos.find((produto) => produto.id === manual);
          const seminovoRuim = Boolean(
            apontado && ((bloco.secao === "seminovos" && !ehSeminovo(apontado)) || (bloco.secao !== "seminovos" && ehSeminovo(apontado))),
          );
          if (apontado && !seminovoRuim) saida.push({ produtoId: manual, lista: nome, preco: item.preco });
        }
        for (const produto of automaticos) {
          saida.push({ produtoId: produto.id, lista: nome, preco: item.preco });
        }
      }
    }
  }
  const jaTem = new Set(saida.map((item) => `${item.produtoId}|${item.lista}`));
  for (const extra of encaixar(
    produtos,
    brutas.filter((item) => oficiais.has(listaDoLugar(item.lugar))),
  )) {
    const chave = `${extra.produtoId}|${extra.lista}`;
    if (jaTem.has(chave)) continue;
    jaTem.add(chave);
    saida.push(extra);
  }
  return saida;
}

function dolar(valor: number) {
  return `US$ ${formatMoneyBr(valor)}`;
}

function larguraDinheiro(valores: Array<number | null | undefined>) {
  return `${moneyWidthCh(valores)}ch`;
}

function CelulaDinheiro({ valor, cifra, largura }: { valor: number | null | undefined; cifra: string; largura?: string }) {
  if (valor == null || !Number.isFinite(valor)) return <>—</>;
  return (
    <span className="gestao-prod-money" style={largura ? ({ "--money-ch": largura } as CSSProperties) : undefined}>
      <span className="gestao-prod-rs">{cifra}</span>
      <span>{formatMoneyBr(valor)}</span>
    </span>
  );
}

const FRETE_PARAGUAI = "@gestorvix:frete-paraguai";

function lerFreteParaguai() {
  const salvo = Number(String(localStorage.getItem(FRETE_PARAGUAI) || "").replace(",", "."));
  return Number.isFinite(salvo) && salvo >= 0 ? salvo : 6;
}

function freteDoPreco(preco: number, percentual: number) {
  return preco * (percentual / 100);
}

function cotacaoDolar(valor: number) {
  return `R$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

async function arquivoJson(url: string) {
  const resposta = await fetch(`${url}?t=${Date.now()}`);
  return resposta.ok ? resposta.json() : null;
}

type LojaParaguai = { loja: string; preco: number };
type ModeloParaguai = { modelo: string; ofertas: number; cores: { cor: string; lojas: LojaParaguai[] }[] };
type PainelParaguai = { atualizadoEm?: string; fechadas?: boolean; modelos?: ModeloParaguai[] };

async function carregarPainel() {
  try {
    const { data } = await api.get("/backoffice/painel-precos");
    const melhores = data?.melhores;
    const listas = data?.listas;
    const paraguaiApi = data?.paraguai;
    const paraguai = Array.isArray(paraguaiApi?.modelos)
      ? paraguaiApi
      : (await arquivoJson("/paraguai-precos.json")) || { modelos: [] };
    if (Array.isArray(melhores?.cotacoes) || Array.isArray(listas?.listas) || Array.isArray(paraguai?.modelos)) {
      return {
        melhores: melhores || { cotacoes: [] },
        listas: listas || { listas: [] },
        paraguai,
      };
    }
  } catch {
    /* o arquivo local cobre enquanto o servidor ainda não tem a lista */
  }
  const [melhores, listas, paraguai] = await Promise.all([
    arquivoJson("/melhores-precos.json"),
    arquivoJson("/listas-fornecedor.json"),
    arquivoJson("/paraguai-precos.json"),
  ]);
  return {
    melhores: melhores || { cotacoes: [] },
    listas: listas || { listas: [] },
    paraguai: paraguai || { modelos: [] },
  };
}

const CACHE_PAINEL = "gv-melhores-precos";

type CachePainel = {
  produtos: Catalogo[];
  brutas: CotacaoBruta[];
  listas: ListaFornecedorDados[];
  paraguai: PainelParaguai;
  paraguaiEm: string;
  listasFechadas: boolean;
  atualizadoEm: string;
  precosEm: string;
};

type PainelCarregado = {
  melhores?: { cotacoes?: CotacaoBruta[]; atualizadoEm?: string };
  listas?: { listas?: ListaFornecedorDados[]; atualizadoEm?: string; fechadas?: boolean };
  paraguai?: PainelParaguai;
};

function lerCachePainel(): CachePainel | null {
  try {
    const cru = localStorage.getItem(CACHE_PAINEL) || sessionStorage.getItem(CACHE_PAINEL);
    if (!cru) return null;
    const json = JSON.parse(cru) as CachePainel;
    if (!Array.isArray(json?.produtos) || !Array.isArray(json?.listas)) return null;
    return json;
  } catch {
    return null;
  }
}

let gravacaoDoPainel = 0;
function gravarCachePainel(cache: CachePainel) {
  window.clearTimeout(gravacaoDoPainel);
  gravacaoDoPainel = window.setTimeout(() => {
    try {
      const texto = JSON.stringify(cache);
      if (texto.length > 4_000_000) return;
      localStorage.setItem(CACHE_PAINEL, texto);
    } catch {
      /* a tela segue com os preços que já carregou */
    }
  }, 800);
}

function extrairPainel(painel: PainelCarregado) {
  const precosRes = painel.melhores;
  const listasRes = painel.listas;
  return {
    brutas: Array.isArray(precosRes?.cotacoes) ? precosRes.cotacoes : [],
    listas: Array.isArray(listasRes?.listas) ? listasRes.listas : [],
    paraguai: painel.paraguai && Array.isArray(painel.paraguai.modelos) ? painel.paraguai : { modelos: [] },
    paraguaiEm: typeof painel.paraguai?.atualizadoEm === "string" ? painel.paraguai.atualizadoEm : "",
    listasFechadas: listasRes?.fechadas === true,
    atualizadoEm: typeof listasRes?.atualizadoEm === "string" ? listasRes.atualizadoEm : typeof precosRes?.atualizadoEm === "string" ? precosRes.atualizadoEm : "",
    precosEm: typeof precosRes?.atualizadoEm === "string" ? precosRes.atualizadoEm : "",
  };
}

function mesmoCatalogo(atual: Catalogo[], lista: Catalogo[]) {
  if (atual.length !== lista.length) return false;
  for (let i = 0; i < atual.length; i += 1) {
    const antes = atual[i];
    const depois = lista[i];
    if (antes.id !== depois.id || antes.name !== depois.name || antes.category !== depois.category) return false;
    if (Number(antes.stockQuantity) !== Number(depois.stockQuantity)) return false;
    const custoAntes = antes.custoMedio == null ? null : Number(antes.custoMedio);
    const custoDepois = depois.custoMedio == null ? null : Number(depois.custoMedio);
    if (custoAntes !== custoDepois) return false;
  }
  return true;
}

type VisaoPrecos = "estoque" | "fornecedor" | "paraguai";

function visaoDaUrl(valor: string | null): VisaoPrecos {
  if (valor === "lista" || valor === "fornecedor") return "fornecedor";
  if (valor === "paraguai") return "paraguai";
  return "estoque";
}

function visaoNaUrl(visao: VisaoPrecos) {
  if (visao === "fornecedor") return "lista";
  if (visao === "paraguai") return "paraguai";
  return null;
}

export function MelhoresPrecos() {
  const [, setSearchParams] = useSearchParams();
  const [cacheInicial] = useState<CachePainel | null>(null);
  const [produtos, setProdutos] = useState<Catalogo[]>(cacheInicial?.produtos || []);
  const [ordemCategorias, setOrdemCategorias] = useState<string[]>([]);
  const [brutas, setBrutas] = useState<CotacaoBruta[]>(cacheInicial?.brutas || []);
  const [listas, setListas] = useState<ListaFornecedorDados[]>(cacheInicial?.listas || []);
  const [preferencia, setPreferencia] = useState<PreferenciaLista>(lerPreferencia);
  const [atualizadoEm, setAtualizadoEm] = useState(cacheInicial?.atualizadoEm || "");
  const [precosEm, setPrecosEm] = useState(cacheInicial?.precosEm || "");
  const [listasFechadas, setListasFechadas] = useState(cacheInicial?.listasFechadas === true);
  const [visao, setVisao] = useState<VisaoPrecos>(() => visaoDaUrl(new URLSearchParams(window.location.search).get("visao")));
  const [paraguai, setParaguai] = useState<PainelParaguai>(cacheInicial?.paraguai || { modelos: [] });
  const [paraguaiEm, setParaguaiEm] = useState(cacheInicial?.paraguaiEm || "");
  const [categoriaAtiva, setCategoriaAtiva] = useState(() => new URLSearchParams(window.location.search).get("cat") || "");
  const [busca, setBusca] = useState("");
  const [painelLido, setPainelLido] = useState(() => Array.isArray(cacheInicial?.listas));
  const [erro, setErro] = useState("");
  const pacoteRef = useRef<CachePainel | null>(cacheInicial);
  const [dolarHoje, setDolarHoje] = useState<number | null>(null);
  const [fretePercentual, setFretePercentual] = useState(lerFreteParaguai);
  const [freteTexto, setFreteTexto] = useState(() => String(lerFreteParaguai()).replace(".", ","));
  const [editandoFrete, setEditandoFrete] = useState(false);
  const freteCampo = useRef<HTMLInputElement>(null);

  const receberPainel = useRef<(painel: PainelCarregado) => void>(() => undefined);
  receberPainel.current = (painel) => {
    const extraido = extrairPainel(painel);
    const atual = pacoteRef.current;
    setPainelLido(true);
    if (
      atual &&
      atual.atualizadoEm === extraido.atualizadoEm &&
      atual.precosEm === extraido.precosEm &&
      atual.paraguaiEm === extraido.paraguaiEm &&
      atual.listasFechadas === extraido.listasFechadas
    ) {
      return;
    }
    const proximo: CachePainel = {
      produtos: atual?.produtos || [],
      ...extraido,
    };
    pacoteRef.current = proximo;
    gravarCachePainel(proximo);
    startTransition(() => {
      setBrutas(extraido.brutas);
      setListas(extraido.listas);
      setParaguai(extraido.paraguai);
      setParaguaiEm(extraido.paraguaiEm);
      setListasFechadas(extraido.listasFechadas);
      setAtualizadoEm(extraido.atualizadoEm);
      setPrecosEm(extraido.precosEm);
    });
  };

  const receberProdutos = useRef<(lista: Catalogo[]) => void>(() => undefined);
  receberProdutos.current = (lista) => {
    const atual = pacoteRef.current?.produtos || [];
    if (mesmoCatalogo(atual, lista)) return;
    const base = pacoteRef.current;
    const proximo: CachePainel = {
      produtos: lista,
      brutas: base?.brutas || [],
      listas: base?.listas || [],
      paraguai: base?.paraguai || { modelos: [] },
      paraguaiEm: base?.paraguaiEm || "",
      listasFechadas: base?.listasFechadas === true,
      atualizadoEm: base?.atualizadoEm || "",
      precosEm: base?.precosEm || "",
    };
    pacoteRef.current = proximo;
    gravarCachePainel(proximo);
    startTransition(() => setProdutos(lista));
  };

  useEffect(() => {
    let cancel = false;
    const cache = lerCachePainel();
    if (cache) {
      pacoteRef.current = cache;
      startTransition(() => {
        setProdutos(cache.produtos);
        setBrutas(cache.brutas);
        setListas(cache.listas);
        setParaguai(cache.paraguai || { modelos: [] });
        setParaguaiEm(cache.paraguaiEm || "");
        setListasFechadas(cache.listasFechadas === true);
        setAtualizadoEm(cache.atualizadoEm || "");
        setPrecosEm(cache.precosEm || "");
        setPainelLido(true);
      });
    }
    loadProductCategories()
      .then((categorias) => {
        if (!cancel) setOrdemCategorias(toFlatOptions(categorias).map((item) => item.label));
      })
      .catch(() => undefined);
    carregarPainel()
      .then((painel) => {
        if (!cancel) receberPainel.current(painel);
      })
      .catch(() => undefined);
    api
      .get("/clients/products", { params: { ativo: "true", painel: "1" } })
      .then((produtosRes) => {
        if (cancel) return;
        const lista = ((Array.isArray(produtosRes.data) ? produtosRes.data : produtosRes.data?.products || []) as Catalogo[]).filter(
          (item) => item?.name || item?.lojaName
        );
        receberProdutos.current(lista);
      })
      .catch(() => {
        if (!cancel && (pacoteRef.current?.produtos.length || 0) === 0) setErro("Não foi possível carregar os produtos.");
      });
    return () => {
      cancel = true;
    };
  }, []);

  const hoje = diaDeHoje();
  const listasProntas = minutoEmSaoPaulo() >= 12 * 60 && (listasFechadas || listasDoDiaProntas(listas, hoje));

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      carregarPainel()
        .then((painel) => receberPainel.current(painel))
        .catch(() => undefined);
    }, 60_000);
    const estoque = window.setInterval(() => {
      if (document.hidden) return;
      api
        .get("/clients/products", { params: { ativo: "true", painel: "1" } })
        .then((produtosRes) => {
          const lista = ((Array.isArray(produtosRes.data) ? produtosRes.data : produtosRes.data?.products || []) as Catalogo[]).filter(
            (item) => item?.name || item?.lojaName
          );
          receberProdutos.current(lista);
        })
        .catch(() => undefined);
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(estoque);
    };
  }, []);

  useEffect(() => {
    if (visao !== "paraguai") return;
    let cancel = false;
    async function lerDolar() {
      try {
        const resposta = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL");
        if (!resposta.ok) return;
        const json = await resposta.json();
        const valor = Number(json?.USDBRL?.bid);
        if (!cancel && Number.isFinite(valor) && valor > 0) setDolarHoje(valor);
      } catch {
        /* a cotação fica em branco até a próxima leitura */
      }
    }
    lerDolar();
    const timer = window.setInterval(lerDolar, 5 * 60 * 1000);
    return () => {
      cancel = true;
      window.clearInterval(timer);
    };
  }, [visao]);

  useEffect(() => {
    if (!editandoFrete) return;
    freteCampo.current?.focus();
    freteCampo.current?.select();
  }, [editandoFrete]);

  function mudarFrete(texto: string) {
    const limpo = texto.replace(/[^\d,.]/g, "").replace(".", ",");
    setFreteTexto(limpo);
    const valor = Number(limpo.replace(",", "."));
    if (limpo !== "" && Number.isFinite(valor) && valor >= 0) {
      setFretePercentual(valor);
      localStorage.setItem(FRETE_PARAGUAI, String(valor));
    }
  }

  function fecharFrete() {
    const valor = Number(freteTexto.replace(",", "."));
    if (freteTexto.trim() === "" || !Number.isFinite(valor) || valor < 0) {
      setFreteTexto(String(fretePercentual).replace(".", ","));
    }
    setEditandoFrete(false);
  }

  function gravarPreferencia(receita: (atual: PreferenciaLista) => PreferenciaLista) {
    setPreferencia((atual) => {
      const proxima = receita(atual);
      localStorage.setItem("@gestorvix:lista-vinculos", JSON.stringify(proxima));
      return proxima;
    });
  }

  const listasHoje = useMemo(() => listas.filter((lista) => diaDe(lista.quando) === hoje), [listas, hoje]);
  const listasParaguai = useMemo(() => listasDasLojasPy(paraguai), [paraguai]);
  const casar = useMemo(() => {
    const cache = new Map<string, Catalogo | null>();
    return (modelo: string, cor: string, secao?: string) => {
      const chave = `${modelo}|${cor}|${secao || ""}`;
      if (cache.has(chave)) return cache.get(chave) || null;
      const achado = produtoDaLista(produtos, modelo, cor, secao);
      cache.set(chave, achado);
      return achado;
    };
  }, [produtos]);
  const brutasHoje = useMemo(() => (diaDe(precosEm) === hoje ? brutas : []), [brutas, precosEm, hoje]);

  const abas = useMemo(() => {
    const rank = new Map(ordemCategorias.map((nome, index) => [nome.toLocaleLowerCase("pt-BR"), index]));
    const mapa = new Map<string, Catalogo[]>();
    for (const item of produtos) {
      const categoria = item.category?.trim() || "Sem categoria";
      const lista = mapa.get(categoria) || [];
      lista.push(item);
      mapa.set(categoria, lista);
    }
    return [...mapa.entries()]
      .sort((a, b) => {
        const esquerda = posicaoCategoria(a[0]);
        const direita = posicaoCategoria(b[0]);
        if (esquerda !== direita) return esquerda - direita;
        const ordemA = rank.get(a[0].toLocaleLowerCase("pt-BR"));
        const ordemB = rank.get(b[0].toLocaleLowerCase("pt-BR"));
        if (ordemA != null && ordemB != null && ordemA !== ordemB) return ordemA - ordemB;
        return a[0].localeCompare(b[0], "pt-BR", { sensitivity: "base" });
      })
      .map(([nome, lista]) => ({
        nome,
        itens: (slugifyCategory(nome).includes("seminovo") ? lista.filter((item) => !foraDaListaSeminovo(item)) : lista).sort((a, b) =>
          a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
        ),
      }));
  }, [produtos, ordemCategorias]);

  const categoriaSelecionada = abas.some((aba) => aba.nome === categoriaAtiva) ? categoriaAtiva : abas[0]?.nome || "";

  const linhas = useMemo(() => {
    const grupo = abas.find((aba) => aba.nome === categoriaSelecionada);
    if (!grupo) return [];
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    if (!termo) return grupo.itens;
    return grupo.itens.filter((item) => `${item.name} ${item.code}`.toLocaleLowerCase("pt-BR").includes(termo));
  }, [abas, categoriaSelecionada, busca]);

  const cotacoes = useMemo(
    () => (visao === "estoque" ? montarCotacoes(linhas, brutasHoje, listasHoje, preferencia) : []),
    [visao, linhas, brutasHoje, listasHoje, preferencia],
  );

  const precoDe = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const item of cotacoes) {
      const chave = `${item.produtoId}|${item.lista}`;
      const atual = mapa.get(chave);
      if (atual == null || item.preco < atual) mapa.set(chave, item.preco);
    }
    return mapa;
  }, [cotacoes]);

  const semPreco = linhas.filter((produto) => !LISTAS_SP.some((lista) => precoDe.has(`${produto.id}|${lista.nome}`))).length;
  const [limite, setLimite] = useState(80);
  const gradeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setLimite(80);
  }, [categoriaSelecionada, busca, visao]);
  function maisLinhas() {
    const el = gradeRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight < el.scrollHeight - 400) return;
    setLimite((atual) => atual + 80);
  }

  const larguraSp = useMemo(() => {
    const porLista: Record<string, string> = {};
    for (const lista of LISTAS_SP) {
      porLista[lista.nome] = larguraDinheiro(linhas.map((item) => precoDe.get(`${item.id}|${lista.nome}`)));
    }
    porLista.custo = larguraDinheiro(linhas.map((item) => (Number(item.stockQuantity) > 0 ? item.custoMedio : null)));
    porLista.melhor = larguraDinheiro(linhas.map((item) => {
      let menorValor: number | null = null;
      for (const lista of LISTAS_SP) {
        const preco = precoDe.get(`${item.id}|${lista.nome}`);
        if (preco == null) continue;
        if (menorValor == null || preco < menorValor) menorValor = preco;
      }
      return menorValor;
    }));
    return porLista;
  }, [linhas, precoDe]);

  const tabelaParaguai = useMemo(() => {
    const porChave = new Map<string, LojaParaguai[]>();
    for (const modelo of paraguai.modelos || []) {
      const chave = modeloDoNome(modelo.modelo);
      if (!chave) continue;
      for (const cor of modelo.cores) {
        if (!cor.cor || cor.cor === "sem cor" || !cor.lojas.length) continue;
        porChave.set(`${chave}|${semAcento(cor.cor)}`, cor.lojas);
      }
    }
    const linhasLojas = linhas.map((produto) => {
      const id = identificar(nomeDoProduto(produto));
      const lojas = (() => {
        if (!id) return [];
        const vistas = new Set<string>();
        for (const cor of [id.cor, ...coresAceitas(id.cor)]) {
          const chave = semAcento(cor);
          if (vistas.has(chave)) continue;
          vistas.add(chave);
          const achado = porChave.get(`${id.produto}|${chave}`);
          if (achado?.length) return achado;
        }
        return [];
      })();
      const precos = LOJAS_PY.map((coluna) => {
        let preco: number | null = null;
        for (const loja of lojas) {
          const base = semAcento(loja.loja);
          const junto = base.replace(/\s+/g, "");
          const casa = coluna.chaves.some((chave) => base.includes(chave) || junto.includes(chave.replace(/\s+/g, "")));
          if (!casa) continue;
          if (preco == null || loja.preco < preco) preco = loja.preco;
        }
        return { nome: coluna.nome, preco };
      });
      const ganhadora = precos.reduce<{ nome: string; preco: number } | null>((melhor, coluna) => {
        if (coluna.preco == null) return melhor;
        if (!melhor || coluna.preco < melhor.preco) return { nome: coluna.nome, preco: coluna.preco };
        return melhor;
      }, null);
      return { produto, precos, ganhadora };
    });
    return { linhasLojas, colunas: LOJAS_PY.map((coluna) => coluna.nome) };
  }, [paraguai, linhas]);

  const larguraPy = useMemo(() => {
    const porLoja: Record<string, string> = {};
    for (const nome of tabelaParaguai.colunas) {
      porLoja[nome] = larguraDinheiro(tabelaParaguai.linhasLojas.map((linha) => linha.precos.find((coluna) => coluna.nome === nome)?.preco));
    }
    porLoja.preco = larguraDinheiro(tabelaParaguai.linhasLojas.map((linha) => linha.ganhadora?.preco));
    porLoja.frete = larguraDinheiro(tabelaParaguai.linhasLojas.map((linha) => linha.ganhadora ? freteDoPreco(linha.ganhadora.preco, fretePercentual) : null));
    porLoja.dolar = larguraDinheiro(tabelaParaguai.linhasLojas.map((linha) => linha.ganhadora ? linha.ganhadora.preco + freteDoPreco(linha.ganhadora.preco, fretePercentual) : null));
    porLoja.real = larguraDinheiro(tabelaParaguai.linhasLojas.map((linha) => linha.ganhadora && dolarHoje != null ? (linha.ganhadora.preco + freteDoPreco(linha.ganhadora.preco, fretePercentual)) * dolarHoje : null));
    return porLoja;
  }, [tabelaParaguai, fretePercentual, dolarHoje]);

  function menor(produtoId: string) {
    let melhor: { lista: string; preco: number } | null = null;
    for (const lista of LISTAS_SP) {
      const preco = precoDe.get(`${produtoId}|${lista.nome}`);
      if (preco == null) continue;
      if (!melhor || preco < melhor.preco) melhor = { lista: lista.nome, preco };
    }
    return melhor;
  }

  function gravarTela(mudancas: Record<string, string | null>) {
    setSearchParams((atual) => {
      const params = new URLSearchParams(atual);
      for (const [chave, valor] of Object.entries(mudancas)) {
        if (valor) params.set(chave, valor);
        else params.delete(chave);
      }
      return params;
    }, { replace: true });
  }

  function escolherVisao(proxima: VisaoPrecos) {
    startTransition(() => {
      setVisao(proxima);
      gravarTela({ visao: visaoNaUrl(proxima) });
    });
  }

  function escolherCategoria(nome: string) {
    startTransition(() => {
      setCategoriaAtiva(nome);
      gravarTela({ cat: nome });
    });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2 border-b border-gray-200 pb-2">
        <button
          type="button"
          onClick={() => escolherVisao("estoque")}
          className={`pb-1 text-base font-semibold ${visao === "estoque" ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
        >
          Preços SP
        </button>
        <button
          type="button"
          onClick={() => escolherVisao("paraguai")}
          className={`pb-1 text-base font-semibold ${visao === "paraguai" ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
        >
          Preços Paraguai
        </button>
        <button
          type="button"
          onClick={() => escolherVisao("fornecedor")}
          className={`pb-1 text-base font-semibold ${visao === "fornecedor" ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
        >
          Lista do fornecedor
        </button>
      </div>
      {visao === "paraguai" ? (
        <div>
          <div className="sticky top-0 z-10 mb-4 flex flex-wrap gap-x-5 gap-y-2 border-b border-gray-200 bg-white pb-2">
            {abas.map((aba) => {
              const ativa = aba.nome === categoriaSelecionada;
              return (
                <button
                  key={aba.nome}
                  type="button"
                  onClick={() => escolherCategoria(aba.nome)}
                  className={`pb-1 text-base font-semibold ${ativa ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
                >
                  {aba.nome} ({aba.itens.length})
                </button>
              );
            })}
          </div>
          <p className="mb-4 text-sm text-gray-600">
            {paraguai.modelos?.length
              ? `Preço em dólar, nos mesmos produtos. ${paraguai.fechadas ? "Lista do dia encerrada." : "O motor atualiza das 8h às 13h."} ${tabelaParaguai.linhasLojas.length} produtos, ${tabelaParaguai.linhasLojas.filter((linha) => !linha.ganhadora).length} sem preço.${paraguaiEm ? ` Lido em ${new Date(paraguaiEm).toLocaleString("pt-BR")}.` : ""}`
              : "Ainda sem lista do Paraguai. O motor lê das 8h às 13h, junto com o WhatsApp."}
          </p>
          <input
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
            placeholder="Buscar produto..."
            className="mb-4 w-full rounded-md border border-gray-300 p-2"
          />
          <div ref={gradeRef} onScroll={maisLinhas} className="melhores-grade rounded-2xl border border-gray-100 shadow-sm">
            <table className="gestao-prod-table min-w-full divide-y divide-gray-100">
              <thead>
                <tr>
                  <th colSpan={2 + tabelaParaguai.colunas.length} />
                  <th colSpan={5} className="border-l border-gray-200 px-3 py-2 text-left normal-case">
                    <div className="flex items-center justify-between gap-4 text-sm font-medium normal-case text-gray-800">
                      <span className="text-xs font-medium uppercase text-gray-500">Dólar de hoje</span>
                      <span className="tabular-nums">{dolarHoje == null ? "…" : cotacaoDolar(dolarHoje)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-4 border-t border-gray-200 pt-1 text-sm font-medium normal-case text-gray-800">
                      <span className="text-xs font-medium uppercase text-gray-500">Frete %</span>
                      {editandoFrete ? (
                        <span className="flex items-center gap-1">
                          <input
                            ref={freteCampo}
                            value={freteTexto}
                            onChange={(event) => mudarFrete(event.target.value)}
                            onBlur={fecharFrete}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") fecharFrete();
                              if (event.key === "Escape") {
                                setFreteTexto(String(fretePercentual).replace(".", ","));
                                setEditandoFrete(false);
                              }
                            }}
                            inputMode="decimal"
                            aria-label="Frete em porcentagem"
                            className="w-16 rounded-md border border-gray-300 bg-white px-2 py-1 text-right text-sm tabular-nums text-gray-900"
                          />
                          <span className="text-gray-500">%</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onDoubleClick={() => setEditandoFrete(true)}
                          className="tabular-nums"
                          title="Dois cliques para editar"
                        >
                          {fretePercentual.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%
                        </button>
                      )}
                    </div>
                  </th>
                </tr>
                <tr>
                  <th className="num">Código</th>
                  <th className="gestao-prod-name">Produto</th>
                  {tabelaParaguai.colunas.map((loja) => (
                    <th
                      key={loja}
                      className="num gestao-prod-sale"
                      style={{ "--money-ch": larguraPy[loja] } as CSSProperties}
                    >
                      <span className="gestao-prod-money-title">{loja}</span>
                    </th>
                  ))}
                  <th className="border-l border-gray-200">Ganhadora</th>
                  <th className="num gestao-prod-sale" style={{ "--money-ch": larguraPy.preco } as CSSProperties}>
                    <span className="gestao-prod-money-title">Preço</span>
                  </th>
                  <th className="num gestao-prod-sale" style={{ "--money-ch": larguraPy.frete } as CSSProperties}>
                    <span className="gestao-prod-money-title">Frete</span>
                  </th>
                  <th className="num gestao-prod-sale" style={{ "--money-ch": larguraPy.dolar } as CSSProperties}>
                    <span className="gestao-prod-money-title">Total em dólar</span>
                  </th>
                  <th className="num gestao-prod-sale" style={{ "--money-ch": larguraPy.real } as CSSProperties}>
                    <span className="gestao-prod-money-title">Total em real</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {tabelaParaguai.linhasLojas.slice(0, limite).map((linha) => (
                  <tr key={linha.produto.id}>
                    <td className="num">{linha.produto.code || "—"}</td>
                    <td className="gestao-prod-name">{linha.produto.name}</td>
                    {linha.precos.map((coluna) => {
                      const marcado = linha.ganhadora?.nome === coluna.nome;
                      return (
                        <td key={coluna.nome} className={`num gestao-prod-sale${marcado ? " melhor" : ""}`}>
                          <CelulaDinheiro valor={coluna.preco} cifra="US$" largura={larguraPy[coluna.nome]} />
                        </td>
                      );
                    })}
                    <td className="border-l border-gray-200">
                      {linha.ganhadora ? <span className="font-semibold text-green-700">{linha.ganhadora.nome}</span> : "Sem preço"}
                    </td>
                    <td className="num gestao-prod-sale">
                      <CelulaDinheiro valor={linha.ganhadora?.preco} cifra="US$" largura={larguraPy.preco} />
                    </td>
                    <td className="num gestao-prod-sale">
                      <CelulaDinheiro valor={linha.ganhadora ? freteDoPreco(linha.ganhadora.preco, fretePercentual) : null} cifra="US$" largura={larguraPy.frete} />
                    </td>
                    <td className="num gestao-prod-sale">
                      <CelulaDinheiro valor={linha.ganhadora ? linha.ganhadora.preco + freteDoPreco(linha.ganhadora.preco, fretePercentual) : null} cifra="US$" largura={larguraPy.dolar} />
                    </td>
                    <td className="num gestao-prod-sale">
                      <CelulaDinheiro
                        valor={linha.ganhadora && dolarHoje != null ? (linha.ganhadora.preco + freteDoPreco(linha.ganhadora.preco, fretePercentual)) * dolarHoje : null}
                        cifra="R$"
                        largura={larguraPy.real}
                      />
                    </td>
                  </tr>
                ))}
                {tabelaParaguai.linhasLojas.length === 0 ? (
                  <tr>
                    <td className="px-3 py-4 text-gray-500" colSpan={tabelaParaguai.colunas.length + 7}>
                      Nenhum produto encontrado.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {visao === "fornecedor" && (listas.length > 0 || produtos.length > 0) ? (
          <ListaFornecedor
            listas={[...listasHoje, ...listasParaguai]}
            produtos={produtos}
            excluidos={preferencia.excluidos}
            vinculos={preferencia.vinculos}
            casar={casar}
            onExcluir={(tirar, por) => {
              gravarPreferencia((atual) => {
                const sai = new Set(tirar);
                const excluidos = [...new Set([...atual.excluidos.filter((item) => !sai.has(item)), ...por])];
                return { ...atual, excluidos };
              });
            }}
            onVincular={(chave, produtoId) => {
              gravarPreferencia((atual) => {
                const vinculos = { ...atual.vinculos };
                if (produtoId) vinculos[chave] = produtoId;
                else delete vinculos[chave];
                return { ...atual, vinculos };
              });
            }}
          />
      ) : null}
      {visao === "estoque" ? (
      <div>
      <div className="sticky top-0 z-10 mb-4 flex flex-wrap gap-x-5 gap-y-2 border-b border-gray-200 bg-white pb-2">
        {abas.map((aba) => {
          const ativa = aba.nome === categoriaSelecionada;
          return (
            <button
              key={aba.nome}
              type="button"
              onClick={() => escolherCategoria(aba.nome)}
              className={`pb-1 text-base font-semibold ${ativa ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
            >
              {aba.nome} ({aba.itens.length})
            </button>
          );
        })}
      </div>
      {painelLido ? (
      <p className="mb-4 text-sm text-gray-600">
        {listasHoje.length === 0
          ? `Nenhuma lista de hoje. A última leitura foi ${atualizadoEm ? new Date(atualizadoEm).toLocaleString("pt-BR") : "de outro dia"}, e esse preço não entra.`
          : listasProntas
            ? "Listas de hoje já estão gravadas."
            : "Entram só as listas de hoje. Ainda falta lista de algum fornecedor."}
        {listasHoje.length && linhas.length ? ` ${linhas.length} produtos, ${semPreco} sem preço.` : ""}
        {listasHoje.length && atualizadoEm ? ` Lido em ${new Date(atualizadoEm).toLocaleString("pt-BR")}.` : ""}
      </p>
      ) : null}
      <input
        value={busca}
        onChange={(event) => setBusca(event.target.value)}
        placeholder="Buscar produto..."
        className="mb-4 w-full rounded-md border border-gray-300 p-2"
      />
      {erro ? <p className="text-sm text-red-600">{erro}</p> : null}
      {produtos.length === 0 && !erro ? <p className="text-sm text-gray-600">Carregando os preços.</p> : null}
      {produtos.length > 0 ? (
        <div ref={gradeRef} onScroll={maisLinhas} className="melhores-grade rounded-2xl border border-gray-100 shadow-sm">
          <table className="gestao-prod-table min-w-full divide-y divide-gray-100">
            <thead>
              <tr>
                <th className="num">Código</th>
                <th className="gestao-prod-name">Produto</th>
                <th className="num">Em estoque</th>
                <th className="num gestao-prod-sale" style={{ "--money-ch": larguraSp.custo } as CSSProperties}>
                  <span className="gestao-prod-money-title">Custo médio</span>
                </th>
                {LISTAS_SP.map((lista) => (
                  <th key={lista.nome} className="num gestao-prod-sale" style={{ "--money-ch": larguraSp[lista.nome] } as CSSProperties}>
                    <span className="gestao-prod-money-title">{lista.nome}</span>
                  </th>
                ))}
                <th className="border-l border-gray-200">Ganhadora</th>
                <th className="num gestao-prod-sale" style={{ "--money-ch": larguraSp.melhor } as CSSProperties}>
                  <span className="gestao-prod-money-title">Preço</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {linhas.slice(0, limite).map((produto) => {
                const melhor = menor(produto.id);
                return (
                  <tr key={produto.id}>
                    <td className="num">{produto.code || "—"}</td>
                    <td className="gestao-prod-name">{produto.name}</td>
                    <td className="num">
                      {produto.stockQuantity == null ? "—" : String(Math.max(0, Math.floor(Number(produto.stockQuantity) || 0)))}
                    </td>
                    <td className="num gestao-prod-sale">
                      <CelulaDinheiro valor={Number(produto.stockQuantity) > 0 ? produto.custoMedio : null} cifra="R$" largura={larguraSp.custo} />
                    </td>
                    {LISTAS_SP.map((lista) => {
                      const preco = precoDe.get(`${produto.id}|${lista.nome}`);
                      const marcado = melhor?.lista === lista.nome;
                      return (
                        <td key={lista.nome} className={`num gestao-prod-sale${marcado ? " melhor" : ""}`}>
                          <CelulaDinheiro valor={preco} cifra="R$" largura={larguraSp[lista.nome]} />
                        </td>
                      );
                    })}
                    <td className="border-l border-gray-200">
                      {melhor ? <span className="font-semibold text-green-700">{melhor.lista}</span> : "Sem preço"}
                    </td>
                    <td className={`num gestao-prod-sale${melhor ? " melhor" : ""}`}>
                      <CelulaDinheiro valor={melhor?.preco} cifra="R$" largura={larguraSp.melhor} />
                    </td>
                  </tr>
                );
              })}
              {linhas.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-gray-500" colSpan={LISTAS_SP.length + 6}>
                    Nenhum produto encontrado.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}
      </div>
      ) : null}
    </div>
  );
}
