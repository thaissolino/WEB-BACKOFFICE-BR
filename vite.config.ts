import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { iconesGestorVix } from "./vite-plugin-icones";
import { versaoGestorVix } from "./vite-plugin-versao";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const port = Number(env.PORT) || 3000;
  const apiUrl = env.REACT_APP_API_URL || env.VITE_API_URL || "";

  // Produção sem URL da API (ou apontando para localhost) é build quebrado:
  // falhar aqui em vez de publicar um front que não fala com a API.
  // Em dev o fallback localhost continua valendo.
  if (mode === "production" && (!apiUrl || apiUrl.includes("localhost"))) {
    throw new Error(
      "REACT_APP_API_URL/VITE_API_URL ausente ou localhost no build de produção. " +
        "Defina a URL da API no .env (secret DOTENV_FILE no CI) antes do build."
    );
  }

  return {
    base: "/",
    plugins: [react(), iconesGestorVix(), versaoGestorVix()],
    server: {
      port,
      host: true,
    },
    define: {
      "process.env.REACT_APP_API_URL": JSON.stringify(
        apiUrl || "http://localhost:3333"
      ),
      "process.env.REACT_APP_ENV": JSON.stringify(
        env.REACT_APP_ENV || env.ENV || mode
      ),
      "process.env.NODE_ENV": JSON.stringify(mode),
    },
  };
});
