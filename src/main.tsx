import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./theme.css";

const queryClient = new QueryClient();

// Guarda o convite de instalação assim que o navegador oferecer, para o
// botão "Baixar app" conseguir abrir a instalação mesmo depois.
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  (window as unknown as { __lcInstallPrompt?: Event }).__lcInstallPrompt = event;
});

// Service worker: exigência do PWABuilder e instalação na tela inicial.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sem service worker o site continua funcionando no navegador.
    });
  });
}

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Elemento raiz não encontrado.");
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
