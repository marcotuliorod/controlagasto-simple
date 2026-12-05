import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource-variable/dm-sans/wght.css";
import "./index.css";
import { registerSW } from 'virtual:pwa-register';
import { devLog } from "./lib/logger";

// Register service worker with enhanced debugging
devLog('[PWA] 🚀 Iniciando registro do Service Worker...');

// Com registerType: 'autoUpdate' o service worker novo assume sozinho, entao
// nao ha onNeedRefresh para tratar nem retorno de registerSW a guardar.
registerSW({
  immediate: true,
  onOfflineReady() {
    devLog('[PWA] ✅ App pronto para funcionar offline');
  },
  onRegisteredSW(swUrl, registration) {
    devLog('[PWA] ✅ Service Worker registrado com sucesso');
    devLog('[PWA] 📍 URL:', swUrl);
    if (registration) {
      devLog('[PWA] 📦 Escopo:', registration.scope);
      devLog('[PWA] 🔄 Estado:', registration.active?.state);
      devLog('[PWA] 📊 Registro completo:', registration);
    }
  },
  onRegisterError(error) {
    console.error('[PWA] ❌ Erro ao registrar Service Worker:', error);
    console.error('[PWA] 📋 Detalhes do erro:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });
  },
});

// Depois de um deploy, uma aba aberta com o index.html antigo pede chunks com
// hash que não existe mais e a rota lazy quebra. Recarrega uma vez para pegar
// o index novo; o carimbo em sessionStorage evita laço se o erro persistir.
window.addEventListener("vite:preloadError", (event) => {
  const KEY = "preload-error-reload-at";
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < 30_000) return;
  sessionStorage.setItem(KEY, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element not found");

createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
