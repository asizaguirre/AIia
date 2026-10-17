import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Configuração para Tauri / Capacitor: portas fixas e caminho relativo para os assets
  base: "./",
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: ["es2022", "chrome100", "safari15"],
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
});
