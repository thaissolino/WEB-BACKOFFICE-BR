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
  "midnight", "starlight", "silver", "gold", "black", "white", "blue", "red", "green", "pink", "purple",
  "gray", "grey", "orange", "yellow", "natural", "desert", "ultramarine", "teal", "sierra", "alpine",
  "pacific", "deep", "space", "cosmic", "cosmico", "profundo", "escuro", "claro", "estelar", "neve", "areia", "laranja cosmico", "azul profundo", "verde azulado",
];

/** Nome sem a cor: "iPhone 17 Pro Max 256GB Titânio" vira "iPhone 17 Pro Max 256GB". */
function nomeSemCor(nome: string) {
  let limpo = ` ${nome.trim()} `;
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

function chaveGrupo(produto: PdvProduct) {
  // Mesmo modelo/capacidade em cores diferentes é uma linha só, mesmo se
  // algum cadastro estiver com preço diferente (ex.: R$ 100 errado).
  return semAcento(nomeSemCor(nomeProduto(produto)));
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

function fonte(ctx: CanvasRenderingContext2D, peso: number, tamanho: number) {
  ctx.font = `${peso} ${tamanho}px Arial, Helvetica, sans-serif`;
}

function caber(ctx: CanvasRenderingContext2D, texto: string, largura: number, peso: number, tamanho: number) {
  let atual = tamanho;
  fonte(ctx, peso, atual);
  while (atual > 15 && ctx.measureText(texto).width > largura) {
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

type LinhaTabela = { nome: string; vista: number; cartao: number; secao?: string };

type BlocoPanfleto = { id: string; titulo: string; produtos: PdvProduct[] };

/** PDF de impressão gerado no próprio sistema, sem serviço pago: cada página é a imagem em A4. */
async function gerarPdf(blobs: Blob[]) {
  const jpegs: Array<{ bytes: Uint8Array; largura: number; altura: number }> = [];
  for (const blob of blobs) {
    const url = URL.createObjectURL(blob);
    const img = await carregarImagem(url);
    URL.revokeObjectURL(url);
    if (!img) throw new Error("Não consegui montar o PDF.");
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não consegui montar o PDF.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const base64 = canvas.toDataURL("image/jpeg", 0.92).split(",")[1] || "";
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
    jpegs.push({ bytes, largura: img.width, altura: img.height });
  }
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const offsets: number[] = [];
  let tamanho = 0;
  const push = (parte: Uint8Array) => { partes.push(parte); tamanho += parte.length; };
  const texto = (t: string) => push(enc.encode(t));
  const objeto = (num: number, corpo: () => void) => {
    offsets[num] = tamanho;
    texto(`${num} 0 obj\n`);
    corpo();
    texto("\nendobj\n");
  };
  const totalObjetos = 2 + jpegs.length * 3;
  texto("%PDF-1.4\n");
  objeto(1, () => texto("<< /Type /Catalog /Pages 2 0 R >>"));
  const filhos = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  objeto(2, () => texto(`<< /Type /Pages /Kids [${filhos}] /Count ${jpegs.length} >>`));
  jpegs.forEach((item, i) => {
    const jpeg = item.bytes;
    const pagina = 3 + i * 3;
    const conteudo = pagina + 1;
    const imagem = pagina + 2;
    objeto(pagina, () => texto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im${i} ${imagem} 0 R >> >> /Contents ${conteudo} 0 R >>`));
    const escalaPdf = Math.min(547 / item.largura, 794 / item.altura);
    const desenho = `q ${Math.round(item.largura * escalaPdf)} 0 0 ${Math.round(item.altura * escalaPdf)} 24 24 cm /Im${i} Do Q`;
    objeto(conteudo, () => texto(`<< /Length ${desenho.length} >>\nstream\n${desenho}\nendstream`));
    objeto(imagem, () => {
      texto(`<< /Type /XObject /Subtype /Image /Width ${item.largura} /Height ${item.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      texto("\nendstream");
    });
  });
  const xref = tamanho;
  texto(`xref\n0 ${totalObjetos + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= totalObjetos; i += 1) texto(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  texto(`trailer\n<< /Size ${totalObjetos + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(partes as BlobPart[], { type: "application/pdf" });
}

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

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
}) {
  const { tema } = opcoes;
  const W = 1080;
  // Formato retangular fixo 1080x1350 (4:5), nunca uma tira comprida:
  // cabeçalho e linhas comprimem para todos os preços caberem numa imagem só.
  const H = 1350;
  const comSecoes = opcoes.linhas.some((linha) => linha.secao);
  const linhasUteis = opcoes.linhas.filter((linha) => !linha.secao).length;
  const duasColunas = !comSecoes && linhasUteis > 14;
  const porColuna = duasColunas ? Math.ceil(linhasUteis / 2) : opcoes.linhas.length;
  const topoPrecos = porColuna > 14 ? 590 : 700;
  const alturaLinha = Math.max(24, Math.min(46, Math.floor((H - topoPrecos - 120) / Math.max(porColuna, 1))));
  const deslocTopo = topoPrecos - 700;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui gerar a imagem neste aparelho.");

  // Pôster: topo festivo (arte IA ou desenho da casa), tabela limpa em creme.
  ctx.fillStyle = tema.fundo;
  ctx.fillRect(0, 0, W, H);
  if (opcoes.fundoIA) {
    const alturaHero = 500;
    const escala = Math.max(W / opcoes.fundoIA.width, alturaHero / opcoes.fundoIA.height);
    const w = opcoes.fundoIA.width * escala;
    const h = opcoes.fundoIA.height * escala;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, alturaHero); ctx.clip();
    ctx.drawImage(opcoes.fundoIA, (W - w) / 2, 0, w, h);
    const veu = ctx.createLinearGradient(0, 300, 0, alturaHero);
    veu.addColorStop(0, "rgba(247,236,215,0)"); veu.addColorStop(1, tema.fundo);
    ctx.fillStyle = veu; ctx.fillRect(0, 300, W, alturaHero - 300);
    ctx.restore();
    // Bola da campanha sobre a arte, igual à referência.
    ctx.beginPath(); ctx.fillStyle = tema.destaque; ctx.arc(245, 225, 158, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 10; ctx.strokeStyle = tema.enfeite; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; fonte(ctx, 700, 34);
    ctx.fillText(tema.chamada, 245, 210);
    ctx.fillText(caber(ctx, tema.titulo, 270, 800, 76), 245, 288);
  } else {
    ctx.fillStyle = tema.fundo;
    ctx.fillRect(0, 0, W, H);
    // Guirlanda do topo.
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
    // Bola/enfeite com a chamada da data festiva, como na referência.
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
    // Estrelas douradas penduradas.
    for (const [sx, sy, sr] of [[90, 210, 44], [985, 330, 52], [700, 120, 26]] as const) {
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

  // Logo integrada ao topo direito, sem caixa creme solta.
  ctx.textAlign = "center";
  if (opcoes.logo) {
    const maxW = 360;
    const maxH = 210;
    const escala = Math.min(maxW / opcoes.logo.width, maxH / opcoes.logo.height);
    const w = opcoes.logo.width * escala;
    const h = opcoes.logo.height * escala;
    ctx.save(); ctx.shadowColor="rgba(26,21,17,.35)"; ctx.shadowBlur=22; ctx.shadowOffsetY=8; ctx.beginPath(); ctx.roundRect(840-w/2,150-h/2,w,h,24); ctx.clip(); ctx.drawImage(opcoes.logo, 840 - w / 2, 150 - h / 2, w, h); ctx.restore();
    ctx.fillStyle = "#1a1511";
    const nomeLoja = caber(ctx, opcoes.loja, 350, 800, 40);
    ctx.fillText(nomeLoja, 840, 300);
  } else {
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

  // Faixa diagonal com título e preços: painel escuro translúcido sobre a arte.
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

  ctx.fillStyle = tema.textoFaixa;
  ctx.textAlign = "left";
  fonte(ctx, 500, 40);
  ctx.fillText("TABELA", 64, 566 + deslocTopo);
  const titulo = caber(ctx, (opcoes.titulo || opcoes.categoria), opcoes.foto && !opcoes.fundoIA ? 600 : 940, 800, 66);
  ctx.fillText(titulo, 64, 636 + deslocTopo);
  let y = 676 + deslocTopo;
  if (opcoes.chamadaLivre.trim()) {
    fonte(ctx, 600, 27);
    for (const linha of quebrar(ctx, opcoes.chamadaLivre.trim(), 940, 1)) {
      ctx.fillText(linha, 64, y);
      y += 34;
    }
  }

  const desenharLinha = (linha: LinhaTabela, x0: number, largura: number, yy: number, fonteNome: number) => {
    const xVista = x0 + largura - (opcoes.comCartao ? 150 : 0);
    ctx.fillStyle = "#1a1511";
    ctx.textAlign = "left";
    const nome = caber(ctx, linha.nome.toUpperCase(), Math.max(150, xVista - x0 - 158), 600, fonteNome);
    ctx.fillText(nome, x0, yy);
    ctx.textAlign = "right";
    fonte(ctx, 800, opcoes.destaquePreco ? fonteNome + 4 : fonteNome + 1);
    ctx.fillStyle = tema.faixa;
    ctx.fillText(formatMoneyRs(linha.vista), xVista, yy);
    ctx.fillStyle = "#1a1511";
    fonte(ctx, 800, fonteNome + 1);
    if (opcoes.comCartao) ctx.fillText(formatMoneyRs(linha.cartao), x0 + largura, yy);
  };

  if (comSecoes) {
    const topoSecao = Math.max(y + 24, topoPrecos);
    ctx.fillStyle = tema.faixa;
    fonte(ctx, 800, 21);
    ctx.textAlign = "left";
    ctx.fillText("PRODUTO", 64, topoSecao - 16);
    ctx.textAlign = "right";
    ctx.fillText("À VISTA", 1016 - (opcoes.comCartao ? 150 : 0), topoSecao - 16);
    if (opcoes.comCartao) ctx.fillText(opcoes.precoFixoCartao ? "FIXO CARTÃO" : `${opcoes.parcelas || 10}X CARTÃO`, 1016, topoSecao - 16);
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
      desenharLinha(linha, 64, 952, yy, Math.min(26, alturaLinha - 4));
    });
  } else {
    const colunas: LinhaTabela[][] = duasColunas
      ? [opcoes.linhas.slice(0, porColuna), opcoes.linhas.slice(porColuna)]
      : [opcoes.linhas];
    const rotulos = duasColunas ? ["Lançamentos", "Mais Vendidos"] : [""];
    colunas.forEach((linhas, indice) => {
      const x0 = duasColunas ? 48 + indice * 508 : 64;
      const largura = duasColunas ? 476 : 952;
      if (duasColunas) {
        ctx.fillStyle = tema.faixa;
        ctx.textAlign = "center";
        fonte(ctx, 800, 30);
        ctx.fillText(rotulos[indice], x0 + largura / 2, topoPrecos - 34);
      }
      ctx.fillStyle = tema.faixa;
      fonte(ctx, 800, duasColunas ? 19 : 22);
      ctx.textAlign = "left";
      ctx.fillText("PRODUTO", x0, topoPrecos - 6);
      ctx.textAlign = "right";
      ctx.fillText("À VISTA", x0 + largura - (opcoes.comCartao ? 150 : 0), topoPrecos - 6);
      if (opcoes.comCartao) ctx.fillText(opcoes.precoFixoCartao ? "FIXO" : `${opcoes.parcelas || 10}X`, x0 + largura, topoPrecos - 6);
      linhas.forEach((linha, i) => {
        const yy = topoPrecos + 34 + i * alturaLinha;
        if (i % 2 === 0) {
          ctx.fillStyle = "rgba(26,21,17,0.055)";
          ctx.fillRect(x0 - 10, yy - alturaLinha + 12, largura + 20, alturaLinha);
        }
        desenharLinha(linha, x0, largura, yy, Math.min(duasColunas ? 22 : 28, alturaLinha - 6));
      });
    });
  }

  // Guirlanda da base e rodapé com validade/pagamento.
  for (let x = -20; x < W + 20; x += 34) {
    ctx.beginPath();
    ctx.fillStyle = tema.faixa;
    ctx.arc(x, H - 4, 24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#3a2f22";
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
  const [formato, setFormato] = useState<"imagem" | "pdf" | "ambos" | "">("");
  const [blocos, setBlocos] = useState<BlocoPanfleto[]>([]);
  const arrastandoRef = useRef<{ tipo: "bloco" | "item"; blocoId: string; produtoId?: string } | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [gerando, setGerando] = useState(false);
  const [iaConfigurada, setIaConfigurada] = useState(false);
  const [iaGerando, setIaGerando] = useState(false);
  const [iaProgresso, setIaProgresso] = useState(0);
  const iaMarcada = true; // pôster sempre com IA, chave por baixo dos panos
  const [fundoIA, setFundoIA] = useState("");
  const [geradas, setGeradas] = useState<Array<{ id: string; loja: string; categoria: string; pedido: string; imagemUrl: string; criadoEm: string }>>([]);
  const [iaAviso, setIaAviso] = useState("");
  const blobsRef = useRef<Blob[]>([]);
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
        todos.sort((a, b) => nomeProduto(a).localeCompare(nomeProduto(b), "pt-BR"));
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

  /** Cores unificadas: mesmo modelo/capacidade/preço vira uma linha; cor separada sai sozinha. */
  function linhasDeProdutos(lista: PdvProduct[]): LinhaTabela[] {
    if (!coresUnificadas) {
      return lista.map((produto) => ({ nome: nomeProduto(produto), vista: precoVista(produto), cartao: cartaoDoProduto(produto) }));
    }
    const linhas: LinhaTabela[] = [];
    const grupos = new Map<string, PdvProduct[]>();
    for (const produto of lista) {
      if (coresSeparadas[produto.id]) {
        linhas.push({ nome: nomeProduto(produto), vista: precoVista(produto), cartao: cartaoDoProduto(produto) });
        continue;
      }
      const chave = chaveGrupo(produto);
      const grupo = grupos.get(chave);
      if (grupo) grupo.push(produto);
      else { grupos.set(chave, [produto]); linhas.push({ nome: nomeSemCor(nomeProduto(produto)), vista: 0, cartao: 0 }); }
    }
    // Preço/cartão da linha unificada saem do grupo inteiro, não da primeira cor.
    let indice = 0;
    for (const grupo of grupos.values()) {
      while (indice < linhas.length && linhas[indice].vista > 0) indice += 1;
      if (indice >= linhas.length) break;
      const vista = precoGrupo(grupo);
      linhas[indice].vista = vista;
      linhas[indice].cartao = origemCartao === "taxas" ? precoCartaoTaxas(vista, taxaCartao, parcelas) : cartaoDoProduto(grupo[0]);
      indice += 1;
    }
    return linhas.filter((linha) => linha.vista > 0);
  }

  const linhasPrevia: LinhaTabela[] = modo === "panfleto"
    ? blocos.length
      ? blocos.flatMap((bloco) => [{ nome: "", vista: 0, cartao: 0, secao: bloco.titulo }, ...linhasDeProdutos(bloco.produtos)])
      : categoria
        ? [{ nome: "", vista: 0, cartao: 0, secao: categoria.name }, ...linhasDeProdutos(selecionados)]
        : []
    : linhasDeProdutos(selecionados);

  const assinaturaPoster = JSON.stringify({ loja: lojaApi || storeName, pedido: chamadaLivre, comCartao: comCartaoEfetivo, parcelas, precoFixoCartao, linhas: linhasPrevia });
  useEffect(() => {
    if (!iaGerando) return;
    setIaProgresso(3);
    const inicio = Date.now();
    const timer = window.setInterval(() => {
      const segundos = (Date.now() - inicio) / 1000;
      // Sobe rápido no começo e desacelera perto do fim, sem passar de 95%
      // enquanto a arte não chegou (100% só quando ela entra na prévia).
      setIaProgresso(Math.min(95, Math.round(95 * (1 - Math.exp(-segundos / 28)))));
    }, 500);
    return () => window.clearInterval(timer);
  }, [iaGerando]);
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
          const blob = await (await fetch(imagemUrl)).blob();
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
        setIaProgresso(100);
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

  async function gerar() {
    if (acesso !== "ok") return;
    if (!formato) { setErro("Escolha como quer baixar: imagem, PDF ou os dois."); return; }
    if (comCartaoEfetivo && !origemCartao) { setErro("Escolha a origem do preço do cartão."); return; }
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

      const porPagina = iaMarcada && iaConfigurada ? 10 : ehPanfleto ? 24 : POR_PAGINA;
      const paginas: LinhaTabela[][] = [];
      for (let i = 0; i < linhas.length; i += porPagina) {
        let pagina = linhas.slice(i, i + porPagina);
        // Título de seção não fica sozinho no fim da página.
        if (pagina.length > 1 && pagina[pagina.length - 1].secao && i + porPagina < linhas.length) {
          pagina = pagina.slice(0, -1);
          i -= 1;
        }
        paginas.push(pagina);
      }

      const tituloImagem = tituloEfetivo.trim() || (ehPanfleto ? "Panfleto de ofertas" : categoria?.name || "Tabela de preços");
      const blobs: Blob[] = [];
      if (iaMarcada && iaConfigurada) {
        // Pôster completo da IA por página: cena, logo da loja e tabela
        // central já vêm na imagem; nada é desenhado por cima.
        for (let i = 0; i < paginas.length; i += 1) {
          const fundo = paginas.length === 1 && fundoIA ? fundoIA : await gerarArteIa(paginas[i]);
          const fundoImg = fundo ? await carregarImagem(fundo) : null;
          if (!fundoImg) throw new Error("A IA não devolveu o pôster. Tente gerar a arte de novo.");
          blobs.push(await desenharPosterIa(fundoImg));
        }
      }
      for (let i = 0; !blobs.length && i < paginas.length; i += 1) {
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
          linhas: paginas[i],
          pagina: i + 1,
          paginas: paginas.length,
          logo,
          foto,
        }));
      }
      blobsRef.current = blobs;
      previews.forEach((url) => URL.revokeObjectURL(url));
      setPreviews(blobs.map((blob) => URL.createObjectURL(blob)));

      const baseNome = `${ehPanfleto ? "panfleto" : "tabela"}-${ehPanfleto ? tituloImagem : categoria?.name || ""}-${temaEfetivo.label}`
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tabela-precos";
      if (formato === "imagem" || formato === "ambos") {
        blobs.forEach((blob, i) => {
          baixarBlob(blob, `${baseNome}${blobs.length > 1 ? `-${i + 1}` : ""}.png`);
        });
      }
      if (formato === "pdf" || formato === "ambos") {
        baixarBlob(await gerarPdf(blobs), `${baseNome}.pdf`);
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não consegui gerar.");
    } finally {
      setGerando(false);
    }
  }

  async function compartilhar() {
    const arquivos = blobsRef.current.map((blob, i) => new File([blob], `tabela-precos${i ? `-${i + 1}` : ""}.png`, { type: "image/png" }));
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
    <div className="tabela-precos-gerando" role="status" aria-live="polite" aria-label={`Criando imagem, ${iaProgresso} por cento`}>
      <span className="tabela-precos-gerando-titulo">Criando imagem</span>
      <span className="tabela-precos-gerando-pontos" aria-hidden="true" />
      <span className="tabela-precos-gerando-pct">{iaProgresso}%</span>
    </div>
  ) : null;

  return (
    <section className="pdv-cad-page tabela-precos-page" aria-labelledby="tabela-precos-title">
      <div className="pdv-cad-sheet tabela-precos-sheet">
        <div className="tabela-precos-head">
          <div>
            <h1 id="tabela-precos-title">TABELA DE PREÇOS</h1>
          </div>
          <span className="tabela-precos-loja">{lojaApi || storeName}</span>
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
                rows={6}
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

            <div className="tabela-precos-ia">
              <button type="button" className="tabela-precos-gerar tabela-precos-gerar-poster" disabled={iaGerando || acesso !== "ok"} onClick={() => void gerarArteIa()}>
                {iaGerando ? "Gerando pôster…" : fundoIA ? "Gerar outro pôster" : "Gerar pôster"}
              </button>
              {iaAviso ? <p role="status">{iaAviso}</p> : null}
            </div>

            <fieldset className="tabela-precos-origem">
              <legend>Ao gerar, baixar</legend>
              <label>
                <input type="radio" name="formato-saida" checked={formato === "imagem"} onChange={() => setFormato("imagem")} />
                Imagem para WhatsApp/Instagram
              </label>
              <label>
                <input type="radio" name="formato-saida" checked={formato === "pdf"} onChange={() => setFormato("pdf")} />
                PDF para imprimir
              </label>
              <label>
                <input type="radio" name="formato-saida" checked={formato === "ambos"} onChange={() => setFormato("ambos")} />
                Os dois (imagem + PDF)
              </label>
            </fieldset>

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

            <button
              type="button"
              className="tabela-precos-gerar"
              disabled={acesso !== "ok" || !formato || (comCartaoEfetivo && !origemCartao) || (modo === "panfleto" ? !totalPanfleto : (!categoria || !selecionados.length)) || gerando || carregando}
              onClick={() => void gerar()}
            >
              {acesso === "carregando"
                ? "Conferindo acesso…"
                : acesso === "erro"
                  ? "Acesso não conferido"
                  : gerando
                    ? "Gerando…"
                    : formato === "imagem"
                      ? "Gerar imagem"
                      : formato === "pdf"
                        ? "Gerar PDF"
                        : "Gerar imagem e PDF"}
            </button>
            <p className="tabela-precos-resumo">
              {modo === "panfleto"
                ? `${totalPanfleto} produtos em ${blocos.length} ${blocos.length === 1 ? "categoria" : "categorias"} no panfleto. Troque a categoria acima e adicione mais.`
                : categoria
                  ? `${selecionados.length} de ${produtos.length} produtos marcados`
                  : "Selecione uma categoria para abrir os produtos."}
            </p>
          </div>

          <div className="tabela-precos-card tabela-precos-lista-card">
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

          <aside className={`tabela-precos-previa${iaGerando ? " gerando" : ""}`} aria-label="Prévia ao vivo da campanha">
            <h2>Prévia da campanha</h2>
            <div className={`tabela-precos-mini${pedido.destaquePreco ? " destaque-preco" : ""}${fundoIA ? " poster-ia" : ""}`} style={{ background: fundoIA ? `url(${fundoIA}) center/cover no-repeat` : temaEfetivo.fundo, color: '#1a1511' }}>
              {previaGerando}
              <div className="tabela-precos-mini-topo" style={{ color: "#1a1511" }}>
                {logoUrl ? <img className="tabela-precos-logo" src={logoUrl} alt={`Logo da loja ${lojaApi || storeName}`} /> : null}
                <span style={{ background: temaEfetivo.destaque, color: "#fff" }}>{temaEfetivo.chamada} {temaEfetivo.titulo}</span>
                <strong>{lojaApi || storeName}</strong>
              </div>
              <h3>{(tituloEfetivo.trim() || (modo === "panfleto" && blocos.length ? "Panfleto de ofertas" : categoria?.name || (modo === "panfleto" ? "Panfleto de ofertas" : "Tabela de preços"))).toUpperCase()}</h3>
              {linhasPrevia.map((linha, i) => linha.secao ? (
                <h4 key={`secao-${i}`} style={{ color: temaEfetivo.enfeite }}>{linha.secao.toUpperCase()}</h4>
              ) : (
                <div className="tabela-precos-mini-linha" key={`${linha.nome}-${i}`}>
                  <span>{linha.nome.toUpperCase()}</span>
                  <strong className="tabela-precos-mini-vista" style={pedido.destaquePreco ? { color: temaEfetivo.enfeite } : undefined}>{formatMoneyRs(linha.vista)}</strong>
                  {comCartaoEfetivo ? <strong>{formatMoneyRs(linha.cartao)}</strong> : null}
                </div>
              ))}
              {!linhasPrevia.length ? <p>Marque produtos para ver a campanha montando aqui.</p> : null}
            </div>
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
            <div className={`tabela-precos-mini${pedido.destaquePreco ? " destaque-preco" : ""}${fundoIA ? " poster-ia" : ""}`} style={{ background: fundoIA ? `url(${fundoIA}) center/cover no-repeat` : temaEfetivo.fundo, color: '#1a1511' }} aria-label="Prévia do panfleto">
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
              {geradas.map((arte) => (
                <figure key={arte.id}>
                  <button type="button" onClick={() => setFundoIA(arte.imagemUrl)} title="Usar esta imagem na prévia">
                    <img src={arte.imagemUrl} alt={`Pôster gerado ${arte.categoria || arte.loja}`} loading="lazy" />
                  </button>
                  <figcaption>
                    <span>{[arte.loja, arte.categoria].filter(Boolean).join(" · ")}</span>
                    <a href={arte.imagemUrl} target="_blank" rel="noreferrer">Abrir</a>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        ) : null}

        {previews.length ? (
          <div className="tabela-precos-preview">
            <h2>{formato === "pdf" ? "Prévia do PDF gerado" : "Imagem gerada"}</h2>
            <div className="tabela-precos-preview-imgs">
              {previews.map((url, i) => (
                <img key={url} src={url} alt={`Tabela de preços gerada${previews.length > 1 ? `, página ${i + 1}` : ""}`} />
              ))}
            </div>
            <button type="button" className="tabela-precos-gerar" onClick={() => void compartilhar()}>
              Compartilhar imagem
            </button>
          </div>
        ) : null}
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

