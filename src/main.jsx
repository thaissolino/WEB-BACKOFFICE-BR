import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import { BrowserRouter } from "react-router-dom";

// Service worker só para avisos (push). Nada de recarregar a página quando
// o SW muda: isso interrompia venda em andamento. Quando há versão nova,
// aparece um aviso discreto e quem decide atualizar é a pessoa.
function avisarNovaVersao() {
  try {
    if (sessionStorage.getItem("gv-nova-versao-avisada") === "ok") return;
  } catch {
    /* sem sessionStorage: avisa mesmo assim */
  }
  if (document.getElementById("gv-nova-versao")) return;

  const caixa = document.createElement("div");
  caixa.id = "gv-nova-versao";
  caixa.setAttribute("role", "status");
  caixa.style.cssText = [
    "position:fixed",
    "left:50%",
    "transform:translateX(-50%)",
    "bottom:calc(12px + env(safe-area-inset-bottom, 0px))",
    "z-index:900",
    "width:min(420px, calc(100% - 24px))",
    "box-sizing:border-box",
    "background:#fffdf8",
    "border:1px solid #ddd4c6",
    "border-radius:18px",
    "padding:14px 16px",
    "text-align:center",
    "box-shadow:0 12px 32px rgba(26,21,17,0.16)",
    "color:#1a1511",
    "font-family:inherit",
  ].join(";");

  const texto = document.createElement("p");
  texto.textContent = "Tem uma versão nova do GestorVix. Atualiza quando puder — nada é recarregado sozinho.";
  texto.style.cssText = "margin:0 0 10px;line-height:1.4";
  caixa.appendChild(texto);

  const acoes = document.createElement("div");
  acoes.style.cssText = "display:flex;flex-direction:column;gap:8px";

  const estiloBotao =
    "width:100%;border:1px solid #1a1511;border-radius:999px;font-weight:800;padding:10px 16px;cursor:pointer;font-family:inherit";

  const atualizar = document.createElement("button");
  atualizar.type = "button";
  atualizar.textContent = "Atualizar agora";
  atualizar.style.cssText = `${estiloBotao};background:#1a1511;color:#fffdf8`;
  atualizar.addEventListener("click", () => window.location.reload());

  const depois = document.createElement("button");
  depois.type = "button";
  depois.textContent = "Agora não";
  depois.style.cssText = `${estiloBotao};background:#fffdf8;color:#1a1511;border-color:#b7aa98`;
  depois.addEventListener("click", () => {
    try {
      sessionStorage.setItem("gv-nova-versao-avisada", "ok");
    } catch {
      /* ok */
    }
    caixa.remove();
  });

  acoes.appendChild(atualizar);
  acoes.appendChild(depois);
  caixa.appendChild(acoes);
  document.body.appendChild(caixa);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registro) => {
        if (registro.waiting && navigator.serviceWorker.controller) avisarNovaVersao();
        registro.addEventListener("updatefound", () => {
          const novo = registro.installing;
          if (!novo) return;
          novo.addEventListener("statechange", () => {
            // "installed" com controlador existente = versão nova pronta.
            // Na primeira instalação não há controlador e nada é avisado.
            if (novo.state === "installed" && navigator.serviceWorker.controller) {
              avisarNovaVersao();
            }
          });
        });
        // Confere atualização de tempos em tempos e ao voltar para a aba,
        // sem nunca recarregar sozinho.
        let ultimaConferencia = Date.now();
        const conferir = () => {
          if (Date.now() - ultimaConferencia < 15 * 60 * 1000) return;
          ultimaConferencia = Date.now();
          registro.update().catch(() => undefined);
        };
        window.setInterval(conferir, 60 * 60 * 1000);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") conferir();
        });
      })
      .catch(() => undefined);
  });
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
