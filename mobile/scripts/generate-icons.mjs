/**
 * generate-icons.mjs — Gera todos os ícones PNG para Android.
 *
 * Uso: node scripts/generate-icons.mjs
 * Requer: sharp (npm install já instalou)
 */

import { createRequire } from "module";
import { readFileSync, mkdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT  = join(__dir, "..");
const SVG   = join(ROOT, "icons", "src", "icon.svg");
const svgBuf = readFileSync(SVG);

// ── Definições de tamanho ─────────────────────────────────────────────────────

const ICONS = [
  // Launcher normal
  { size: 48,  out: "android/app/src/main/res/mipmap-mdpi/ic_launcher.png" },
  { size: 72,  out: "android/app/src/main/res/mipmap-hdpi/ic_launcher.png" },
  { size: 96,  out: "android/app/src/main/res/mipmap-xhdpi/ic_launcher.png" },
  { size: 144, out: "android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png" },
  { size: 192, out: "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" },
  // Launcher round
  { size: 48,  out: "android/app/src/main/res/mipmap-mdpi/ic_launcher_round.png" },
  { size: 72,  out: "android/app/src/main/res/mipmap-hdpi/ic_launcher_round.png" },
  { size: 96,  out: "android/app/src/main/res/mipmap-xhdpi/ic_launcher_round.png" },
  { size: 144, out: "android/app/src/main/res/mipmap-xxhdpi/ic_launcher_round.png" },
  { size: 192, out: "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_round.png" },
  // Foreground (adaptive icon — conteúdo sem padding)
  { size: 108, out: "android/app/src/main/res/mipmap-mdpi/ic_launcher_foreground.png" },
  { size: 162, out: "android/app/src/main/res/mipmap-hdpi/ic_launcher_foreground.png" },
  { size: 216, out: "android/app/src/main/res/mipmap-xhdpi/ic_launcher_foreground.png" },
  { size: 324, out: "android/app/src/main/res/mipmap-xxhdpi/ic_launcher_foreground.png" },
  { size: 432, out: "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png" },
];

// Splash: 2160×2160, fundo #0f172a, logo 512px ao centro
const SPLASH = {
  bg:       { r: 15, g: 23, b: 42, alpha: 1 },
  bgW: 2160, bgH: 2160, iconSize: 512,
  out: "android/app/src/main/res/drawable/splash.png",
};

// ── Gerar ────────────────────────────────────────────────────────────────────

async function run() {
  console.log("🎨 Gerando ícones AlEx Grid…\n");

  for (const { size, out } of ICONS) {
    const dest = join(ROOT, out);
    mkdirSync(dirname(dest), { recursive: true });
    await sharp(svgBuf).resize(size, size).png().toFile(dest);
    console.log(`  ✅  ${out}  (${size}px)`);
  }

  // Splash screen
  const splashDest = join(ROOT, SPLASH.out);
  mkdirSync(dirname(splashDest), { recursive: true });
  const iconBuf = await sharp(svgBuf).resize(SPLASH.iconSize, SPLASH.iconSize).png().toBuffer();
  const left = Math.floor((SPLASH.bgW - SPLASH.iconSize) / 2);
  const top  = Math.floor((SPLASH.bgH - SPLASH.iconSize) / 2);
  await sharp({
    create: { width: SPLASH.bgW, height: SPLASH.bgH, channels: 4, background: SPLASH.bg },
  }).composite([{ input: iconBuf, left, top }]).png().toFile(splashDest);
  console.log(`  ✅  ${SPLASH.out}  (${SPLASH.bgW}×${SPLASH.bgH})`);

  console.log("\n✨ Todos os ícones gerados!\n");
}

run().catch((e) => { console.error("❌", e.message); process.exit(1); });
