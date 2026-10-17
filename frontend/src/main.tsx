import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./ui/App";

// Registro do Service Worker para suporte PWA / Offline
if ("serviceWorker" in navigator && !window.location.host.includes("localhost")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("[PWA] Falha ao registrar ServiceWorker:", err);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
