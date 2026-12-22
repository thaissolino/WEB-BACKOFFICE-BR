import { deflateSync } from "node:zlib";
import type { Plugin } from "vite";

// Ícones do GestorVix gerados no build (192/512 p/ manifest e push,
// 180 p/ apple-touch-icon). O repo não tinha ícone da marca: icon.png é o
// logo do Firefox (360x360), favicon.ico é um JPEG "Pet Store" e
// logo192/logo512 são o logo padrão do React. O monograma GV usa só a
// identidade já existente (fundo #1a1511 e texto #f4f1ea do manifest).
// Quando houver arte oficial em PNG, basta colocar os arquivos em public/
// e remover este plugin.

const CRC_TABLE = (() => {
  const tabela = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c;
  }
  return tabela;
})();

function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(tipo: string, dados: Buffer) {
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length);
  const corpo = Buffer.concat([Buffer.from(tipo, "ascii"), dados]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tamanho, corpo, crc]);
}

function distanciaSegmento(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Cobertura do monograma GV em coordenadas 0..1, com margem para o
// recorte maskable do Android e o arredondamento do iPhone.
function cobertura(x0: number, y0: number) {
  const escala = 0.84;
  const x = 0.5 + (x0 - 0.5) / escala;
  const y = 0.5 + (y0 - 0.5) / escala;
  const traco = 0.052;

  // G: arco com abertura à direita + barra horizontal + haste
  const dCentro = Math.hypot(x - 0.335, y - 0.5);
  const angulo = Math.atan2(y - 0.5, x - 0.335);
  let dG = Math.abs(dCentro - 0.185);
  if (angulo > -0.62 && angulo < 0.62) dG = 9;
  dG = Math.min(
    dG,
    distanciaSegmento(x, y, 0.335, 0.5, 0.53, 0.5),
    distanciaSegmento(x, y, 0.505, 0.5, 0.505, 0.635),
  );

  // V: duas diagonais
  const dV = Math.min(
    distanciaSegmento(x, y, 0.615, 0.315, 0.735, 0.685),
    distanciaSegmento(x, y, 0.855, 0.315, 0.735, 0.685),
  );

  const d = Math.min(dG, dV) - traco;
  return Math.max(0, Math.min(1, 0.5 - d * 220));
}

export function gerarIconePng(tamanho: number) {
  const fundo = [0x1a, 0x15, 0x11];
  const frente = [0xf4, 0xf1, 0xea];
  const linhas: Buffer[] = [];
  for (let j = 0; j < tamanho; j += 1) {
    const linha = Buffer.alloc(1 + tamanho * 4);
    for (let i = 0; i < tamanho; i += 1) {
      const c = cobertura((i + 0.5) / tamanho, (j + 0.5) / tamanho);
      const o = 1 + i * 4;
      for (let k = 0; k < 3; k += 1) {
        linha[o + k] = Math.round(fundo[k] + (frente[k] - fundo[k]) * c);
      }
      linha[o + 3] = 255;
    }
    linhas.push(linha);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(linhas), { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const ICONES: Record<string, number> = {
  "icon-192.png": 192,
  "icon-512.png": 512,
  "apple-touch-icon.png": 180,
};

export function iconesGestorVix(): Plugin {
  const cache = new Map<string, Buffer>();
  const gerar = (nome: string) => {
    if (!cache.has(nome)) cache.set(nome, gerarIconePng(ICONES[nome]));
    return cache.get(nome) as Buffer;
  };
  return {
    name: "icones-gestorvix",
    generateBundle() {
      for (const nome of Object.keys(ICONES)) {
        this.emitFile({ type: "asset", fileName: nome, source: gerar(nome) });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const nome = (req.url || "").split("?")[0].replace(/^\//, "");
        if (!(nome in ICONES)) return next();
        res.setHeader("Content-Type", "image/png");
        res.end(gerar(nome));
        return undefined;
      });
    },
  };
}
