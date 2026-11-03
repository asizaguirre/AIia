/**
 * capacitor.config.ts — Referência de configuração Capacitor.
 *
 * Este arquivo NÃO é usado pelo frontend em produção.
 * O projeto Capacitor ativo está em ../mobile/
 * onde o capacitor.config.json é gerado pelo `cap sync`.
 */
import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alexgrid.client",
  appName: "AlEx Grid",
  webDir: "../frontend/dist",
};

export default config;
