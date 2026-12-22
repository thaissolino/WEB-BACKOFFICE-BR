import { startTransition, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Ban, Settings } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../../../services/api";
import { avisarSalvo } from "../../../client/avisoSalvo";
import { loadProductCategories, openCategoryRank, slugifyCategory, toFlatOptions } from "../../../client/cadastros/produtos/categoryModel";
import { formatMoneyBr, moneyWidthCh } from "../../../client/cadastros/produtos/types";
import {
  blocoExcluido,
  chaveItemLista,
  ListaFornecedor,
  migrarChaveVinculo,
  blocoAtivado,
  corMarcadorAtivado,
  modeloAtivado,
  ehIphone,
  linhaSemCor,
  type ListaFornecedorDados,
} from "./ListaFornecedor";

/** Colunas na ordem pedida. A chave casa com o nome do grupo no WhatsApp. */
const LISTAS_SP = [
  { nome: "Fire cell", chave: "fire cel" },
  { nome: "MB Shop", chave: "mb shop" },
  { nome: "Ny-cell", chave: "ny-cell" },
  { nome: "HD Eletrônicos", chave: "hd eletron" },
  { nome: "Tm Natach 2", chave: "tm natach" },
  { nome: "Apple Dani", chave: "apple dani" },
] as const;

/** As cinco lojas do Paraguai, na ordem pedida. A chave casa com o nome no site. */
const LOJAS_PY = [
  { nome: "Nissei", chaves: ["nissei"] },
  { nome: "Mega Eletrônicos", chaves: ["mega"] },
  { nome: "Cellshop", chaves: ["cellshop", "celshop"] },
  { nome: "Mario Cell", chaves: ["mario"] },
  { nome: "Mundo do Celular", chaves: ["mundo do celular", "mundo celular", "mundocelular"] },
] as const;

function nomeDaListaPy(nome: string) {
  const texto = nome.trim();
  const semMarca = texto.replace(/^\s*iphones?\s+/i, "").trim();
  const base = semAcento(semMarca);
  if (/\b(macbooks?|ipads?|imacs?|airpods?|watch|mac\s*mini)\b/.test(base)) return semMarca;
  if (/^iphones?\b/.test(semAcento(texto))) return texto;
  return `iPhone ${texto}`;
}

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
      blocos.push({ secao: "lacrados", modelo: nomeDaListaPy(modelo.modelo), itens });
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

const ALVOS_MODELO = [...MODELOS]
  .map((item) => ({ item, alvo: chaveModelo(item) }))
  .sort((a, b) => b.alvo.length - a.alvo.length);
const CORES_ORDENADAS = [...CORES].sort((a, b) => b[0].length - a[0].length);
const cacheModelo = new Map<string, string | null>();
const cacheCor = new Map<string, string | null>();

function chaveWatch(nome: string) {
  const base = semAcento(nome)
    .replace(/(\d+)\s*mm\b/g, "$1")
    .replace(/\bs(\d{1,2})\b/g, "series $1")
    .replace(/\bserie\b/g, "series");
  if (!/\bwatch\b/.test(base)) return null;
  const ultra = base.match(/\bultra\s*(\d)\b/);
  if (ultra || /\bultra\b/.test(base)) {
    const tamanho = base.match(/\b(4\d)\b/)?.[1] || "";
    return ["watch", "ultra", ultra?.[1] || "", tamanho].filter(Boolean).join(" ");
  }
  const serie = base.match(/\bseries\s*(\d{1,2})\b/)?.[1] || "";
  const tamanho = base.match(/\b(3\d|4\d)\b/)?.[1] || "";
  if (serie) return ["watch", "series", serie, tamanho].filter(Boolean).join(" ");
  return "watch";
}

function modeloDoNome(nome: string) {
  const bruto = semAcento(nome);
  const guardado = cacheModelo.get(bruto);
  if (guardado !== undefined) return guardado;
  const relogio = chaveWatch(nome);
  if (relogio) {
    cacheModelo.set(bruto, relogio);
    return relogio;
  }
  let achado: string | null = null;
  if (!/\b(realme|poco|xiaomi|redmi|notes?)\b/.test(bruto)) {
    const base = chaveModelo(nome);
    for (const { item, alvo } of ALVOS_MODELO) {
      let desde = 0;
      let casa = false;
      while (desde < base.length) {
        const indice = base.indexOf(alvo, desde);
        if (indice < 0) break;
        if (bordaPalavra(base, indice, indice + alvo.length)) {
          casa = true;
          break;
        }
        desde = indice + 1;
      }
      if (casa) {
        achado = item;
        break;
      }
    }
    if (!achado && /\bultra 4\b/.test(base)) achado = "watch ultra 4";
  }
  cacheModelo.set(bruto, achado);
  return achado;
}

function corDoNome(nome: string) {
  const texto = semAcento(nome);
  const guardado = cacheCor.get(texto);
  if (guardado !== undefined) return guardado;
  const aliases = CORES_ORDENADAS;
  let achado: string | null = null;
  for (const [alias, cor] of aliases) {
    let desde = 0;
    while (desde < texto.length) {
      const indice = texto.indexOf(alias, desde);
      if (indice < 0) break;
      if (bordaPalavra(texto, indice, indice + alias.length)) {
        achado = cor;
        break;
      }
      desde = indice + 1;
    }
    if (achado) break;
  }
  cacheCor.set(texto, achado);
  return achado;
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
  emTransito?: number | null;
  foraDaLista?: boolean;
};

function custoDaLinha(produto: { stockQuantity?: number | null; emTransito?: number | null; custoMedio?: number | null }) {
  const custo = produto.custoMedio == null ? null : Number(produto.custoMedio);
  if (!(custo > 0)) return null;
  return custo;
}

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
  if (corMarcadorAtivado(cor) || modeloAtivado(modelo)) return [];
  const semCor = linhaSemCor(cor);
  const corAlvo = semCor ? null : corDoNome(cor) || corDoNome(`${modelo} ${cor}`);
  if (!semCor && !corAlvo) return [];
  const aceitas = corAlvo ? new Set(coresAceitas(corAlvo).map((item) => semAcento(item))) : null;
  const chave = modeloDoNome(modelo);
  const base = chave ? indiceCatalogo(produtos).get(chaveModelo(chave)) || [] : produtos;
  const candidatos = base.filter((produto) => {
    if (!mesmaLinha(modelo, nomeDoProduto(produto))) return false;
    if (!aceitas) return true;
    const deles = corDoNome(nomeDoProduto(produto));
    return !!deles && aceitas.has(semAcento(deles));
  });
  if (secao === "seminovos") return candidatos.filter((produto) => ehSeminovo(produto));
  const novos = candidatos.filter((produto) => !ehSeminovo(produto));
  if (secao === "lacrados") return novos.length ? novos : [];
  return novos;
}

function chavePrecoAtivado(lugar: string, produto: string, cor: string) {
  return `${listaDoLugar(lugar)}|${produto}|${semAcento(cor)}`;
}

function brutasSemAtivado(brutas: CotacaoBruta[], listas: ListaFornecedorDados[]) {
  const bloqueadas = new Set<string>();
  for (const lista of listas) {
    for (const bloco of lista.blocos) {
      if (!blocoAtivado(bloco)) continue;
      const produto = modeloDoNome(bloco.modelo);
      if (!produto) continue;
      for (const item of bloco.itens) {
        if (item.preco == null || corMarcadorAtivado(item.cor)) continue;
        bloqueadas.add(chavePrecoAtivado(lista.lugar, produto, corDoNome(item.cor) || item.cor));
      }
    }
  }
  if (!bloqueadas.size) return brutas;
  return brutas.filter((item) => !bloqueadas.has(chavePrecoAtivado(item.lugar, item.produto, item.cor)));
}

function montarCotacoes(
  produtos: Catalogo[],
  brutas: CotacaoBruta[],
  listas: ListaFornecedorDados[],
  preferencia: PreferenciaLista,
): Cotacao[] {
  const cotacoes = brutasSemAtivado(brutas, listas);
  const oficiais = new Set(
    listas
      .filter((lista) => lista.blocos.some((bloco) => bloco.itens.some((item) => item.preco != null)))
      .map((lista) => listaDoLugar(lista.lugar))
      .filter(Boolean),
  );
  const saida = encaixar(
    produtos,
    cotacoes.filter((item) => !oficiais.has(listaDoLugar(item.lugar))),
  );
  const fora = new Set(preferencia.excluidos);
  for (const lista of listas) {
    const nome = listaDoLugar(lista.lugar);
    if (!nome) continue;
    for (const bloco of lista.blocos) {
      if (!ehIphone(bloco.modelo) && !/\bwatch\b/.test(semAcento(bloco.modelo))) continue;
      const excluidoBloco = blocoExcluido(fora, lista.lugar, bloco.modelo, bloco.secao);
      for (const item of bloco.itens) {
        if (item.preco == null) continue;
        const chaveItem = chaveItemLista(lista.lugar, bloco.modelo, item.cor, bloco.secao);
        const manual = preferencia.vinculos[chaveItem];
        const corFora = Boolean(!manual && (fora.has(chaveItem) || excluidoBloco));
        if (corFora) continue;
        if (bloco.secao === "cpo" || blocoAtivado(bloco)) {
          if (manual) saida.push({ produtoId: manual, lista: nome, preco: item.preco });
          continue;
        }
        const automaticos = produtosDaLista(produtos, bloco.modelo, item.cor, bloco.secao);
        if (manual) {
          // Vínculo manual manda: o preço vai só para o produto escolhido,
          // não também para o que o automático casaria.
          const apontado = produtos.find((produto) => produto.id === manual);
          const seminovoRuim = Boolean(
            apontado && ((bloco.secao === "seminovos" && !ehSeminovo(apontado)) || (bloco.secao !== "seminovos" && ehSeminovo(apontado))),
          );
          if (apontado && !seminovoRuim) {
            saida.push({ produtoId: manual, lista: nome, preco: item.preco });
            continue;
          }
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
    cotacoes.filter((item) => oficiais.has(listaDoLugar(item.lugar))),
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
    const vinculos = data?.vinculos && typeof data.vinculos === "object" ? data.vinculos : null;
    const temLista = Array.isArray(listas?.listas) && listas.listas.length > 0;
    const temCotacao = Array.isArray(melhores?.cotacoes) && melhores.cotacoes.length > 0;
    const temParaguai = Array.isArray(paraguai?.modelos) && paraguai.modelos.length > 0;
    if (temLista || temCotacao || temParaguai) {
      return {
        vinculos,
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
    vinculos: null,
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
  vinculos?: { excluidos?: string[]; vinculos?: Record<string, string> } | null;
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

function assinaturaPainel(extraido: ReturnType<typeof extrairPainel>) {
  let precos = 0;
  let soma = 0;
  for (const item of extraido.brutas) {
    precos += 1;
    soma += Number(item.preco) || 0;
  }
  const listas = extraido.listas.map((lista) => {
    let itens = 0;
    let total = 0;
    for (const bloco of lista.blocos || []) {
      for (const item of bloco.itens || []) {
        if (item.preco == null) continue;
        itens += 1;
        total += Number(item.preco) || 0;
      }
    }
    return `${lista.lugar}|${lista.quando}|${itens}|${Math.round(total * 100)}`;
  });
  return [
    extraido.atualizadoEm,
    extraido.precosEm,
    extraido.paraguaiEm,
    extraido.listasFechadas ? "1" : "0",
    String(precos),
    String(Math.round(soma * 100)),
    String(extraido.paraguai.modelos?.length || 0),
    ...listas,
  ].join(";");
}

function mesmoCatalogo(atual: Catalogo[], lista: Catalogo[]) {
  if (atual.length !== lista.length) return false;
  for (let i = 0; i < atual.length; i += 1) {
    const antes = atual[i];
    const depois = lista[i];
    if (antes.id !== depois.id || antes.name !== depois.name || antes.category !== depois.category) return false;
    if (Number(antes.stockQuantity) !== Number(depois.stockQuantity)) return false;
    if ((antes.emTransito ?? null) !== (depois.emTransito ?? null)) return false;
    if (Boolean(antes.foraDaLista) !== Boolean(depois.foraDaLista)) return false;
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

const LISTAS_ABERTAS = "gv-melhores-lista-fornecedor";

function listasAbertas() {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(LISTAS_ABERTAS) || "{}");
    return salvo && typeof salvo === "object" ? (salvo as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function guardarListaAberta(fornecedor: string, id: string) {
  const atual = listasAbertas();
  atual[fornecedor] = id;
  sessionStorage.setItem(LISTAS_ABERTAS, JSON.stringify(atual));
}

function idDoGestor() {
  try {
    const salvo = JSON.parse(localStorage.getItem("@backoffice:user") || "{}");
    return String(salvo?.id || salvo?.user?.id || "user-id");
  } catch {
    return "user-id";
  }
}

function MenuLista({
  produto,
  ofertas,
  fornecedorInicial,
  soFora,
  rect,
  onFora,
  onFechar,
}: {
  produto: { id: string; name: string };
  ofertas: { nome: string; preco: number | null }[];
  fornecedorInicial: string;
  soFora: boolean;
  rect: DOMRect;
  onFora: () => void;
  onFechar: () => void;
}) {
  const painel = useRef<HTMLDivElement>(null);
  const [quantidade, setQuantidade] = useState("1");
  const [fornecedor, setFornecedor] = useState(fornecedorInicial);
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const preco = ofertas.find((oferta) => oferta.nome === fornecedor)?.preco ?? null;
  const acima = rect.bottom + 280 > window.innerHeight;
  const esquerda = Math.max(8, Math.min(rect.right - 248, window.innerWidth - 256));

  useEffect(() => {
    const fechar = (event: MouseEvent) => {
      const alvo = event.target as Node;
      if (painel.current?.contains(alvo)) return;
      if ((alvo as HTMLElement).closest?.("[data-engrenagem]")) return;
      onFechar();
    };
    const noScroll = () => onFechar();
    document.addEventListener("mousedown", fechar);
    document.querySelector(".melhores-grade")?.addEventListener("scroll", noScroll);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.querySelector(".melhores-grade")?.removeEventListener("scroll", noScroll);
    };
  }, [onFechar]);

  async function adicionar() {
    const qtd = Number(quantidade.replace(",", "."));
    if (!Number.isFinite(qtd) || qtd <= 0) {
      setAviso("Informe a quantidade.");
      return;
    }
    setSalvando(true);
    setAviso("");
    const nota = preco != null ? `R$ ${formatMoneyBr(preco)}` : undefined;
    const itemNovo = { productId: produto.id, quantity: qtd, notes: nota };
    try {
      const aberta = listasAbertas()[fornecedor];
      let entrou = false;
      if (aberta) {
        try {
          const { data } = await api.get(`/invoice/shopping-lists/${aberta}`);
          const atuais = Array.isArray(data?.shoppingListItems) ? data.shoppingListItems : [];
          const items: { itemId?: string; productId: string; quantity: number; notes?: string }[] = atuais.map(
            (item: { id: string; productId: string; quantity: number; notes?: string | null }) => ({
              itemId: item.id,
              productId: item.productId,
              quantity: Number(item.quantity) || 0,
              notes: item.notes || undefined,
            }),
          );
          const ja = items.find((item) => item.productId === produto.id);
          if (ja) {
            ja.quantity += qtd;
            ja.notes = nota;
          } else {
            items.push(itemNovo);
          }
          await api.put(`/invoice/shopping-lists/${aberta}`, { items });
          entrou = true;
        } catch {
          const atual = listasAbertas();
          delete atual[fornecedor];
          sessionStorage.setItem(LISTAS_ABERTAS, JSON.stringify(atual));
        }
      }
      if (!entrou) {
        const { data } = await api.post("/invoice/shopping-lists", {
          name: fornecedor,
          description: "Melhores preços",
          createdBy: idDoGestor(),
          items: [itemNovo],
        });
        if (data?.id) guardarListaAberta(fornecedor, data.id);
      }
      const qtdTexto = Number.isInteger(qtd) ? String(qtd) : String(qtd).replace(".", ",");
      avisarSalvo(`${qtdTexto} na lista da ${fornecedor}.`);
      onFechar();
    } catch {
      setAviso("Não foi possível adicionar.");
    } finally {
      setSalvando(false);
    }
  }

  return createPortal(
    <div
      ref={painel}
      className="melhores-menu"
      style={{ top: acima ? rect.top - 8 : rect.bottom + 8, left: esquerda, transform: acima ? "translateY(-100%)" : undefined }}
    >
      <p className="melhores-menu-nome" title={produto.name}>{produto.name}</p>
      <label className="melhores-menu-campo">
        Quantidade
        <input value={quantidade} inputMode="decimal" onChange={(event) => setQuantidade(event.target.value)} />
      </label>
      <label className="melhores-menu-campo">
        Fornecedor
        <select value={fornecedor} onChange={(event) => setFornecedor(event.target.value)}>
          {ofertas.map((oferta) => (
            <option key={oferta.nome} value={oferta.nome}>
              {oferta.nome}
              {oferta.preco != null ? ` · R$ ${formatMoneyBr(oferta.preco)}` : " · sem preço"}
              {oferta.nome === fornecedorInicial && oferta.preco != null ? " · mais barato" : ""}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="melhores-menu-por" disabled={salvando} onClick={adicionar}>
        {salvando ? "Adicionando..." : "Adicionar à lista"}
      </button>
      <button type="button" className="melhores-menu-fora" onClick={onFora}>
        <Ban size={15} />
        {soFora ? "Voltar para a lista" : "Não trabalhamos"}
      </button>
      {aviso ? <p className="melhores-menu-aviso">{aviso}</p> : null}
    </div>,
    document.body,
  );
}

export function MelhoresPrecos() {
  const [, setSearchParams] = useSearchParams();
  const [cacheInicial] = useState<CachePainel | null>(() => lerCachePainel());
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
  const [soFora, setSoFora] = useState(false);
  const [engrenagem, setEngrenagem] = useState<{ id: string; rect: DOMRect } | null>(null);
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
    const marcaAtual = atual
      ? assinaturaPainel({
          brutas: atual.brutas,
          listas: atual.listas,
          paraguai: atual.paraguai,
          paraguaiEm: atual.paraguaiEm,
          listasFechadas: atual.listasFechadas,
          atualizadoEm: atual.atualizadoEm,
          precosEm: atual.precosEm,
        })
      : "";
    if (marcaAtual && marcaAtual === assinaturaPainel(extraido)) return;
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
        if (cancel) return;
        receberPainel.current(painel);
        const doServidor = painel.vinculos;
        if (doServidor && (Array.isArray(doServidor.excluidos) || doServidor.vinculos)) {
          setPreferencia((atual) => {
            const mesclada: PreferenciaLista = {
              excluidos: [
                ...new Set([
                  ...(doServidor.excluidos || []).filter((item) => typeof item === "string").map(migrarChaveVinculo),
                  ...atual.excluidos,
                ]),
              ],
              vinculos: { ...atual.vinculos, ...(doServidor.vinculos || {}) },
            };
            localStorage.setItem("@gestorvix:lista-vinculos", JSON.stringify(mesclada));
            if (JSON.stringify(mesclada) !== JSON.stringify(doServidor)) {
              api.put("/backoffice/painel-precos/vinculos", mesclada).catch(() => undefined);
            }
            return mesclada;
          });
        }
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
  const listasProntas = listasFechadas || listasDoDiaProntas(listas, hoje);

  useEffect(() => {
    function atualizarPainel() {
      if (document.hidden) return;
      carregarPainel()
        .then((painel) => receberPainel.current(painel))
        .catch(() => undefined);
    }
    const timer = window.setInterval(atualizarPainel, 20_000);
    document.addEventListener("visibilitychange", atualizarPainel);
    window.addEventListener("focus", atualizarPainel);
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
      document.removeEventListener("visibilitychange", atualizarPainel);
      window.removeEventListener("focus", atualizarPainel);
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

  const gravarServidor = useRef(0);
  function gravarPreferencia(receita: (atual: PreferenciaLista) => PreferenciaLista) {
    setPreferencia((atual) => {
      const proxima = receita(atual);
      localStorage.setItem("@gestorvix:lista-vinculos", JSON.stringify(proxima));
      window.clearTimeout(gravarServidor.current);
      gravarServidor.current = window.setTimeout(() => {
        api.put("/backoffice/painel-precos/vinculos", proxima).catch(() => undefined);
      }, 600);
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
        itens: (slugifyCategory(nome).includes("seminovo") ? lista.filter((item) => !foraDaListaSeminovo(item)) : lista)
          .filter((item) => !item.foraDaLista)
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })),
      }));
  }, [produtos, ordemCategorias]);

  const categoriaSelecionada = abas.some((aba) => aba.nome === categoriaAtiva) ? categoriaAtiva : abas[0]?.nome || "";

  const foraDaLista = useMemo(
    () => produtos.filter((item) => item.foraDaLista).sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })),
    [produtos],
  );

  const linhasDaCategoria = useMemo(() => {
    if (soFora) return foraDaLista;
    return abas.find((aba) => aba.nome === categoriaSelecionada)?.itens || [];
  }, [abas, categoriaSelecionada, soFora, foraDaLista]);

  const linhas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    if (!termo) return linhasDaCategoria;
    return linhasDaCategoria.filter((item) => `${item.name} ${item.code}`.toLocaleLowerCase("pt-BR").includes(termo));
  }, [linhasDaCategoria, busca]);

  const cotacoes = useMemo(
    () => (visao === "estoque" ? montarCotacoes(produtos, brutasHoje, listasHoje, preferencia) : []),
    [visao, produtos, brutasHoje, listasHoje, preferencia],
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
  }, [categoriaSelecionada, busca, visao, soFora]);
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
    porLista.custo = larguraDinheiro(linhas.map((item) => custoDaLinha(item)));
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
    if (visao !== "paraguai") return { linhasLojas: [], colunas: LOJAS_PY.map((coluna) => coluna.nome) };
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
  }, [visao, paraguai, linhas]);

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
      setSoFora(false);
      setCategoriaAtiva(nome);
      gravarTela({ cat: nome });
    });
  }

  function marcarFora(produto: Catalogo, fora: boolean) {
    setProdutos((atual) => atual.map((item) => (item.id === produto.id ? { ...item, foraDaLista: fora } : item)));
    api.patch(`/clients/products/${produto.id}/fora-da-lista`, { fora }).catch(() => {
      setProdutos((atual) => atual.map((item) => (item.id === produto.id ? { ...item, foraDaLista: !fora } : item)));
    });
  }

  const menuAberto = engrenagem ? linhas.find((produto) => produto.id === engrenagem.id) : undefined;
  const ofertasDoMenu = menuAberto
    ? LISTAS_SP.map((lista) => {
        const valor = precoDe.get(menuAberto.id + "|" + lista.nome);
        return { nome: lista.nome, preco: valor == null ? null : valor };
      })
    : [];
  const fornecedorDoMenu = menuAberto
    ? menor(menuAberto.id)?.lista || ofertasDoMenu.find((oferta) => oferta.preco != null)?.nome || LISTAS_SP[0].nome
    : LISTAS_SP[0].nome;

  return (
    <div className="melhores-painel">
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
            <colgroup>
              <col className="melhores-cod" />
              <col className="melhores-nome" />
              {tabelaParaguai.colunas.map((loja) => (
                <col key={loja} className="melhores-loja" />
              ))}
              <col className="melhores-ganha" />
              <col className="melhores-valor" />
              <col className="melhores-valor" />
              <col className="melhores-valor" />
              <col className="melhores-valor" />
            </colgroup>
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
                    <th key={loja} className="num gestao-prod-sale">
                      <span className="gestao-prod-money-title">{loja}</span>
                    </th>
                  ))}
                  <th className="melhores-ganha border-l border-gray-200">Ganhadora</th>
                  <th className="num gestao-prod-sale">
                    <span className="gestao-prod-money-title">Preço</span>
                  </th>
                  <th className="num gestao-prod-sale">
                    <span className="gestao-prod-money-title">Frete</span>
                  </th>
                  <th className="num gestao-prod-sale">
                    <span className="gestao-prod-money-title">Total em dólar</span>
                  </th>
                  <th className="num gestao-prod-sale">
                    <span className="gestao-prod-money-title">Total em real</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {tabelaParaguai.linhasLojas.slice(0, limite).map((linha) => (
                  <tr key={linha.produto.id}>
                    <td className="num">{linha.produto.code || "—"}</td>
                    <td className="gestao-prod-name" title={linha.produto.name}>{linha.produto.name}</td>
                    {linha.precos.map((coluna) => {
                      const marcado = linha.ganhadora?.nome === coluna.nome;
                      return (
                        <td key={coluna.nome} className={`num gestao-prod-sale${marcado ? " melhor" : ""}`}>
                          <CelulaDinheiro valor={coluna.preco} cifra="US$" largura={larguraPy[coluna.nome]} />
                        </td>
                      );
                    })}
                    <td className="melhores-ganha border-l border-gray-200">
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
          const ativa = aba.nome === categoriaSelecionada && !soFora;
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
        <button
          type="button"
          onClick={() => startTransition(() => setSoFora(true))}
          className={`pb-1 text-base font-semibold ${soFora ? "border-b-2 border-blue-700 text-blue-700" : "text-gray-400"}`}
        >
          Não trabalhamos ({foraDaLista.length})
        </button>
      </div>
      {painelLido ? (
      <p className="mb-4 text-sm text-gray-600">
        {listasHoje.length === 0
          ? `Nenhuma lista de hoje. A última leitura foi ${atualizadoEm ? new Date(atualizadoEm).toLocaleString("pt-BR") : "de outro dia"}, e esse preço não entra.`
          : listasProntas
            ? "Listas de hoje já estão gravadas."
            : `Já entrou ${LISTAS_SP.filter((lista) => listasHoje.some((item) => listaDoLugar(item.lugar) === lista.nome)).map((lista) => lista.nome).join(", ") || "lista de hoje"}. Ainda falta ${LISTAS_SP.filter((lista) => !listasHoje.some((item) => listaDoLugar(item.lugar) === lista.nome)).map((lista) => lista.nome).join(", ")}.`}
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
            <colgroup>
              <col className="melhores-cod" />
              <col className="melhores-nome" />
              <col className="melhores-transito" />
              <col className="melhores-qtd" />
              <col className="melhores-custo" />
              {LISTAS_SP.map((lista) => (
                <col key={lista.nome} className="melhores-loja" />
              ))}
              <col className="melhores-ganha" />
              <col className="melhores-valor" />
              <col className="melhores-flag" />
            </colgroup>
            <thead>
              <tr>
                <th className="num">Código</th>
                <th className="gestao-prod-name">Produto</th>
                <th className="num melhores-transito" title="Comprado nas notas, pendente ou paga, e ainda não chegou">Trânsito</th>
                <th className="num" title="Em estoque">Estoque</th>
                <th className="num gestao-prod-sale melhores-custo">
                  <span className="gestao-prod-money-title">Custo</span>
                </th>
                {LISTAS_SP.map((lista, indice) => (
                  <th key={lista.nome} className={`num gestao-prod-sale${indice === 0 ? " border-l border-gray-200" : ""}`}>
                    <span className="gestao-prod-money-title">{lista.nome}</span>
                  </th>
                ))}
                <th className="melhores-ganha border-l border-gray-200">Ganhadora</th>
                <th className="num gestao-prod-sale">
                  <span className="gestao-prod-money-title">Preço</span>
                </th>
                <th className="melhores-flag" title="Lista de compras e não trabalhamos">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {linhas.slice(0, limite).map((produto) => {
                const melhor = menor(produto.id);
                return (
                  <tr key={produto.id}>
                    <td className="num">{produto.code || "—"}</td>
                    <td className="gestao-prod-name" title={produto.name}>{produto.name}</td>
                    <td className="num melhores-transito">
                      {produto.emTransito == null ? "—" : String(Math.max(0, Math.floor(Number(produto.emTransito) || 0)))}
                    </td>
                    <td className="num">
                      {produto.stockQuantity == null ? "—" : String(Math.max(0, Math.floor(Number(produto.stockQuantity) || 0)))}
                    </td>
                    <td
                      className={`num gestao-prod-sale melhores-custo${custoDaLinha(produto) != null && !(Number(produto.stockQuantity) > 0) ? " melhores-custo-ultimo" : ""}`}
                      title={custoDaLinha(produto) != null && !(Number(produto.stockQuantity) > 0) ? "Último custo médio, sem estoque agora" : undefined}
                    >
                      <CelulaDinheiro valor={custoDaLinha(produto)} cifra="R$" largura={larguraSp.custo} />
                    </td>
                    {LISTAS_SP.map((lista, indice) => {
                      const preco = precoDe.get(`${produto.id}|${lista.nome}`);
                      const marcado = melhor?.lista === lista.nome;
                      return (
                        <td key={lista.nome} className={`num gestao-prod-sale${marcado ? " melhor" : ""}${indice === 0 ? " border-l border-gray-200" : ""}`}>
                          <CelulaDinheiro valor={preco} cifra="R$" largura={larguraSp[lista.nome]} />
                        </td>
                      );
                    })}
                    <td className="melhores-ganha border-l border-gray-200">
                      {melhor ? <span className="font-semibold text-green-700">{melhor.lista}</span> : "Sem preço"}
                    </td>
                    <td className={`num gestao-prod-sale${melhor ? " melhor" : ""}`}>
                      <CelulaDinheiro valor={melhor?.preco} cifra="R$" largura={larguraSp.melhor} />
                    </td>
                    <td className="melhores-flag">
                      <button
                        type="button"
                        className="melhores-engrenagem"
                        data-engrenagem={produto.id}
                        title="Lista de compras e não trabalhamos"
                        aria-label={`Ações de ${produto.name}`}
                        aria-expanded={engrenagem?.id === produto.id}
                        onClick={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          setEngrenagem((atual) => (atual?.id === produto.id ? null : { id: produto.id, rect }));
                        }}
                      >
                        <Settings size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {linhas.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-gray-500" colSpan={LISTAS_SP.length + 8}>
                    {soFora ? "Nenhum produto marcado como não trabalhamos." : "Nenhum produto encontrado."}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}
      {menuAberto ? (
        <MenuLista
          key={menuAberto.id}
          produto={menuAberto}
          ofertas={ofertasDoMenu}
          fornecedorInicial={fornecedorDoMenu}
          soFora={soFora}
          rect={engrenagem ? engrenagem.rect : new DOMRect()}
          onFora={() => {
            if (menuAberto) marcarFora(menuAberto, !soFora);
            setEngrenagem(null);
          }}
          onFechar={() => setEngrenagem(null)}
        />
      ) : null}
      </div>
      ) : null}
    </div>
  );
}
