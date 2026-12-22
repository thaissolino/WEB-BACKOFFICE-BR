import { useEffect, useMemo, useRef, useState } from "react";
import { api, parseError } from "../../../services/api";
import { useClientAuth } from "../../../hooks/clientAuth";
import CadastroShell from "./CadastroShell";
import { usePdvSession } from "../dashboard/PdvShell";
import { arquivoDaMarca, logoDaMarca } from "../dashboard/logos";
import {
  categoryDepth,
  loadProductCategories,
  sortCategoryTree,
  type ProductCategory,
} from "./produtos/categoryModel";
import {
  formatMoneyRs,
  lojaProductTitle,
  parseMoneyBr,
  productSalePrice,
  type PdvProduct,
} from "./produtos/types";
import { urlFotoProduto } from "./produtos/GradePhotoThumb";
import { carregarEventos, permissaoDaSessao } from "./usuarios/acessoEvento";
import { EVENTO_TABELA_PRECOS, eventoPermitido } from "./usuarios/groupEvents";
import "./TabelaPrecos.css";

async function blobDaArte(url: string): Promise<Blob> {
  const valor = String(url || "");
  if (!valor) throw new Error("Imagem ausente.");
  if (valor.startsWith("blob:") || valor.startsWith("data:")) {
    return (await fetch(valor)).blob();
  }
  const caminho = valor.replace(/^https?:\/\/[^/]+/i, "");
  if (caminho.startsWith("/clients/tabela-precos/ia/arquivo/")) {
    const resposta = await api.get(caminho, { responseType: "blob", timeout: 60000 });
    return resposta.data as Blob;
  }
  return (await fetch(valor)).blob();
}

function extensaoDoBlob(blob: Blob) {
  const tipo = String(blob.type || "").toLowerCase();
  if (tipo.includes("jpeg") || tipo.includes("jpg")) return "jpg";
  return "png";
}

function nomeArquivoArte(blob: Blob, indice: number, total: number, nomesArquivo?: string[]) {
  const informado = nomesArquivo?.[indice];
  if (informado) return informado.replace(/\.(png|jpe?g)$/i, `.${extensaoDoBlob(blob)}`);
  return `tabela-precos${total > 1 ? `-${indice + 1}` : ""}.${extensaoDoBlob(blob)}`;
}

type Tema = {
  id: string;
  label: string;
  chamada: string;
  titulo: string;
  fundo: string;
  faixa: string;
  faixa2: string;
  destaque: string;
  enfeite: string;
  textoFaixa: string;
};

const TEMAS: Tema[] = [
  { id: "natal", label: "Natal", chamada: "OFERTAS DE", titulo: "Natal", fundo: "#f7ecd7", faixa: "#07551f", faixa2: "#0b6b29", destaque: "#c8102e", enfeite: "#d4a017", textoFaixa: "#ffffff" },
  { id: "ano-novo", label: "Ano Novo", chamada: "OFERTAS DE", titulo: "Ano Novo", fundo: "#f4ecd8", faixa: "#10243e", faixa2: "#1b3a5f", destaque: "#b8860b", enfeite: "#e7c65a", textoFaixa: "#ffffff" },
  { id: "maes", label: "Dia das Mães", chamada: "ESPECIAL", titulo: "Dia das Mães", fundo: "#fdf0ec", faixa: "#8e2a4a", faixa2: "#b03a5f", destaque: "#d96c85", enfeite: "#e9a7b8", textoFaixa: "#ffffff" },
  { id: "pais", label: "Dia dos Pais", chamada: "ESPECIAL", titulo: "Dia dos Pais", fundo: "#eef3f8", faixa: "#173f63", faixa2: "#20547f", destaque: "#2f7fb8", enfeite: "#9fc7e8", textoFaixa: "#ffffff" },
  { id: "namorados", label: "Dia dos Namorados", chamada: "ESPECIAL", titulo: "Namorados", fundo: "#fdf0f0", faixa: "#7a1020", faixa2: "#9c1b30", destaque: "#c8102e", enfeite: "#eda7b3", textoFaixa: "#ffffff" },
  { id: "pascoa", label: "Páscoa", chamada: "OFERTAS DE", titulo: "Páscoa", fundo: "#fdf6e3", faixa: "#5b7a3a", faixa2: "#75984c", destaque: "#c98a2d", enfeite: "#e8c87a", textoFaixa: "#ffffff" },
  { id: "sao-joao", label: "São João", chamada: "ARRAIÁ DE", titulo: "Ofertas", fundo: "#fdf3e0", faixa: "#8a3b12", faixa2: "#b3541e", destaque: "#d97706", enfeite: "#f2c14e", textoFaixa: "#ffffff" },
  { id: "black-friday", label: "Black Friday", chamada: "BLACK", titulo: "Friday", fundo: "#f4f1ea", faixa: "#111111", faixa2: "#262626", destaque: "#b8860b", enfeite: "#e7c65a", textoFaixa: "#ffffff" },
  { id: "verao", label: "Verão", chamada: "OFERTAS DE", titulo: "Verão", fundo: "#fff4d8", faixa: "#0c4a6e", faixa2: "#0284c7", destaque: "#f59e0b", enfeite: "#fde68a", textoFaixa: "#ffffff" },
  { id: "sem-data", label: "Sem data festiva", chamada: "TABELA DE", titulo: "Preços", fundo: "#f4f1ea", faixa: "#1a1511", faixa2: "#3a2f22", destaque: "#8a6d1f", enfeite: "#c9a94e", textoFaixa: "#fffdf8" },
];

const TAXA_10X_PADRAO = 10.5;
const POR_PAGINA = 40;

/** Cache local da tela, sempre por lojista + loja: abre já carregada e nunca mistura loja/lojista. */
type CacheTabelaPrecos = {
  categorias: ProductCategory[];
  categoriaId: string;
  produtosPorCategoria: Record<string, PdvProduct[]>;
  titulo: string;
  temaId: string;
  taxas: number[] | null;
  lojaApi: string;
};

function chaveCacheTabela(clientId: string, storeId: string) {
  return clientId && storeId ? `gv-tabela-precos:v1:${clientId}:${storeId}` : "";
}

function lerCacheTabela(clientId: string, storeId: string): CacheTabelaPrecos | null {
  const chave = chaveCacheTabela(clientId, storeId);
  if (!chave) return null;
  try {
    const bruto = localStorage.getItem(chave);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as Partial<CacheTabelaPrecos>;
    if (!Array.isArray(dados.categorias)) return null;
    return {
      categorias: dados.categorias,
      // Categoria nunca vem selecionada ao abrir: cache só acelera categorias/produtos.
      categoriaId: "",
      produtosPorCategoria: dados.produtosPorCategoria && typeof dados.produtosPorCategoria === "object" ? dados.produtosPorCategoria : {},
      titulo: String(dados.titulo || ""),
      temaId: String(dados.temaId || ""),
      taxas: Array.isArray(dados.taxas) ? dados.taxas : null,
      lojaApi: String(dados.lojaApi || ""),
    };
  } catch {
    return null;
  }
}

function gravarCacheTabela(clientId: string, storeId: string, dados: CacheTabelaPrecos) {
  const chave = chaveCacheTabela(clientId, storeId);
  if (!chave) return;
  try {
    localStorage.setItem(chave, JSON.stringify(dados));
  } catch {
    // Sem espaço: guarda pelo menos categorias e ajustes, sem os produtos.
    try { localStorage.setItem(chave, JSON.stringify({ ...dados, produtosPorCategoria: {} })); } catch { /* segue sem cache */ }
  }
}

function apagarCacheTabela(clientId: string, storeId: string) {
  const chave = chaveCacheTabela(clientId, storeId);
  if (!chave) return;
  try { localStorage.removeItem(chave); } catch { /* nada a fazer */ }
}

function temaInicial() {
  const mes = new Date().getMonth() + 1;
  if (mes === 12) return "natal";
  if (mes === 1) return "ano-novo";
  if (mes === 11) return "black-friday";
  return "sem-data";
}


type PedidoTabela = {
  tema?: Tema;
  temaIdCampanha?: string;
  comCartao?: boolean;
  destaquePreco: boolean;
  colorido: boolean;
  tituloPedido: string;
  chamadaPedido: string;
  entendidos: string[];
};

function semAcento(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const CAMPANHAS_PEDIDO: Array<{ id: string; rotulo: string; palavras: string[] }> = [
  { id: "black-friday", rotulo: "Black Friday", palavras: ["black friday", "blackfriday"] },
  { id: "ano-novo", rotulo: "Ano Novo", palavras: ["ano novo", "reveillon"] },
  { id: "maes", rotulo: "Dia das Mães", palavras: ["dia das maes", "das maes", "maes"] },
  { id: "pais", rotulo: "Dia dos Pais", palavras: ["dia dos pais", "dos pais", "pais"] },
  { id: "namorados", rotulo: "Dia dos Namorados", palavras: ["dia dos namorados", "namorados"] },
  { id: "pascoa", rotulo: "Páscoa", palavras: ["pascoa"] },
  { id: "sao-joao", rotulo: "São João", palavras: ["sao joao", "arraia", "festa junina"] },
  { id: "natal", rotulo: "Natal", palavras: ["natal"] },
  { id: "verao", rotulo: "Verão", palavras: ["verao", "praia", "calor"] },
];

const CORES_PEDIDO: Array<{ rotulo: string; palavras: string[]; cores: Pick<Tema, "fundo" | "faixa" | "faixa2" | "destaque" | "enfeite" | "textoFaixa"> }> = [
  { rotulo: "colorida/maluca", palavras: ["maluca", "maluco", "colorida", "colorido", "arco-iris", "arco iris", "carnaval"], cores: { fundo: "#fff7e6", faixa: "#6d28d9", faixa2: "#db2777", destaque: "#f59e0b", enfeite: "#22c55e", textoFaixa: "#ffffff" } },
  { rotulo: "preto e dourado", palavras: ["preto e dourado", "preta e dourada", "preto com dourado", "dourado", "dourada", "preto", "preta"], cores: { fundo: "#f4f1ea", faixa: "#111111", faixa2: "#2a2118", destaque: "#b8860b", enfeite: "#e7c65a", textoFaixa: "#ffffff" } },
  { rotulo: "azul", palavras: ["azul"], cores: { fundo: "#eef6ff", faixa: "#123a6d", faixa2: "#1d5fa8", destaque: "#0284c7", enfeite: "#93c5fd", textoFaixa: "#ffffff" } },
  { rotulo: "verde", palavras: ["verde"], cores: { fundo: "#eefaf0", faixa: "#14532d", faixa2: "#15803d", destaque: "#d97706", enfeite: "#86efac", textoFaixa: "#ffffff" } },
  { rotulo: "vermelho", palavras: ["vermelho", "vermelha"], cores: { fundo: "#fff1f2", faixa: "#7f1d1d", faixa2: "#b91c1c", destaque: "#d97706", enfeite: "#fca5a5", textoFaixa: "#ffffff" } },
  { rotulo: "rosa", palavras: ["rosa", "pink"], cores: { fundo: "#fdf2f8", faixa: "#9d174d", faixa2: "#db2777", destaque: "#d97706", enfeite: "#f9a8d4", textoFaixa: "#ffffff" } },
  { rotulo: "roxo", palavras: ["roxo", "roxa", "lilas"], cores: { fundo: "#f5f0ff", faixa: "#4c1d95", faixa2: "#7c3aed", destaque: "#db2777", enfeite: "#c4b5fd", textoFaixa: "#ffffff" } },
  { rotulo: "laranja", palavras: ["laranja"], cores: { fundo: "#fff7ed", faixa: "#9a3412", faixa2: "#ea580c", destaque: "#b45309", enfeite: "#fdba74", textoFaixa: "#ffffff" } },
];

function limparPedido(texto: string, campanha?: { palavras: string[] }) {
  let limpo = ` ${texto.trim()} `;
  const tirar = [
    /sem\s+(o\s+)?pre[çc]o\s+do\s+cart[ãa]o/gi,
    /sem\s+cart[ãa]o/gi,
    /s[óo]\s+[àa]\s+vista/gi,
    /com\s+(o\s+)?pre[çc]o\s+do\s+cart[ãa]o/gi,
    /com\s+cart[ãa]o/gi,
    /colocar\s+(o\s+)?cart[ãa]o/gi,
    /destaque\s+(no\s+)?pre[çc]o/gi,
    /destacar\s+(o\s+)?pre[çc]o/gi,
    /pre[çc]o\s+(grande|maior|destacado|chamativo)/gi,
    /pre[çc]os\s+(grandes|maiores|destacados|chamativos)/gi,
  ];
  for (const regra of tirar) limpo = limpo.replace(regra, " ");
  if (campanha) {
    for (const palavra of campanha.palavras) {
      const escapada = palavra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      limpo = limpo.replace(new RegExp(`\\b${escapada}\\b`, "gi"), " ");
    }
  }
  const comandos = new Set([
    "azul", "verde", "vermelho", "vermelha", "rosa", "pink", "roxo", "roxa", "lilas",
    "laranja", "preto", "preta", "dourado", "dourada",
    ...(campanha ? campanha.palavras.flatMap((palavra) => palavra.split(" ")) : []),
  ]);
  limpo = limpo
    .split(/\s+/)
    .filter((palavra) => palavra && !comandos.has(semAcento(palavra).replace(/[^a-z0-9]/g, "")))
    .join(" ");
  limpo = limpo.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, "").replace(/\s+(com|sem|e)$/i, "").trim();
  return ["e", "com", "sem", "de", "do", "da"].includes(semAcento(limpo)) ? "" : limpo;
}

/**
 * Interpretador local e gratuito do campo "Como você quer essa tabela?".
 * Sem API de IA externa e sem custo: só regras simples em português,
 * aplicadas na prévia e na imagem/PDF.
 */
function interpretarPedido(textoBruto: string, temaSelecionado: Tema): PedidoTabela {
  const texto = textoBruto.trim();
  const normal = semAcento(texto);
  const entendidos: string[] = [];
  if (!texto) {
    return { destaquePreco: false, colorido: false, tituloPedido: "", chamadaPedido: "", entendidos };
  }

  const campanha = CAMPANHAS_PEDIDO.find((item) => item.palavras.some((palavra) => normal.includes(palavra)));
  const temaBase = campanha ? TEMAS.find((item) => item.id === campanha.id) || temaSelecionado : temaSelecionado;
  if (campanha) entendidos.push(`campanha de ${campanha.rotulo}`);

  const cor = CORES_PEDIDO.find((item) => item.palavras.some((palavra) => normal.includes(palavra)));
  const colorido = cor?.rotulo === "colorida/maluca";
  if (cor) entendidos.push(`cores ${cor.rotulo}`);
  const tema = cor ? { ...temaBase, ...cor.cores } : campanha ? temaBase : undefined;

  let comCartao: boolean | undefined;
  if (/(sem\s+(o\s+)?(preco\s+do\s+)?cartao|so\s+a\s+vista|nao\s+colocar\s+(o\s+)?cartao)/.test(normal)) {
    comCartao = false;
    entendidos.push("sem preço do cartão");
  } else if (/(com\s+(o\s+)?(preco\s+do\s+)?cartao|colocar\s+(o\s+)?cartao|preco\s+do\s+cartao|10x)/.test(normal)) {
    comCartao = true;
    entendidos.push("com preço do cartão");
  }

  const destaquePreco = colorido || /(destaque|destacar|preco\s+(grande|maior|destacado|chamativo)|precos\s+(grandes|maiores|destacados|chamativos)|chamativa|chamativo)/.test(normal);
  if (destaquePreco) entendidos.push("preço em destaque");

  // O campo é prompt para a IA: nunca vira título/chamada impressa na arte.
  const tituloPedido = "";
  const chamadaPedido = "";
  if (!entendidos.length) entendidos.push("pedido para a arte com IA (não aparece escrito na tabela)");

  return {
    tema,
    temaIdCampanha: campanha?.id,
    comCartao,
    destaquePreco,
    colorido,
    tituloPedido,
    chamadaPedido,
    entendidos,
  };
}

function precoVista(produto: PdvProduct) {
  return productSalePrice(produto);
}

function realDeCima(valor: number) {
  const cents = Math.round((Number(valor) || 0) * 100);
  if (!(cents > 0)) return 0;
  const resto = cents % 100;
  return resto === 0 ? cents / 100 : (cents - resto + 100) / 100;
}

/** Mesmo cálculo da calculadora de taxas: total = vista / (1 - taxa), parcela arredondada para cima. */
function precoCartaoTaxas(vista: number, taxa: number, parcelas = 10) {
  if (!(vista > 0) || !(taxa >= 0) || taxa >= 100) return 0;
  const n = Math.min(18, Math.max(1, Math.round(parcelas) || 10));
  const total = vista / (1 - taxa / 100);
  return Math.round(realDeCima(total / n) * n * 100) / 100;
}

function nomeProduto(produto: PdvProduct) {
  return lojaProductTitle(produto).main.trim();
}

const CORES = [
  "azul titanio", "titanio azul", "titanio natural", "titanio preto", "titanio branco", "titanio deserto",
  "preto", "branco", "azul", "vermelho", "verde", "rosa", "roxo", "lilas", "cinza", "prata", "dourado",
  "grafite", "titanio", "laranja", "amarelo", "marrom", "bege", "creme", "vinho", "coral", "turquesa",
  "bordo", "bordô",
  "midnight", "starlight", "silver", "gold", "black", "white", "blue", "red", "green", "pink", "purple",
  "gray", "grey", "orange", "yellow", "natural", "desert", "ultramarine", "teal", "sierra", "alpine",
  "pacific", "deep", "space", "cosmic", "cosmico", "profundo", "escuro", "claro", "estelar", "neve", "areia", "laranja cosmico", "azul profundo", "verde azulado",
];

/** Nome sem a cor: "iPhone 17 Pro Max 256GB Titânio" vira "iPhone 17 Pro Max 256GB". */
function nomeSemCor(nome: string) {
  let limpo = ` ${nome.trim().replace(/\//g, " ")} `;
  for (const cor of CORES) {
    const padrao = new RegExp(`\\b${cor.replace(/ /g, "\\s+")}\\b`, "gi");
    limpo = limpo.replace(padrao, " ");
    // Versão acentuada da mesma cor (titânio, lilás, cósmico).
    limpo = limpo.split(" ").filter((parte) => semAcento(parte.replace(/[^a-zA-ZÀ-ÿ]/g, "")) !== cor).join(" ");
  }
  return limpo
    .replace(/\(\s*\)/g, " ")
    .replace(/\s*[-–—|/]\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([-–—|/])\s+/g, " ")
    .trim() || nome.trim();
}

/** Duo primeiro, depois 18 Pro Max, 18 Pro, 17 Pro Max… Capacidade maior antes. */
function postoModelo(nome: string) {
  const n = semAcento(nome).toUpperCase();
  if (/\bDUO\b/.test(n)) return 0;
  const geracao = n.match(/(?:IPHONE\s+)?(\d{2})\b/);
  const num = geracao ? Number(geracao[1]) : 0;
  let faixa = 4;
  if (/PRO\s*MAX/.test(n)) faixa = 0;
  else if (/\bPRO\b/.test(n)) faixa = 1;
  else if (/\bPLUS\b/.test(n)) faixa = 2;
  else if (/\bAIR\b/.test(n)) faixa = 3;
  if (!num) return 800 + faixa;
  return (40 - num) * 10 + faixa;
}

function capacidadeGb(nome: string) {
  const n = semAcento(nome).toUpperCase();
  const tb = n.match(/(\d+)\s*TB/);
  if (tb) return Number(tb[1]) * 1024;
  const gb = n.match(/(\d+)\s*GB/);
  return gb ? Number(gb[1]) : 0;
}

function compararModelo(a: string, b: string) {
  const posto = postoModelo(a) - postoModelo(b);
  if (posto) return posto;
  const capacidade = capacidadeGb(b) - capacidadeGb(a);
  if (capacidade) return capacidade;
  return a.localeCompare(b, "pt-BR");
}

function chaveGrupo(produto: PdvProduct) {
  return semAcento(nomeSemCor(nomeProduto(produto)));
}

/** Cor que sobrou no nome depois de tirar modelo e capacidade. */
function corDoProduto(produto: PdvProduct) {
  const nome = nomeProduto(produto);
  const base = new Set(semAcento(nomeSemCor(nome)).split(/\s+/).filter(Boolean));
  const resto = nomeTabela(nome).split(/\s+/).filter((parte) => parte && !base.has(semAcento(parte))).join(" ");
  return corPadronizada(resto);
}

/** Dois nomes no mesmo produto, tipo bordo/vinho: fica só o primeiro. */
function primeiroNome(nome: string) {
  return nome.replace(/([^\s/]+)\s*\/\s*[^\s/]+/g, "$1").replace(/\s{2,}/g, " ").trim();
}

/** BORDO/VINHO e as outras grafias da mesma cor viram só BORDO na tabela. O cadastro não muda. */
function corPadronizada(cor: string) {
  const chave = semAcento(cor).toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  if (
    chave === "BORDO"
    || chave === "BORDO VINHO"
    || chave === "VINHO BORDO"
  ) return "BORDO";
  return cor.replace(/\s+/g, " ").trim();
}

function nomeTabela(nome: string) {
  return nome
    .replace(/bord[oô]\s*\/\s*vinho/gi, "BORDO")
    .replace(/bord[oô]\s+vinho/gi, "BORDO")
    .replace(/vinho\s*\/\s*bord[oô]/gi, "BORDO")
    .replace(/vinho\s+bord[oô]/gi, "BORDO");
}

function partesNome(nome: string) {
  if (nome.includes("\n")) {
    const [base, ...resto] = nome.split("\n");
    return { base: base.trim().toUpperCase(), cores: resto.join(" ").trim().toUpperCase() };
  }
  const limpo = primeiroNome(nome);
  const base = nomeSemCor(limpo).replace(/(?:\s*,)?\s+E$/i, "").replace(/[,\s]+$/g, "").trim();
  const modelo = new Set(semAcento(base).toUpperCase().split(/\s+/).filter(Boolean));
  const cores = limpo.split(/\s+/).filter((parte) => {
    const chave = semAcento(parte).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return chave && chave !== "E" && !modelo.has(chave);
  }).join(" ");
  return { base: base.toUpperCase(), cores: primeiroNome(cores).toUpperCase() };
}

function juntarCores(cores: string[]) {
  const unicas: string[] = [];
  for (const cor of cores) {
    const chave = semAcento(cor);
    if (!chave || unicas.some((item) => semAcento(item) === chave)) continue;
    unicas.push(cor);
  }
  if (unicas.length <= 1) return unicas[0] || "";
  if (unicas.length === 2) return `${unicas[0]} E ${unicas[1]}`;
  return `${unicas.slice(0, -1).join(", ")} E ${unicas[unicas.length - 1]}`;
}

/** Preço da linha unificada: o mais comum entre as cores; empate ou todos diferentes, a mediana. */
function precoGrupo(produtos: PdvProduct[]) {
  const precos = produtos.map(precoVista).filter((valor) => valor > 0).sort((a, b) => a - b);
  if (!precos.length) return 0;
  const contagem = new Map<number, number>();
  for (const preco of precos) contagem.set(preco, (contagem.get(preco) || 0) + 1);
  const maior = Math.max(...contagem.values());
  if (maior > 1) {
    const comuns = precos.filter((preco) => contagem.get(preco) === maior);
    return comuns[Math.floor(comuns.length / 2)];
  }
  return precos[Math.floor(precos.length / 2)];
}

function carregarImagem(src: string, cors = false) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 6000);
    img.onload = () => { window.clearTimeout(timer); resolve(img); };
    img.onerror = () => { window.clearTimeout(timer); resolve(null); };
    if (cors) img.crossOrigin = "anonymous";
    img.src = src;
  });
}

async function lerBlobComoUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result || ""));
    leitor.onerror = () => reject(new Error("leitura"));
    leitor.readAsDataURL(blob);
  });
}

async function logoParaEnvio(logo: HTMLImageElement | null) {
  if (!logo) return "";
  const canvas = document.createElement("canvas");
  const maior = Math.max(logo.width, logo.height, 1);
  const escala = Math.min(1, 512 / maior);
  canvas.width = Math.max(1, Math.round(logo.width * escala));
  canvas.height = Math.max(1, Math.round(logo.height * escala));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(logo, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/** Peça publicitária da OpenAI. A logo vai como referência; nomes e preços seguem no pedido para a arte e são gravados depois com os valores do sistema. */
async function buscarFundoIa(entrada: {
  storeId?: string;
  temaId: string;
  pedido: string;
  categoria: string;
  loja: string;
  titulo: string;
  comCartao: boolean;
  parcelas: number;
  precoFixoCartao: boolean;
  linhas: Array<{ nome: string; vista: number; cartao: number; secao?: string }>;
  logo: string;
  referencia?: string;
}) {
  let { data } = await api.post("/clients/tabela-precos/ia/gerar", { fundo: true, ...entrada }, { timeout: 30000 });
  const inicio = Date.now();
  while (!data?.imagemUrl && data?.previsaoId && Date.now() - inicio < 300000) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const consulta = await api.post("/clients/tabela-precos/ia/status", { previsaoId: data.previsaoId }, { timeout: 30000 });
    data = consulta.data;
  }
  const imagemUrl = String(data?.imagemUrl || "");
  if (!imagemUrl) return null;
  const blob = await blobDaArte(imagemUrl);
  const dataUrl = await lerBlobComoUrl(blob);
  const imagem = await carregarImagem(dataUrl);
  const celulas = Array.isArray(data?.celulas) ? data.celulas : [];
  const layout = Array.isArray(data?.layout) ? data.layout : [];
  return imagem ? { imagem, dataUrl, logoIntegrada: Boolean(data?.logoIntegrada), celulas, layout, modelo: String(data?.modelo || ""), qualidade: String(data?.qualidade || "") } : null;
}

type PaginaCampanhaIa = {
  indice: number;
  status: string;
  arteId?: string;
  arteUrl?: string;
  imagemUrl: string;
  parcialUrl?: string;
  layout?: LayoutArteIa[];
  erro?: string;
  linhas?: Array<{ nome: string; vista: number; cartao: number; secao?: string; produtoId?: string; photoFileId?: string | null }>;
};

type CampanhaIaTela = {
  id: string;
  status: string;
  etapa: string;
  paginasTotal: number;
  paginasProntas: number;
  paginasArteProntas?: number;
  paginasFinalizadas?: number;
  erro: string;
  percentual?: number;
  percentualEstimado?: boolean;
  tempoDecorridoMs?: number;
  tempoRestanteMs?: number | null;
  parcialUrl?: string;
  comCartao?: boolean;
  parcelas?: number;
  precoFixoCartao?: boolean;
  modoArte?: string;
  paginas: PaginaCampanhaIa[];
};

type VisualizadorImagemTabelaProps = {
  aberto: boolean;
  urls: string[];
  indiceInicial: number;
  nomesArquivo?: string[];
  onFechar: () => void;
};

function VisualizadorImagemTabela({ aberto, urls, indiceInicial, nomesArquivo, onFechar }: VisualizadorImagemTabelaProps) {
  const [indice, setIndice] = useState(indiceInicial);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const arrastandoRef = useRef(false);
  const origemRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (aberto) {
      setIndice(indiceInicial);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [aberto, indiceInicial]);

  useEffect(() => {
    if (!aberto) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const tecla = (event: KeyboardEvent) => {
      if (event.key === "Escape") onFechar();
      if (event.key === "ArrowRight" && urls.length > 1) setIndice((atual) => Math.min(urls.length - 1, atual + 1));
      if (event.key === "ArrowLeft" && urls.length > 1) setIndice((atual) => Math.max(0, atual - 1));
    };
    window.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = anterior;
      window.removeEventListener("keydown", tecla);
    };
  }, [aberto, onFechar, urls.length]);

  if (!aberto || !urls.length) return null;
  const url = urls[Math.min(indice, urls.length - 1)];

  async function baixar() {
    try {
      const blob = await blobDaArte(url);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = nomeArquivoArte(blob, indice, urls.length, nomesArquivo);
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="tabela-precos-lupa" role="dialog" aria-modal="true" aria-label="Visualização ampliada">
      <div className="tabela-precos-lupa-fundo" onClick={onFechar} role="presentation" />
      <div className="tabela-precos-lupa-painel">
        <div className="tabela-precos-lupa-topo">
          <button type="button" onClick={onFechar}>Fechar</button>
          <div className="tabela-precos-lupa-acoes">
            <button type="button" onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100))}>−</button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.25) * 100) / 100))}>+</button>
            <button type="button" onClick={baixar}>Baixar</button>
          </div>
          {urls.length > 1 ? (
            <div className="tabela-precos-lupa-paginas">
              <button type="button" disabled={indice <= 0} onClick={() => setIndice((i) => i - 1)}>Anterior</button>
              <span>{indice + 1} / {urls.length}</span>
              <button type="button" disabled={indice >= urls.length - 1} onClick={() => setIndice((i) => i + 1)}>Próxima</button>
            </div>
          ) : null}
        </div>
        <div
          ref={areaRef}
          className="tabela-precos-lupa-area"
          onWheel={(event) => {
            event.preventDefault();
            const delta = event.deltaY < 0 ? 0.12 : -0.12;
            setZoom((z) => Math.min(4, Math.max(1, Math.round((z + delta) * 100) / 100)));
          }}
          onPointerDown={(event) => {
            if (zoom <= 1) return;
            arrastandoRef.current = true;
            origemRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
            (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!arrastandoRef.current || zoom <= 1) return;
            setPan({
              x: origemRef.current.panX + (event.clientX - origemRef.current.x),
              y: origemRef.current.panY + (event.clientY - origemRef.current.y),
            });
          }}
          onPointerUp={() => { arrastandoRef.current = false; }}
          onPointerCancel={() => { arrastandoRef.current = false; }}
          onTouchStart={(event) => {
            if (event.touches.length === 2) {
              const [a, b] = [event.touches[0], event.touches[1]];
              const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
              pinchRef.current = { dist, zoom };
            }
          }}
          onTouchMove={(event) => {
            if (event.touches.length !== 2 || !pinchRef.current) return;
            const [a, b] = [event.touches[0], event.touches[1]];
            const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            const fator = dist / Math.max(1, pinchRef.current.dist);
            setZoom(Math.min(4, Math.max(1, Math.round(pinchRef.current.zoom * fator * 100) / 100)));
          }}
          onTouchEnd={() => { pinchRef.current = null; }}
        >
          <img
            src={url}
            alt=""
            draggable={false}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          />
        </div>
      </div>
    </div>
  );
}

function textoTempoIa(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const minutos = Math.floor(total / 60);
  const segundos = total % 60;
  return minutos ? `${minutos} min ${String(segundos).padStart(2, "0")} s` : `${segundos} s`;
}

function chaveCampanhaIa(storeId: string) {
  return `pdv-ia-campanha:${storeId || "loja"}`;
}

function fatiarLinhasArte(
  linhas: Array<{ nome: string; vista: number; cartao: number; secao?: string }>,
  modo: "unica" | "multiplas" | "personalizado" = "unica",
  produtosPorImagem = 12,
) {
  const produtos = linhas.filter((linha) => !linha.secao).length;
  if (modo === "unica" || produtos <= 1) return [linhas];
  const limite = modo === "multiplas" ? (produtos <= 14 ? produtos : 12) : Math.max(1, produtosPorImagem);
  if (produtos <= limite) return [linhas];
  const paginas: Array<Array<{ nome: string; vista: number; cartao: number; secao?: string }>> = [];
  let atual: Array<{ nome: string; vista: number; cartao: number; secao?: string }> = [];
  let usados = 0;
  for (const linha of linhas) {
    if (!linha.secao && usados >= limite) {
      paginas.push(atual);
      atual = [];
      usados = 0;
    }
    atual.push(linha);
    if (!linha.secao) usados += 1;
  }
  if (atual.length) paginas.push(atual);
  return paginas;
}

function detectarCorpoTabela(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const claro = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    const luz = 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
    return luz > 168;
  };
  const linhaClara = (y: number) => {
    let claros = 0;
    let total = 0;
    for (let x = Math.round(W * 0.14); x < W * 0.86; x += 4) {
      total += 1;
      if (claro(x, y)) claros += 1;
    }
    return total > 0 && claros / total > 0.42;
  };
  const faixas: Array<{ y0: number; y1: number }> = [];
  let inicio = -1;
  for (let y = Math.round(H * 0.28); y < H - 16; y += 1) {
    if (linhaClara(y)) {
      if (inicio < 0) inicio = y;
    } else if (inicio >= 0) {
      if (y - inicio >= 28) faixas.push({ y0: inicio, y1: y });
      inicio = -1;
    }
  }
  if (inicio >= 0 && H - 16 - inicio >= 28) faixas.push({ y0: inicio, y1: H - 16 });
  const grupos: Array<{ y0: number; y1: number; linhas: number }> = [];
  for (const faixa of faixas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && faixa.y0 - ultimo.y1 <= 20) {
      ultimo.y1 = faixa.y1;
      ultimo.linhas += 1;
    } else {
      grupos.push({ y0: faixa.y0, y1: faixa.y1, linhas: 1 });
    }
  }
  const candidatas = grupos.filter((grupo) => grupo.y0 > H * 0.45 && grupo.y1 - grupo.y0 >= 90);
  candidatas.sort((a, b) => b.linhas - a.linhas || (b.y1 - b.y0) - (a.y1 - a.y0));
  const melhor = candidatas[0] || { y0: 0, y1: 0 };
  if (melhor.y1 - melhor.y0 < 70) return null;
  const meio = Math.round((melhor.y0 + melhor.y1) / 2);
  let x0 = Math.round(W * 0.06);
  let x1 = Math.round(W * 0.94);
  while (x0 < W * 0.4 && !claro(x0, meio)) x0 += 1;
  while (x1 > W * 0.6 && !claro(x1, meio)) x1 -= 1;
  if (x1 - x0 < W * 0.45) return null;
  return { x: x0, y: melhor.y0, w: x1 - x0, h: melhor.y1 - melhor.y0 };
}

function escolherFaixasParecidas(faixas: Array<{ y0: number; y1: number }>, quantidade: number) {
  if (quantidade <= 0 || faixas.length < quantidade) return faixas;
  if (faixas.length === quantidade) return faixas;
  let melhor = faixas.slice(0, quantidade);
  let melhorNota = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= faixas.length - quantidade; i += 1) {
    const grupo = faixas.slice(i, i + quantidade);
    const alturas = grupo.map((faixa) => faixa.y1 - faixa.y0);
    const media = alturas.reduce((soma, altura) => soma + altura, 0) / alturas.length;
    const desvio = alturas.reduce((soma, altura) => soma + Math.abs(altura - media), 0) / alturas.length;
    if (desvio < melhorNota) {
      melhorNota = desvio;
      melhor = grupo;
    }
  }
  return melhor;
}

function detectarLinhasClaras(ctx: CanvasRenderingContext2D, W: number, H: number, escuras = false, quantidade = 0) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const luz = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
  };
  const linhaClara = (y: number) => {
    let claros = 0;
    let total = 0;
    for (let x = Math.round(W * 0.12); x < W * 0.88; x += 4) {
      total += 1;
      const valor = luz(x, y);
      if (escuras ? valor < 78 : valor > 175) claros += 1;
    }
    return total > 0 && claros / total > 0.38;
  };
  const faixas: Array<{ y0: number; y1: number }> = [];
  let inicio = -1;
  for (let y = Math.round(H * 0.32); y < H - 18; y += 1) {
    if (linhaClara(y)) {
      if (inicio < 0) inicio = y;
    } else if (inicio >= 0) {
      if (y - inicio >= 40) faixas.push({ y0: inicio, y1: y });
      inicio = -1;
    }
  }
  return escolherFaixasParecidas(faixas, quantidade).map((faixa) => {
    const meio = Math.round((faixa.y0 + faixa.y1) / 2);
    let x0 = Math.round(W * 0.06);
    let x1 = Math.round(W * 0.94);
    while (x0 < W * 0.45 && (escuras ? luz(x0, meio) > 95 : luz(x0, meio) < 160)) x0 += 1;
    while (x1 > W * 0.55 && (escuras ? luz(x1, meio) > 95 : luz(x1, meio) < 160)) x1 -= 1;
    return { x: x0, y: faixa.y0, w: Math.max(40, x1 - x0), h: faixa.y1 - faixa.y0 };
  }).filter((linha) => linha.w > W * 0.4);
}

function detectarCamposVazios(ctx: CanvasRenderingContext2D, W: number, H: number, escuros: boolean) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const luz = (x: number, y: number) => {
    const i = (y * W + x) * 4;
    return 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
  };
  const vazio = (x: number, y: number) => (escuros ? luz(x, y) < 52 : luz(x, y) > 198);
  const ativos: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  const prontos: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  for (let y = 0; y < H; y += 1) {
    const runs: Array<{ x0: number; x1: number }> = [];
    let inicio = -1;
    for (let x = 0; x <= W; x += 1) {
      const ok = x < W && vazio(x, y);
      if (ok && inicio < 0) inicio = x;
      if (!ok && inicio >= 0) {
        if (x - inicio > W * 0.08) runs.push({ x0: inicio, x1: x });
        inicio = -1;
      }
    }
    for (const run of runs) {
      let melhor = -1;
      let melhorSobre = 0;
      ativos.forEach((caixa, indice) => {
        const sobre = Math.min(caixa.x1, run.x1) - Math.max(caixa.x0, run.x0);
        if (sobre > melhorSobre) {
          melhorSobre = sobre;
          melhor = indice;
        }
      });
      if (melhor >= 0 && melhorSobre > (run.x1 - run.x0) * 0.6) {
        const caixa = ativos[melhor];
        caixa.x0 = Math.min(caixa.x0, run.x0);
        caixa.x1 = Math.max(caixa.x1, run.x1);
        caixa.y1 = y;
      } else {
        ativos.push({ x0: run.x0, x1: run.x1, y0: y, y1: y });
      }
    }
    for (let indice = ativos.length - 1; indice >= 0; indice -= 1) {
      if (ativos[indice].y1 < y - 1) {
        prontos.push(ativos[indice]);
        ativos.splice(indice, 1);
      }
    }
  }
  prontos.push(...ativos);
  return prontos
    .filter((caixa) => caixa.y1 - caixa.y0 > H * 0.018 && caixa.y1 - caixa.y0 < H * 0.09 && caixa.x1 - caixa.x0 < W * 0.62)
    .map((caixa) => ({ x: caixa.x0, y: caixa.y0, w: caixa.x1 - caixa.x0, h: caixa.y1 - caixa.y0 }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

function pixelDaArte(dados: Uint8ClampedArray, W: number, H: number, x: number, y: number) {
  const px = Math.max(0, Math.min(W - 1, Math.round(x)));
  const py = Math.max(0, Math.min(H - 1, Math.round(y)));
  const i = (py * W + px) * 4;
  const r = dados[i];
  const g = dados[i + 1];
  const b = dados[i + 2];
  return { r, g, b, luz: 0.2126 * r + 0.7152 * g + 0.0722 * b };
}

/** Barra vazia da arte: branca ou dourada/amarela. O ouro do preço costuma ficar abaixo do corte de branco. */
function barraClaraOuDourada(dados: Uint8ClampedArray, W: number, H: number, x: number, y: number) {
  const p = pixelDaArte(dados, W, H, x, y);
  if (p.luz > 200) return true;
  return p.r > 170 && p.g > 115 && p.b < 150 && p.luz > 135 && p.r > p.b + 40;
}

function inicioTabelaBarras(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const runsDaLinha = (y: number) => {
    let n = 0;
    let inicio = -1;
    for (let x = 0; x <= W; x += 1) {
      const ok = x < W && barraClaraOuDourada(dados, W, H, x, y);
      if (ok && inicio < 0) inicio = x;
      if (!ok && inicio >= 0) {
        if (x - inicio > 70) n += 1;
        inicio = -1;
      }
    }
    return n;
  };
  let seguidos = 0;
  let inicio = -1;
  for (let y = Math.round(H * 0.04); y < H - 24; y += 1) {
    const n = runsDaLinha(y);
    if (n >= 2 && n <= 6) {
      if (inicio < 0) inicio = y;
      seguidos += 1;
      if (seguidos >= 10) return Math.max(8, inicio - 2);
    } else {
      seguidos = 0;
      inicio = -1;
    }
  }
  return 0;
}

function detectarCamposDasBarras(ctx: CanvasRenderingContext2D, W: number, H: number, topo = H * 0.34) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const luz = (x: number, y: number) => pixelDaArte(dados, W, H, x, y).luz;
  const barra = (x: number, y: number) => barraClaraOuDourada(dados, W, H, x, y);
  const bordaBarra = (x: number, y: number) => barra(x, y) || luz(x, y) > 160;
  const runsDaLinha = (y: number) => {
    const runs: Array<{ x0: number; x1: number }> = [];
    let inicio = -1;
    for (let x = 0; x <= W; x += 1) {
      const ok = x < W && barra(x, y);
      if (ok && inicio < 0) inicio = x;
      if (!ok && inicio >= 0) {
        if (x - inicio > 70) runs.push({ x0: inicio, x1: x });
        inicio = -1;
      }
    }
    return runs;
  };
  const contagem = new Map<number, number>();
  for (let y = Math.round(topo); y < H - 24; y += 1) {
    const n = runsDaLinha(y).length;
    if (n >= 2 && n <= 6) contagem.set(n, (contagem.get(n) || 0) + 1);
  }
  const colunas = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
  if (colunas < 2) return [];
  const sementes: Array<{ y: number; runs: Array<{ x0: number; x1: number }> }> = [];
  for (let y = Math.round(topo); y < H - 24; y += 1) {
    const runs = runsDaLinha(y);
    if (runs.length === colunas) sementes.push({ y, runs });
  }
  const grupos: Array<{ y0: number; y1: number; linhas: Array<{ y: number; runs: Array<{ x0: number; x1: number }> }> }> = [];
  for (const semente of sementes) {
    const atual = grupos[grupos.length - 1];
    if (atual && semente.y <= atual.y1 + 2) {
      atual.y1 = semente.y;
      atual.linhas.push(semente);
    } else grupos.push({ y0: semente.y, y1: semente.y, linhas: [semente] });
  }
  const expandirX = (run: { x0: number; x1: number }, y: number) => {
    let x0 = run.x0;
    let x1 = run.x1;
    while (x0 > 2 && bordaBarra(x0 - 1, y)) x0 -= 1;
    while (x1 < W - 3 && bordaBarra(x1, y)) x1 += 1;
    return { x0, x1 };
  };
  const claros = (runs: Array<{ x0: number; x1: number }>, y: number) => {
    let ok = 0;
    for (const run of runs) {
      if (bordaBarra(run.x0 + 3, y) && bordaBarra(run.x1 - 4, y)) ok += 1;
    }
    return ok;
  };
  const bordaOk = (runs: Array<{ x0: number; x1: number }>, y: number) => claros(runs, y) >= Math.ceil(runs.length * 0.75);
  const separador = (runs: Array<{ x0: number; x1: number }>, y0: number, y1: number) => {
    let seguidos = 0;
    for (let y = y0; y <= y1; y += 1) {
      if (claros(runs, y) === 0) {
        seguidos += 1;
        if (seguidos >= 3) return true;
      } else seguidos = 0;
    }
    return false;
  };
  const faixas: Array<{ y0: number; y1: number; runs: Array<{ x0: number; x1: number }> }> = [];
  for (const grupo of grupos) {
    if (grupo.y1 - grupo.y0 < 2) continue;
    const meio = grupo.linhas[Math.floor(grupo.linhas.length / 2)];
    const runs = meio.runs.map((run) => expandirX(run, meio.y));
    let y0 = grupo.y0;
    let y1 = grupo.y1;
    while (y0 > Math.max(8, topo - H * 0.02) && bordaOk(runs, y0 - 1)) y0 -= 1;
    while (y1 < H - 18 && bordaOk(runs, y1 + 1)) y1 += 1;
    faixas.push({ y0, y1, runs });
  }
  const juntos: Array<{ y0: number; y1: number; runs: Array<{ x0: number; x1: number }> }> = [];
  for (const faixa of faixas) {
    const atual = juntos[juntos.length - 1];
    const mesmoX = Boolean(atual && faixa.runs.length === atual.runs.length && faixa.runs.every((run, indice) => Math.abs(run.x0 - atual.runs[indice].x0) < 18 && Math.abs(run.x1 - atual.runs[indice].x1) < 18));
    const ponte = Boolean(atual && mesmoX && faixa.y0 > atual.y1 && faixa.y0 - atual.y1 <= 36 && !separador(atual.runs, atual.y1 + 1, faixa.y0 - 1));
    if (atual && mesmoX && (faixa.y0 <= atual.y1 + 2 || ponte)) {
      atual.y0 = Math.min(atual.y0, faixa.y0);
      atual.y1 = Math.max(atual.y1, faixa.y1);
    } else juntos.push({ y0: faixa.y0, y1: faixa.y1, runs: faixa.runs.map((run) => ({ ...run })) });
  }
  const caixas: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const faixa of juntos) {
    const h = faixa.y1 - faixa.y0 + 1;
    if (h < 18 || h > H * 0.085) continue;
    for (const run of faixa.runs) caixas.push({ x: run.x0, y: faixa.y0, w: run.x1 - run.x0, h });
  }
  const unicas: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const caixa of caixas.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const conflito = unicas.findIndex((atual) => Math.min(atual.x + atual.w, caixa.x + caixa.w) - Math.max(atual.x, caixa.x) > Math.min(atual.w, caixa.w) * 0.45 && Math.min(atual.y + atual.h, caixa.y + caixa.h) - Math.max(atual.y, caixa.y) > Math.min(atual.h, caixa.h) * 0.35);
    if (conflito < 0) unicas.push(caixa);
    else if (caixa.h > unicas[conflito].h && caixa.w <= unicas[conflito].w * 1.2) unicas[conflito] = caixa;
  }
  return unicas;
}

function detectarPrecosSobNomes(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  nomes: Array<{ x: number; y: number; w: number; h: number }>,
  comCartao: boolean,
) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const amostra = (x: number, y: number) => {
    const px = Math.max(0, Math.min(W - 1, Math.round(x)));
    const py = Math.max(0, Math.min(H - 1, Math.round(y)));
    const i = (py * W + px) * 4;
    const r = dados[i];
    const g = dados[i + 1];
    const b = dados[i + 2];
    const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return { r, b, luz };
  };
  const quente = (x: number, y: number) => {
    const p = amostra(x, y);
    return p.r > 140 && p.r > p.b + 30 && p.luz > 90 && p.luz < 230;
  };
  const escuro = (x: number, y: number) => amostra(x, y).luz < 100;
  const precisa = comCartao ? 2 : 1;
  const layout: Array<{
    nome: { x: number; y: number; w: number; h: number; alinhamento: "left"; cor: string; peso: number };
    vista: { x: number; y: number; w: number; h: number; alinhamento: "center"; cor: string; peso: number };
    cartao?: { x: number; y: number; w: number; h: number; alinhamento: "center"; cor: string; peso: number };
  }> = [];
  for (const nome of nomes) {
    const faixas: Array<{ y0: number; y1: number }> = [];
    const limite = Math.min(H - 2, nome.y + nome.h + Math.round(H * 0.12));
    const lerFaixas = (inicio: number, aceita: (x: number, y: number) => boolean) => {
      const achadas: Array<{ y0: number; y1: number }> = [];
      let atual: { y0: number; y1: number } | null = null;
      for (let y = inicio; y < limite; y += 1) {
        let bons = 0;
        let total = 0;
        for (let x = nome.x + 8; x < nome.x + nome.w - 8; x += 2) {
          total += 1;
          if (aceita(x, y)) bons += 1;
        }
        const ok = total > 0 && bons / total > 0.35;
        if (ok) {
          if (!atual) atual = { y0: y, y1: y };
          else atual.y1 = y;
        } else if (atual) {
          if (atual.y1 - atual.y0 >= 10) achadas.push(atual);
          atual = null;
        }
      }
      if (atual && atual.y1 - atual.y0 >= 10) achadas.push(atual);
      return achadas;
    };
    const vistaFaixa = lerFaixas(nome.y + nome.h + 2, quente)[0];
    if (vistaFaixa) faixas.push(vistaFaixa);
    if (comCartao && vistaFaixa) {
      const cartaoFaixa = lerFaixas(vistaFaixa.y1 + 2, (x, y) => quente(x, y) || escuro(x, y))[0];
      if (cartaoFaixa) faixas.push(cartaoFaixa);
    }
    const uteis = faixas
      .map((faixa) => (faixa.y1 - faixa.y0 > 40 ? { y0: faixa.y0, y1: faixa.y0 + 32 } : faixa))
      .filter((faixa) => faixa.y1 - faixa.y0 >= 10);
    if (uteis.length < precisa) return [];
    const caixa = (faixa: { y0: number; y1: number }) => ({
      x: nome.x / W,
      y: faixa.y0 / H,
      w: nome.w / W,
      h: (faixa.y1 - faixa.y0 + 1) / H,
      alinhamento: "center" as const,
      cor: "#1a1511",
      peso: 800,
    });
    layout.push({
      nome: {
        x: nome.x / W,
        y: nome.y / H,
        w: nome.w / W,
        h: nome.h / H,
        alinhamento: "left",
        cor: "#1a1511",
        peso: 700,
      },
      vista: caixa(uteis[0]),
      cartao: comCartao ? caixa(uteis[1]) : undefined,
    });
  }
  return layout.length === nomes.length ? layout : [];
}

function fundoDaBarra(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const origemX = Math.max(0, Math.round(x));
  const origemY = Math.max(0, Math.round(y));
  const largura = Math.max(1, Math.min(ctx.canvas.width - origemX, Math.round(w)));
  const altura = Math.max(1, Math.min(ctx.canvas.height - origemY, Math.round(h)));
  const dados = ctx.getImageData(origemX, origemY, largura, altura).data;
  const luzes: number[] = [];
  let claros = 0;
  let escuros = 0;
  for (let i = 0; i < dados.length; i += 16) {
    const luz = 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
    luzes.push(luz);
    if (luz > 170) claros += 1;
    else if (luz < 80) escuros += 1;
  }
  const total = luzes.length || 1;
  // Barra branca com nome ou preço já escrito: a maioria clara manda, mesmo com a letra escura.
  if (claros / total >= 0.38) return 220;
  if (escuros / total >= 0.45) return 30;
  luzes.sort((a, b) => a - b);
  return luzes[Math.floor(luzes.length / 2)] || 0;
}

function barraJaEscrita(
  luz: (x: number, y: number) => number,
  area: { x: number; y: number; w: number; h: number },
  W: number,
  H: number,
) {
  if (area.y < H * 0.18 || area.w < W * 0.08 || area.w > W * 0.4 || area.h < H * 0.016 || area.h > H * 0.07) return false;
  let claros = 0;
  let escuros = 0;
  let total = 0;
  const x0 = Math.max(0, Math.round(area.x + 2));
  const y0 = Math.max(0, Math.round(area.y + 2));
  const x1 = Math.min(W - 1, Math.round(area.x + area.w - 2));
  const y1 = Math.min(H - 1, Math.round(area.y + area.h - 2));
  for (let y = y0; y <= y1; y += 2) {
    for (let x = x0; x <= x1; x += 2) {
      const valor = luz(x, y);
      total += 1;
      if (valor > 185) claros += 1;
      else if (valor < 90) escuros += 1;
    }
  }
  return total > 0 && claros / total >= 0.38 && escuros / total >= 0.12;
}

function montarLayoutDosCampos(
  campos: Array<{ x: number; y: number; w: number; h: number }>,
  quantidade: number,
  comCartao: boolean,
  origemX: number,
  origemY: number,
  aw: number,
  ah: number,
) {
  const porProduto = comCartao ? 3 : 2;
  if (campos.length !== quantidade * porProduto) return [];
  const normal = (campo: { x: number; y: number; w: number; h: number }, alinhamento: "left" | "center") => ({
    x: (campo.x - origemX) / aw,
    y: (campo.y - origemY) / ah,
    w: campo.w / aw,
    h: campo.h / ah,
    alinhamento,
    cor: "#1a1511",
    peso: alinhamento === "left" ? 700 : 800,
  });
  const montar = (grupo: Array<{ x: number; y: number; w: number; h: number }>) => {
    const ordenado = [...grupo].sort((a, b) => a.y - b.y || a.x - b.x);
    return {
      nome: normal(ordenado[0], "left"),
      vista: normal(ordenado[1], "center"),
      cartao: comCartao ? normal(ordenado[2], "center") : undefined,
    };
  };
  const montarLinha = (grupo: Array<{ x: number; y: number; w: number; h: number }>) => {
    const ordenado = [...grupo].sort((a, b) => a.x - b.x || a.y - b.y);
    return {
      nome: normal(ordenado[0], "left"),
      vista: normal(ordenado[1], "center"),
      cartao: comCartao ? normal(ordenado[2], "center") : undefined,
    };
  };
  const pai = campos.map((_, indice) => indice);
  const raiz = (indice: number): number => (pai[indice] === indice ? indice : (pai[indice] = raiz(pai[indice])));
  for (let i = 0; i < campos.length; i += 1) {
    for (let j = i + 1; j < campos.length; j += 1) {
      const a = campos[i];
      const b = campos[j];
      const sobre = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      if (sobre > Math.min(a.w, b.w) * 0.35) pai[raiz(j)] = raiz(i);
    }
  }
  const grupos = new Map<number, Array<{ x: number; y: number; w: number; h: number }>>();
  campos.forEach((campo, indice) => {
    const chave = raiz(indice);
    grupos.set(chave, [...(grupos.get(chave) || []), campo]);
  });
  const colunas = [...grupos.values()].sort((a, b) => Math.min(...a.map((campo) => campo.x)) - Math.min(...b.map((campo) => campo.x)));
  const faixas: Array<Array<{ x: number; y: number; w: number; h: number }>> = [];
  const camposOrdenados = [...campos].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const campo of camposOrdenados) {
    const faixa = faixas[faixas.length - 1];
    const meio = campo.y + campo.h / 2;
    if (faixa && Math.abs((faixa[0].y + faixa[0].h / 2) - meio) < campo.h * 0.7) faixa.push(campo);
    else faixas.push([campo]);
  }
  faixas.forEach((faixa) => faixa.sort((a, b) => a.x - b.x));
  const espalhamento = (grupo: Array<{ x: number; y: number; w: number; h: number }>) => {
    const xs = grupo.map((campo) => campo.x + campo.w / 2);
    const ys = grupo.map((campo) => campo.y + campo.h / 2);
    return { spanX: Math.max(...xs) - Math.min(...xs), spanY: Math.max(...ys) - Math.min(...ys) };
  };
  const largurasParecidas = (grupo: Array<{ w: number }>) => {
    const larguras = grupo.map((campo) => campo.w);
    return Math.max(...larguras) <= Math.min(...larguras) * 1.18;
  };
  const nomeMaisLargo = (faixa: Array<{ x: number; w: number }>) => {
    const ordenado = [...faixa].sort((a, b) => a.x - b.x);
    return ordenado.length >= 2 && ordenado.slice(1).every((campo) => ordenado[0].w > campo.w * 1.1);
  };
  // Com 3 produtos e cartão, 3 colunas de 3 campos também fecham a conta.
  // A linha manda quando nome, à vista e cartão estão lado a lado.
  const linhasHorizontais = faixas.length === quantidade
    && faixas.every((faixa) => faixa.length === porProduto && espalhamento(faixa).spanX > espalhamento(faixa).spanY);
  if (linhasHorizontais && (faixas.every(nomeMaisLargo) || colunas.every(largurasParecidas))) {
    return faixas.map(montarLinha);
  }
  if (colunas.length === quantidade && colunas.every((grupo) => grupo.length === porProduto)) {
    return colunas.map(montar);
  }
  const colunasLinha = faixas[0]?.length || 0;
  if (
    comCartao
    && colunasLinha > 0
    && faixas.length % 2 === 0
    && faixas.every((faixa, indice) => faixa.length === (indice % 2 === 0 ? colunasLinha : colunasLinha * 2))
    && colunasLinha * (faixas.length / 2) === quantidade
  ) {
    const layoutLinha: Array<ReturnType<typeof montar>> = [];
    for (let faixa = 0; faixa < faixas.length; faixa += 2) {
      for (let coluna = 0; coluna < colunasLinha; coluna += 1) {
        layoutLinha.push({
          nome: normal(faixas[faixa][coluna], "left"),
          vista: normal(faixas[faixa + 1][coluna * 2], "center"),
          cartao: normal(faixas[faixa + 1][coluna * 2 + 1], "center"),
        });
      }
    }
    if (layoutLinha.length === quantidade) return layoutLinha;
  }
  const colunasGrade = faixas[0]?.length || 0;
  if (
    colunasGrade > 1
    && faixas.length % porProduto === 0
    && faixas.every((faixa) => faixa.length === colunasGrade)
    && colunasGrade * (faixas.length / porProduto) === quantidade
  ) {
    const layoutGrade: Array<ReturnType<typeof montar>> = [];
    for (let faixa = 0; faixa < faixas.length; faixa += porProduto) {
      for (let coluna = 0; coluna < colunasGrade; coluna += 1) {
        layoutGrade.push({
          nome: normal(faixas[faixa][coluna], "left"),
          vista: normal(faixas[faixa + 1][coluna], "center"),
          cartao: comCartao ? normal(faixas[faixa + 2][coluna], "center") : undefined,
        });
      }
    }
    if (layoutGrade.length === quantidade) return layoutGrade;
  }
  const layout: Array<ReturnType<typeof montar>> = [];
  let indice = 0;
  while (layout.length < quantidade && indice < faixas.length) {
    const atual = faixas[indice];
    const seguinte = faixas[indice + 1];
    if (atual.length === 1 && seguinte && seguinte.length === (comCartao ? 2 : 1)) {
      layout.push({
        nome: normal(atual[0], "left"),
        vista: normal(seguinte[0], "center"),
        cartao: comCartao ? normal(seguinte[1], "center") : undefined,
      });
      indice += 2;
      continue;
    }
    if (atual.length === porProduto) {
      layout.push(montar(atual));
      indice += 1;
      continue;
    }
    return [];
  }
  return layout.length === quantidade ? layout : [];
}

function luminanciaMedia(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const amostra = ctx.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, w), Math.max(1, h)).data;
  let soma = 0;
  let total = 0;
  for (let i = 0; i < amostra.length; i += 16) {
    soma += 0.2126 * amostra[i] + 0.7152 * amostra[i + 1] + 0.0722 * amostra[i + 2];
    total += 1;
  }
  return total ? soma / total : 0;
}

function fonte(ctx: CanvasRenderingContext2D, peso: number, tamanho: number) {
  ctx.font = `${peso} ${tamanho}px Arial, Helvetica, sans-serif`;
}

const FONTES_CAMPANHA = ["Montserrat", "Oswald", "Cinzel", "Playfair Display", "Bebas Neue"] as const;

function camposComerciais(
  campos: Array<{ x: number; y: number; w: number; h: number }>,
  W: number,
  H: number,
  corte: number,
) {
  const abaixo = campos.filter((campo) => campo.y + campo.h / 2 > corte);
  return abaixo.filter((campo) => {
    const faixaEsquerda = campo.x < W * 0.34 && campo.w < W * 0.25;
    if (!faixaEsquerda) return true;
    const mesmaLinha = abaixo.filter((outro) => (
      outro !== campo
      && Math.abs((outro.y + outro.h / 2) - (campo.y + campo.h / 2)) < Math.max(campo.h, outro.h) * 0.8
      && outro.x >= campo.x + campo.w * 0.4
    ));
    if (!mesmaLinha.length) return true;
    const maisEstreito = mesmaLinha.every((outro) => campo.w <= outro.w * 0.98);
    const nomeLargoAcima = abaixo.some((outro) => (
      outro.w > W * 0.35
      && outro.y + outro.h <= campo.y + 8
      && campo.y - (outro.y + outro.h) < H * 0.12
    ));
    return !(maisEstreito && nomeLargoAcima);
  });
}

async function garantirFontesCampanha() {
  if (typeof document === "undefined") return;
  if (!document.getElementById("fontes-campanha-ia")) {
    const link = document.createElement("link");
    link.id = "fontes-campanha-ia";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Cinzel:wght@600;700&family=Montserrat:wght@600;700;800&family=Oswald:wght@500;600;700&family=Playfair+Display:wght@700&display=swap";
    document.head.appendChild(link);
  }
  if (!document.fonts) return;
  await Promise.all(FONTES_CAMPANHA.flatMap((familia) => [
    document.fonts.load(`700 32px "${familia}"`),
    document.fonts.load(`800 32px "${familia}"`),
  ])).catch(() => undefined);
}

function fonteCampanha(ctx: CanvasRenderingContext2D, peso: number, tamanho: number, familia?: string) {
  const nome = FONTES_CAMPANHA.includes(familia as typeof FONTES_CAMPANHA[number]) ? familia : "Montserrat";
  ctx.font = `${peso} ${tamanho}px "${nome}", Arial, Helvetica, sans-serif`;
}

function limparTintaDoCampo(ctx: CanvasRenderingContext2D, area: { x: number; y: number; w: number; h: number }) {
  const x0 = Math.max(0, Math.round(area.x + 2));
  const y0 = Math.max(0, Math.round(area.y + 2));
  const w = Math.max(1, Math.min(ctx.canvas.width - x0, Math.round(area.w - 4)));
  const h = Math.max(1, Math.min(ctx.canvas.height - y0, Math.round(area.h - 4)));
  const imagem = ctx.getImageData(x0, y0, w, h);
  const dados = imagem.data;
  const fundos: number[] = [];
  for (let i = 0; i < dados.length; i += 16) {
    const luz = 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
    if (luz > 175 || luz < 70) fundos.push(i);
  }
  if (!fundos.length) return;
  const amostra = fundos[Math.floor(fundos.length / 2)];
  const claro = (0.2126 * dados[amostra] + 0.7152 * dados[amostra + 1] + 0.0722 * dados[amostra + 2]) > 140;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const luz = 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
      const tinta = claro ? luz < 150 : luz > 120;
      if (!tinta) continue;
      let melhor = -1;
      for (let raio = 1; raio <= 10 && melhor < 0; raio += 1) {
        for (const [dx, dy] of [[raio, 0], [-raio, 0], [0, raio], [0, -raio]]) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const j = (yy * w + xx) * 4;
          const luzVizinha = 0.2126 * dados[j] + 0.7152 * dados[j + 1] + 0.0722 * dados[j + 2];
          if (claro ? luzVizinha > 175 : luzVizinha < 70) {
            melhor = j;
            break;
          }
        }
      }
      if (melhor < 0) continue;
      dados[i] = dados[melhor];
      dados[i + 1] = dados[melhor + 1];
      dados[i + 2] = dados[melhor + 2];
    }
  }
  ctx.putImageData(imagem, x0, y0);
}

function caber(ctx: CanvasRenderingContext2D, texto: string, largura: number, peso: number, tamanho: number) {
  let atual = tamanho;
  fonte(ctx, peso, atual);
  while (atual > 10 && ctx.measureText(texto).width > largura) {
    atual -= 1;
    fonte(ctx, peso, atual);
  }
  let saida = texto;
  while (saida.length > 4 && ctx.measureText(saida).width > largura) {
    saida = `${saida.slice(0, -2).trim()}…`;
  }
  return saida;
}

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number, maxLinhas: number) {
  const palavras = texto.trim().split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let linha = "";
  for (const palavra of palavras) {
    const teste = linha ? `${linha} ${palavra}` : palavra;
    if (ctx.measureText(teste).width <= largura || !linha) linha = teste;
    else { linhas.push(linha); linha = palavra; }
    if (linhas.length === maxLinhas) break;
  }
  if (linha && linhas.length < maxLinhas) linhas.push(linha);
  return linhas;
}

type LinhaTabela = { nome: string; vista: number; cartao: number; secao?: string; produtoId?: string; photoFileId?: string | null };
type CampoArteIa = {
  x: number;
  y: number;
  w: number;
  h: number;
  alinhamento?: string;
  cor?: string;
  peso?: number;
  fonte?: string;
  tamanho?: number;
  sombra?: string;
  contorno?: string;
  espacamento?: number;
};
type LayoutArteIa = { nome?: CampoArteIa; vista?: CampoArteIa; cartao?: CampoArteIa; foto?: CampoArteIa };

type BlocoPanfleto = { id: string; titulo: string; produtos: PdvProduct[] };

async function desenharPagina(opcoes: {
  tema: Tema;
  loja: string;
  categoria: string;
  titulo: string;
  chamadaLivre: string;
  comCartao: boolean;
  parcelas?: number;
  precoFixoCartao?: boolean;
  destaquePreco?: boolean;
  colorido?: boolean;
  linhas: LinhaTabela[];
  pagina: number;
  paginas: number;
  logo: HTMLImageElement | null;
  foto: HTMLImageElement | null;
  fundoIA?: HTMLImageElement | null;
  logoNaFoto?: boolean;
}) {
  const { tema } = opcoes;
  const W = 1080;
  const comSecoes = opcoes.linhas.some((linha) => linha.secao);
  const linhasUteis = opcoes.linhas.filter((linha) => !linha.secao).length;
  const amostra = document.createElement("canvas").getContext("2d");
  const nomeEstoura = (largura: number) => {
    if (!amostra) return true;
    fonte(amostra, 600, 22);
    return opcoes.linhas.some((linha) => !linha.secao && amostra.measureText(linha.nome.toUpperCase()).width > largura);
  };
  // Duas colunas só quando o nome inteiro cabe. Senão fica uma coluna,
  // a imagem cresce e nenhum produto é cortado nem vai para outra imagem.
  const folgaNome = opcoes.comCartao ? 300 : 240;
  const duasColunas = !comSecoes && linhasUteis > 8 && !nomeEstoura(476 - folgaNome);
  const porColuna = duasColunas ? Math.ceil(linhasUteis / 2) : (comSecoes ? opcoes.linhas.length : linhasUteis);
  const comFoto = Boolean(opcoes.fundoIA);
  const topoPrecos = comFoto ? 560 : 700;
  const alturaLinha = 40;
  const H = Math.max(1350, topoPrecos + 48 + porColuna * alturaLinha + 130);
  const deslocTopo = 0;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui gerar a imagem neste aparelho.");

  // Uma imagem só: a foto cobre a folha inteira e a tabela é escrita nela.
  ctx.fillStyle = tema.fundo;
  ctx.fillRect(0, 0, W, H);
  if (opcoes.fundoIA) {
    const foto = opcoes.fundoIA;
    const faixaNitida = 980;
    const cobrir = (altura: number, peloTopo = false) => {
      const escala = Math.max(W / foto.width, altura / foto.height);
      const w = foto.width * escala;
      const h = foto.height * escala;
      ctx.drawImage(foto, (W - w) / 2, peloTopo ? 0 : (altura - h) / 2, w, h);
    };
    ctx.save();
    ctx.filter = "blur(18px)";
    cobrir(H);
    ctx.filter = "none";
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, Math.min(faixaNitida, H));
    ctx.clip();
    cobrir(Math.min(faixaNitida, H), true);
    ctx.restore();
    const sombra = ctx.createLinearGradient(0, 420, 0, H);
    sombra.addColorStop(0, "rgba(12,10,8,0)");
    sombra.addColorStop(0.18, "rgba(12,10,8,0.55)");
    sombra.addColorStop(1, "rgba(12,10,8,0.82)");
    ctx.fillStyle = sombra;
    ctx.fillRect(0, 420, W, H - 420);
  } else {
    const ceu = ctx.createLinearGradient(0, 0, 0, 520);
    if (tema.id === "verao") {
      ceu.addColorStop(0, "#7dd3fc");
      ceu.addColorStop(0.55, "#38bdf8");
      ceu.addColorStop(1, "#fff4d8");
    } else {
      ceu.addColorStop(0, tema.fundo);
      ceu.addColorStop(1, tema.fundo);
    }
    ctx.fillStyle = ceu;
    ctx.fillRect(0, 0, W, H);
    if (tema.id === "verao") {
      ctx.fillStyle = "#0ea5e9";
      ctx.beginPath();
      ctx.moveTo(0, 430);
      for (let x = 0; x <= W; x += 60) ctx.quadraticCurveTo(x + 30, 390, x + 60, 430);
      ctx.lineTo(W, 520);
      ctx.lineTo(0, 520);
      ctx.fill();
      ctx.fillStyle = "#0369a1";
      ctx.beginPath();
      ctx.moveTo(0, 470);
      for (let x = 0; x <= W; x += 70) ctx.quadraticCurveTo(x + 35, 440, x + 70, 470);
      ctx.lineTo(W, 530);
      ctx.lineTo(0, 530);
      ctx.fill();
    } else {
      for (let x = -20; x < W + 20; x += 34) {
        ctx.beginPath();
        ctx.fillStyle = tema.faixa;
        ctx.arc(x, 6, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.fillStyle = tema.enfeite;
        ctx.arc(x + 14, 20, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Sol ou bola da campanha, com a chamada da data.
    ctx.beginPath();
    ctx.fillStyle = tema.destaque;
    ctx.arc(270, 240, 175, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = tema.enfeite;
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 5;
    ctx.arc(270, 240, 145, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    fonte(ctx, 700, 36);
    ctx.fillText(tema.chamada, 270, 222);
    const tituloTema = caber(ctx, tema.titulo, 300, 800, 84);
    ctx.fillText(tituloTema, 270, 306);
    if (tema.id === "verao") {
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 8;
      for (let i = 0; i < 12; i += 1) {
        const angulo = (Math.PI * 2 * i) / 12;
        ctx.beginPath();
        ctx.moveTo(270 + Math.cos(angulo) * 190, 240 + Math.sin(angulo) * 190);
        ctx.lineTo(270 + Math.cos(angulo) * 230, 240 + Math.sin(angulo) * 230);
        ctx.stroke();
      }
    }
    // Estrelas douradas penduradas.
    for (const [sx, sy, sr] of (tema.id === "verao" ? [] : [[90, 210, 44], [985, 330, 52], [700, 120, 26]]) as Array<[number, number, number]>) {
      ctx.strokeStyle = tema.enfeite;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, sy - sr);
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = tema.enfeite;
      for (let i = 0; i < 10; i += 1) {
        const angulo = (Math.PI / 5) * i - Math.PI / 2;
        const raio = i % 2 === 0 ? sr : sr * 0.45;
        const px = sx + Math.cos(angulo) * raio;
        const py = sy + Math.sin(angulo) * raio;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // A IA faz só o fundo. Logo, nome, preços e textos são desenhados aqui com os dados da loja.
  ctx.textAlign = "center";
  if (opcoes.logo) {
    const marca = opcoes.logo;
    const maxW = comFoto ? 240 : 360;
    const maxH = comFoto ? 150 : 210;
    const escala = Math.min(maxW / marca.width, maxH / marca.height);
    const w = marca.width * escala;
    const h = marca.height * escala;
    const logoX = comFoto ? (W - w) / 2 : 840 - w / 2;
    const logoY = comFoto ? 28 : 150 - h / 2;
    ctx.drawImage(marca, logoX, logoY, w, h);
    if (!comFoto) {
      ctx.fillStyle = "#1a1511";
      const nomeLoja = caber(ctx, opcoes.loja, 350, 800, 40);
      ctx.fillText(nomeLoja, 840, 300);
    } else {
      ctx.fillStyle = "#fffdf8";
      ctx.shadowColor = "rgba(0,0,0,.55)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 2;
      const nomeLoja = caber(ctx, opcoes.loja, 860, 800, 36);
      ctx.fillText(nomeLoja, W / 2, logoY + h + 36);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }
  } else if (comFoto) {
    ctx.fillStyle = "#fffdf8";
    ctx.shadowColor = "rgba(0,0,0,.55)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
    const nomeLoja = caber(ctx, opcoes.loja, 860, 800, 40);
    ctx.fillText(nomeLoja, W / 2, 72);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  } else if (!opcoes.logo && !comFoto) {
    ctx.beginPath();
    ctx.fillStyle = tema.enfeite;
    ctx.arc(840, 138, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a1511";
    fonte(ctx, 800, 56);
    ctx.fillText(opcoes.loja.replace(/[^A-Za-zÀ-ÿ]/g, "").slice(0, 1).toUpperCase() || "G", 840, 158);
    const nomeLoja = caber(ctx, opcoes.loja, 350, 800, 44);
    ctx.fillText(nomeLoja, 840, 262);
  }

  // Sem foto, a faixa azul segura o título. Com foto, o cartão creme já está desenhado.
  if (!comFoto) {
  ctx.beginPath();
  ctx.moveTo(0, 520 + deslocTopo);
  ctx.lineTo(W, 430 + deslocTopo);
  ctx.lineTo(W, 610 + deslocTopo);
  ctx.lineTo(0, 700 + deslocTopo);
  ctx.closePath();
  const gradiente = ctx.createLinearGradient(0, 430 + deslocTopo, 0, H);
  gradiente.addColorStop(0, tema.faixa2);
  gradiente.addColorStop(1, tema.faixa);
  ctx.globalAlpha = 1;
  ctx.fillStyle = gradiente;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Bolhas suaves de fundo.
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 26; i += 1) {
    const x = ((i * 173) % W) + 30;
    const y = 560 + deslocTopo + ((i * 211) % Math.max(300, H - 620));
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.arc(x, y, 34 + (i % 4) * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  }

  // Foto do produto à direita do título, quando houver e sem arte da IA.
  if (opcoes.foto && !opcoes.fundoIA) {
    const maxW = 320;
    const maxH = 240;
    const escala = Math.min(maxW / opcoes.foto.width, maxH / opcoes.foto.height);
    const w = opcoes.foto.width * escala;
    const h = opcoes.foto.height * escala;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(1016 - w, 400 + deslocTopo, w, h, 18);
    ctx.clip();
    ctx.drawImage(opcoes.foto, 1016 - w, 400 + deslocTopo, w, h);
    ctx.restore();
  }

  ctx.fillStyle = comFoto ? "#fffdf8" : tema.textoFaixa;
  ctx.textAlign = comFoto ? "center" : "left";
  fonte(ctx, 500, 40);
  if (!comFoto) ctx.fillText("TABELA", 64, 566 + deslocTopo);
  const titulo = caber(ctx, (opcoes.titulo || opcoes.categoria), opcoes.foto && !opcoes.fundoIA ? 600 : 900, 800, comFoto ? 48 : 66);
  if (comFoto) { ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 2; }
  ctx.fillText(titulo, comFoto ? W / 2 : 64, comFoto ? topoPrecos - 42 : 636 + deslocTopo);
  ctx.shadowColor = "transparent"; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.textAlign = "left";
  let y = 676 + deslocTopo;
  if (opcoes.chamadaLivre.trim()) {
    fonte(ctx, 600, 27);
    for (const linha of quebrar(ctx, opcoes.chamadaLivre.trim(), 940, 1)) {
      ctx.fillText(linha, 64, y);
      y += 34;
    }
  }

  const medirPrecos = (linhas: LinhaTabela[], fonteNome: number) => {
    const tamanhoPreco = opcoes.destaquePreco ? fonteNome + 4 : fonteNome + 1;
    let vista = 0;
    let cartao = 0;
    fonte(ctx, 800, tamanhoPreco);
    for (const linha of linhas) {
      if (linha.secao) continue;
      vista = Math.max(vista, ctx.measureText(formatMoneyRs(linha.vista)).width);
    }
    if (opcoes.comCartao) {
      fonte(ctx, 800, fonteNome + 1);
      for (const linha of linhas) {
        if (linha.secao) continue;
        cartao = Math.max(cartao, ctx.measureText(formatMoneyRs(linha.cartao)).width);
      }
    }
    return { vista, cartao, tamanhoPreco };
  };

  const montarColunas = (x0: number, largura: number, medidas: { vista: number; cartao: number }, rotuloCartao: string, fonteCabeca: number) => {
    fonte(ctx, 800, fonteCabeca);
    const wVista = Math.max(medidas.vista, ctx.measureText("À VISTA").width);
    const wCartao = opcoes.comCartao ? Math.max(medidas.cartao, ctx.measureText(rotuloCartao).width) : 0;
    const gap = opcoes.comCartao ? 36 : 0;
    const xCartao = x0 + largura - wCartao;
    const xVista = x0 + largura - wCartao - gap - wVista;
    return { xVista, wVista, xCartao, wCartao };
  };

  const desenharLinha = (linha: LinhaTabela, x0: number, yy: number, fonteNome: number, cols: { xVista: number; xCartao: number }, tamanhoPreco: number) => {
    ctx.fillStyle = comFoto ? "#fffdf8" : "#1a1511";
    ctx.textAlign = "left";
    const larguraNome = Math.max(80, cols.xVista - x0 - 18);
    const { base, cores } = partesNome(linha.nome);
    fonte(ctx, 600, fonteNome);
    ctx.fillText(base, x0, yy);
    if (cores) {
      const xCor = x0 + ctx.measureText(base).width + 10;
      const sobra = Math.max(24, x0 + larguraNome - xCor);
      let tamCor = fonteNome;
      fonte(ctx, 600, tamCor);
      while (tamCor > 12 && ctx.measureText(cores).width > sobra) {
        tamCor -= 1;
        fonte(ctx, 600, tamCor);
      }
      ctx.fillText(cores, xCor, yy);
    }
    fonte(ctx, 800, tamanhoPreco);
    ctx.fillStyle = comFoto ? "#f2c94c" : tema.faixa;
    ctx.fillText(formatMoneyRs(linha.vista), cols.xVista, yy);
    ctx.fillStyle = comFoto ? "#fffdf8" : "#1a1511";
    fonte(ctx, 800, fonteNome + 1);
    if (opcoes.comCartao) ctx.fillText(formatMoneyRs(linha.cartao), cols.xCartao, yy);
  };

  if (comSecoes) {
    const topoSecao = Math.max(y + 24, topoPrecos);
    const fonteSecao = Math.min(26, alturaLinha - 4);
    const medidasSecao = medirPrecos(opcoes.linhas, fonteSecao);
    const rotuloSecao = opcoes.precoFixoCartao ? "FIXO CARTÃO" : `${opcoes.parcelas || 10}X CARTÃO`;
    const colsSecao = montarColunas(64, 952, medidasSecao, rotuloSecao, 21);
    ctx.fillStyle = comFoto ? "#f4f1ea" : tema.textoFaixa;
    fonte(ctx, 800, 21);
    ctx.textAlign = "left";
    ctx.fillText("PRODUTO", 64, topoSecao - 16);
    ctx.textAlign = "center";
    ctx.fillText("À VISTA", colsSecao.xVista + colsSecao.wVista / 2, topoSecao - 16);
    if (opcoes.comCartao) ctx.fillText(rotuloSecao, colsSecao.xCartao + colsSecao.wCartao / 2, topoSecao - 16);
    opcoes.linhas.forEach((linha, i) => {
      const yy = topoSecao + 30 + i * alturaLinha;
      if (linha.secao) {
        ctx.fillStyle = tema.faixa;
        ctx.fillRect(54, yy - alturaLinha + 12, 972, alturaLinha);
        ctx.fillStyle = tema.enfeite;
        ctx.textAlign = "left";
        const nomeSecao = caber(ctx, linha.secao.toUpperCase(), 900, 800, 28);
        ctx.fillText(nomeSecao, 64, yy);
        return;
      }
      desenharLinha(linha, 64, yy, fonteSecao, colsSecao, medidasSecao.tamanhoPreco);
    });
  } else {
    const colunas: LinhaTabela[][] = duasColunas
      ? [opcoes.linhas.slice(0, porColuna), opcoes.linhas.slice(porColuna)]
      : [opcoes.linhas];
    const rotulos = ["", ""];
    colunas.forEach((linhas, indice) => {
      const x0 = duasColunas ? 48 + indice * 508 : 64;
      const largura = duasColunas ? 476 : 952;
      if (duasColunas && rotulos[indice]) {
        ctx.fillStyle = tema.faixa;
        ctx.textAlign = "center";
        fonte(ctx, 800, 30);
        ctx.fillText(rotulos[indice], x0 + largura / 2, topoPrecos - 34);
      }
      const fonteLinha = Math.min(duasColunas ? 22 : 28, alturaLinha - 6);
      const medidas = medirPrecos(linhas, fonteLinha);
      const rotuloCartao = opcoes.precoFixoCartao ? "FIXO" : `${opcoes.parcelas || 10}X`;
      const fonteCabeca = duasColunas ? 19 : 22;
      const cols = montarColunas(x0, largura, medidas, rotuloCartao, fonteCabeca);
      ctx.fillStyle = comFoto ? "#f4f1ea" : tema.textoFaixa;
      fonte(ctx, 800, fonteCabeca);
      ctx.textAlign = "left";
      ctx.fillText("PRODUTO", x0, topoPrecos - 6);
      ctx.textAlign = "center";
      ctx.fillText("À VISTA", cols.xVista + cols.wVista / 2, topoPrecos - 6);
      if (opcoes.comCartao) ctx.fillText(rotuloCartao, cols.xCartao + cols.wCartao / 2, topoPrecos - 6);
      linhas.forEach((linha, i) => {
        const yy = topoPrecos + 34 + i * alturaLinha;
        if (i % 2 === 0) {
          ctx.fillStyle = comFoto ? "rgba(255,255,255,0.08)" : "rgba(26,21,17,0.055)";
          ctx.fillRect(x0 - 10, yy - alturaLinha + 12, largura + 20, alturaLinha);
        }
        desenharLinha(linha, x0, yy, fonteLinha, cols, medidas.tamanhoPreco);
      });
    });
  }

  // Faixa da base e rodapé com validade/pagamento.
  if (comFoto) {
    /* a foto continua nas bordas; o rodapé fica no cartão */
  } else if (tema.id !== "verao") {
    for (let x = -20; x < W + 20; x += 34) {
      ctx.beginPath();
      ctx.fillStyle = tema.faixa;
      ctx.arc(x, H - 4, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(0, H - 18, W, 18);
  }
  ctx.textAlign = "center";
  ctx.fillStyle = comFoto ? "#fffdf8" : "#3a2f22";
  fonte(ctx, 600, 22);
  const hoje = new Date().toLocaleDateString("pt-BR");
  ctx.fillText(`Valores diários, sujeito a alterações. Atualizada em ${hoje}.`, W / 2, H - 72);
  ctx.fillText("Valores com recibo de venda - Pagamento dinheiro ou transferência.", W / 2, H - 40);
  if (opcoes.paginas > 1) {
    fonte(ctx, 700, 20);
    ctx.textAlign = "right";
    ctx.fillText(`${opcoes.pagina}/${opcoes.paginas}`, W - 42, H - 40);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não consegui gerar a imagem."))), "image/png");
  });
}

/** Pílulas brancas ou douradas, mesmo quando cada faixa da arte tem uma quantidade diferente de produtos. */
function detectarPilulasSoltas(ctx: CanvasRenderingContext2D, W: number, H: number, topo: number) {
  const dados = ctx.getImageData(0, 0, W, H).data;
  const barra = (x: number, y: number) => barraClaraOuDourada(dados, W, H, x, y);
  const ativos: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  const prontos: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  for (let y = Math.max(0, Math.round(topo)); y < H - 16; y += 1) {
    const runs: Array<{ x0: number; x1: number }> = [];
    let inicio = -1;
    for (let x = 0; x <= W; x += 1) {
      const ok = x < W && barra(x, y);
      if (ok && inicio < 0) inicio = x;
      if (!ok && inicio >= 0) {
        if (x - inicio > 70) runs.push({ x0: inicio, x1: x });
        inicio = -1;
      }
    }
    for (const run of runs) {
      let melhor = -1;
      let sobreMelhor = 0;
      ativos.forEach((caixa, indice) => {
        const sobre = Math.min(caixa.x1, run.x1) - Math.max(caixa.x0, run.x0);
        if (sobre > sobreMelhor) {
          sobreMelhor = sobre;
          melhor = indice;
        }
      });
      if (melhor >= 0 && sobreMelhor > (run.x1 - run.x0) * 0.55) {
        const caixa = ativos[melhor];
        caixa.x0 = Math.min(caixa.x0, run.x0);
        caixa.x1 = Math.max(caixa.x1, run.x1);
        caixa.y1 = y;
      } else ativos.push({ x0: run.x0, x1: run.x1, y0: y, y1: y });
    }
    for (let indice = ativos.length - 1; indice >= 0; indice -= 1) {
      if (ativos[indice].y1 < y - 1) {
        prontos.push(ativos[indice]);
        ativos.splice(indice, 1);
      }
    }
  }
  prontos.push(...ativos);
  return prontos
    .map((caixa) => ({ x: caixa.x0, y: caixa.y0, w: caixa.x1 - caixa.x0, h: caixa.y1 - caixa.y0 + 1 }))
    .filter((caixa) => caixa.h >= 28 && caixa.h <= H * 0.09 && caixa.w >= 80 && caixa.w < W * 0.42);
}

/** Cada produto da arte em cartão traz o nome em cima e o preço embaixo. */
function layoutPilulasEmpilhadas(
  pilulas: Array<{ x: number; y: number; w: number; h: number }>,
  quantidade: number,
  W: number,
  H: number,
) {
  const colunas: Array<{ cx: number; itens: Array<{ x: number; y: number; w: number; h: number }> }> = [];
  for (const pilula of [...pilulas].sort((a, b) => (a.x + a.w / 2) - (b.x + b.w / 2))) {
    const cx = pilula.x + pilula.w / 2;
    const coluna = colunas.find((item) => Math.abs(item.cx - cx) < 46);
    if (coluna) {
      coluna.itens.push(pilula);
      coluna.cx = coluna.itens.reduce((soma, item) => soma + item.x + item.w / 2, 0) / coluna.itens.length;
    } else colunas.push({ cx, itens: [pilula] });
  }
  const pares: Array<{ nome: { x: number; y: number; w: number; h: number }; vista: { x: number; y: number; w: number; h: number } }> = [];
  for (const coluna of colunas) {
    const itens = [...coluna.itens].sort((a, b) => a.y - b.y);
    if (itens.length % 2 !== 0) return [];
    for (let indice = 0; indice + 1 < itens.length; indice += 2) {
      const nome = itens[indice];
      const vista = itens[indice + 1];
      const vao = vista.y - (nome.y + nome.h);
      if (vao < -8 || vao > 28) return [];
      if (Math.abs((nome.x + nome.w / 2) - (vista.x + vista.w / 2)) > 28) return [];
      pares.push({ nome, vista });
    }
  }
  if (quantidade > 0 && pares.length !== quantidade) return [];
  if (pares.length < 1) return [];
  const faixas: typeof pares[] = [];
  for (const par of [...pares].sort((a, b) => a.nome.y - b.nome.y || a.nome.x - b.nome.x)) {
    const faixa = faixas[faixas.length - 1];
    if (faixa && Math.abs(faixa[0].nome.y - par.nome.y) < 28) faixa.push(par);
    else faixas.push([par]);
  }
  const ordenados = faixas.flatMap((faixa) => faixa.sort((a, b) => a.nome.x - b.nome.x));
  const normal = (campo: { x: number; y: number; w: number; h: number }, alinhamento: "left" | "center") => ({
    x: campo.x / W,
    y: campo.y / H,
    w: campo.w / W,
    h: campo.h / H,
    alinhamento,
    cor: "#1a1511",
    peso: alinhamento === "left" ? 700 : 800,
  });
  return ordenados.map((par) => ({
    nome: normal(par.nome, "left"),
    vista: normal(par.vista, "center"),
    cartao: undefined as undefined,
  }));
}

function maiorLayoutDetectado(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  comCartao: boolean,
) {
  const cortePadrao = Math.min(H * 0.34, 420);
  const inicio = inicioTabelaBarras(ctx, W, H);
  const corte = inicio > 0 ? Math.min(cortePadrao, inicio) : cortePadrao;
  const candidatos = [
    detectarCamposDasBarras(ctx, W, H, corte),
    camposComerciais(detectarCamposVazios(ctx, W, H, false), W, H, corte),
    camposComerciais(detectarCamposVazios(ctx, W, H, true), W, H, corte),
  ];
  let melhor: ReturnType<typeof montarLayoutDosCampos> = [];
  const tentar = (campos: Array<{ x: number; y: number; w: number; h: number }>, cartao: boolean) => {
    const porProduto = cartao ? 3 : 2;
    const quantidade = Math.floor(campos.length / porProduto);
    if (quantidade < 1 || campos.length !== quantidade * porProduto) return;
    const layout = montarLayoutDosCampos(campos, quantidade, cartao, 0, 0, W, H);
    if (layout.length > melhor.length) melhor = layout;
  };
  for (const campos of candidatos) {
    tentar(campos, comCartao);
    if (comCartao) tentar(campos, false);
    else tentar(campos, true);
  }
  const empilhado = layoutPilulasEmpilhadas(detectarPilulasSoltas(ctx, W, H, corte), 0, W, H);
  if (empilhado.length > melhor.length) melhor = empilhado;
  return melhor;
}

function expandirArteSeFaltarProduto(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  produtos: number,
  comCartao: boolean,
) {
  const W = canvas.width;
  const H = canvas.height;
  const layout = maiorLayoutDetectado(ctx, W, H, comCartao);
  if (layout.length >= produtos || layout.length < 1) return false;
  const caixas = layout.flatMap((item) => [item.nome, item.vista, item.cartao].filter(Boolean)) as Array<{ x: number; y: number; w: number; h: number }>;
  const linhas: Array<typeof layout> = [];
  for (const item of [...layout].sort((a, b) => a.nome.y - b.nome.y || a.nome.x - b.nome.x)) {
    const atual = linhas[linhas.length - 1];
    if (atual && Math.abs(atual[0].nome.y - item.nome.y) < Math.max(atual[0].nome.h, item.nome.h) * 0.7) atual.push(item);
    else linhas.push([item]);
  }
  const centros = linhas.map((linha) => linha.reduce((soma, item) => soma + item.nome.y + item.nome.h / 2, 0) / linha.length);
  const passo = Math.max(
    28,
    Math.round((linhas.length >= 2 ? (centros[centros.length - 1] - centros[0]) / (linhas.length - 1) : Math.max(...caixas.map((caixa) => caixa.h)) + 0.02) * H),
  );
  const base = Math.max(...caixas.map((caixa) => (caixa.y + caixa.h) * H));
  const ultima = linhas[linhas.length - 1];
  const topoUltima = Math.min(...ultima.flatMap((item) => [item.nome, item.vista, item.cartao].filter(Boolean).map((campo) => (campo?.y || 0) * H)));
  const faixaTopo = Math.max(0, Math.round(topoUltima - passo * 0.12));
  const faixaAltura = Math.max(passo, Math.round(base - faixaTopo + passo * 0.08));
  const rodapeTopo = Math.min(H - 8, Math.round(base + Math.max(8, passo * 0.18)));
  const colunas = Math.max(1, ultima.length);
  const linhasExtras = Math.ceil((produtos - layout.length) / colunas);
  const extra = linhasExtras * passo;
  const novoH = H + extra;
  if (novoH > 16000) throw new Error("A tabela ficou alta demais para uma imagem só. Escolha múltiplas imagens ou personalizado.");
  const copia = document.createElement("canvas");
  copia.width = W;
  copia.height = H;
  const ctxCopia = copia.getContext("2d");
  if (!ctxCopia) throw new Error("Não consegui gerar a imagem neste aparelho.");
  ctxCopia.drawImage(canvas, 0, 0);
  canvas.height = novoH;
  ctx.drawImage(copia, 0, 0, W, rodapeTopo, 0, 0, W, rodapeTopo);
  for (let indice = 0; indice < linhasExtras; indice += 1) {
    const destino = rodapeTopo + indice * passo;
    ctx.drawImage(copia, 0, faixaTopo, W, Math.min(faixaAltura, H - faixaTopo), 0, destino, W, passo);
  }
  const rodapeAltura = H - rodapeTopo;
  if (rodapeAltura > 0) ctx.drawImage(copia, 0, rodapeTopo, W, rodapeAltura, 0, rodapeTopo + extra, W, rodapeAltura);
  return true;
}

/** Arte da OpenAI com os nomes e preços exatos gravados pelo sistema. */
async function desenharPaginaArteIa(opcoes: {
  loja: string;
  categoria: string;
  titulo: string;
  comCartao: boolean;
  parcelas?: number;
  precoFixoCartao?: boolean;
  linhas: LinhaTabela[];
  pagina: number;
  paginas: number;
  logo: HTMLImageElement | null;
  fundoIA?: HTMLImageElement | null;
  logoNaFoto?: boolean;
  celulas?: Array<{ x: number; y: number; w: number; h: number }>;
  layout?: LayoutArteIa[];
}) {
  const arte = opcoes.fundoIA;
  if (!arte) throw new Error("A arte da OpenAI não chegou para montar a tabela.");
  const paisagem = arte.width >= arte.height;
  const W = paisagem ? Math.min(1920, Math.max(1280, arte.width)) : 1080;
  let H = Math.max(1, Math.round(W * (arte.height / Math.max(1, arte.width))));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui gerar a imagem neste aparelho.");
  await garantirFontesCampanha();

  const aw = W;
  let ah = H;
  const origemX = 0;
  const origemY = 0;
  ctx.drawImage(arte, 0, 0, W, H);

  if (!opcoes.logoNaFoto && opcoes.logo) {
    const marca = opcoes.logo;
    const escalaLogo = Math.min(180 / marca.width, 110 / marca.height);
    const lw = marca.width * escalaLogo;
    const lh = marca.height * escalaLogo;
    ctx.drawImage(marca, (W - lw) / 2, 24, lw, lh);
  }

  const linhas = opcoes.linhas.filter((linha) => !linha.secao);
  const produtos = linhas.length;
  const alturaBase = H;
  const layoutPlanejado = Array.isArray(opcoes.layout) ? opcoes.layout : [];
  const planoOk = layoutPlanejado.length === linhas.length
    && layoutPlanejado.every((item, indice) => Boolean(item?.nome) && (Boolean(linhas[indice]?.secao) || Boolean(item?.vista)));
  let layoutDetectadoFinal: LayoutArteIa[] = [];
  let layoutApiAjustado: Array<LayoutArteIa | null> = [];
  let layoutApiValido = false;
  let usouDeteccao = false;
  const arteExpandida = !planoOk && expandirArteSeFaltarProduto(canvas, ctx, produtos, Boolean(opcoes.comCartao));
  if (arteExpandida) {
    H = canvas.height;
    ah = H;
  }
  if (!planoOk) {
  const precisaCampos = produtos * (opcoes.comCartao ? 3 : 2);
  const precisaDois = produtos * 2;
  const precisaTres = produtos * 3;
  const cortePadrao = Math.min(alturaBase * 0.34, 420);
  const inicioBarras = inicioTabelaBarras(ctx, W, alturaBase);
  const corteCabeca = inicioBarras > 0 ? Math.min(cortePadrao, inicioBarras) : cortePadrao;
  const camposDeProduto = (campos: Array<{ x: number; y: number; w: number; h: number }>) => {
    const cabe = (lista: Array<{ x: number; y: number; w: number; h: number }>) => (
      lista.length === precisaCampos || lista.length === precisaDois || (!opcoes.comCartao && lista.length === precisaTres)
    );
    if (cabe(campos)) return campos;
    const comerciais = camposComerciais(campos, W, H, corteCabeca);
    if (cabe(comerciais)) return comerciais;
    const limpos = campos.filter((campo) => campo.y + campo.h / 2 > corteCabeca && campo.w < W * 0.62);
    return cabe(limpos) ? limpos : comerciais.length ? comerciais : campos;
  };
  const soNomeEVista = (layout: LayoutArteIa[]) => layout.map((item) => ({ ...item, cartao: undefined }));
  const layoutDeCampos = (campos: Array<{ x: number; y: number; w: number; h: number }>) => {
    const usados = camposDeProduto(campos);
    const direto = montarLayoutDosCampos(usados, produtos, Boolean(opcoes.comCartao), origemX, origemY, aw, ah);
    if (direto.length) return direto;
    // A arte pode trazer só nome e um preço, mesmo com cartão ligado na tela.
    if (opcoes.comCartao) {
      const soVista = montarLayoutDosCampos(usados, produtos, false, origemX, origemY, aw, ah);
      if (soVista.length) return soVista;
    }
    // Só à vista: a arte ainda pode ter o espaço do cartão. O nome e o preço à vista bastam.
    if (!opcoes.comCartao) {
      const comCartaoNaArte = montarLayoutDosCampos(usados, produtos, true, origemX, origemY, aw, ah);
      if (comCartaoNaArte.length) return soNomeEVista(comCartaoNaArte);
    }
    const por = opcoes.comCartao ? 3 : 2;
    if (campos.length > precisaCampos && campos.length % por === 0) {
      const todos = montarLayoutDosCampos(campos, campos.length / por, Boolean(opcoes.comCartao), origemX, origemY, aw, ah);
      if (todos.length >= produtos) return todos.slice(0, produtos);
    }
    if (opcoes.comCartao && campos.length > precisaDois && campos.length % 2 === 0) {
      const todos = montarLayoutDosCampos(campos, campos.length / 2, false, origemX, origemY, aw, ah);
      if (todos.length >= produtos) return todos.slice(0, produtos);
    }
    if (!opcoes.comCartao && campos.length > precisaDois && campos.length % 3 === 0) {
      const todos = montarLayoutDosCampos(campos, campos.length / 3, true, origemX, origemY, aw, ah);
      if (todos.length >= produtos) return soNomeEVista(todos.slice(0, produtos));
    }
    return [];
  };
  const layoutBarras = layoutDeCampos(detectarCamposDasBarras(ctx, W, H, corteCabeca));
  const layoutEmpilhado = layoutBarras.length === produtos
    ? []
    : layoutPilulasEmpilhadas(detectarPilulasSoltas(ctx, W, H, corteCabeca), produtos, W, H);
  const layoutBase = layoutBarras.length === produtos ? layoutBarras : layoutEmpilhado;
  const camposClaros = layoutBase.length ? [] : camposDeProduto(detectarCamposVazios(ctx, W, H, false));
  const layoutDetectado = layoutBase.length ? layoutBase : layoutDeCampos(detectarCamposVazios(ctx, W, H, false));
  const layoutEscuro = layoutDetectado.length ? [] : layoutDeCampos(detectarCamposVazios(ctx, W, H, true));
  const camposNomeBase = (camposClaros.length ? camposClaros : detectarCamposVazios(ctx, W, H, false))
    .filter((campo) => campo.y + campo.h / 2 > Math.min(alturaBase * 0.28, 360) && campo.w < W * 0.3);
  const nomesClaros = camposNomeBase
    .filter((campo) => !camposNomeBase.some((outro) => (
      outro !== campo
      && Math.abs((outro.x + outro.w / 2) - (campo.x + campo.w / 2)) < campo.w * 0.45
      && outro.y + outro.h <= campo.y + 6
      && campo.y - (outro.y + outro.h) < 36
    )))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const layoutDourado = layoutDetectado.length || layoutEscuro.length || nomesClaros.length !== produtos
    ? []
    : detectarPrecosSobNomes(ctx, W, H, nomesClaros, Boolean(opcoes.comCartao));
  layoutDetectadoFinal = layoutDetectado.length ? layoutDetectado : layoutEscuro.length ? layoutEscuro : layoutDourado;
  const layoutRecebido = arteExpandida ? [] : (opcoes.layout || []);
  const layoutApi = layoutRecebido.length === linhas.length
    ? layoutRecebido
    : layoutRecebido.length === opcoes.linhas.length
      ? layoutRecebido.filter((_, indice) => !opcoes.linhas[indice]?.secao)
      : [];
  usouDeteccao = layoutDetectadoFinal.length === linhas.length;
  const ajustar = (campo: { x: number; y: number; w: number; h: number; alinhamento?: string; cor?: string; peso?: number }, lado: "nome" | "vista" | "cartao") => {
    const area = {
      x: origemX + campo.x * aw,
      y: origemY + campo.y * ah,
      w: campo.w * aw,
      h: campo.h * ah,
    };
    const cx = Math.round(area.x + area.w / 2);
    const cy = Math.round(area.y + area.h / 2);
    const dados = ctx.getImageData(0, 0, W, H).data;
    const luz = (x: number, y: number) => {
      const px = Math.max(0, Math.min(W - 1, x));
      const py = Math.max(0, Math.min(H - 1, y));
      const i = (py * W + px) * 4;
      return 0.2126 * dados[i] + 0.7152 * dados[i + 1] + 0.0722 * dados[i + 2];
    };
    const centro = luz(cx, cy);
    const claro = centro > 150;
    const combina = (x: number, y: number) => (claro ? luz(x, y) > 188 : luz(x, y) < 70);
    // Letra escura no meio da barra clara não pode puxar a caixa para outro espaço.
    if (barraJaEscrita(luz, area, W, H)) {
      let x = Math.round(area.x);
      let y = Math.round(area.y);
      let w = Math.round(area.w);
      let h = Math.round(area.h);
      let guia = y + 2;
      let melhorGuia = -1;
      for (let yy = y; yy < y + Math.min(10, h); yy += 1) {
        let claros = 0;
        for (let xx = x + 4; xx < x + w - 4; xx += 3) if (luz(xx, yy) > 190) claros += 1;
        if (claros > melhorGuia) { melhorGuia = claros; guia = yy; }
      }
      const limiteEsq = lado === "nome" ? 12 : 0;
      const limiteDir = lado === "nome" ? 44 : lado === "cartao" ? 42 : 8;
      for (let passo = 0; passo < limiteEsq && x > 2 && luz(x - 1, guia) > 175; passo += 1) { x -= 1; w += 1; }
      for (let passo = 0; passo < limiteDir && x + w < W - 3 && luz(x + w, guia) > 175; passo += 1) w += 1;
      return {
        ...campo,
        x: x / W,
        y: y / H,
        w: w / W,
        h: h / H,
      };
    }
    let melhor: { x: number; y: number; w: number; h: number; area: number } | null = null;
    for (let dy = -36; dy <= 24; dy += 3) {
      const y = cy + dy;
      if (y < 2 || y >= H - 2 || !combina(cx, y)) continue;
      let esq = cx;
      let dir = cx;
      while (esq > 2 && combina(esq, y)) esq -= 1;
      while (dir < W - 3 && combina(dir, y)) dir += 1;
      let cima = y;
      let baixo = y;
      while (cima > 2 && combina(cx, cima)) cima -= 1;
      while (baixo < H - 3 && combina(cx, baixo)) baixo += 1;
      const largura = dir - esq;
      const altura = baixo - cima;
      const tamanho = largura * altura;
      if (largura < area.w * 0.55 || altura < area.h * 0.45 || largura > area.w * 1.25 || altura > area.h * 2.2) continue;
      if (!melhor || tamanho > melhor.area) melhor = { x: esq, y: cima, w: largura, h: altura, area: tamanho };
    }
    if (!melhor) {
      const borda = [
        luz(Math.round(area.x + 6), cy),
        luz(Math.round(area.x + area.w - 6), cy),
        luz(cx, Math.round(area.y + 4)),
        luz(cx, Math.round(area.y + area.h - 4)),
      ].filter((valor) => valor > 185).length;
      return borda >= 2 ? campo : null;
    }
    return {
      ...campo,
      x: (melhor.x - origemX) / aw,
      y: (melhor.y - origemY) / ah,
      w: melhor.w / aw,
      h: melhor.h / ah,
    };
  };
  layoutApiAjustado = !usouDeteccao && layoutApi.length === linhas.length
    ? layoutApi.map((item) => {
      const nome = item.nome ? ajustar(item.nome, "nome") : null;
      const vista = item.vista ? ajustar(item.vista, "vista") : null;
      const cartao = item.cartao ? ajustar(item.cartao, "cartao") : undefined;
      if (!nome || !vista || (item.cartao && !cartao)) return null;
      return { nome, vista, cartao: cartao || undefined };
    })
    : [];
  layoutApiValido = layoutApiAjustado.length === linhas.length && layoutApiAjustado.every(Boolean);
  if (layoutApiValido) {
    for (const item of layoutApiAjustado) {
      if (!item?.vista || !item.cartao || item.cartao.x <= item.vista.x) continue;
      const folga = item.cartao.x - (item.vista.x + item.vista.w);
      if (folga > 0.002 && folga < 0.03) item.vista = { ...item.vista, w: item.vista.w + folga - 0.002 };
    }
  }
  }
  // O plano feito antes da imagem manda. A leitura da arte só entra quando esse plano não veio.
  const layoutPlano = planoOk
    ? layoutPlanejado.map((item) => ({ ...item, cartao: opcoes.comCartao ? item.cartao : undefined }))
    : [];
  const layout = (planoOk ? layoutPlano : usouDeteccao ? layoutDetectadoFinal : layoutApiValido ? layoutApiAjustado : []) as typeof layoutDetectadoFinal;
  if (layout.length !== linhas.length) {
    throw new Error("A arte veio, mas os espaços dos produtos não foram encontrados. Gere de novo.");
  }
  const layoutFinal = layout.map((item, indice) => {
    const plano = ((layoutApiValido ? layoutApiAjustado[indice] : null) || layoutApi[indice] || null) as LayoutArteIa | null;
    const juntar = (campo?: CampoArteIa, planoCampo?: CampoArteIa) => (campo ? {
      ...campo,
      alinhamento: planoCampo?.alinhamento || campo.alinhamento,
      cor: planoCampo?.cor || campo.cor,
      peso: planoCampo?.peso || campo.peso,
      fonte: planoCampo?.fonte || campo.fonte,
      sombra: planoCampo?.sombra || campo.sombra,
      contorno: planoCampo?.contorno || campo.contorno,
      espacamento: planoCampo?.espacamento ?? campo.espacamento,
    } : campo);
    return {
      ...item,
      nome: juntar(item.nome, plano?.nome),
      vista: juntar(item.vista, plano?.vista),
      cartao: juntar(item.cartao, plano?.cartao),
      foto: plano?.foto,
    };
  });
  const caixa = (campo: { x: number; y: number; w: number; h: number }) => ({
    x: origemX + campo.x * aw,
    y: origemY + campo.y * ah,
    w: campo.w * aw,
    h: campo.h * ah,
  });
  const contrasteOk = (cor: string, fundo: number) => {
    const n = cor.replace("#", "");
    const r = parseInt(n.slice(0, 2), 16);
    const g = parseInt(n.slice(2, 4), 16);
    const b = parseInt(n.slice(4, 6), 16);
    const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return Math.abs(luz - fundo) >= 70;
  };
  const estiloDoCampo = (campo: CampoArteIa, lado: "nome" | "vista" | "cartao") => ({
    alinhamento: campo.alinhamento || "center",
    cor: campo.cor,
    peso: campo.peso || (lado === "nome" ? 700 : 800),
    fonte: campo.fonte || "Montserrat",
    sombra: campo.sombra,
    contorno: campo.contorno,
    espacamento: Number(campo.espacamento) || 0,
  });
  const camposNome = layoutFinal.map((item) => item.nome).filter(Boolean) as CampoArteIa[];
  const camposPreco = layoutFinal.flatMap((item) => [item.vista, item.cartao].filter(Boolean)) as CampoArteIa[];
  const tamanhoPadrao = (textos: string[], campos: CampoArteIa[], peso: number, familia: string) => {
    if (!campos.length) return 18;
    let tamanho = Math.max(12, Math.min(36, Math.floor(Math.min(...campos.map((campo) => caixa(campo).h)) * 0.58)));
    fonteCampanha(ctx, peso, tamanho, familia);
    while (tamanho > 11) {
      fonteCampanha(ctx, peso, tamanho, familia);
      const cabe = textos.every((texto, indice) => {
        const campo = campos[Math.min(indice, campos.length - 1)];
        return ctx.measureText(texto).width <= Math.max(20, caixa(campo).w - 18);
      });
      if (cabe) return tamanho;
      tamanho -= 1;
    }
    return tamanho;
  };
  const nomesTexto = linhas.map((linha) => (linha.secao || linha.nome).toUpperCase().split("\n").sort((a, b) => b.length - a.length)[0] || "");
  const precosTexto = linhas.flatMap((linha) => (
    linha.secao ? [] : [formatMoneyRs(linha.vista), ...(opcoes.comCartao ? [formatMoneyRs(linha.cartao)] : [])]
  ));
  const tamanhoNome = tamanhoPadrao(nomesTexto, camposNome, 700, "Montserrat");
  const tamanhoPreco = tamanhoPadrao(precosTexto, camposPreco, 800, "Montserrat");
  const escreverCampo = (texto: string, campo: CampoArteIa, lado: "nome" | "vista" | "cartao") => {
    const area = caixa(campo);
    if (area.x < -2 || area.y < -2 || area.x + area.w > W + 2 || area.y + area.h > H + 2) {
      throw new Error("Um preço ficou fora da arte. Gere de novo.");
    }
    const dadosLuz = ctx.getImageData(0, 0, W, H).data;
    const luzPonto = (x: number, y: number) => {
      const px = Math.max(0, Math.min(W - 1, Math.round(x)));
      const py = Math.max(0, Math.min(H - 1, Math.round(y)));
      const i = (py * W + px) * 4;
      return 0.2126 * dadosLuz[i] + 0.7152 * dadosLuz[i + 1] + 0.0722 * dadosLuz[i + 2];
    };
    if (barraJaEscrita(luzPonto, area, W, H)) limparTintaDoCampo(ctx, area);
    const fundo = luminanciaMedia(ctx, area.x, area.y, Math.max(1, area.w), Math.max(1, area.h));
    const fundoClaro = fundo >= 140;
    const estilo = estiloDoCampo(campo, lado);
    let cor = /^#[0-9a-fA-F]{6}$/.test(String(estilo.cor || "")) ? String(estilo.cor) : (fundoClaro ? "#1a1511" : "#fff8ea");
    if (!contrasteOk(cor, fundo)) cor = fundoClaro ? "#1a1511" : "#fff8ea";
    const peso = Math.min(800, Math.max(600, Math.round(Number(estilo.peso) || (lado === "nome" ? 700 : 800))));
    const tamanho = lado === "nome" ? tamanhoNome : tamanhoPreco;
    const alinhamento = estilo.alinhamento === "left" || estilo.alinhamento === "right" ? estilo.alinhamento : "center";
    const folga = Math.max(8, Math.round(area.w * 0.04));
    const larguraUtil = Math.max(20, area.w - folga * 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x + 2, area.y + 2, Math.max(1, area.w - 4), Math.max(1, area.h - 4));
    ctx.clip();
    ctx.textAlign = alinhamento;
    ctx.textBaseline = "middle";
    ctx.fillStyle = cor;
    fonteCampanha(ctx, peso, tamanho, estilo.fonte);
    if (estilo.espacamento) ctx.letterSpacing = `${estilo.espacamento}px`;
    let atual = tamanho;
    while (atual > 7 && ctx.measureText(texto.replace(/\n/g, " ")).width > larguraUtil && !texto.includes("\n")) {
      atual -= 1;
      fonteCampanha(ctx, peso, atual, estilo.fonte);
    }
    while (atual > 7 && texto.includes("\n") && texto.split("\n").some((parte) => ctx.measureText(parte.trim()).width > larguraUtil)) {
      atual -= 1;
      fonteCampanha(ctx, peso, atual, estilo.fonte);
    }
    const x = alinhamento === "center" ? area.x + area.w / 2 : alinhamento === "right" ? area.x + area.w - folga : area.x + folga;
    const y = area.y + area.h / 2;
    const sombra = estilo.sombra || (fundoClaro ? "rgba(26, 21, 17, 0.28)" : "rgba(255, 248, 234, 0.35)");
    ctx.shadowColor = sombra;
    ctx.shadowBlur = fundoClaro ? 2 : 4;
    ctx.shadowOffsetY = 1;
    if (!texto.includes("\n") && estilo.contorno && /^#[0-9a-fA-F]{6}$/.test(estilo.contorno)) {
      ctx.lineWidth = Math.max(2, Math.round(atual * 0.08));
      ctx.strokeStyle = estilo.contorno;
      ctx.strokeText(texto, x, y);
    } else if (!texto.includes("\n") && !contrasteOk(cor, fundo)) {
      ctx.lineWidth = Math.max(2, Math.round(atual * 0.07));
      ctx.strokeStyle = fundoClaro ? "rgba(255, 253, 248, 0.85)" : "rgba(26, 21, 17, 0.7)";
      ctx.strokeText(texto, x, y);
    }
    const linhasBase = texto.split("\n").map((parte) => parte.trim()).filter(Boolean);
    const linhasNome = linhasBase.flatMap((parte) => (
      ctx.measureText(parte).width <= larguraUtil ? [parte] : quebrar(ctx, parte, larguraUtil, 3)
    ));
    if (linhasNome.length > 1) {
      let corpo = atual;
      const cabeNaAltura = (corpoAtual: number, linhas: string[]) => linhas.length * Math.max(8, corpoAtual * 0.92) <= area.h - 4;
      while (corpo > 7 && (linhasNome.some((parte) => ctx.measureText(parte).width > larguraUtil) || !cabeNaAltura(corpo, linhasNome))) {
        corpo -= 1;
        fonteCampanha(ctx, peso, corpo, estilo.fonte);
      }
      const linhasFinais = linhasNome.flatMap((parte) => (
        ctx.measureText(parte).width <= larguraUtil ? [parte] : quebrar(ctx, parte, larguraUtil, 3)
      ));
      if (linhasFinais.some((parte) => ctx.measureText(parte).width > larguraUtil) || !cabeNaAltura(corpo, linhasFinais)) {
        ctx.restore();
        throw new Error("Um nome ou preço não coube no espaço da arte. Gere de novo.");
      }
      const passo = Math.max(8, corpo * 0.92);
      const inicio = y - ((linhasFinais.length - 1) * passo) / 2;
      linhasFinais.forEach((parte, indice) => ctx.fillText(parte, x, inicio + indice * passo));
      ctx.restore();
      return;
    }
    if (ctx.measureText(texto).width > larguraUtil) {
      let corpo = atual;
      let partes = quebrar(ctx, texto, larguraUtil, 3);
      while (corpo > 7 && (partes.length < 2 || partes.some((parte) => ctx.measureText(parte).width > larguraUtil))) {
        corpo -= 1;
        fonteCampanha(ctx, peso, corpo, estilo.fonte);
        partes = quebrar(ctx, texto, larguraUtil, 3);
      }
      if (partes.length > 1 && partes.every((parte) => ctx.measureText(parte).width <= larguraUtil)) {
        const passo = Math.max(8, corpo * 0.92);
        const inicio = y - ((partes.length - 1) * passo) / 2;
        partes.forEach((parte, indice) => ctx.fillText(parte, x, inicio + indice * passo));
        ctx.restore();
        return;
      }
      ctx.restore();
      throw new Error("Um nome ou preço não coube no espaço da arte. Gere de novo.");
    }
    ctx.fillText(texto, x, y);
    ctx.restore();
  };
  linhas.forEach((linha, indice) => {
    const item = layoutFinal[indice];
    if (!item?.nome) throw new Error("A arte veio, mas os espaços dos produtos não foram encontrados. Gere de novo.");
    escreverCampo((linha.secao || linha.nome).toUpperCase(), item.nome, "nome");
    if (linha.secao) return;
    if (!item.vista) throw new Error("A arte veio sem o espaço do preço à vista. Gere de novo.");
    if (opcoes.comCartao && item.cartao) {
      escreverCampo(`À vista\n${formatMoneyRs(linha.vista)}`, item.vista, "vista");
      const rotuloCartao = opcoes.precoFixoCartao ? "No cartão" : `${opcoes.parcelas || 10}x`;
      escreverCampo(`${rotuloCartao}\n${formatMoneyRs(linha.cartao)}`, item.cartao, "cartao");
    } else if (opcoes.comCartao) {
      const rotulo = opcoes.precoFixoCartao ? "Fixo" : `${opcoes.parcelas || 10}x`;
      escreverCampo(`${formatMoneyRs(linha.vista)}\n${rotulo} ${formatMoneyRs(linha.cartao)}`, item.vista, "vista");
    } else {
      escreverCampo(formatMoneyRs(linha.vista), item.vista, "vista");
    }
  });
  if (opcoes.paginas > 1) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#fffdf8";
    fonte(ctx, 700, 18);
    ctx.fillText(`${opcoes.pagina}/${opcoes.paginas}`, W - 36, H - 24);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não consegui gerar a imagem."))), "image/png");
  });
}

/** Pôster completo da IA: a imagem já vem pronta, só normaliza para 1620x1080. */
async function desenharPosterIa(imagem: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 1620;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui gerar a imagem neste aparelho.");
  const escala = Math.max(canvas.width / imagem.width, canvas.height / imagem.height);
  const w = imagem.width * escala;
  const h = imagem.height * escala;
  ctx.drawImage(imagem, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Não consegui gerar a imagem."))), "image/png");
  });
}

function TabelaPrecosConteudo() {
  const { client } = useClientAuth();
  const { storeId, storeName } = usePdvSession();
  // Primeiro render já com o cache desta loja/lojista; acesso é conferido em segundo plano.
  const cacheInicialRef = useRef<CacheTabelaPrecos | null | undefined>(undefined);
  if (cacheInicialRef.current === undefined) {
    cacheInicialRef.current = lerCacheTabela(client?.id || "", storeId || "");
  }
  const cacheInicial = cacheInicialRef.current;
  const produtosIniciais: PdvProduct[] = []; // abre sem categoria selecionada
  const [acesso, setAcesso] = useState<"carregando" | "ok" | "bloqueado" | "erro">("carregando");
  const [erro, setErro] = useState("");
  const [categorias, setCategorias] = useState<ProductCategory[]>(cacheInicial?.categorias || []);
  const [categoriaId, setCategoriaId] = useState("");
  const [produtos, setProdutos] = useState<PdvProduct[]>(produtosIniciais);
  const [marcados, setMarcados] = useState<Record<string, boolean>>(
    () => Object.fromEntries(produtosIniciais.map((item) => [item.id, precoVista(item) > 0])),
  );
  const [busca, setBusca] = useState("");
  const [listaAberta, setListaAberta] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const coresUnificadas = false; // produtos como selecionados, sem unificar cores
  const [coresSeparadas, setCoresSeparadas] = useState<Record<string, boolean>>({});
  const [gruposAbertos, setGruposAbertos] = useState<Record<string, boolean>>({});
  const [logoUrl, setLogoUrl] = useState("");
  const cacheProdutosRef = useRef(new Map<string, PdvProduct[]>());
  const temaId = cacheInicial?.temaId || temaInicial();
  const [titulo, setTitulo] = useState(""); // sem campo de título: usa a categoria; loja/logo da loja aberta
  const [chamadaLivre, setChamadaLivre] = useState("");
  const [modoPreco, setModoPreco] = useState<"vista" | "cartao">("cartao");
  const [parcelas, setParcelas] = useState(10);
  const [precoFixoCartao, setPrecoFixoCartao] = useState(false);
  const comCartao = modoPreco === "cartao";
  const origemCartao = "taxas" as const; // parcelado pela calculadora de taxas do sistema
  const [fixos, setFixos] = useState<Record<string, string>>({});
  const [taxas, setTaxas] = useState<number[] | null>(cacheInicial?.taxas || null);
  const [lojaApi, setLojaApi] = useState(cacheInicial?.lojaApi || "");
  const [modo, setModo] = useState<"tabela" | "panfleto">("tabela");
  const [modoImagem, setModoImagem] = useState<"unica" | "multiplas" | "personalizado">("unica");
  const [modoArte, setModoArte] = useState<"atual" | "completa">("atual");
  const [produtosPorImagem, setProdutosPorImagem] = useState(12);
  const [blocos, setBlocos] = useState<BlocoPanfleto[]>([]);
  const arrastandoRef = useRef<{ tipo: "bloco" | "item"; blocoId: string; produtoId?: string } | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [gerando, setGerando] = useState(false);
  const [iaConfigurada, setIaConfigurada] = useState(false);
  const [iaGerando, setIaGerando] = useState(false);
  const [iaEtapa, setIaEtapa] = useState("Analisando os produtos.");
  const [iaPercentual, setIaPercentual] = useState(1);
  const [iaPercentualEstimado, setIaPercentualEstimado] = useState(true);
  const [iaTempoDecorrido, setIaTempoDecorrido] = useState(0);
  const [iaTempoRestante, setIaTempoRestante] = useState<number | null>(null);
  const [iaPaginasProntas, setIaPaginasProntas] = useState(0);
  const [iaPaginasTotal, setIaPaginasTotal] = useState(1);
  const [iaParcialUrl, setIaParcialUrl] = useState("");
  const [campanhaIaId, setCampanhaIaId] = useState("");
  const [paginasFalhas, setPaginasFalhas] = useState<number[]>([]);
  const [fundoIA, setFundoIA] = useState("");
  const [geradas, setGeradas] = useState<Array<{ id: string; loja: string; categoria: string; pedido: string; imagemUrl: string; criadoEm: string }>>([]);
  const [visualizadorAberto, setVisualizadorAberto] = useState(false);
  const [visualizadorUrls, setVisualizadorUrls] = useState<string[]>([]);
  const [visualizadorIndice, setVisualizadorIndice] = useState(0);
  const [iaAviso, setIaAviso] = useState("");
  const blobsRef = useRef<Blob[]>([]);
  const paginasDesenhadasRef = useRef<Record<number, string>>({});
  const iaInicioRef = useRef(0);
  const buscaRef = useRef(0);
  const produtosCacheLocalRef = useRef<Record<string, PdvProduct[]>>(cacheInicial?.produtosPorCategoria || {});
  const categoriaNaTelaRef = useRef("");
  const chaveSessaoRef = useRef(chaveCacheTabela(client?.id || "", storeId || ""));

  const tema = TEMAS[TEMAS.length - 1];
  const pedido = useMemo(() => interpretarPedido(chamadaLivre, tema), [chamadaLivre, tema]);
  // Sem campanha/tema pronto: o desenho é o pôster da IA a partir do pedido
  // escrito + produtos/preços. As cores do pedido só servem ao reserva sem IA.
  const temaEfetivo = pedido.tema ? { ...tema, ...pedido.tema, id: pedido.temaIdCampanha || tema.id } : tema;
  const campanhaIa = pedido.temaIdCampanha || "sem-data";
  const comCartaoEfetivo = comCartao;
  const tituloEfetivo = titulo;
  const categoria = categorias.find((item) => String(item.code) === categoriaId);

  function trocarCategoria(valor: string) {
    const nova = categorias.find((item) => String(item.code) === valor);
    // Invalida qualquer resposta da categoria anterior e limpa a tela na hora:
    // lista, marcações e prévia nunca ficam mostrando a categoria velha.
    buscaRef.current += 1;
    categoriaNaTelaRef.current = valor;
    setCategoriaId(valor);
    const doCache = produtosCacheLocalRef.current[valor] || [];
    setProdutos(doCache);
    setMarcados(Object.fromEntries(doCache.map((item) => [item.id, precoVista(item) > 0])));
    setFixos({});
    setCoresSeparadas({});
    setGruposAbertos({});
    setBusca("");
    setPreviews([]);
    setErro("");
    setCarregando(Boolean(valor) && !doCache.length);
    setCarregandoMais(false);
    if (modo === "tabela") setTitulo(nova?.name || "");
  }
  const taxaCartao = taxas && taxas.length === 20 && Number.isFinite(Number(taxas[parcelas + 1])) ? Number(taxas[parcelas + 1]) : TAXA_10X_PADRAO;
  const taxa10x = taxaCartao;

  useEffect(() => {
    if (!client) return;
    let vivo = true;
    setAcesso("carregando");
    setErro("");
    (async () => {
      let permitido = permissaoDaSessao(client.email, client.username, EVENTO_TABELA_PRECOS);
      if (permitido === null) {
        const sessao = await carregarEventos(client.email, client.username).catch(() => null);
        permitido = sessao ? !sessao.catalogo || eventoPermitido(sessao.eventos, EVENTO_TABELA_PRECOS) : false;
      }
      if (!vivo) return;
      if (!permitido) {
        apagarCacheTabela(client.id, storeId || "");
        produtosCacheLocalRef.current = {};
        setCategorias([]); setProdutos([]); setMarcados({}); setCategoriaId("");
        setAcesso("bloqueado");
        return;
      }
      const { data } = await api.get("/clients/tabela-precos/acesso", {
        params: storeId ? { storeId } : undefined,
      });
      if (!vivo) return;
      setTaxas(Array.isArray(data?.taxas) ? data.taxas : null);
      setLojaApi(String(data?.store?.name || ""));
      setIaConfigurada(Boolean(data?.iaConfigurada));
      setAcesso("ok");
      api.get("/clients/tabela-precos/ia/geradas", { params: storeId ? { storeId } : undefined })
        .then((resposta) => { if (vivo) setGeradas(Array.isArray(resposta.data?.geradas) ? resposta.data.geradas : []); })
        .catch(() => undefined);
    })().catch((err) => {
      if (!vivo) return;
      const parsed = parseError(err);
      if ((err as { response?: { status?: number } })?.response?.status === 403) {
        apagarCacheTabela(client.id, storeId || "");
        produtosCacheLocalRef.current = {};
        setCategorias([]); setProdutos([]); setMarcados({}); setCategoriaId("");
        setAcesso("bloqueado");
      } else {
        // Sem rede/servidor: mantém o que já está na tela, mas gerar continua travado.
        setAcesso("erro");
        setErro(parsed.friend || parsed.message || "Não consegui conferir seu acesso agora. O que já estava carregado continua na tela.");
      }
    });
    return () => { vivo = false; };
  }, [client, storeId]);

  useEffect(() => {
    if (acesso !== "ok" || !iaConfigurada) return;
    let vivo = true;
    (async () => {
      try {
        const salvo = localStorage.getItem(chaveCampanhaIa(storeId || "")) || "";
        let campanha: CampanhaIaTela | null = null;
        if (/^camp_[a-f0-9]{32}$/.test(salvo)) {
          const resposta = await api.get(`/clients/tabela-precos/ia/campanha/${salvo}`, { timeout: 20000 }).catch(() => null);
          campanha = resposta?.data || null;
        }
        if (!campanha) {
          const atual = await api.get("/clients/tabela-precos/ia/campanha/atual", {
            params: storeId ? { storeId } : undefined,
            timeout: 20000,
          });
          const candidata = atual.data?.campanha as CampanhaIaTela | null;
          if (candidata && (candidata.status === "na_fila" || candidata.status === "processando" || candidata.status === "falhou")) {
            campanha = candidata;
          }
        }
        if (!vivo || !campanha?.id) return;
        setCampanhaIaId(campanha.id);
        setPaginasFalhas(campanha.paginas.filter((pagina) => pagina.status === "falhou").map((pagina) => pagina.indice));
        const logo = await logoDaGeracao();
        if (!vivo) return;
        if (campanha.modoArte === "completa") {
          const finais = campanha.paginas.filter((pagina) => pagina.status === "finalizada" && pagina.imagemUrl);
          if (finais.length) {
            const blobs: Blob[] = [];
            const urls: string[] = [];
            for (const pagina of finais) {
              const blob = await blobDaArte(pagina.imagemUrl);
              blobs[pagina.indice - 1] = blob;
              urls[pagina.indice - 1] = pagina.imagemUrl;
            }
            blobsRef.current = blobs;
            setPreviews(urls);
          }
        } else if (campanha.modoArte !== "completa" && campanha.paginas.some((pagina) => pagina.status === "arte_pronta" || pagina.status === "pronta")) {
          await mostrarPaginasCampanha(campanha, logo);
        }
        if (campanha.status === "pronta") {
          setIaAviso(campanha.paginasTotal > 1
            ? `Arte pronta em ${campanha.paginasTotal} páginas, com os preços do sistema.`
            : "Arte pronta. Os preços são os do sistema.");
          return;
        }
        if (campanha.status === "falhou") {
          setErro(campanha.erro || campanha.etapa || "A geração falhou. Tente de novo só a página que faltou.");
          setIaGerando(false);
          setGerando(false);
          return;
        }
        setGerando(true);
        setIaGerando(true);
        aplicarAndamentoCampanha(campanha);
        await acompanharCampanha(campanha.id, logo);
      } catch (falha) {
        if (!vivo) return;
        const motivo = falha instanceof Error ? falha.message : "";
        if (motivo) setErro(motivo);
      } finally {
        if (vivo) {
          setIaGerando(false);
          setGerando(false);
        }
      }
    })();
    const aoVoltar = () => {
      if (document.visibilityState === "visible" && campanhaIaId) {
        void api.get(`/clients/tabela-precos/ia/campanha/${campanhaIaId}`, { timeout: 20000 }).catch(() => undefined);
      }
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [acesso, iaConfigurada, storeId]);

  useEffect(() => {
    if (!iaGerando) return;
    const timer = window.setInterval(() => {
      if (iaInicioRef.current) setIaTempoDecorrido(Date.now() - iaInicioRef.current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [iaGerando]);

  // Logo da loja aberta: a mesma do topo do sistema. Lojas com marca
  // conhecida (BIG STORE, CONECTA, VILASTORE...) usam a logo da marca;
  // sem marca, vale a logo enviada da loja. Prévia e imagem/PDF usam a
  // mesma, trocando junto com a loja — nunca o placeholder.
  useEffect(() => {
    if (acesso === "bloqueado" || !storeId) { setLogoUrl(""); return; }
    const marca =
      logoDaMarca(lojaApi || storeName) ||
      arquivoDaMarca(localStorage.getItem(`pdv-store-marca:${storeId}`) || "");
    if (marca) { setLogoUrl(marca); return; }
    let vivo = true;
    let url = "";
    (async () => {
      try {
        const resposta = await api.get("/clients/store-logo/current", {
          params: { storeKey: storeId },
          responseType: "blob",
        });
        const blob = resposta.data as Blob;
        if (!vivo || resposta.status === 204 || !blob?.size) return;
        url = URL.createObjectURL(blob);
        setLogoUrl(url);
      } catch { if (vivo) setLogoUrl(""); }
    })();
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [acesso, storeId, lojaApi, storeName]);

  // Pré-carrega as categorias em paralelo à conferência de acesso; só mostra
  // para quem já tinha cache autorizado desta loja ou quando o acesso confirma.
  const categoriasPreRef = useRef<ProductCategory[] | null>(null);
  useEffect(() => {
    let vivo = true;
    loadProductCategories(true)
      .then((rows) => {
        const ativas = sortCategoryTree(rows.filter((item) => item.active));
        categoriasPreRef.current = ativas;
        if (vivo && (acesso === "ok" || cacheInicialRef.current)) setCategorias(ativas);
      })
      .catch((err) => { if (vivo && acesso === "ok") setErro(parseError(err).friend || "Não consegui carregar as categorias."); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acesso === "ok"]);

  // Troca de loja/lojista com a tela aberta: troca o cache junto, sem misturar dados.
  useEffect(() => {
    const chave = chaveCacheTabela(client?.id || "", storeId || "");
    if (!chave || chave === chaveSessaoRef.current) return;
    chaveSessaoRef.current = chave;
    const cache = lerCacheTabela(client?.id || "", storeId || "");
    cacheInicialRef.current = cache;
    produtosCacheLocalRef.current = cache?.produtosPorCategoria || {};
    categoriaNaTelaRef.current = "";
    const lista: PdvProduct[] = [];
    setCategorias(cache?.categorias || categoriasPreRef.current || []);
    setCategoriaId("");
    setProdutos(lista);
    setMarcados(Object.fromEntries(lista.map((item) => [item.id, precoVista(item) > 0])));
    setTaxas(cache?.taxas || null);
    setLojaApi(cache?.lojaApi || "");
    setBlocos([]);
    setPreviews([]);
  }, [client?.id, storeId]);

  // Guarda o estado autorizado para a próxima abertura já vir carregada.
  useEffect(() => {
    if (acesso !== "ok" || !client?.id || !storeId || !categorias.length) return;
    const mapa = { ...produtosCacheLocalRef.current };
    if (categoriaId && produtos.length) mapa[categoriaId] = produtos.slice(0, 400);
    const chaves = Object.keys(mapa).slice(-3);
    produtosCacheLocalRef.current = Object.fromEntries(chaves.map((k) => [k, mapa[k]]));
    gravarCacheTabela(client.id, storeId, {
      categorias,
      categoriaId,
      produtosPorCategoria: produtosCacheLocalRef.current,
      titulo,
      temaId,
      taxas,
      lojaApi,
    });
  }, [acesso, client?.id, storeId, categorias, categoriaId, produtos, titulo, temaId, taxas, lojaApi]);

  useEffect(() => {
    const token = ++buscaRef.current;
    if (acesso !== "ok" || !categoriaId || !categoria) {
      // Conferindo acesso: o cache desta loja continua na tela, sem travar.
      if (acesso === "bloqueado" || !categoriaId) {
        setProdutos([]);
        setMarcados({});
        setFixos({});
        setCoresSeparadas({});
        setGruposAbertos({});
      }
      setCarregando(false);
      setCarregandoMais(false);
      return () => { if (buscaRef.current === token) buscaRef.current += 1; };
    }
    setErro("");
    setPreviews([]);
    const jaNaTela = categoriaNaTelaRef.current === categoriaId && produtos.length > 0;
    if (!jaNaTela) {
      setProdutos([]);
      setMarcados({});
      setFixos({});
      setCoresSeparadas({});
      setGruposAbertos({});
    }
    categoriaNaTelaRef.current = categoriaId;
    const chaveCache = `${storeId || ""}|${categoria.code}|${categoria.id}`;
    const emCache = cacheProdutosRef.current.get(chaveCache) || produtosCacheLocalRef.current[categoriaId];
    if (emCache && cacheProdutosRef.current.has(chaveCache)) {
      setProdutos(emCache);
      setMarcados(Object.fromEntries(emCache.map((item) => [item.id, precoVista(item) > 0])));
      setFixos({});
      setCarregando(false);
      setCarregandoMais(false);
      return () => { if (buscaRef.current === token) buscaRef.current += 1; };
    }
    if (emCache?.length && !jaNaTela) {
      setProdutos(emCache);
      setMarcados(Object.fromEntries(emCache.map((item) => [item.id, precoVista(item) > 0])));
    }
    setCarregando(!emCache?.length && !jaNaTela);
    setCarregandoMais(Boolean(emCache?.length || jaNaTela));
    (async () => {
      const ids = new Set<string>([categoria.id]);
      let mudou = true;
      while (mudou) {
        mudou = false;
        for (const item of categorias) {
          if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) { ids.add(item.id); mudou = true; }
        }
      }
      const nomes = categorias.filter((item) => ids.has(item.id)).map((item) => item.name);
      const filtros = [...ids, ...nomes].join(",");
      const buscarPagina = async (pagina: number) => {
        const { data } = await api.get("/clients/products", {
          params: { ativo: "1", page: pagina, limit: 200, stockField: "loja", order: "name", categorias: filtros, storeId: storeId || undefined },
        });
        return {
          lote: (Array.isArray(data?.products) ? data.products : []) as PdvProduct[],
          total: Number(data?.total) || 0,
        };
      };
      const juntar = (lotes: PdvProduct[][]) => {
        const vistos = new Set<string>();
        const todos: PdvProduct[] = [];
        for (const lote of lotes) {
          for (const item of lote) {
            if (item?.id && !vistos.has(item.id)) { vistos.add(item.id); todos.push(item); }
          }
        }
        todos.sort((a, b) => compararModelo(nomeProduto(a), nomeProduto(b)));
        return todos;
      };
      const mostrar = (todos: PdvProduct[], completa: boolean, podeCache = completa) => {
        if (token !== buscaRef.current) return;
        setProdutos(todos);
        // Marcações só dos produtos desta categoria; nada da anterior é mesclado.
        setMarcados((atual) => Object.fromEntries(
          todos.map((item) => [item.id, item.id in atual ? atual[item.id] : precoVista(item) > 0]),
        ));
        if (completa && podeCache && todos.length) {
          cacheProdutosRef.current.set(chaveCache, todos);
        }
      };
      // Primeira página já aparece; o restante vem em paralelo, sem esperar tudo.
      const primeira = await buscarPagina(1);
      if (token !== buscaRef.current) return;
      const total = primeira.total || primeira.lote.length;
      const paginas = Math.min(20, Math.max(1, Math.ceil(total / 200)));
      if (paginas <= 1 || !primeira.lote.length) {
        mostrar(juntar([primeira.lote]), true, primeira.lote.length > 0);
        return;
      }
      mostrar(juntar([primeira.lote]), false);
      setCarregando(false);
      setCarregandoMais(true);
      let falhas = 0;
      const resto = await Promise.all(
        Array.from({ length: paginas - 1 }, (_, i) => buscarPagina(i + 2).then((r) => r.lote).catch(() => { falhas += 1; return [] as PdvProduct[]; })),
      );
      if (token !== buscaRef.current) return;
      mostrar(juntar([primeira.lote, ...resto]), true, falhas === 0);
    })().catch((err) => {
      if (token !== buscaRef.current) return;
      setErro(parseError(err).friend || parseError(err).message || "Não consegui atualizar os produtos da categoria.");
      if (!emCache?.length && !jaNaTela) {
        setProdutos([]);
        setMarcados({});
        setFixos({});
      }
    }).finally(() => {
      if (token === buscaRef.current) { setCarregando(false); setCarregandoMais(false); }
    });
    return () => { if (buscaRef.current === token) buscaRef.current += 1; };
  }, [acesso, categoriaId, categoria, categorias, storeId]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return produtos;
    return produtos.filter((item) => `${nomeProduto(item)} ${item.code || ""}`.toLowerCase().includes(termo));
  }, [produtos, busca]);

  const selecionados = useMemo(
    () => produtos.filter((item) => marcados[item.id] && precoVista(item) > 0),
    [produtos, marcados],
  );

  const gruposVisiveis = useMemo(() => {
    const grupos: { chave: string; nome: string; produtos: PdvProduct[] }[] = [];
    const porChave = new Map<string, { chave: string; nome: string; produtos: PdvProduct[] }>();
    for (const produto of visiveis) {
      const chave = coresUnificadas ? chaveGrupo(produto) : produto.id;
      const existente = porChave.get(chave);
      if (existente) existente.produtos.push(produto);
      else {
        const grupo = { chave, nome: coresUnificadas ? nomeSemCor(nomeProduto(produto)) : nomeProduto(produto), produtos: [produto] };
        porChave.set(chave, grupo);
        grupos.push(grupo);
      }
    }
    return grupos;
  }, [visiveis, coresUnificadas]);

  const totalPanfleto = blocos.reduce((soma, bloco) => soma + bloco.produtos.length, 0);

  function adicionarAoPanfleto() {
    if (!categoria || !selecionados.length) return;
    setBlocos((atual) => {
      const existente = atual.find((bloco) => bloco.titulo === categoria.name);
      if (!existente) {
        return [...atual, { id: `${categoria.id}-${Date.now()}`, titulo: categoria.name, produtos: [...selecionados] }];
      }
      const ids = new Set(existente.produtos.map((item) => item.id));
      return atual.map((bloco) => bloco.id === existente.id
        ? { ...bloco, produtos: [...bloco.produtos, ...selecionados.filter((item) => !ids.has(item.id))] }
        : bloco);
    });
  }

  function moverBloco(blocoId: string, direcao: -1 | 1) {
    setBlocos((atual) => {
      const indice = atual.findIndex((bloco) => bloco.id === blocoId);
      const destino = indice + direcao;
      if (indice < 0 || destino < 0 || destino >= atual.length) return atual;
      const copia = [...atual];
      [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
      return copia;
    });
  }

  function moverItem(blocoId: string, produtoId: string, direcao: -1 | 1) {
    setBlocos((atual) => atual.map((bloco) => {
      if (bloco.id !== blocoId) return bloco;
      const indice = bloco.produtos.findIndex((item) => item.id === produtoId);
      const destino = indice + direcao;
      if (indice < 0 || destino < 0 || destino >= bloco.produtos.length) return bloco;
      const produtos = [...bloco.produtos];
      [produtos[indice], produtos[destino]] = [produtos[destino], produtos[indice]];
      return { ...bloco, produtos };
    }));
  }

  function soltarNoBloco(blocoDestinoId: string) {
    const arrastando = arrastandoRef.current;
    arrastandoRef.current = null;
    if (!arrastando) return;
    if (arrastando.tipo === "bloco") {
      setBlocos((atual) => {
        const origem = atual.findIndex((bloco) => bloco.id === arrastando.blocoId);
        const destino = atual.findIndex((bloco) => bloco.id === blocoDestinoId);
        if (origem < 0 || destino < 0 || origem === destino) return atual;
        const copia = [...atual];
        const [movido] = copia.splice(origem, 1);
        copia.splice(destino, 0, movido);
        return copia;
      });
      return;
    }
    if (arrastando.blocoId === blocoDestinoId || !arrastando.produtoId) return;
    setBlocos((atual) => {
      const origem = atual.find((bloco) => bloco.id === arrastando.blocoId);
      const produto = origem?.produtos.find((item) => item.id === arrastando.produtoId);
      if (!produto) return atual;
      return atual
        .map((bloco) => {
          if (bloco.id === arrastando.blocoId) {
            return { ...bloco, produtos: bloco.produtos.filter((item) => item.id !== produto.id) };
          }
          if (bloco.id === blocoDestinoId && !bloco.produtos.some((item) => item.id === produto.id)) {
            return { ...bloco, produtos: [...bloco.produtos, produto] };
          }
          return bloco;
        })
        .filter((bloco) => bloco.produtos.length > 0);
    });
  }

  function soltarNoItem(blocoId: string, produtoDestinoId: string) {
    const arrastando = arrastandoRef.current;
    if (!arrastando || arrastando.tipo !== "item" || !arrastando.produtoId) return;
    if (arrastando.blocoId !== blocoId) { soltarNoBloco(blocoId); return; }
    arrastandoRef.current = null;
    setBlocos((atual) => atual.map((bloco) => {
      if (bloco.id !== blocoId) return bloco;
      const origem = bloco.produtos.findIndex((item) => item.id === arrastando.produtoId);
      const destino = bloco.produtos.findIndex((item) => item.id === produtoDestinoId);
      if (origem < 0 || destino < 0 || origem === destino) return bloco;
      const produtos = [...bloco.produtos];
      const [movido] = produtos.splice(origem, 1);
      produtos.splice(destino, 0, movido);
      return { ...bloco, produtos };
    }));
  }

  function cartaoDoProduto(produto: PdvProduct) {
    const vista = precoVista(produto);
    if (precoFixoCartao) {
      const digitado = fixos[produto.id];
      if (digitado !== undefined && digitado.trim()) return parseMoneyBr(digitado);
    }
    return precoCartaoTaxas(vista, taxaCartao, parcelas);
  }

  function alternarPrecoFixo(ligado: boolean) {
    setPrecoFixoCartao(ligado);
    if (ligado) {
      // Congela o preço do cartão atual de cada produto: mudar as
      // parcelas depois não muda o preço fixo (editável na lista).
      setFixos((atual) => {
        const novo = { ...atual };
        for (const produto of produtos) {
          if (!novo[produto.id]?.trim()) novo[produto.id] = formatMoneyRs(precoCartaoTaxas(precoVista(produto), taxaCartao, parcelas)).replace("R$ ", "");
        }
        return novo;
      });
    }
  }

  /** Mesmo modelo, capacidade, condição e preço viram uma linha. Só a cor pode variar. A lista da tela não muda. */
  function linhasDeProdutos(lista: PdvProduct[]): LinhaTabela[] {
    const saida: Array<{ ordem: number; linha: LinhaTabela }> = [];
    const grupos = new Map<string, { ordem: number; produtos: PdvProduct[] }>();
    lista.forEach((produto, ordem) => {
      const vista = precoVista(produto);
      if (!(vista > 0)) return;
      const cartao = cartaoDoProduto(produto);
      const base = nomeSemCor(nomeTabela(nomeProduto(produto)));
      const cor = corDoProduto(produto);
      if (coresSeparadas[produto.id]) {
        saida.push({
          ordem,
          linha: {
            nome: cor ? `${base} ${cor}` : nomeTabela(nomeProduto(produto)),
            vista,
            cartao,
            produtoId: produto.id,
            photoFileId: produto.photoFileId,
          },
        });
        return;
      }
      const chave = comCartaoEfetivo
        ? `${semAcento(base)}|${Math.round(vista * 100)}|${Math.round(cartao * 100)}`
        : `${semAcento(base)}|${Math.round(vista * 100)}`;
      const grupo = grupos.get(chave);
      if (grupo) grupo.produtos.push(produto);
      else grupos.set(chave, { ordem, produtos: [produto] });
    });
    for (const grupo of grupos.values()) {
      const cores = juntarCores(grupo.produtos.map(corDoProduto).filter(Boolean));
      const base = nomeSemCor(nomeTabela(nomeProduto(grupo.produtos[0]))).toUpperCase();
      const nome = grupo.produtos.length > 1 && cores
        ? `${base}\n${cores.toUpperCase()}`
        : (cores ? `${base} ${cores.toUpperCase()}` : base);
      const comFoto = grupo.produtos.find((produto) => produto.photoFileId) || grupo.produtos[0];
      saida.push({
        ordem: grupo.ordem,
        linha: {
          nome,
          vista: precoVista(grupo.produtos[0]),
          cartao: cartaoDoProduto(grupo.produtos[0]),
          produtoId: comFoto.id,
          photoFileId: comFoto.photoFileId,
        },
      });
    }
    return saida.sort((a, b) => a.ordem - b.ordem).map((item) => item.linha);
  }

  const linhasPrevia: LinhaTabela[] = modo === "panfleto"
    ? blocos.length
      ? blocos.flatMap((bloco) => [{ nome: "", vista: 0, cartao: 0, secao: bloco.titulo }, ...linhasDeProdutos(bloco.produtos)])
      : categoria
        ? [{ nome: "", vista: 0, cartao: 0, secao: categoria.name }, ...linhasDeProdutos(selecionados)]
        : []
    : linhasDeProdutos(selecionados);

  const assinaturaPoster = JSON.stringify({ loja: lojaApi || storeName, pedido: chamadaLivre, comCartao: comCartaoEfetivo, parcelas, precoFixoCartao, linhas: linhasPrevia });
  const assinaturaPosterRef = useRef("");
  useEffect(() => {
    if (assinaturaPosterRef.current && assinaturaPosterRef.current !== assinaturaPoster) {
      setFundoIA("");
      setIaAviso("");
    }
    assinaturaPosterRef.current = assinaturaPoster;
  }, [assinaturaPoster]);

  async function gerarArteIa(linhasPoster?: LinhaTabela[]) {
    if (iaGerando) return "";
    if (!iaConfigurada) { setErro("A geração de pôster está indisponível no momento. Avise o diretor/supervisor."); return ""; }
    const linhas = (linhasPoster || linhasPrevia).filter((linha) => linha.secao || linha.vista > 0);
    if (!linhas.some((linha) => !linha.secao)) {
      setErro("Marque os produtos da tabela antes de gerar o pôster com IA.");
      return "";
    }
    if (comCartaoEfetivo && !origemCartao) {
      setErro("Escolha a origem do preço do cartão antes de gerar o pôster.");
      return "";
    }
    setIaGerando(true);
    setErro("");
    try {
      // Pedidos curtos: inicia e consulta até ficar pronta, para o
      // proxy não cortar uma requisição longa de geração.
      let { data } = await api.post("/clients/tabela-precos/ia/gerar", {
        storeId: storeId || undefined,
        loja: lojaApi || storeName,
        temaId: campanhaIa,
        campanha: campanhaIa,
        pedido: chamadaLivre.trim(),
        categoria: categoria?.name || tituloEfetivo,
        titulo: tituloEfetivo.trim() || categoria?.name || "",
        comCartao: comCartaoEfetivo,
        parcelas,
        precoFixoCartao,
        linhas: linhas.slice(0, 12).map((linha) => ({ nome: linha.nome, vista: linha.vista, cartao: linha.cartao, secao: linha.secao })),
      }, { timeout: 30000 });
      const inicio = Date.now();
      while (!data?.imagem && !data?.imagemUrl && data?.previsaoId && Date.now() - inicio < 180000) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        const consulta = await api.post("/clients/tabela-precos/ia/status", { previsaoId: data.previsaoId }, { timeout: 30000 });
        data = consulta.data;
      }
      let imagem = String(data?.imagem || "");
      const imagemUrl = String(data?.imagemUrl || "");
      if (!imagem && imagemUrl) {
        // A API devolve só a URL (resposta pequena, igual ao /ia/config);
        // o navegador baixa a arte e embute para o canvas não travar.
        try {
          const blob = await blobDaArte(imagemUrl);
          imagem = await new Promise<string>((resolve, reject) => {
            const leitor = new FileReader();
            leitor.onload = () => resolve(String(leitor.result || ""));
            leitor.onerror = () => reject(new Error("leitura"));
            leitor.readAsDataURL(blob);
          });
        } catch {
          imagem = imagemUrl;
        }
      }
      if (imagem) {
        setFundoIA(imagem);
        api.get("/clients/tabela-precos/ia/geradas", { params: storeId ? { storeId } : undefined })
          .then((resposta) => setGeradas(Array.isArray(resposta.data?.geradas) ? resposta.data.geradas : []))
          .catch(() => undefined);
        setIaAviso("Pôster pronto na prévia. Confira produtos e preços antes de baixar; se algo sair errado, gere outra arte.");
      } else {
        setErro("A IA respondeu sem a arte. Tente de novo em instantes.");
      }
      return imagem;
    } catch (err) {
      const e = err as { code?: string; response?: { status?: number; data?: { friend?: string; message?: string; code?: string } } };
      const doServidor = e?.response?.data?.friend || e?.response?.data?.message;
      const etapaServidor = String((e?.response?.data as { etapa?: string } | undefined)?.etapa || "");
      if (doServidor) {
        setErro(etapaServidor ? `${doServidor} (etapa: ${etapaServidor})` : doServidor);
      } else if (e?.code === "ECONNABORTED") {
        setErro("A IA demorou demais para responder. Tente de novo.");
      } else if (!e?.response) {
        // Sem resposta no gerar: diagnóstico em etapas separadas e curtas,
        // um pedido por etapa, parando na primeira que falhar/sem resposta.
        const etapasDiag = ["post-vazio", "post-payload-gerar", "chave", "replicate-criar"];
        let parou = "";
        let detalhe = "";
        for (const etapa of etapasDiag) {
          try {
            const diag = await api.post("/clients/tabela-precos/ia/diag", {
              etapa,
              storeId: storeId || undefined,
              temaId: campanhaIa,
              pedido: chamadaLivre.trim(),
              categoria: categoria?.name || tituloEfetivo,
            }, { timeout: etapa === "replicate-criar" ? 15000 : 10000 });
            if (!diag.data?.ok) { parou = String(diag.data?.etapa || etapa); detalhe = String(diag.data?.detalhe || ""); break; }
          } catch {
            parou = etapa;
            detalhe = "sem resposta nesta etapa";
            break;
          }
        }
        setErro(parou
          ? `A arte parou na etapa: ${parou}${detalhe ? ` (${detalhe})` : ""}. Avise o suporte com esse nome e o horário.`
          : "O servidor respondeu a todas as etapas do diagnóstico, mas não ao pedido da arte. Tente de novo; se repetir, avise o suporte com o horário.");
      } else {
        setErro(`A IA não conseguiu gerar a arte agora (servidor respondeu ${e.response.status}). Tente de novo em instantes.`);
      }
      return "";
    } finally {
      setIaGerando(false);
    }
  }

  function linhasArteMarcadas(): LinhaTabela[] {
    if (modo === "panfleto") {
      return blocos.flatMap((bloco) => [
        { nome: "", vista: 0, cartao: 0, secao: bloco.titulo },
        ...linhasDeProdutos(bloco.produtos),
      ]);
    }
    return linhasDeProdutos(selecionados);
  }

  async function logoDaGeracao() {
    const marcaLoja =
      logoDaMarca(lojaApi || storeName) ||
      (storeId ? arquivoDaMarca(localStorage.getItem(`pdv-store-marca:${storeId}`) || "") : "");
    let logo: HTMLImageElement | null = logoUrl
      ? await carregarImagem(logoUrl)
      : marcaLoja
        ? await carregarImagem(marcaLoja)
        : null;
    if (!logo && storeId) {
      try {
        const resposta = await api.get("/clients/store-logo/current", {
          params: { storeKey: storeId },
          responseType: "blob",
        });
        const blob = resposta.data as Blob;
        if (resposta.status !== 204 && blob?.size) {
          const url = URL.createObjectURL(blob);
          logo = await carregarImagem(url);
          URL.revokeObjectURL(url);
        }
      } catch { logo = null; }
    }
    return logo;
  }

  async function enviarImagemFinal(arteId: string, blob: Blob) {
    const form = new FormData();
    form.append("arquivo", blob, "tabela-final.png");
    const { data } = await api.post(`/clients/tabela-precos/ia/finalizar/${arteId}`, form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120000,
    });
    return String(data?.imagemUrl || "");
  }

  function abrirVisualizador(urls: string[], indice = 0) {
    const lista = urls.filter(Boolean);
    if (!lista.length) return;
    setVisualizadorUrls(lista);
    setVisualizadorIndice(indice);
    setVisualizadorAberto(true);
  }

  function aplicarAndamentoCampanha(campanha: CampanhaIaTela) {
    setCampanhaIaId(campanha.id);
    setIaEtapa(campanha.etapa || "Gerando a campanha.");
    const finalizadas = campanha.paginasFinalizadas ?? campanha.paginas.filter((p) => p.status === "finalizada").length;
    setIaPaginasProntas(finalizadas);
    setIaPaginasTotal(campanha.paginasTotal || 1);
    setIaParcialUrl(campanha.parcialUrl || campanha.paginas.find((pagina) => pagina.parcialUrl)?.parcialUrl || "");
    let percentual = Math.max(1, Math.min(100, Number(campanha.percentual) || 1));
    if (campanha.status === "pronta") percentual = 100;
  setIaPercentual(percentual);
    setIaPercentualEstimado(Boolean(campanha.percentualEstimado) && campanha.status !== "pronta");
    if (typeof campanha.tempoDecorridoMs === "number") {
      setIaTempoDecorrido(campanha.tempoDecorridoMs);
      iaInicioRef.current = Date.now() - campanha.tempoDecorridoMs;
    }
    setIaTempoRestante(typeof campanha.tempoRestanteMs === "number" ? campanha.tempoRestanteMs : null);
    setPaginasFalhas(campanha.paginas.filter((pagina) => pagina.status === "falhou").map((pagina) => pagina.indice));
  }

  async function mostrarPaginasCampanha(campanha: CampanhaIaTela, logo: HTMLImageElement | null) {
    if (campanha.modoArte === "completa") return;
    const falhas: number[] = [];
    let primeiroErro = "";
    const comCartaoCampanha = typeof campanha.comCartao === "boolean" ? campanha.comCartao : comCartaoEfetivo;
    const parcelasCampanha = campanha.parcelas ?? parcelas;
    const fixoCampanha = typeof campanha.precoFixoCartao === "boolean" ? campanha.precoFixoCartao : precoFixoCartao;
    const alvo = campanha.paginas.filter((item) => (
      (item.status === "arte_pronta" || item.status === "pronta" || item.status === "finalizada")
      && (item.arteUrl || item.imagemUrl)
      && item.arteId
    ));
    for (const pagina of alvo) {
      const arteId = String(pagina.arteId || "");
      const chave = `${arteId}:${pagina.status}`;
      if (pagina.status === "finalizada" && pagina.imagemUrl && paginasDesenhadasRef.current[pagina.indice] === chave) {
        setPreviews((atuais) => {
          const proximas = atuais.slice();
          if (!proximas[pagina.indice - 1]) proximas[pagina.indice - 1] = pagina.imagemUrl;
          return proximas;
        });
        continue;
      }
      const urlArte = pagina.arteUrl || pagina.imagemUrl;
      if (!urlArte) continue;
      if (paginasDesenhadasRef.current[pagina.indice] === chave && blobsRef.current[pagina.indice - 1] && pagina.status === "finalizada") continue;
      setIaEtapa(`Inserindo nomes e preços${campanha.paginasTotal > 1 ? ` (página ${pagina.indice})` : ""}.`);
      setIaPercentualEstimado(true);
      try {
        const blobArte = await blobDaArte(urlArte);
        const dataUrl = await lerBlobComoUrl(blobArte);
        const imagem = await carregarImagem(dataUrl);
        if (!imagem) throw new Error("A arte da OpenAI não chegou para montar a tabela.");
        const linhasPagina = (pagina.linhas || []).map((linha) => {
          const marcado = selecionados.find((produto) => nomeProduto(produto) === String(linha.nome || ""));
          return {
            nome: String(linha.nome || ""),
            vista: Number(linha.vista) || 0,
            cartao: Number(linha.cartao) || 0,
            secao: linha.secao,
            produtoId: linha.produtoId || marcado?.id,
            photoFileId: linha.photoFileId || marcado?.photoFileId,
          };
        });
        const blob = await desenharPaginaArteIa({
          loja: lojaApi || storeName,
          categoria: categoria?.name || tituloEfetivo,
          titulo: tituloEfetivo.trim() || categoria?.name || "Tabela de preços",
          comCartao: comCartaoCampanha,
          parcelas: parcelasCampanha,
          precoFixoCartao: fixoCampanha,
          linhas: linhasPagina,
          pagina: pagina.indice,
          paginas: campanha.paginasTotal,
          logo,
          fundoIA: imagem,
          logoNaFoto: true,
          layout: pagina.layout,
        });
        setIaEtapa(`Salvando imagem final${campanha.paginasTotal > 1 ? ` (página ${pagina.indice})` : ""}.`);
        const urlFinal = await enviarImagemFinal(arteId, blob);
        const blobs = blobsRef.current.slice();
        blobs[pagina.indice - 1] = blob;
        blobsRef.current = blobs;
        paginasDesenhadasRef.current[pagina.indice] = `${arteId}:finalizada`;
        const previaUrl = urlFinal || URL.createObjectURL(blob);
        setPreviews((atuais) => {
          const proximas = atuais.slice();
          if (proximas[pagina.indice - 1] && proximas[pagina.indice - 1].startsWith("blob:")) URL.revokeObjectURL(proximas[pagina.indice - 1]);
          proximas[pagina.indice - 1] = previaUrl;
          return proximas;
        });
      } catch (falha) {
        falhas.push(pagina.indice);
        if (!primeiroErro) primeiroErro = falha instanceof Error ? falha.message : "A página não pôde ser montada.";
      }
    }
    if (falhas.length) {
      setPaginasFalhas((atuais) => [...new Set([...atuais, ...falhas])].sort((a, b) => a - b));
      throw new Error(`A página ${falhas.join(", ")} falhou em Inserindo nomes e preços. ${primeiroErro} As outras páginas foram mantidas.`);
    }
  }

  async function acompanharCampanha(id: string, logo: HTMLImageElement | null) {
    let falhasSeguidas = 0;
    while (true) {
      try {
        const { data } = await api.get(`/clients/tabela-precos/ia/campanha/${id}`, { timeout: 20000 });
        falhasSeguidas = 0;
        let campanha = data as CampanhaIaTela;
        aplicarAndamentoCampanha(campanha);
        if (campanha.modoArte === "completa") {
          const finais = campanha.paginas.filter((pagina) => pagina.status === "finalizada" && pagina.imagemUrl);
          if (finais.length) {
            const blobs: Blob[] = [];
            const urls: string[] = [];
            for (const pagina of finais) {
              const blob = await blobDaArte(pagina.imagemUrl);
              blobs[pagina.indice - 1] = blob;
              urls[pagina.indice - 1] = pagina.imagemUrl;
            }
            blobsRef.current = blobs;
            setPreviews(urls);
          }
        } else if (campanha.modoArte !== "completa" && campanha.paginas.some((pagina) => pagina.status === "arte_pronta" || pagina.status === "pronta")) {
          await mostrarPaginasCampanha(campanha, logo);
          const atualizada = await api.get(`/clients/tabela-precos/ia/campanha/${id}`, { timeout: 20000 });
          campanha = atualizada.data as CampanhaIaTela;
          aplicarAndamentoCampanha(campanha);
        }
        if (campanha.status === "pronta") {
          setIaPercentual(100);
          setIaPercentualEstimado(false);
          setIaParcialUrl("");
          setIaAviso(campanha.paginasTotal > 1
            ? `Arte pronta em ${campanha.paginasTotal} páginas, com os preços do sistema.`
            : "Arte pronta. Os preços são os do sistema.");
          localStorage.setItem(chaveCampanhaIa(storeId || ""), campanha.id);
          api.get("/clients/tabela-precos/ia/geradas", { params: storeId ? { storeId } : undefined })
            .then((resposta) => setGeradas(Array.isArray(resposta.data?.geradas) ? resposta.data.geradas : []))
            .catch(() => undefined);
          return campanha;
        }
        if (campanha.status === "falhou") {
          throw new Error(campanha.erro || campanha.etapa || "A geração falhou. Tente de novo só a página que faltou.");
        }
      } catch (falha) {
        const temResposta = Boolean((falha as { response?: unknown })?.response);
        if (temResposta || falha instanceof Error && !/Network Error|timeout|ECONNABORTED/i.test(falha.message)) {
          throw falha;
        }
        falhasSeguidas += 1;
        setIaEtapa("Sem conexão no momento. A geração continua no servidor.");
        if (falhasSeguidas > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, Math.min(8000, 1500 * falhasSeguidas)));
          continue;
        }
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000));
    }
  }

  async function repetirPagina(indice: number) {
    if (!campanhaIaId) return;
    setErro("");
    setGerando(true);
    setIaGerando(true);
    setIaEtapa(`Gerando página ${indice} de novo.`);
    try {
      await api.post(`/clients/tabela-precos/ia/campanha/${campanhaIaId}/pagina/${indice}/repetir`, { refazer: true }, { timeout: 20000 });
      const logo = await logoDaGeracao();
      await acompanharCampanha(campanhaIaId, logo);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não consegui repetir essa página.");
    } finally {
      setIaGerando(false);
      setGerando(false);
    }
  }

  async function gerar() {
    if (acesso !== "ok") return;
    if (comCartaoEfetivo && !origemCartao) { setErro("Escolha a origem do preço do cartão."); return; }
    if (modoImagem === "personalizado" && !(produtosPorImagem >= 1)) { setErro("Informe quantos produtos entram em cada imagem."); return; }
    const ehPanfleto = modo === "panfleto";
    if (ehPanfleto ? !totalPanfleto : (!categoria || !selecionados.length)) return;
    setGerando(true);
    setErro("");
    try {
      const linhas: LinhaTabela[] = ehPanfleto
        ? blocos.flatMap((bloco) => [
            { nome: "", vista: 0, cartao: 0, secao: bloco.titulo },
            ...linhasDeProdutos(bloco.produtos),
          ])
        : linhasDeProdutos(selecionados);
      if (comCartaoEfetivo && linhas.some((linha) => !linha.secao && !(linha.cartao > 0))) {
        throw new Error("Confira o preço fixo em 10x dos produtos marcados.");
      }

      const marcaLoja =
        logoDaMarca(lojaApi || storeName) ||
        (storeId ? arquivoDaMarca(localStorage.getItem(`pdv-store-marca:${storeId}`) || "") : "");
      let logo: HTMLImageElement | null = logoUrl
        ? await carregarImagem(logoUrl)
        : marcaLoja
          ? await carregarImagem(marcaLoja)
          : null;
      if (!logo && storeId) {
        try {
          const resposta = await api.get("/clients/store-logo/current", {
            params: { storeKey: storeId },
            responseType: "blob",
          });
          const blob = resposta.data as Blob;
          if (resposta.status !== 204 && blob?.size) {
            const url = URL.createObjectURL(blob);
            logo = await carregarImagem(url);
            URL.revokeObjectURL(url);
          }
        } catch { logo = null; }
      }

      const primeiroComFoto = ehPanfleto
        ? blocos.flatMap((bloco) => bloco.produtos).find((item) => urlFotoProduto(item.id, item.photoFileId))
        : selecionados.find((item) => urlFotoProduto(item.id, item.photoFileId));
      const foto = primeiroComFoto
        ? await carregarImagem(urlFotoProduto(primeiroComFoto.id, primeiroComFoto.photoFileId), true)
        : null;

      // Uma imagem só, horizontal: a tabela ganha colunas para caber todo mundo.
      const tituloImagem = tituloEfetivo.trim() || (ehPanfleto ? "Panfleto de ofertas" : categoria?.name || "Tabela de preços");
      let fundoIa: HTMLImageElement | null = null;
      let logoNaFoto = false;
      let avisoIa = "";
      const paginasArte = iaConfigurada ? fatiarLinhasArte(linhas, modoImagem, produtosPorImagem) : [linhas];
      const blobs: Blob[] = [];
      try {
        setIaGerando(true);
        setIaEtapa("Agrupando os produtos.");
        setIaPercentual(1);
        setIaPercentualEstimado(true);
        setIaTempoDecorrido(0);
        setIaTempoRestante(null);
        setIaPaginasProntas(0);
        setIaPaginasTotal(paginasArte.length || 1);
        setIaParcialUrl("");
        paginasDesenhadasRef.current = {};
        blobsRef.current = [];
        setPreviews([]);
        iaInicioRef.current = Date.now();
        if (!iaConfigurada) {
          avisoIa = "A chave OPENAI_API_KEY não está configurada no servidor. A tabela saiu desenhada aqui.";
        } else {
          const logoEnvio = await logoParaEnvio(logo);
          setIaEtapa("Planejando a composição.");
          const criada = await api.post("/clients/tabela-precos/ia/campanha", {
            storeId: storeId || undefined,
            temaId: campanhaIa,
            pedido: chamadaLivre.trim(),
            categoria: ehPanfleto ? tituloImagem : categoria?.name || tituloImagem,
            loja: lojaApi || storeName,
            titulo: tituloImagem,
            comCartao: comCartaoEfetivo,
            parcelas,
            precoFixoCartao,
            modoImagem,
            produtosPorImagem: modoImagem === "personalizado" ? produtosPorImagem : undefined,
            modoArte,
            linhas,
            logo: logoEnvio,
          }, { timeout: 30000 });
          const campanha = criada.data as CampanhaIaTela;
          setCampanhaIaId(campanha.id);
          localStorage.setItem(chaveCampanhaIa(storeId || ""), campanha.id);
          aplicarAndamentoCampanha(campanha);
          await acompanharCampanha(campanha.id, logo);
          fundoIa = blobsRef.current.length ? ({} as HTMLImageElement) : null;
          return;
        }
      } catch (falha) {
        const motivo = String((falha as { response?: { data?: { message?: string; friend?: string } } })?.response?.data?.friend
          || (falha as { response?: { data?: { message?: string } } })?.response?.data?.message
          || (falha instanceof Error ? falha.message : "")
          || "").trim();
        if (iaConfigurada) {
          setErro(motivo || "A geração falhou. A etapa aparece acima; tente de novo só a página que faltou.");
          return;
        }
        avisoIa = motivo || "A arte da OpenAI não veio. A tabela saiu desenhada aqui.";
        fundoIa = null;
        blobs.length = 0;
      } finally {
        setIaGerando(false);
      }
      if (!blobs.length) {
        blobs.push(await desenharPagina({
          tema: temaEfetivo,
          loja: lojaApi || storeName,
          categoria: ehPanfleto ? tituloImagem : categoria?.name || tituloImagem,
          titulo: tituloImagem,
          chamadaLivre: "",
          comCartao: comCartaoEfetivo,
          parcelas,
          precoFixoCartao,
          destaquePreco: pedido.destaquePreco,
          colorido: pedido.colorido,
          linhas,
          pagina: 1,
          paginas: 1,
          logo,
          foto,
          fundoIA: null,
          logoNaFoto,
        }));
      }
      blobsRef.current = blobs;
      previews.forEach((url) => URL.revokeObjectURL(url));
      setPreviews(blobs.map((blob) => URL.createObjectURL(blob)));
      const previa = await new Promise<string>((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result || ""));
        leitor.onerror = () => reject(new Error("leitura"));
        leitor.readAsDataURL(blobs[0]);
      });
      setFundoIA(previa);
      setIaAviso(fundoIa
        ? (paginasArte.length > 1 ? `Arte pronta em ${paginasArte.length} páginas, com os preços do sistema.` : "Arte pronta. Os preços são os do sistema.")
        : avisoIa || "Imagem pronta, com todos os produtos.");
      if (fundoIa) {
        api.get("/clients/tabela-precos/ia/geradas", { params: storeId ? { storeId } : undefined })
          .then((resposta) => setGeradas(Array.isArray(resposta.data?.geradas) ? resposta.data.geradas : []))
          .catch(() => undefined);
      }
      window.setTimeout(() => {
        document.querySelector(".tabela-precos-previa")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não consegui gerar.");
    } finally {
      setGerando(false);
    }
  }

  async function compartilhar() {
    const arquivos = blobsRef.current.map((blob, i) => new File([blob], nomeArquivoArte(blob, i, blobsRef.current.length), { type: blob.type || "image/png" }));
    const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
    if (arquivos.length && nav.canShare?.({ files: arquivos })) {
      await navigator.share({ files: arquivos, title: "Tabela de preços" }).catch(() => undefined);
    }
  }

  if (acesso === "bloqueado") {
    return (
      <section className="pdv-cad-page tabela-precos-page">
        <div className="pdv-cad-sheet tabela-precos-sheet">
          <h1>TABELA DE PREÇOS</h1>
          <p className="pdv-cad-error" role="alert">
            {erro || "Só supervisor e diretor podem mexer na tabela de preços. Ligue o evento 937 — Tabela de preços: gerar tabela/imagem."}
          </p>
        </div>
      </section>
    );
  }

  const previaGerando = iaGerando ? (
    <div className="tabela-precos-gerando" role="status" aria-live="polite" aria-label={iaEtapa}>
      {iaParcialUrl ? <img className="tabela-precos-gerando-parcial" src={`${iaParcialUrl}?t=${iaPercentual}`} alt="Prévia parcial da arte" /> : <span className="tabela-precos-gerando-brilho" aria-hidden="true" />}
      <div className="tabela-precos-gerando-painel">
        <strong>{iaPercentual}%</strong>
        <span>{iaPercentualEstimado ? "Porcentagem estimada" : "Porcentagem da geração"}</span>
        <div className="tabela-precos-gerando-barra" aria-hidden="true"><i style={{ width: `${iaPercentual}%` }} /></div>
        <p>{iaEtapa}</p>
        {iaParcialUrl ? <em className="tabela-precos-gerando-parcial-aviso">Prévia parcial. Os nomes e preços ainda não foram inseridos.</em> : null}
        <small>
          {iaPaginasProntas} de {iaPaginasTotal} {iaPaginasTotal === 1 ? "imagem finalizada" : "imagens finalizadas"}
          {" · "}
          {textoTempoIa(iaTempoDecorrido)}
          {iaTempoRestante != null ? ` · cerca de ${textoTempoIa(iaTempoRestante)} restantes` : ""}
        </small>
      </div>
    </div>
  ) : null;

  return (
    <section className="pdv-cad-page tabela-precos-page" aria-labelledby="tabela-precos-title">
      <div className="pdv-cad-sheet tabela-precos-sheet">
        <div className="tabela-precos-head">
          <div>
            <h1 id="tabela-precos-title">TABELA DE PREÇOS</h1>
          </div>
          <h2 className="tabela-precos-previa-titulo">Imagem</h2>
        </div>

        {erro ? <p className="pdv-cad-error" role="alert">{erro}</p> : null}

        <div className="tabela-precos-grid">
          <div className="tabela-precos-card">
            <div className="tabela-precos-modo" role="group" aria-label="Tipo de material">
              <button type="button" aria-pressed={modo === "tabela"} className={modo === "tabela" ? "ativo" : ""} onClick={() => { setModo("tabela"); if (categoria) setTitulo(categoria.name); }}>
                Tabela de uma categoria
              </button>
              <button type="button" aria-pressed={modo === "panfleto"} className={modo === "panfleto" ? "ativo" : ""} onClick={() => { setModo("panfleto"); if (categoria && titulo.trim() === categoria.name) setTitulo(""); }}>
                Panfleto (várias categorias)
              </button>
            </div>

            <label>
              Categoria
              <select value={categoriaId} onChange={(event) => trocarCategoria(event.target.value)}>
                <option value="">Selecione a categoria</option>
                {categorias.map((item) => (
                  <option key={item.code} value={String(item.code)}>
                    {"— ".repeat(categoryDepth(item, categorias))}{item.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Descreva como deseja sua tabela
              <textarea
                value={chamadaLivre}
                onChange={(event) => setChamadaLivre(event.target.value)}
                maxLength={300}
                rows={10}
              />
            </label>
            <fieldset className="tabela-precos-origem">
              <legend>Preços na tabela</legend>
              <label>
                <input type="radio" name="modo-preco" checked={modoPreco === "vista"} onChange={() => setModoPreco("vista")} />
                Só à vista
              </label>
              <label>
                <input type="radio" name="modo-preco" checked={modoPreco === "cartao"} onChange={() => setModoPreco("cartao")} />
                À vista e cartão
              </label>
              {comCartao ? (
                <>
                  <label>
                    Parcelas no cartão
                    <select value={parcelas} onChange={(event) => setParcelas(Number(event.target.value))} aria-label="Parcelas no cartão">
                      {Array.from({ length: 18 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>{n}x{taxas && taxas.length === 20 ? ` — taxa ${Number(taxas[n + 1]).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <input type="checkbox" checked={precoFixoCartao} onChange={(event) => alternarPrecoFixo(event.target.checked)} />
                    Preço fixo no cartão (não muda com as parcelas)
                  </label>
                </>
              ) : null}
            </fieldset>

            <fieldset className="tabela-precos-origem tabela-precos-montagem">
              <legend>Como gerar a arte</legend>
              <label>
                <input type="radio" name="modo-arte" checked={modoArte === "atual"} onChange={() => setModoArte("atual")} />
                Cartela do sistema
              </label>
              <p className="tabela-precos-ajuda">A arte vem com espaços e o sistema grava os nomes e preços.</p>
              <label>
                <input type="radio" name="modo-arte" checked={modoArte === "completa"} onChange={() => setModoArte("completa")} />
                Campanha artística completa (experimental)
              </label>
              <p className="tabela-precos-ajuda">A inteligência artificial escreve a campanha inteira. A imagem só é liberada se nomes, cores e preços conferirem com o cadastro.</p>
            </fieldset>

            <fieldset className="tabela-precos-origem tabela-precos-montagem">
              <legend>Como montar a imagem</legend>
              <label>
                <input type="radio" name="modo-imagem" checked={modoImagem === "unica"} onChange={() => setModoImagem("unica")} />
                Imagem única
              </label>
              <p className="tabela-precos-ajuda">Todos os produtos numa imagem horizontal. Com mais produtos, a tabela ganha colunas.</p>
              <label>
                <input type="radio" name="modo-imagem" checked={modoImagem === "multiplas"} onChange={() => setModoImagem("multiplas")} />
                Múltiplas imagens
              </label>
              <p className="tabela-precos-ajuda">Divide automaticamente para melhorar a leitura dos preços.</p>
              <label>
                <input type="radio" name="modo-imagem" checked={modoImagem === "personalizado"} onChange={() => setModoImagem("personalizado")} />
                Personalizado
              </label>
              {modoImagem === "personalizado" ? (
                <label>
                  Produtos por imagem
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={produtosPorImagem}
                    onChange={(event) => setProdutosPorImagem(Math.min(200, Math.max(1, Math.round(Number(event.target.value) || 1))))}
                  />
                </label>
              ) : null}
            </fieldset>

            <div className="tabela-precos-ia">
              <button
                type="button"
                className="tabela-precos-gerar tabela-precos-gerar-poster"
                disabled={acesso !== "ok" || (comCartaoEfetivo && !origemCartao) || (modo === "panfleto" ? !totalPanfleto : (!categoria || !selecionados.length)) || gerando || carregando}
                onClick={() => void gerar()}
              >
                {acesso === "carregando"
                  ? "Conferindo acesso…"
                  : gerando
                    ? "Gerando…"
                    : "Gerar imagem"}
              </button>
              {iaAviso ? <p role="status">{iaAviso}</p> : null}
              {paginasFalhas.length ? (
                <div className="tabela-precos-ia">
                  {paginasFalhas.map((indice) => (
                    <button
                      key={indice}
                      type="button"
                      className="tabela-precos-gerar"
                      disabled={gerando}
                      onClick={() => void repetirPagina(indice)}
                    >
                      Tentar de novo a página {indice}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {modo === "panfleto" ? (
              <button
                type="button"
                className="tabela-precos-adicionar"
                disabled={!categoria || !selecionados.length || carregando}
                onClick={adicionarAoPanfleto}
              >
                Adicionar marcados ao panfleto
              </button>
            ) : null}

            <p className="tabela-precos-resumo">
              {modo === "panfleto"
                ? `${totalPanfleto} produtos em ${blocos.length} ${blocos.length === 1 ? "categoria" : "categorias"} no panfleto. ${linhasPrevia.filter((linha) => !linha.secao).length} linhas após o agrupamento. Troque a categoria acima e adicione mais.`
                : categoria
                  ? `${selecionados.length} de ${produtos.length} produtos selecionados. ${linhasPrevia.filter((linha) => !linha.secao).length} linhas após o agrupamento. ${fatiarLinhasArte(linhasPrevia, modoImagem, produtosPorImagem).length} ${fatiarLinhasArte(linhasPrevia, modoImagem, produtosPorImagem).length === 1 ? "imagem" : "imagens"}.`
                  : "Selecione uma categoria para abrir os produtos."}
            </p>
          </div>

          <div className={`tabela-precos-card tabela-precos-lista-card${listaAberta ? " aberta" : ""}`}>
            <button
              type="button"
              className="tabela-precos-lista-toggle"
              aria-expanded={listaAberta}
              onClick={() => setListaAberta((aberta) => !aberta)}
            >
              <span>Produtos</span>
              <small>
                {categoria
                  ? `${selecionados.length} de ${produtos.length} marcados`
                  : "Toque para abrir a lista"}
              </small>
              <span aria-hidden="true">{listaAberta ? "▴" : "▾"}</span>
            </button>
            <div className="tabela-precos-lista-topo">
              <input
                value={busca}
                onChange={(event) => setBusca(event.target.value)}
                placeholder="Buscar produto"
                aria-label="Buscar produto"
              />
              <button
                type="button"
                disabled={!visiveis.length}
                onClick={() => setMarcados((atual) => ({
                  ...atual,
                  ...Object.fromEntries(visiveis.map((item) => [item.id, precoVista(item) > 0])),
                }))}
              >
                Marcar todos
              </button>
              <button
                type="button"
                disabled={!visiveis.length}
                onClick={() => setMarcados((atual) => ({
                  ...atual,
                  ...Object.fromEntries(visiveis.map((item) => [item.id, false])),
                }))}
              >
                Desmarcar
              </button>
            </div>

            {carregando ? <p>Carregando produtos da categoria…</p> : null}
            {carregandoMais ? <p>Produtos já na tela, trazendo o restante da categoria…</p> : null}
            {!carregando && categoria && !visiveis.length ? <p>Nenhum produto ativo nesta categoria.</p> : null}
            {!categoria ? <p>Os produtos da categoria aparecem aqui, já com os preços do sistema.</p> : null}

            <p className={`tabela-precos-colunas${comCartaoEfetivo ? "" : " so-vista"}`}>
              <span>Produto</span><span>À vista</span>{comCartaoEfetivo ? <span>{precoFixoCartao ? "Fixo cartão" : `${parcelas}x cartão`}</span> : null}
            </p>
            <div className="tabela-precos-lista">
              {gruposVisiveis.map((grupo) => {
                const representante = grupo.produtos[0];
                const vista = coresUnificadas ? precoGrupo(grupo.produtos) : precoVista(representante);
                const unificado = coresUnificadas && grupo.produtos.length > 1;
                const todosMarcados = grupo.produtos.every((item) => marcados[item.id]);
                const algumMarcado = grupo.produtos.some((item) => marcados[item.id]);
                const aberto = Boolean(gruposAbertos[grupo.chave]);
                return (
                  <div key={grupo.chave}>
                    <div className="tabela-precos-item">
                      <label className="tabela-precos-item-nome">
                        <input
                          type="checkbox"
                          checked={todosMarcados}
                          ref={(el) => { if (el) el.indeterminate = algumMarcado && !todosMarcados; }}
                          disabled={!(vista > 0)}
                          onChange={(event) => setMarcados((atual) => ({
                            ...atual,
                            ...Object.fromEntries(grupo.produtos.map((item) => [item.id, event.target.checked && precoVista(item) > 0])),
                          }))}
                        />
                        <span>
                          {grupo.nome || representante.code}
                          {unificado ? <small className="tabela-precos-cores">{grupo.produtos.length} cores unificadas</small> : null}
                        </span>
                      </label>
                      <span className="tabela-precos-preco">{vista > 0 ? formatMoneyRs(vista) : "sem preço"}</span>
                      {comCartaoEfetivo ? (
                        precoFixoCartao ? (
                          <input
                            className="tabela-precos-fixo"
                            value={fixos[representante.id] || ""}
                            placeholder={vista > 0 ? formatMoneyRs(precoCartaoTaxas(vista, taxaCartao, parcelas)).replace("R$ ", "") : "0,00"}
                            aria-label={`Preço fixo no cartão de ${grupo.nome || representante.code}`}
                            inputMode="decimal"
                            onChange={(event) => setFixos((atual) => ({ ...atual, [representante.id]: event.target.value }))}
                          />
                        ) : (
                          <span className="tabela-precos-preco tabela-precos-cartao">
                            {vista > 0 ? formatMoneyRs(precoCartaoTaxas(vista, taxaCartao, parcelas)) : "—"}
                          </span>
                        )
                      ) : null}
                      {unificado ? (
                        <button
                          type="button"
                          className="tabela-precos-abrir-cores"
                          aria-expanded={aberto}
                          onClick={() => setGruposAbertos((atual) => ({ ...atual, [grupo.chave]: !aberto }))}
                        >
                          {aberto ? "Fechar cores" : "Abrir cores"}
                        </button>
                      ) : null}
                    </div>
                    {unificado && aberto ? grupo.produtos.map((produto) => (
                      <div className="tabela-precos-item tabela-precos-cor" key={produto.id}>
                        <label className="tabela-precos-item-nome">
                          <input
                            type="checkbox"
                            checked={Boolean(marcados[produto.id])}
                            disabled={!(precoVista(produto) > 0)}
                            onChange={(event) => setMarcados((atual) => ({ ...atual, [produto.id]: event.target.checked }))}
                          />
                          <span>{nomeProduto(produto)}</span>
                        </label>
                        <label className="tabela-precos-separada">
                          <input
                            type="checkbox"
                            checked={Boolean(coresSeparadas[produto.id])}
                            onChange={(event) => setCoresSeparadas((atual) => ({ ...atual, [produto.id]: event.target.checked }))}
                          />
                          Separar esta cor
                        </label>
                      </div>
                    )) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <aside className={`tabela-precos-previa${iaGerando ? " gerando" : ""}${previews.length ? " tem-imagem" : ""}`} aria-label="Imagem">
            {previews.map((previa, indice) => (
              previa ? (
                <button
                  key={previa}
                  type="button"
                  className="tabela-precos-previa-abrir"
                  onClick={() => abrirVisualizador(previews.filter(Boolean), indice)}
                  title="Ampliar imagem"
                >
                  <img className="tabela-precos-previa-foto" src={previa} alt={`Imagem ${indice + 1} com a tabela de preços`} />
                </button>
              ) : null
            ))}
            {iaGerando || !previews.length ? (
              <div className="tabela-precos-mini" style={{ background: temaEfetivo.fundo }}>
                {previaGerando}
                {!iaGerando ? <p>A imagem aparece aqui.</p> : null}
              </div>
            ) : null}
          </aside>
        </div>

        {modo === "panfleto" ? (
          <div className="tabela-precos-panfleto">
            <div className="tabela-precos-card">
              <h2>Montar o panfleto</h2>
              <p className="tabela-precos-resumo">
                Arraste as categorias e os produtos para mudar a ordem (no celular, use as setas).
                Arraste um produto para outra categoria para mover de bloco.
              </p>
              {!blocos.length ? <p>Nenhuma categoria ainda: escolha uma acima, marque os produtos e toque em “Adicionar marcados ao panfleto”.</p> : null}
              {blocos.map((bloco) => (
                <div
                  key={bloco.id}
                  className="tabela-precos-bloco"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => { event.preventDefault(); soltarNoBloco(bloco.id); }}
                >
                  <div
                    className="tabela-precos-bloco-topo"
                    draggable
                    onDragStart={() => { arrastandoRef.current = { tipo: "bloco", blocoId: bloco.id }; }}
                    title="Arraste para mudar a ordem da categoria"
                  >
                    <span className="tabela-precos-alca" aria-hidden="true">⠿</span>
                    <input
                      value={bloco.titulo}
                      aria-label="Título da categoria no panfleto"
                      maxLength={50}
                      onChange={(event) => setBlocos((atual) => atual.map((item) => item.id === bloco.id ? { ...item, titulo: event.target.value } : item))}
                    />
                    <button type="button" aria-label="Subir categoria" onClick={() => moverBloco(bloco.id, -1)}>↑</button>
                    <button type="button" aria-label="Descer categoria" onClick={() => moverBloco(bloco.id, 1)}>↓</button>
                    <button type="button" aria-label="Remover categoria do panfleto" onClick={() => setBlocos((atual) => atual.filter((item) => item.id !== bloco.id))}>✕</button>
                  </div>
                  {bloco.produtos.map((produto) => (
                    <div
                      key={produto.id}
                      className="tabela-precos-bloco-item"
                      draggable
                      onDragStart={() => { arrastandoRef.current = { tipo: "item", blocoId: bloco.id, produtoId: produto.id }; }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => { event.preventDefault(); event.stopPropagation(); soltarNoItem(bloco.id, produto.id); }}
                      title="Arraste para mudar a ordem"
                    >
                      <span className="tabela-precos-alca" aria-hidden="true">⠿</span>
                      <span className="tabela-precos-bloco-nome">{nomeProduto(produto)}</span>
                      <span className="tabela-precos-preco">{formatMoneyRs(precoVista(produto))}</span>
                      {comCartaoEfetivo ? <span className="tabela-precos-preco tabela-precos-cartao">{formatMoneyRs(cartaoDoProduto(produto))}</span> : null}
                      <button type="button" aria-label="Subir produto" onClick={() => moverItem(bloco.id, produto.id, -1)}>↑</button>
                      <button type="button" aria-label="Descer produto" onClick={() => moverItem(bloco.id, produto.id, 1)}>↓</button>
                      <button
                        type="button"
                        aria-label="Remover produto do panfleto"
                        onClick={() => setBlocos((atual) => atual
                          .map((item) => item.id === bloco.id ? { ...item, produtos: item.produtos.filter((p) => p.id !== produto.id) } : item)
                          .filter((item) => item.produtos.length > 0))}
                      >✕</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div className={`tabela-precos-mini${pedido.destaquePreco ? " destaque-preco" : ""}${fundoIA ? " poster-ia" : ""}`} style={{ background: fundoIA ? `url(${fundoIA}) center/contain no-repeat` : temaEfetivo.fundo, color: '#1a1511' }} aria-label="Prévia do panfleto">
              <div className="tabela-precos-mini-topo" style={{ color: "#1a1511" }}>
                {logoUrl ? <img className="tabela-precos-logo" src={logoUrl} alt={`Logo da loja ${lojaApi || storeName}`} /> : null}
                <span style={{ background: temaEfetivo.destaque, color: "#fff" }}>{temaEfetivo.chamada} {temaEfetivo.titulo}</span>
                <strong>{lojaApi || storeName}</strong>
              </div>
              <h3>{(tituloEfetivo.trim() || (!blocos.length && categoria ? categoria.name : "Panfleto de ofertas")).toUpperCase()}</h3>
              {linhasPrevia.map((linha, i) => linha.secao ? (
                <h4 key={`secao-${i}`} style={{ color: temaEfetivo.enfeite }}>{linha.secao.toUpperCase()}</h4>
              ) : (
                <div className="tabela-precos-mini-linha" key={`${linha.nome}-${i}`}>
                  <span>{linha.nome.toUpperCase()}</span>
                  <strong className="tabela-precos-mini-vista" style={pedido.destaquePreco ? { color: temaEfetivo.enfeite } : undefined}>{formatMoneyRs(linha.vista)}</strong>
                  {comCartaoEfetivo ? <strong>{formatMoneyRs(linha.cartao)}</strong> : null}
                </div>
              ))}
              {!linhasPrevia.length ? <p>Adicione categorias para ver o panfleto montando aqui.</p> : null}
            </div>
          </div>
        ) : null}

        {geradas.length ? (
          <div className="tabela-precos-geradas">
            <h2>Imagens geradas</h2>
            <div className="tabela-precos-geradas-grid">
              {geradas.map((arte, indice) => (
                <figure key={arte.id}>
                  <button type="button" onClick={() => abrirVisualizador(geradas.map((item) => item.imagemUrl), indice)} title="Ampliar imagem final">
                    <img src={arte.imagemUrl} alt={`Pôster gerado ${arte.categoria || arte.loja}`} loading="lazy" />
                  </button>
                  <figcaption>
                    <span>{[arte.loja, arte.categoria].filter(Boolean).join(" · ")}</span>
                    <button type="button" className="tabela-precos-geradas-link" onClick={() => abrirVisualizador([arte.imagemUrl], 0)}>Ampliar</button>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        ) : null}

        <VisualizadorImagemTabela
          aberto={visualizadorAberto}
          urls={visualizadorUrls}
          indiceInicial={visualizadorIndice}
          onFechar={() => setVisualizadorAberto(false)}
        />
      </div>
    </section>
  );
}

export default function TabelaPrecosPage() {
  return (
    <CadastroShell>
      <TabelaPrecosConteudo />
    </CadastroShell>
  );
}

