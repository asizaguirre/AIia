/**
 * build.mjs — Compila a APK AlEx Grid.
 *
 * Uso:
 *   node scripts/build.mjs           → APK debug
 *   node scripts/build.mjs --release → APK release (não-assinada)
 *
 * Etapas:
 *  1. Build do frontend (../frontend)
 *  2. cap sync android
 *  3. ./gradlew assembleDebug | assembleRelease
 *  4. Copia APK para dist/
 */

import { execSync } from "child_process";
import { existsSync, mkdirSync, copyFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT     = join(__dir, "..");
const FRONTEND = join(ROOT, "../frontend");
const isRelease = process.argv.includes("--release");
const buildType = isRelease ? "release" : "debug";

function run(cmd, opts = {}) {
  console.log(`\n▶ ${cmd}`);
  execSync(cmd, { cwd: ROOT, stdio: "inherit", ...opts });
}

console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
console.log(`  AlEx Grid Mobile — Build APK [${buildType.toUpperCase()}]`);
console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

// 1. Build do frontend
console.log("\n[1/4] Compilando frontend…");
run("npm run build", { cwd: FRONTEND });

// 2. Sincronizar com Android
console.log("\n[2/4] Sincronizando com o Android…");
run("npx cap sync android");

// 3. Gradle
console.log(`\n[3/4] Compilando APK (${buildType})…`);
const gradleTask = isRelease ? "assembleRelease" : "assembleDebug";
run(`./gradlew ${gradleTask}`, { cwd: join(ROOT, "android") });

// 4. Copiar APK para dist/
const apkSrc = isRelease
  ? join(ROOT, "android/app/build/outputs/apk/release/app-release-unsigned.apk")
  : join(ROOT, "android/app/build/outputs/apk/debug/app-debug.apk");

const distDir = join(ROOT, "dist");
mkdirSync(distDir, { recursive: true });
const apkDest = join(distDir, `alex-grid-${buildType}.apk`);
copyFileSync(apkSrc, apkDest);

console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
console.log(`  ✅ APK gerada: dist/alex-grid-${buildType}.apk`);
console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
