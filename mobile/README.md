# AlEx Grid — Mobile (APK Android)

Projeto **Capacitor 8** independente que empacota o frontend React como APK Android.

O código-fonte da UI está em `../frontend/`. Este projeto não duplica código — apenas encapsula o build do frontend em um shell nativo Android com plugins de câmera, haptics, push notifications e armazenamento seguro.

---

## Pré-requisitos

| Ferramenta | Versão mínima |
|---|---|
| Node.js | 22+ |
| npm | 10+ |
| Java JDK | 17+ |
| Android Studio | Hedgehog (2023.1) |
| Android SDK | API 34 |
| `ANDROID_HOME` | configurado no ambiente |

---

## Setup inicial (primeira vez)

```bash
cd mobile
npm ci
node scripts/setup.mjs
```

O setup:
1. Instala dependências npm (plugins Capacitor)
2. Compila o frontend (`../frontend/dist/`)
3. Cria o projeto Android (`cap add android`)
4. Gera todos os ícones PNG a partir do SVG
5. Aplica permissões no `AndroidManifest.xml`
6. Sincroniza os assets com `cap sync android`

---

## Fluxo de desenvolvimento

```bash
# 1. Compilar o frontend e sincronizar com Android
cd ../frontend && npm run build && cd ../mobile
npm run sync

# 2. Abrir no Android Studio
npm run open

# 3. Ou gerar APK debug direto
npm run build:debug
# → dist/alex-grid-debug.apk

# 4. APK release (não-assinada)
npm run build:release
# → dist/alex-grid-release.apk
```

---

## Script global (a partir da raiz do repositório)

```bash
./scripts/build-apk.sh          # debug
./scripts/build-apk.sh --release # release
```

---

## Estrutura

```
mobile/
  android/               ← Projeto Android (gerado pelo cap add android)
    app/
      src/main/
        java/com/alexgrid/client/MainActivity.java
        AndroidManifest.xml
        res/
          mipmap-*/      ← Ícones gerados por generate-icons.mjs
          drawable/      ← Splash screen
          values/strings.xml
  icons/
    src/icon.svg         ← Fonte SVG do ícone
  scripts/
    setup.mjs            ← Setup inicial (cap add + ícones + permissões)
    build.mjs            ← Build APK debug/release
    generate-icons.mjs   ← Gera PNGs a partir do SVG
  capacitor.config.ts    ← Config principal (webDir → ../frontend/dist)
  package.json
```

---

## Plugins nativos incluídos

| Plugin | Versão | Função |
|---|---|---|
| `@capacitor/android` | 8.x | Runtime Android base |
| `@capacitor/status-bar` | 8.x | Status bar: cor `#0f172a`, estilo Dark |
| `@capacitor/splash-screen` | 8.x | Splash com logo AlEx Grid, 1.5s |
| `@capacitor/push-notifications` | 8.x | Notificações de novos pedidos |
| `@capacitor/haptics` | 8.x | Vibração tátil na navegação |
| `@capacitor/camera` | 8.x | Câmera/galeria para fotos do cardápio |
| `@capacitor/preferences` | 8.x | Armazenamento persistente (URL backend, tokens) |

---

## Configuração da URL do Backend

Na primeira execução, a APK exibe a tela **Configurar Servidor** onde o operador informa o endereço do backend AlEx Grid (ex: `https://api.meudominio.com:3001`).

A URL pode ser definida no build via variável de ambiente:
```bash
# No frontend, antes de compilar:
VITE_BACK_NODE_URL=https://api.meudominio.com:3001 npm run build
```

O usuário pode sobrescrever a URL a qualquer momento no app, sem recompilar.

---

*AlEx Grid v2.4 · Powered by Alam Izaguirre A.I.*
