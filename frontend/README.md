# Frontend AlEx Grid

Aplicação cliente implementada em React 18, TypeScript e Vite. O diretório inclui arquivos de PWA (`public/manifest.json` e `public/sw.js`) e configurações para Tauri e Capacitor.

## Desenvolvimento web

```bash
npm install
npm run dev
npm run build
npm run preview
```

## Alvos nativos

Os scripts `tauri:*` e `cap:*` estão definidos em `package.json`. A compilação nativa requer toolchains e plataformas nativas apropriadas no ambiente. Arquivos gerados como `node_modules/`, `dist/`, `android/` e `ios/` não são mantidos no repositório.

O frontend consome a API do `back-node`; os serviços de dados não são expostos como dependência direta do cliente.

