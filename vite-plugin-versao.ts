import type { Plugin } from "vite";

// Marcador da versão publicada (20/12/2026): o build emite /version.json
// com a branch e o commit de origem, para conferir se o que está no ar é
// exatamente o head da branch oficial (edson-indev) e não uma versão
// divergente publicada por outro caminho. No CI os valores vêm de
// GITHUB_REF_NAME/GITHUB_SHA; fora dele ficam como "local".
export function versaoGestorVix(): Plugin {
  const versao = {
    app: "gestorvix-front",
    branch: process.env.GITHUB_REF_NAME || "local",
    commit: process.env.GITHUB_SHA || "local",
    builtAt: new Date().toISOString(),
  };
  return {
    name: "versao-gestorvix",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: `${JSON.stringify(versao, null, 2)}\n`,
      });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if ((req.url || "").split("?")[0] !== "/version.json") return next();
        res.setHeader("Content-Type", "application/json");
        res.end(`${JSON.stringify(versao, null, 2)}\n`);
        return undefined;
      });
    },
  };
}
