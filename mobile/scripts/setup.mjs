/**
 * setup.mjs — Configura o projeto mobile pela primeira vez.
 *
 * Executa:
 *  1. npm ci (instalar dependências)
 *  2. cap add android (criar projeto Android)
 *  3. generate-icons (gerar ícones PNG)
 *  4. Aplicar permissões e strings ao AndroidManifest
 *
 * Uso: node scripts/setup.mjs
 */

import { execSync } from "child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT  = join(__dir, "..");

function run(cmd, opts = {}) {
  console.log(`\n▶ ${cmd}`);
  execSync(cmd, { cwd: ROOT, stdio: "inherit", ...opts });
}

// ── 1. Instalar dependências ──────────────────────────────────────────────────
console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
console.log("  AlEx Grid Mobile — Setup inicial");
console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

run("npm ci --prefer-offline");

// ── 2. Garantir build do frontend existe ─────────────────────────────────────
const distPath = join(ROOT, "../frontend/dist");
if (!existsSync(join(distPath, "index.html"))) {
  console.log("\n⚠️  dist/ do frontend não encontrado. Compilando frontend…");
  run("npm run build", { cwd: join(ROOT, "../frontend") });
}

// ── 3. Adicionar plataforma Android ──────────────────────────────────────────
if (existsSync(join(ROOT, "android"))) {
  console.log("\n⚠️  android/ já existe — pulando cap add android.");
} else {
  run("npx cap add android");
}

// ── 4. Gerar ícones ───────────────────────────────────────────────────────────
run("node scripts/generate-icons.mjs");

// ── 5. Aplicar permissões no AndroidManifest.xml ─────────────────────────────
const manifestPath = join(ROOT, "android/app/src/main/AndroidManifest.xml");
if (existsSync(manifestPath)) {
  let manifest = readFileSync(manifestPath, "utf8");
  const permissions = [
    "android.permission.INTERNET",
    "android.permission.CAMERA",
    "android.permission.VIBRATE",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.READ_MEDIA_IMAGES",
  ];
  let added = 0;
  for (const perm of permissions) {
    const tag = `<uses-permission android:name="${perm}" />`;
    if (!manifest.includes(perm)) {
      // Inserir antes de </manifest>
      manifest = manifest.replace("</manifest>", `    ${tag}\n</manifest>`);
      added++;
    }
  }
  writeFileSync(manifestPath, manifest, "utf8");
  console.log(`\n✅ AndroidManifest.xml: ${added} permissão(ões) adicionada(s).`);
}

// ── 6. Atualizar strings.xml com nome correto ─────────────────────────────────
const stringsPath = join(ROOT, "android/app/src/main/res/values/strings.xml");
if (existsSync(stringsPath)) {
  let strings = readFileSync(stringsPath, "utf8");
  strings = strings.replace(
    /<string name="app_name">.*?<\/string>/,
    '<string name="app_name">AlEx Grid</string>'
  );
  strings = strings.replace(
    /<string name="title_activity_main">.*?<\/string>/,
    '<string name="title_activity_main">AlEx Grid</string>'
  );
  writeFileSync(stringsPath, strings, "utf8");
  console.log("✅ strings.xml atualizado.");
}

// ── 7. Sync final ─────────────────────────────────────────────────────────────
run("npx cap sync android");

console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
console.log("  ✅ Setup completo!");
console.log("  Para abrir no Android Studio:  npm run open");
console.log("  Para gerar APK debug:           npm run build:debug");
console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
