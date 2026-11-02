import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./ui/App";
import { getSecureStorage } from "./core/secure/SecureStorage";
import { getOfflineQueue } from "./core/offline/OfflineQueue";
import "./styles.css";

// Initialize secure storage on app startup
const secureStorage = getSecureStorage();
console.log(`[SecureStorage] Backend: ${secureStorage.getBackend()}`);

// Initialize offline queue
const offlineQueue = getOfflineQueue();
console.log('[OfflineQueue] Initialized');

// localhost is a secure context too, so the installable PWA works in development.
if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err) => {
      console.warn("[PWA] Falha ao registrar ServiceWorker:", err);
    });
  });
}

// Global error handler for unhandled promise rejections
window.addEventListener('unhandledrejection', (event) => {
  console.error('[Global] Unhandled rejection:', event.reason);
  // Don't prevent default - let it show in console
});

// Tauri-specific initialization
if ((window as any).__TAURI__) {
  console.log('[Tauri] Desktop mode detected');

  // Listen for update events
  const { listen } = (window as any).__TAURI__.event;
  listen('update-available', (event: any) => {
    console.log('[Tauri] Update available:', event.payload);
    // Could show a notification to user
  });

  listen('update-progress', (event: any) => {
    console.log('[Tauri] Update progress:', event.payload, '%');
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);