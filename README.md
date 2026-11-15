
# AlEx Grid — Plataforma de Delivery Multi-Tenant com IA

> **Powered by Alam Izaguirre (A.I.) · v2.4**
>
> _Todos os deliveries gerenciados em um só lugar._

![Logo](./docs/assets/logo.svg)

---

## O que é o AlEx Grid?

O AlEx Grid centraliza em um único sistema:

- **Hub de plataformas** — iFood, Uber Eats, Rappi, 99Food, Keeta e entrega própria, com **uma única conta** por parceiro servindo **múltiplas filiais**.
- **Cardápio unificado** — cadastro interno com **publicação direta nos parceiros** via API oficial (iFood Catalog API v2.0, Uber Eats Menu API).
- **Kanban de pedidos em tempo real** — WebSocket, atualização a cada 15 s.
- **IA nativa** — Ollama local (LLM + RAG vetorial), agentes n8n, otimização de preços, estudo de mercado.
- **Menu público gamificado** — página compartilhável com chat de atendimento por voz e texto.
- **Todos os canais** — Web/PWA, **APK Android** (Capacitor), Desktop (Tauri) e CLI.

---

## Arquitetura Rápida

```
┌─────────────────────────────────────────────────────────────────┐
│  CANAIS DE ACESSO                                                │
│  Web/PWA · APK Android · Desktop (Tauri) · Menu Público         │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTPS + HMAC-SHA256
┌──────────────────────────▼──────────────────────────────────────┐
│  BACK-NODE · Spring Boot 3 · Java 21 · Docker                   │
│  REST API · Ollama LLM · n8n Workflows · Nginx Gateway :3001    │
└──────────────────────────┬──────────────────────────────────────┘
                           │ alex_data_net
┌──────────────────────────▼──────────────────────────────────────┐
│  DATA-NODE · PostgreSQL 16 · Elasticsearch 8 · Logstash CDC     │
└──────────────────────────┬──────────────────────────────────────┘
                           │ Webhooks / OAuth / Catalog API
┌──────────────────────────▼──────────────────────────────────────┐
│  PLATAFORMAS · iFood · Uber Eats · Rappi · 99Food · Keeta       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 📚 Documentação

> **Toda a documentação está em um único arquivo:**
>
> **[docs/ALEXGRID.md](./docs/ALEXGRID.md)**

Cobre: arquitetura completa, segurança, envelopes criptográficos, multi-tenant, hub de delivery, publicação de catálogo nos parceiros, IA/RAG/agentes, frontend web/PWA, APK Android, admin portal, deploy, portas, ADRs e checklist de produção.

---

## Estrutura do Repositório

| Diretório | Responsabilidade |
|---|---|
| `data-node/` | PostgreSQL, Elasticsearch, Logstash CDC, emissão de `data-conf` |
| `back-node/` | API Spring Boot, Ollama, n8n, gateway Nginx, emissão de `back-conf` |
| `frontend/` | React + TypeScript + Vite — Web/PWA + APK Android (Capacitor) + Desktop (Tauri) |
| `docs/` | Documentação única → [ALEXGRID.md](./docs/ALEXGRID.md) |
| `scripts/` | deploy.sh, backup.sh, restore.sh, key-rotate.sh, build-apk.sh |
| `archive/` | Full-node histórico e protótipo TypeScript (somente consulta) |

---

## Deploy Rápido

```bash
# Instalar e iniciar tudo no mesmo host
./scripts/deploy.sh install all
./scripts/deploy.sh start

# Desenvolvimento frontend
cd frontend && npm ci && npm run dev

# Build da APK Android
cd frontend && npm run build && npx cap sync android
# → cd android && ./gradlew assembleDebug
# → APK: android/app/build/outputs/apk/debug/app-debug.apk

# Publicação HTTPS do frontend (o backend e os dados permanecem locais)
./scripts/deploy.sh tunnel
```

Ao publicar via ngrok, o script usa o domínio de desenvolvimento HTTPS gratuito
atribuído à conta (estável entre sessões), sincroniza `PUBLIC_API_ENDPOINT`,
`PUBLIC_WEBSOCKET_ENDPOINT` e `CORS_ALLOWED_ORIGINS` no `back-node/.env`,
recria somente `backend_api` e valida a API pelo túnel. Cadastre uma vez a origem
impressa em **Google Cloud Console → Google Auth Platform → Clients → cliente
OAuth Web → Authorized JavaScript origins** (somente a origem HTTPS, sem
caminho). Este login usa callback JavaScript do Google Identity Services,
portanto não requer URI de redirecionamento. `NGROK_DOMAIN` é opcional para
domínio customizado/reservado; esses domínios podem exigir um plano pago.

## Pré-requisitos

- Linux x86_64 ou aarch64
- Docker Engine + Compose plugin
- OpenSSL, Python 3 + `cryptography`
- Node.js 22+ (frontend + APK)
- JDK 17+ e Android Studio Hedgehog+ (somente para build APK)
- 6 GB RAM mínimo (8 GB recomendado com Ollama)

---

## Segurança

- Envelopes `data-conf` / `back-conf`: AES-256-GCM + PBKDF2-HMAC-SHA256 (600k iter) + Ed25519
- Requisições tenant: HMAC-SHA256 com nonce anti-replay (janela ±5 min)
- Todos os serviços internos: bind `127.0.0.1` por padrão
- Credenciais tenant: cifradas AES-256-GCM em repouso no PostgreSQL
- back-conf: decifrado somente em memória do browser/app, nunca em localStorage permanente

---

*AlEx Grid © 2026 — Powered by Alam Izaguirre (A.I.)*
