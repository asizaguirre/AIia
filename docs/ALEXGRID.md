# AlEx Grid — Documentação Técnica Completa

> **Powered by Alam Izaguirre (A.I.) · v2.4 · 2026**
>
> _Todos os deliveries gerenciados em um só lugar._

---

## Índice

1. [Visão Geral](#1-visão-geral)
2. [Arquitetura da Infraestrutura](#2-arquitetura-da-infraestrutura)
3. [Componentes e Responsabilidades](#3-componentes-e-responsabilidades)
4. [Canais de Acesso e Tipos de Usuário](#4-canais-de-acesso-e-tipos-de-usuário)
5. [Segurança — Modelo Completo](#5-segurança--modelo-completo)
6. [Envelopes Criptográficos: data-conf e back-conf](#6-envelopes-criptográficos-data-conf-e-back-conf)
7. [Autenticação e Isolamento Multi-Tenant](#7-autenticação-e-isolamento-multi-tenant)
8. [Delivery: Hub de Plataformas](#8-delivery-hub-de-plataformas)
9. [Catálogo e Publicação nos Parceiros](#9-catálogo-e-publicação-nos-parceiros)
10. [Inteligência Artificial: LLM, RAG e Agentes](#10-inteligência-artificial-llm-rag-e-agentes)
11. [Frontend Web e PWA](#11-frontend-web-e-pwa)
12. [APK Android (Capacitor)](#12-apk-android-capacitor)
13. [Admin Portal](#13-admin-portal)
14. [Deploy e Operação](#14-deploy-e-operação)
15. [Portas e Topologia de Rede](#15-portas-e-topologia-de-rede)
16. [Decisões Arquiteturais (ADRs)](#16-decisões-arquiteturais-adrs)
17. [Prontidão para Produção e Limitações Conhecidas](#17-prontidão-para-produção-e-limitações-conhecidas)

---

## 1. Visão Geral

O **AlEx Grid** é uma plataforma multi-tenant de gestão inteligente para negócios de delivery. Centraliza em um único sistema:

- **Hub de plataformas de delivery** — iFood, Uber Eats, Rappi, 99Food, Keeta e entrega própria, com uma única conta por parceiro servindo múltiplas filiais.
- **Cardápio unificado** — cadastro interno com publicação direta nos parceiros via API oficial.
- **Kanban de pedidos em tempo real** — WebSocket com atualização a cada 15 s.
- **IA nativa** — Ollama local (LLM + RAG vetorial), agentes n8n, otimização de preços e estudo de mercado.
- **Menu público gamificado** — página compartilhável com chat de atendimento por voz e texto.
- **Acesso em todos os canais** — Web/PWA, APK Android (Capacitor), Desktop (Tauri) e CLI.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                     CAMADA DE ACESSO — CLIENTES                              │
│                                                                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │  Web/PWA  │  │  APK     │  │  Desktop     │  │  Menu Público          │  │
│  │  Browser  │  │  Android │  │  Tauri       │  │  (visitante anônimo)   │  │
│  │  (porta   │  │  Capacitor│  │  (Rust)      │  │  #/menu/:slug          │  │
│  │   8080)   │  │          │  │              │  │                        │  │
│  └────┬─────┘  └────┬─────┘  └──────┬───────┘  └──────────┬─────────────┘  │
└───────┼─────────────┼───────────────┼──────────────────────┼────────────────┘
        │             │               │                      │
        └─────────────┴───────────────┴──────────────────────┘
                              │ HTTPS + HMAC-SHA256
                              ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        BACK-NODE (API + IA)                                  │
│  Spring Boot 3 · Java 21 · Docker                                            │
│                                                                              │
│  ┌──────────────┐  ┌─────────────┐  ┌──────────────┐  ┌───────────────┐   │
│  │  REST API     │  │   Ollama    │  │  n8n         │  │  Nginx        │   │
│  │  /api/**      │  │  qwen2.5:3b │  │  workflows   │  │  gateway:3001 │   │
│  │  Multi-Tenant │  │  GPU/CPU    │  │  127.0.0.1   │  │               │   │
│  └──────┬────────┘  └─────────────┘  └──────────────┘  └───────────────┘   │
│         │ rede Docker alex_data_net                                          │
└─────────┼────────────────────────────────────────────────────────────────────┘
          │
          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        DATA-NODE (dados + busca)                             │
│  PostgreSQL 16  ·  Elasticsearch 8  ·  Logstash CDC                         │
│  Fonte autoritativa · tenants · pedidos · catálogo · embeddings RAG          │
└──────────────────────────────────────────────────────────────────────────────┘
          │
          ▼ Webhooks / OAuth / Catalog API
┌──────────────────────────────────────────────────────────────────────────────┐
│              PLATAFORMAS DE DELIVERY (externos)                               │
│   iFood  ·  Uber Eats  ·  Rappi  ·  99Food  ·  Keeta                        │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Arquitetura da Infraestrutura

### 2.1 Topologia de Nodes

O sistema opera em **três nodes** independentes que podem rodar no mesmo host ou em hosts separados:

```
┌─────────────────────────────────────────────────────────────────────┐
│  HOST A (ou máquina compartilhada)                                   │
│                                                                      │
│  ┌─────────────────────────────────┐                                 │
│  │  DATA-NODE                       │  ← Fonte de dados autoritativa │
│  │                                  │                                │
│  │  PostgreSQL 16 (:5432)           │                                │
│  │  Elasticsearch 8 (:9200)         │                                │
│  │  Logstash CDC (:5044)            │                                │
│  │                                  │                                │
│  │  Emite: data-conf.enc            │                                │
│  └────────────────┬─────────────────┘                                │
│                   │ data-conf (envelope criptografado)               │
└───────────────────┼─────────────────────────────────────────────────┘
                    │ (copiado por canal seguro)
┌───────────────────┼─────────────────────────────────────────────────┐
│  HOST B           │                                                  │
│                   ▼                                                  │
│  ┌─────────────────────────────────┐                                 │
│  │  BACK-NODE                       │  ← API + IA + Gateway          │
│  │                                  │                                │
│  │  Spring Boot API (:8081 interno) │                                │
│  │  Nginx gateway (:3001 público)   │                                │
│  │  Ollama (:11434 interno)         │                                │
│  │  n8n (:5678 loopback)            │                                │
│  │                                  │                                │
│  │  Emite: back-conf.enc por tenant │                                │
│  └────────────────┬─────────────────┘                                │
│                   │ HTTPS                                            │
└───────────────────┼─────────────────────────────────────────────────┘
                    │
┌───────────────────┼─────────────────────────────────────────────────┐
│  HOST C / CDN     │                                                  │
│                   ▼                                                  │
│  ┌─────────────────────────────────┐                                 │
│  │  FRONTEND                        │  ← React SPA + shells nativos  │
│  │                                  │                                │
│  │  Web/PWA (:8080 dev)             │                                │
│  │  APK Android (Capacitor)         │                                │
│  │  Desktop (Tauri — config only)   │                                │
│  └─────────────────────────────────┘                                 │
└─────────────────────────────────────────────────────────────────────┘
```

### 2.2 Rede Docker Interna

```
┌─── alex_back_net ──────────────────────────────────────────────┐
│                                                                  │
│  back_node_gateway (nginx)   ←→   back_node_api (spring)       │
│        ↑                               ↑                        │
│   porta 3001                      back_node_ollama             │
│   (pública)                       back_node_n8n                │
└─────────────────────────────────┬───────────────────────────────┘
                                  │ alex_data_net (externa)
┌─── alex_data_net ───────────────┼───────────────────────────────┐
│                                 │                                │
│  dn_postgres (:5432)            │                                │
│  dn_elasticsearch (:9200)       │                                │
│  dn_logstash (:5044)            │                                │
└─────────────────────────────────────────────────────────────────┘
```

### 2.3 Fluxo de Dados: Catálogo → Parceiro

```
Operador cadastra item no Grid
        │
        ▼
  PostgreSQL (tenant_delivery_catalog_items)
        │
        ├── Menu Público → página #/menu/:slug (visitantes)
        │
        ├── Kanban       → pedidos em tempo real (operadores)
        │
        └── Publicar Catálogo
                │
                ├── iFood  → Catalog API v2.0
                │            POST /catalog/v2.0/merchants/{id}/products
                │
                ├── Uber Eats → Menu API (sandbox)
                │               PUT /eats/v2/stores/{id}/menus
                │
                ├── Rappi  → ⏳ adaptador pendente
                ├── 99Food → ⏳ adaptador pendente
                └── Keeta  → ⏳ adaptador pendente
```

---

## 3. Componentes e Responsabilidades

| Diretório | Componente | Responsabilidade |
|---|---|---|
| `data-node/` | Data-Node | PostgreSQL 16, Elasticsearch 8, Logstash CDC, mappings kNN 768d, emissão do `data-conf` |
| `back-node/` | Back-Node | API Spring Boot 3/Java 21, autenticação multi-tenant, delivery, IA (Ollama + RAG), n8n, gateway Nginx, emissão de `back-conf` |
| `frontend/` | Frontend | React 18 + TypeScript + Vite, Web/PWA, APK Android (Capacitor), shell Desktop (Tauri) |
| `frontend/android/` | APK Android | Projeto Capacitor gerado; plugins: StatusBar, SplashScreen, PushNotifications, Haptics, Camera, Preferences |
| `frontend/src-tauri/` | Desktop | Config Tauri — shell Rust sem crate/ícones gerados |
| `back-node/config/n8n-workflows/` | Agentes n8n | Alia (RAG), Alex (código), Product Page Builder, Ingestão RAG |
| `docs/` | Documentação | Este documento — fonte única |
| `scripts/` | Automação | deploy.sh, backup.sh, restore.sh, key-rotate.sh, tunnel |
| `archive/full-node/` | Histórico | Stack antiga unificada; somente consulta |
| `archive/typescript-delivery-prototype/` | Histórico | Adaptadores TS sem consumidor ativo |

---

## 4. Canais de Acesso e Tipos de Usuário

### 4.1 Mapa de Acesso por Role

```
┌───────────────────────────────────────────────────────────────────────┐
│                      TIPOS DE USUÁRIO × CANAL                         │
│                                                                        │
│  Role           │  Web/PWA  │  APK Android  │  Desktop  │  Público   │
│  ─────────────────────────────────────────────────────────────────────│
│  SUPER_ADMIN    │    ✅      │      ✅        │    ✅      │    —       │
│  MATRIX         │    ✅      │      ✅        │    ✅      │    —       │
│  STORE (tenant) │    ✅      │      ✅        │    ✅      │    —       │
│  BRANCH         │    ✅      │      ✅        │    ✅      │    —       │
│  Visitante      │    —       │      —         │    —       │    ✅      │
└───────────────────────────────────────────────────────────────────────┘
```

### 4.2 Roles e Permissões

| Role | Auth | Views | Acesso |
|---|---|---|---|
| `SUPER_ADMIN` | Google OAuth | AdminApprovals, SuperAdminDashboard, InfraAdmin | Aprovações, infra Docker, métricas, auditoria global |
| `MATRIX` | Google OAuth + back-conf | MatrizDashboard, PublicMenuEditor, AgentsStudio | Rede de filiais, cardápio, preços, agentes IA |
| `STORE` | Google OAuth + back-conf | OrdersKanban, DeliveryHub, AgentsStudio | Pedidos, integrações, catálogo, RAG |
| `BRANCH` | Email + JWT | BranchDashboard, OrdersKanban, BranchSimple | Cardápio local, pedidos da filial, gamificação |
| Visitante | — | PublicMenuView | Menu público, pedidos sem cadastro, chat IA |

### 4.3 Fluxo de Autenticação por Canal

```
GOOGLE OAUTH (proprietários / admins)
─────────────────────────────────────
Browser → Google Identity Services
       → POST /api/access/verify (valida credencial JWT Google)
       → Recebe JWT de sessão (8h)
       → Cadastra negócio → PENDING_APPROVAL
       → Admin aprova → proprietário envia PIN
       → Back-Node emite back-conf criptografado
       → back-conf ativado na sessão (memória somente)
       → Sessão tenant-scoped com HMAC

EMAIL + JWT (filiais)
──────────────────────
App/Browser → POST /api/branch/auth/login
           → Recebe accessToken + refreshToken (JWT)
           → Armazenado em localStorage / Preferences nativo (APK)
           → Acesso à BranchDashboard

APK ANDROID — PRIMEIRA EXECUÇÃO
─────────────────────────────────
Splash Screen (1.5s)
  └→ isFirstRun? (ServerConfigStore via @capacitor/preferences)
        ├── Sim → ServerSetupView (configurar URL do backend)
        │           └→ GET /api/auth/config (testa conexão)
        │               └→ salva URL → volta para Auth
        └── Não → Auth (Email login ou Google OAuth)
```

---

## 5. Segurança — Modelo Completo

### 5.1 Diagrama de Camadas de Segurança

```
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 1 — TRANSPORTE                                                   │
│  HTTPS obrigatório em endpoints públicos                                │
│  HTTP aceito somente em loopback (localhost/127.0.0.1)                  │
└─────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 2 — AUTENTICAÇÃO                                                 │
│  Google Identity Services (JWT RS256) → validado no Back-Node           │
│  Email+Password → JWT HS256 (branch-scoped, 8h access + refresh)        │
│  back-conf → AES-256-GCM + Ed25519 → credenciais somente em memória     │
└─────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 3 — AUTORIZAÇÃO TENANT                                           │
│  Cabeçalhos obrigatórios em /api/tenant/**:                              │
│    X-Tenant-ID   → identificador do tenant                              │
│    X-Tenant-Token → token validado contra hash no PostgreSQL            │
│    X-Timestamp   → epoch seconds; tolerância ±5 min (NTP obrigatório)  │
│    X-Nonce       → valor único; replay bloqueado (persiste no DB)       │
│    X-Signature   → HMAC-SHA256("tenant_id:ts:nonce:body", hmac_secret) │
└─────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 4 — ISOLAMENTO DE DADOS                                          │
│  Toda query PostgreSQL filtra por tenant_id derivado do token           │
│  Elasticsearch: filtro por tenant_id em todos os índices RAG            │
│  Credenciais delivery cifradas AES-256-GCM com chave mestra local       │
│  Onboarding e detalhes de pedidos cifrados em repouso                   │
└─────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 5 — REDE                                                         │
│  Todos os serviços internos: bind 127.0.0.1 por padrão                  │
│  Nginx gateway único ponto de entrada externo (porta 3001)              │
│  PostgreSQL, Elasticsearch, Ollama, n8n: nunca expostos à internet       │
│  CORS: origens explícitas configuradas em CorsConfig.java               │
└─────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 6 — CRIPTOGRAFIA EM REPOUSO                                      │
│  data-conf: AES-256-GCM + PBKDF2-HMAC-SHA256 (600k iter) + Ed25519     │
│  back-conf: AES-256-GCM + PBKDF2-HMAC-SHA256 (600k iter) + Ed25519     │
│  Credenciais tenant: AES-256-GCM com chave mestra local                 │
│  Snapshot offline: AES-GCM com chave HKDF(hmac_secret, tenant_id)      │
└─────────────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────────────┐
│  CAMADA 7 — ROTAÇÃO DE CHAVES                                            │
│  Algoritmo / Período / Tipo                                              │
│  Ed25519 Data-Node   → 90 dias → data-conf signing                      │
│  Ed25519 Back-Node   → 90 dias → back-conf signing                      │
│  AES-256 Tenant Cred → 90 dias → re-cifra todas as credenciais          │
│  JWT Secret HS256    → 90 dias → invalida todas as sessões              │
│  Transição dual-key: 7 dias de janela de validade paralela              │
│  Script: scripts/key-rotate.sh                                           │
└─────────────────────────────────────────────────────────────────────────┘
```

### 5.2 Proteção de Secrets no APK

No canal Android (Capacitor), os tokens de sessão são armazenados via `@capacitor/preferences`, que usa `SharedPreferences` com modo `MODE_PRIVATE` e pode ser configurado com Android Keystore (EncryptedSharedPreferences) para proteção em repouso. A estratégia atual usa `MODE_PRIVATE`; `EncryptedSharedPreferences` pode ser habilitado via plugin de secure-storage em versão futura.

### 5.3 Regras Invioláveis

- Nunca versionar `.env`, arquivos `.conf`, chaves privadas ou `tenant_credentials.key`.
- Nunca registrar PIN, HMAC, tokens ou payloads decifrados em logs.
- Nunca confiar em `tenant_id` enviado pelo cliente sem validação do token no servidor.
- Nunca usar back-conf de desenvolvimento com dados reais de produção.
- Nunca expor Vite dev server, PostgreSQL, Elasticsearch ou Ollama à internet.

---

## 6. Envelopes Criptográficos: data-conf e back-conf

### 6.1 data-conf — Data-Node → Back-Node

```
┌─────────────────────────────────────────────────────────────────┐
│  data-conf.enc                                                   │
│                                                                  │
│  magic: "ALEXDATA"  version: "2.0.0"                            │
│                                                                  │
│  Campos públicos:                                                │
│    cluster_id · host · created_at · expires_at                  │
│                                                                  │
│  KDF: PBKDF2-HMAC-SHA256                                         │
│    iterations: 600.000 · salt: 32 bytes random                  │
│    Chave: 32 bytes aleatórios codificados em base64url (43 chars)│
│                                                                  │
│  Cifra: AES-256-GCM                                              │
│    nonce: 12 bytes · additionalData: "ALEXDATA:2.0.0:cluster_id"│
│                                                                  │
│  Assinatura: Ed25519 sobre SHA-256(AAD || salt || nonce || ct)  │
│                                                                  │
│  Payload decifrado contém:                                       │
│    POSTGRES_URL · POSTGRES_USER · POSTGRES_PASSWORD             │
│    ELASTICSEARCH_URL · ES_USER · ES_PASSWORD                    │
│    portas e parâmetros de conexão                                │
│                                                                  │
│  Integridade: SHA-256 do ciphertext                              │
└─────────────────────────────────────────────────────────────────┘
```

**Comandos:**
```bash
# Exportar
cd data-node && ./bin/data-conf-tool export

# Inspecionar sem decifrar
./bin/data-conf-tool inspect data-conf.enc

# Verificar assinatura
./bin/data-conf-tool verify data-conf.enc

# Importar no Back-Node
cd back-node
DATA_NODE_TRUSTED_FINGERPRINT=0123456789ABCDEF \
  ./bin/back-node-tool import-data-conf /caminho/data-conf.enc --env-out .env
```

### 6.2 back-conf — Back-Node → Tenant

```
┌─────────────────────────────────────────────────────────────────┐
│  back-conf-<tenant>.enc                                          │
│                                                                  │
│  magic: "ALEXBACK"  version: "2.0.0"                            │
│                                                                  │
│  Campos públicos:                                                │
│    tenant_id · business_name · owner_email                       │
│    created_at · expires_at                                       │
│                                                                  │
│  KDF: PBKDF2-HMAC-SHA256                                         │
│    iterations: 600.000 · salt: 32 bytes random                  │
│                                                                  │
│  Cifra: AES-256-GCM                                              │
│    nonce: 12 bytes · additionalData: "ALEXBACK:2.0.0:tenant_id" │
│                                                                  │
│  Assinatura: Ed25519 (Back-Node)                                 │
│    Chave pública confiável: GET /api/auth/config                 │
│                                                                  │
│  Payload decifrado contém:                                       │
│    primary_endpoint · websocket_endpoint                         │
│    tenant_token · hmac_signing_secret                            │
│    allowed_routes · system_role                                  │
│                                                                  │
│  Integridade: SHA-256 do ciphertext                              │
└─────────────────────────────────────────────────────────────────┘
```

**Fluxo de emissão:**
1. Proprietário autentica com Google → recebe JWT de sessão.
2. Registra negócio → status `PENDING_APPROVAL`.
3. Admin aprova.
4. Proprietário envia o PIN cadastrado (6–8 dígitos) para `POST /api/business/back-conf`.
5. Back-Node valida o PIN (PBKDF2 + limite de tentativas), emite o envelope e uma chave aleatória de ativação.
6. A chave de ativação é entregue fora do arquivo e deve ser guardada separadamente; o PIN não cifra o envelope.
7. Cliente importa via `BackConfImporterView` ou tela de acesso da APK usando a chave de 43 caracteres.
8. Credenciais ficam somente na memória da sessão; recarregar a página exige nova importação.

Arquivos emitidos antes dessa mudança usavam o PIN numérico como segredo de cifra e são vulneráveis a tentativas offline caso alguém obtenha uma cópia. Gere um novo arquivo e descarte os antigos; eles não são mais aceitos pelo importador atualizado.

O endpoint incluído no arquivo precisa usar HTTPS válido quando acessado por rede. HTTP é aceito somente para `localhost`/loopback; para outros hosts, configure `PUBLIC_API_ENDPOINT` com a URL HTTPS pública e gere um novo arquivo. Não desative a validação do cliente.

**Validação no cliente (WebCrypto / Capacitor):**
- Verifica `magic`, `version`, `expires_at`.
- Confere SHA-256 do ciphertext.
- Busca chave pública confiável em `GET /api/auth/config` por HTTPS.
- Verifica assinatura Ed25519.
- Decifra com a chave aleatória de ativação via AES-256-GCM.
- Armazena sessão somente em memória RAM.

---

## 7. Autenticação e Isolamento Multi-Tenant

### 7.1 Ciclo de vida da sessão tenant

```
back-conf ativado (memória)
     │
     ├── primary_endpoint  → prefixo base das chamadas tenant
     ├── tenant_token      → comparado com hash no PostgreSQL
     └── hmac_signing_secret → assina cada requisição
              │
              ▼
  Toda requisição /api/tenant/**:
  ┌──────────────────────────────────────────────────────┐
  │  X-Tenant-ID: <id>                                   │
  │  X-Tenant-Token: <token>                             │
  │  X-Timestamp: 1748000000                             │
  │  X-Nonce: <uuid aleatório>                           │
  │  X-Signature: HMAC-SHA256("id:ts:nonce:body", secret)│
  └──────────────────────────────────────────────────────┘
              │
              ▼
  Filtro no Back-Node:
  1. Valida X-Tenant-Token (hash constante vs DB)
  2. Verifica janela temporal ±5 min
  3. Rejeita nonce duplicado (persiste no DB)
  4. Recalcula e compara X-Signature
  5. Injeta tenant no TenantContextHolder (ThreadLocal)
  6. Todas as queries filtram por tenant_id
```

### 7.2 Branch Login (filiais)

Filiais usam autenticação separada via email/senha, sem back-conf:

```
POST /api/branch/auth/login { email, password }
  → valida credenciais → emite JWT { branch_id, tenant_id, role }
  → armazenado em localStorage (web) ou @capacitor/preferences (APK)
  → acesso a /api/tenant/delivery/branches/{branchId}/**
  → refresh via POST /api/auth/email/refresh
```

---

## 8. Delivery: Hub de Plataformas

### 8.1 Arquitetura: Uma Conta → Múltiplas Filiais

```
┌─────────────────────────────────────────────────────────────────┐
│  TENANT (dono da rede)                                           │
│                                                                  │
│  tenant_platform_delivery_integrations                           │
│    platform: "IFOOD"                                             │
│    client_id: cifrado                                            │
│    client_secret: cifrado                                        │
│    access_token: cifrado                                         │
│                                                                  │
│    └── tenant_delivery_branch_merchants                          │
│           branch_id: "hamburgueria-central"                      │
│           merchant_id: "MER123"   ──→ iFood Merchant API         │
│           branch_id: "pizza-da-vila"                             │
│           merchant_id: "MER456"   ──→ iFood Merchant API         │
│                                                                  │
│  tenant_delivery_drivers  (pool compartilhado)                   │
│    └── tenant_delivery_branch_drivers (atribuição por filial)    │
└─────────────────────────────────────────────────────────────────┘
```

### 8.2 Status dos Adaptadores

| Plataforma | Adaptador | OAuth | Catálogo | Pedidos | Webhooks |
|---|---|---|---|---|---|
| **iFood** | ✅ Produção | ✅ Distributed OAuth | ✅ Catalog API v2.0 | ✅ Interno | ⏳ Pendente |
| **Uber Eats** | 🟡 Sandbox | ✅ authorization_code | ✅ Menu API (sandbox) | ⛔ Não impl. | ⛔ Não impl. |
| **Rappi** | ⛔ Pendente | — | — | — | — |
| **99Food** | ⛔ Pendente | — | — | — | — |
| **Keeta** | ⛔ Pendente | — | — | — | — |
| **Entrega Própria** | ✅ | — | ✅ Config. | ✅ | — |

### 8.3 Fluxo OAuth iFood

```
1. Grid UI → gera código temporário (POST /api/tenant/delivery/ifood/auth-code)
2. Operador → Portal do Parceiro iFood → autoriza aplicação com o código
3. Grid UI → envia authorization_code para back-node
4. Back-Node → troca code + verifier por tokens (Merchant API)
5. tokens cifrados AES-256-GCM no PostgreSQL
6. Back-Node lista lojas autorizadas → operador seleciona merchant
7. Merchant ID validado e salvo por filial
```

### 8.4 Fluxo OAuth Uber Eats

```
1. Back-Node → gera state único (10 min, uso único)
2. Frontend → abre janela popup → sandbox-auth.uber.com
3. Operador autoriza → janela retorna com code
4. Front → postMessage ao parent com code + state
5. Back-Node → valida state → troca code → cifra tokens
6. Front → lista lojas → operador seleciona store_id
7. Publicação via POST /eats/v2/stores/{id}/menus
```

---

## 9. Catálogo e Publicação nos Parceiros

### 9.1 Modelo de Dados Interno

```sql
tenant_delivery_catalog_items (
  id, tenant_id, branch_id,
  name, description, price,
  category, available,
  prep_time_minutes, tags,
  image_url,
  -- IDs remotos para cada plataforma:
  ifood_product_id, ifood_category_id,
  uber_eats_item_id,
  created_at, updated_at
)
```

### 9.2 Publicação no iFood (Catalog API v2.0)

O operador cadastra os itens no Grid e clica em **Publicar catálogo** no Hub de Delivery. O Back-Node executa:

```
Para cada item do catálogo interno:
  1. Verifica se categoria existe no iFood
     ├── Não existe → POST /catalog/v2.0/merchants/{id}/categories
     └── Existe → usa ifood_category_id

  2. Verifica template da categoria:
     ├── DEFAULT → publica como item simples
     └── PIZZA   → busca tamanhos/massas/bordas do Portal iFood
                   e envia estrutura completa

  3. POST /catalog/v2.0/merchants/{id}/products
     {
       name, description, price (em centavos),
       category: { id },
       productId (se já existia → atualização)
     }

  4. Salva ifood_product_id no banco para updates futuros
```

**Regras importantes:**
- Imagens do menu público do Grid **não são enviadas** ao iFood.
- Apagar item no Grid **não apaga** no iFood.
- Antes de editar/republicar itens já importados do iFood, **reimporte** para registrar os IDs remotos.
- Templates desconhecidos são bloqueados explicitamente.

### 9.3 Publicação no Uber Eats (Sandbox)

```
PUT /eats/v2/stores/{store_id}/menus
{
  menus: [{
    id: "menu-principal",
    title: "Cardápio",
    service_availability: [{ day_of_week, time_periods }],
    category_ids_to_include: ["cat-1", "cat-2"]
  }],
  categories: [{
    id, title,
    entity_ids_to_include: ["item-1", "item-2"]
  }],
  items: [{
    id, title, description,
    price_info: { price (centavos) },
    quantity_info: { overrides: [{ quantity: { max_permitted: 1 }}] }
  }]
}
```

### 9.4 Menu Público (sem login)

O menu público é uma página acessível em `/#/menu/:slug` sem autenticação. O catálogo exibido vem do banco filtrado por tenant/filial:

- Itens marcados como `available = true`.
- Política de entrega própria (raio, taxa, frete grátis).
- Chat IA (Ollama + RAG do tenant) sem webhook n8n.
- Clientes podem enviar pedidos; loja confirma manualmente.
- Imagens JPEG/PNG limitadas a 500 KB, reduzidas no browser.

---

## 10. Inteligência Artificial: LLM, RAG e Agentes

### 10.1 Roteamento LLM

```
Requisição de IA
      │
      ▼
  LLM Router
  ┌─────────────────┬──────────────────┬───────────────────┐
  │  Tarefa          │  Primário        │  Fallback          │
  ├─────────────────┼──────────────────┼───────────────────┤
  │  CHAT            │  Ollama local    │  Groq (gratuito)   │
  │  RAG_QUERY       │  Ollama local    │  Groq              │
  │  CATALOG_SYNC    │  Ollama local    │  Groq              │
  │  AGENT_EXEC      │  Ollama local    │  Groq → Claude     │
  │  SUMMARIZATION   │  Ollama local    │  Groq              │
  │  CODE_GEN        │  Groq            │  Ollama            │
  └─────────────────┴──────────────────┴───────────────────┘
  Modelo padrão: qwen2.5:3b
  Circuit breaker ativo em falhas consecutivas
```

### 10.2 Pipeline RAG

```
Ingestão (n8n workflow: rag-training-ingestion.json):
  Documento → Chunking (sobreposição 20%) → Embeddings (nomic-embed-text, 768d)
           → PostgreSQL (chunks + metadados) + Elasticsearch (índice kNN)

Consulta:
  Query do usuário → embedding → kNN search (Elasticsearch)
              └── BM25 (PostgreSQL full-text)
              └── Rerank por score híbrido
              └── Top-K chunks → prompt do LLM
              └── Resposta filtrada por tenant_id
```

### 10.3 Agentes n8n

| Arquivo | Agente | Função | Modelo |
|---|---|---|---|
| `alia-rag-agent.json` | **Alia** | RAG híbrido BM25+kNN, consulta à fonte de verdade | `qwen2.5:3b` |
| `alex-code-pipeline.json` | **Alex** | Geração de código, CSS Grid/Flexbox, debounce 150ms | `qwen2.5-coder:7b` |
| `product-page-builder-agent.json` | **Product Page Builder** | Páginas comerciais via linguagem natural (CQRS) | `qwen2.5:3b` |
| `rag-training-ingestion.json` | **Ingestão RAG** | Chunking + embeddings + indexação | `nomic-embed-text` |
| `public-menu-assistant.json` | **Atendente Público** | Desativado — avaliação futura | — |

**Webhooks n8n disponíveis (em `127.0.0.1:5678`):**

```
POST /webhook/agent-chat         → Alia (RAG)
POST /webhook/alex-agent         → Alex (código)
POST /webhook/product-page-agent → Product Page Builder
POST /webhook/rag-ingest         → Ingestão RAG
```

**Importante:** O chat público atual **não chama n8n** — usa a cadeia interna Ollama + RAG diretamente. Manter `N8N_ENABLED=false` para o agente de menu público.

### 10.4 Autoscaling Ollama (CPU)

O Back-Node pode escalar helpers Ollama via perfil Docker `ollama-scale`:

```bash
docker compose --profile ollama-scale up -d
```

Helpers rodam CPU-only (`CUDA_VISIBLE_DEVICES=-1`). O Nginx interno distribui carga entre instâncias pelo upstream `ollama_backend`. O frontend acessa somente o gateway; nunca acessa Ollama diretamente.

---

## 11. Frontend Web e PWA

### 11.1 Stack e Estrutura

```
frontend/
  src/
    core/
      auth/       → EmailAuthService, GoogleAuthService
      crypto/     → BackConfManager (WebCrypto: PBKDF2 + AES-GCM + Ed25519)
      net/        → ApiClient, WebSocketClient
      offline/    → OfflineStore (IndexedDB + AES-GCM)
      state/      → AppStore (estado reativo)
      config/     → ServerConfigStore (URL backend — APK)
    modules/
      delivery/   → DeliveryPlatformManager, MockService
      agents/
      onboarding/
    ui/
      components/ → Navbar, BottomNav, GamificationDisplay, VoiceChatWidget
      views/      → 18 views (auth, kanban, hub, admin, agentes...)
```

### 11.2 Variáveis de Ambiente

| Variável | Finalidade | Vai no bundle? |
|---|---|---|
| `VITE_BACK_NODE_URL` | URL base da API (vazio = mesma origem) | ✅ |
| `PUBLIC_API_ENDPOINT` | URL gravada no back-conf; deve ser HTTPS fora de localhost | ❌ |
| `VITE_DEMO_MODE` | Ativa dados mock sem back-conf | ✅ |
| `BACK_NODE_PROXY_TARGET` | Alvo do proxy Vite em desenvolvimento | ❌ |
| `NGROK_DOMAIN` | Domínio reservado no ngrok | ❌ |
| `VITE_ALLOWED_HOSTS` | Hosts extras aceitos pelo Vite dev | ✅ |

### 11.3 Comandos de Desenvolvimento

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev              # Vite em 127.0.0.1:8080
npm run build            # build de produção → dist/
npm run dev:tunnel       # ngrok + Vite proxy
npm run test:run         # Vitest sem watch
npm run test:e2e         # Playwright
```

### Acesso temporário por HTTPS com ngrok

Para testar sem domínio próprio, inicie os nós com `./scripts/deploy.sh start`
e publique o frontend com `./scripts/deploy.sh tunnel`. No modo web de
desenvolvimento, o navegador usa a origem atual e o Vite encaminha `/api` e
`/ws` para `BACK_NODE_PROXY_TARGET` (por padrão, `http://127.0.0.1:3001`).
Assim, não configure `VITE_BACK_NODE_URL` com uma URL ngrok temporária nesse
modo. O comando `./scripts/deploy.sh status` mostra a URL pública somente
enquanto o túnel estiver ativo; endereços ngrok antigos podem expirar.

Para build de produção ou um domínio reservado, configure as URLs públicas no
frontend e no Back-Node. O `BACKEND_HOST` e `BACKEND_PORT` do Compose continuam
apontando para o gateway privado local.

```dotenv
# frontend/.env e o .env usado pelo Compose do frontend
NGROK_DOMAIN=
VITE_BACK_NODE_URL=https://seu-dominio.ngrok-free.app

# back-node/.env
PUBLIC_API_ENDPOINT=https://seu-dominio.ngrok-free.app
PUBLIC_WEBSOCKET_ENDPOINT=wss://seu-dominio.ngrok-free.app/ws/tenant
CORS_ALLOWED_ORIGINS=http://localhost:8080,https://seu-dominio.ngrok-free.app
```

No plano gratuito, o ngrok gera uma URL nova para cada sessão. Domínio
reservado (plano compatível): use
`NGROK_DOMAIN=seu-dominio.ngrok-free.app npm run dev:tunnel`. O comando reutiliza
um frontend que já esteja respondendo na porta configurada; caso contrário,
inicia o Vite. Depois de alterar `VITE_BACK_NODE_URL`, reconstrua o frontend
para gravar a URL no bundle, e recrie o gateway após alterar CORS.
Cadastre a origem HTTPS e o callback
`https://seu-dominio.ngrok-free.app/api/auth/callback` no cliente Google.
Domínios gratuitos podem mudar ou ter limites/intersticiais do ngrok: use isso
somente para testes, não como endpoint de produção. Gere novamente qualquer
`back-conf` após mudar `PUBLIC_API_ENDPOINT`.

### 11.4 Modo Offline

- Shell, CSS e assets disponíveis offline via service worker (Vite PWA).
- Último snapshot de pedidos cifrado com AES-GCM (HKDF do segredo HMAC do tenant).
- Autenticação, mutações e sincronismo **requerem conexão**.
- Sem fila de gravações offline (não há promessa de sync posterior).

---

## 12. APK Android (Capacitor)

### 12.1 Visão Geral

A APK AlEx Grid é gerada com **Capacitor 8** sobre o mesmo codebase React/TypeScript. Conecta-se ao mesmo backend (Back-Node gateway) com URL configurável pelo usuário na primeira execução ou permanentemente via tela de configurações.

### 12.2 Plugins Nativos

| Plugin | Versão | Responsabilidade |
|---|---|---|
| `@capacitor/android` | 8.x | Runtime Android base |
| `@capacitor/status-bar` | 8.x | Status bar: cor `#0f172a`, estilo Dark |
| `@capacitor/splash-screen` | 8.x | Splash: fundo `#0f172a`, 1.5s, logo AlEx Grid |
| `@capacitor/push-notifications` | 8.x | Push: badge, som, alerta — novos pedidos |
| `@capacitor/haptics` | 8.x | Vibração tátil no tap da bottom navigation |
| `@capacitor/camera` | 8.x | Câmera/galeria para foto de item do cardápio |
| `@capacitor/preferences` | 8.x | Armazenamento persistente: URL backend, tokens JWT |

### 12.3 Configuração (`capacitor.config.ts`)

```typescript
const config: CapacitorConfig = {
  appId: "com.alexgrid.client",
  appName: "AlEx Grid",
  webDir: "dist",
  server: {
    androidScheme: "https",
    cleartext: false,
  },
  plugins: {
    StatusBar: { style: Style.Dark, backgroundColor: "#0f172a" },
    SplashScreen: { launchShowDuration: 1500, backgroundColor: "#0f172a" },
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
  },
};
```

### 12.4 Configuração de URL do Backend (Híbrido)

```
Prioridade de resolução do API_ROOT no app nativo:
  1. URL salva em @capacitor/preferences  (configurada pelo usuário na app)
  2. VITE_BACK_NODE_URL do .env           (URL padrão definida no build)
No navegador durante o desenvolvimento, a origem atual é usada para que o
proxy do Vite funcione tanto em localhost quanto pelo ngrok.
```

**ServerConfigStore:**
```typescript
// Salvar URL
await ServerConfigStore.set("https://meubackend.com:3001");

// Ler URL (sync no ApiClient)
const url = await ServerConfigStore.get();  // retorna URL salva ou env default

// Primeira execução?
const firstRun = await ServerConfigStore.isFirstRun();
// → true se nunca configurado → redireciona para ServerSetupView
```

### 12.5 Navigation Mobile-First

A APK usa **Bottom Navigation** em vez da Navbar horizontal:

```
┌─────────────────────────────────────────┐
│  Conteúdo da view atual                 │
│                                         │
│                                         │
│  (padding-bottom: safe-area-inset)      │
├─────────────────────────────────────────┤
│  📋 Pedidos  🛵 Delivery  🤖 Agentes  🔐  │  ← STORE/tenant
│  (badge contador de pedidos ativos)     │
├─────────────────────────────────────────┤
│  🍽️ Menu  📦 Pedidos                    │  ← BRANCH
├─────────────────────────────────────────┤
│  🛡️ Administração                       │  ← SUPER_ADMIN
└─────────────────────────────────────────┘
  Haptics.impact() em cada tap
```

### 12.6 Permissões Android (`AndroidManifest.xml`)

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
```

### 12.7 Build da APK

```bash
# Pré-requisitos: Android Studio, JDK 17+, Android SDK 34

cd frontend

# 1. Build do frontend
npm run build

# 2. Sincronizar com Android
npx cap sync android

# 3a. Abrir no Android Studio (recomendado para release)
npx cap open android

# 3b. Ou build via Gradle diretamente
cd android && ./gradlew assembleDebug

# APK gerada em:
# android/app/build/outputs/apk/debug/app-debug.apk

# Script automatizado (build + sync + gradle + copia para dist/)
./scripts/build-apk.sh
```

### 12.8 Requisitos

| Item | Valor |
|---|---|
| `minSdkVersion` | 24 (Android 7.0) |
| `targetSdkVersion` | 34 (Android 14) |
| JDK | 17+ |
| Android Studio | Hedgehog+ |
| Node.js | 22+ |

### 12.9 Fluxo Completo na Primeira Execução

```
1. APK instalada → Splash Screen (1.5s, #0f172a)
2. App detecta isNativePlatform() === true
3. ServerConfigStore.isFirstRun() → true (sem URL salva)
4. ServerSetupView exibida:
   ├── Campo URL do backend (ex: https://meuservidor.com:3001)
   ├── Botão "Testar conexão" → GET /api/auth/config
   │     ✅ Verde: "Conectado — AlEx Grid Back-Node v2.4"
   │     ❌ Vermelho: "Servidor não alcançável"
   └── Botão "Usar esta URL" → salva em @capacitor/preferences
5. Redireciona para BranchLoginView ou AuthAndRegistrationView
6. Login → sessão salva via @capacitor/preferences
7. Nas próximas execuções: Splash → Auth direto (URL já configurada)
```

---

## 13. Admin Portal

### 13.1 Funcionalidades por Seção

O Admin Portal unifica todas as ferramentas administrativas dentro do `AdminApprovalsView` existente (sem novo portal separado).

As abas principais são **Pendentes → Infraestrutura → Loja de Testes**. Os links `#admin-portal`,
`#/admin-portal`, `#system-admin` e `#/system-admin` abrem o painel administrativo na aba de
Infraestrutura; a restauração da sessão autenticada preserva essa rota. O painel de infraestrutura
atualmente consulta saúde, serviços, métricas JVM e portas do Back-Node. Deploy, backup/restauração
e controle de serviços ainda não possuem endpoints administrativos implementados e não são oferecidos
como operações executáveis na interface.

| Seção | Role | Funcionalidade |
|---|---|---|
| Aprovações | SUPER_ADMIN | Aprovar/rejeitar cadastros de negócios e matrizes |
| Loja de Testes | SUPER_ADMIN | Ambiente sandbox para validar integrações |
| Infraestrutura | SUPER_ADMIN | Health dos serviços, métricas JVM, portas (leitura via `/api/admin/portal/**`) |
| Visão Global | SUPER_ADMIN | Todos os tenants, usuários, pedidos (filtrado) |
| Auditoria | SUPER_ADMIN | Log de ações administrativas com usuário/timestamp/resultado |

### 13.2 Endpoints Administrativos (Back-Node)

```
GET  /api/admin/portal/health     → estado de todos os serviços
GET  /api/admin/portal/services   → containers e status
GET  /api/admin/portal/ports      → mapeamento de portas ativo
POST /api/admin/portal/ports/check → detectar conflitos
GET  /api/admin/portal/metrics    → métricas JVM (Micrometer)
GET  /api/admin/audit-logs        → trilha de auditoria
```

**Regra de ouro:** controles que executam operações (rebuild, restart, backup) só são habilitados quando a rota existe, valida autorização administrativa no servidor e registra auditoria. Nunca aceita comandos, caminhos ou nomes de serviço arbitrários do cliente.

---

## 14. Deploy e Operação

### 14.1 Instalação Rápida

```bash
# Clonar e entrar no repositório
git clone <repo> /opt/alex-grid
cd /opt/alex-grid

# Menu interativo de instalação
./scripts/deploy.sh

# Ou targets diretos:
./scripts/deploy.sh install data-node
./scripts/deploy.sh install back-node
./scripts/deploy.sh install frontend

# Iniciar tudo
./scripts/deploy.sh start

# Status
./scripts/deploy.sh status
```

### 14.2 Instalação Distribuída

**Data-Node (Host A):**
```bash
cd data-node
./install.sh
./bin/data-conf-tool export     # gera data-conf.enc
# Anote o fingerprint Ed25519 exibido e entregue por canal independente
```

**Back-Node (Host B):**
```bash
# Copie data-conf.enc de Host A por canal seguro
cd back-node
DATA_NODE_TRUSTED_FINGERPRINT=<16 hex chars> \
  ./install.sh /caminho/seguro/data-conf.enc
./scripts/deploy.sh start back-node
```

**Frontend (CDN ou Host C):**
```bash
cd frontend
npm ci
VITE_BACK_NODE_URL=https://api.meudominio.com npm run build
# Publicar dist/ em CDN/hosting estático
```

### 14.3 Tunnel para Demonstração

```bash
cd frontend
BACK_NODE_PROXY_TARGET=http://127.0.0.1:3001 npm run dev:tunnel

# Com domínio reservado no ngrok:
NGROK_DOMAIN=meudominio.ngrok.app \
BACK_NODE_PROXY_TARGET=http://127.0.0.1:3001 \
npm run dev:tunnel
```

### 14.4 Backup e Restore

```bash
# Backup completo (PostgreSQL + chaves + configurações)
./scripts/backup.sh

# Restore com validação de integridade
./scripts/restore.sh /caminho/backup-YYYYMMDD.tar.gz

# Rotação de chaves (Ed25519 + AES + JWT, janela dual-key 7 dias)
./scripts/key-rotate.sh
```

### 14.5 Pré-requisitos

| Requisito | Versão mínima |
|---|---|
| Linux (x86_64 ou aarch64) | Ubuntu 20.04+ / Debian 11+ / RHEL 8+ |
| Docker Engine + Compose plugin | 24+ |
| OpenSSL | 3.x |
| Python 3 + `cryptography` | 3.10+ |
| Node.js (frontend + APK) | 22+ |
| JDK (build APK) | 17+ |
| Android Studio (APK release) | Hedgehog+ |
| RAM | 6 GB mínimo, 8 GB com Ollama |

---

## 15. Portas e Topologia de Rede

### 15.1 Deploy Distribuído (padrão)

| Node | Serviço | Porta | Bind | Notas |
|---|---|---|---|---|
| Data-Node | PostgreSQL | 5432 | 127.0.0.1 | Acessível somente pelo Back-Node via `alex_data_net` |
| Data-Node | Elasticsearch | 9200 | 127.0.0.1 | |
| Data-Node | Logstash | 5044 | 127.0.0.1 | Pipeline CDC |
| Back-Node | Nginx Gateway | **3001** | 127.0.0.1* | Único ponto de entrada externo |
| Back-Node | Spring Boot API | 8081 | 127.0.0.1 | Acessível somente via gateway |
| Back-Node | Ollama | 11434 | 127.0.0.1 | Somente rede Docker |
| Back-Node | n8n | 5678 | 127.0.0.1 | Interface: `http://127.0.0.1:5678` |
| Frontend | Vite (dev) | 8080 | 127.0.0.1 | Somente desenvolvimento |

*Para acesso externo, configurar proxy HTTPS na frente da porta 3001.

### 15.2 Diagrama de Firewall

```
Internet
   │
   ▼
[ Firewall / Proxy HTTPS ]  ← TLS termination aqui
   │ 443 → 3001 (gateway)
   ▼
[ Nginx Gateway Back-Node :3001 ]
   ├── /api/**    → backend_api:8080 (container)
   ├── /ollama/** → ollama:11434 (container, autenticado)
   └── /ws/**     → backend_api:8080 (WebSocket upgrade)

[ Rede Docker alex_back_net ] — sem acesso externo
[ Rede Docker alex_data_net ] — sem acesso externo
[ n8n :5678 ]                 — somente loopback host
[ PostgreSQL :5432 ]          — somente loopback host
[ Elasticsearch :9200 ]       — somente loopback host
```

---

## 16. Decisões Arquiteturais (ADRs)

| ADR | Decisão | Status | Impacto |
|---|---|---|---|
| 001 | Multi-Tenant com HMAC-SHA256 (X-Tenant-* headers + nonce anti-replay) | ✅ Accepted | Alto |
| 002 | Envelopes criptográficos AES-256-GCM + PBKDF2 + Ed25519 para data-conf e back-conf | ✅ Accepted | Alto |
| 003 | Roteamento híbrido LLM: Ollama local → Groq → Claude | ✅ Accepted | Alto |
| 004 | Uma conta de parceiro de delivery → múltiplas filiais via merchant_id | ✅ Accepted | Alto |
| 005 | Processamento idempotente de webhooks com chave de deduplicação e TTL 24h | ✅ Accepted | Médio |
| 006 | Bind padrão em 127.0.0.1; publicação externa somente via nginx gateway | ✅ Accepted | Alto |
| 007 | CORS com origens explícitas (sem wildcard) em CorsConfig.java | ✅ Accepted | Médio |
| 008 | Frontend multi-shell: Web/PWA + APK Android (Capacitor) + Desktop (Tauri) | ✅ Accepted | Médio |
| 009 | Rotação automática de chaves com janela dual-key de 7 dias e trilha de auditoria | ✅ Accepted | Alto |
| 010 | CI/CD com gates: lint → test → OWASP → trivy → build → e2e → staging → prod | ✅ Accepted | Médio |
| 011 | Observabilidade: Prometheus + Grafana + Loki + Alertmanager | ✅ Accepted | Médio |
| 012 | PostgreSQL 16 + Flyway (migrações versionadas) + HikariCP | ✅ Accepted | Médio |
| 013 | Frontend offline-first: snapshot cifrado por tenant; sem fila de gravações offline | ✅ Accepted | Médio |
| 014 | WCAG 2.1 AA: HTML semântico, contraste 4.5:1, foco gerenciado, live regions | ✅ Accepted | Baixo |
| 015 | Pool de motoristas compartilhado com alocação por distância/rating/carga | ✅ Accepted | Médio |
| **016** | **APK Android via Capacitor 8 com URL híbrida (env + runtime config nativo)** | ✅ Accepted | Médio |

**ADR-016 — Detalhe:**
- **Decisão:** Usar Capacitor 8 sobre o codebase React existente, em vez de React Native (novo codebase) ou Flutter (outra linguagem).
- **Motivação:** Reuso de 100% da lógica de negócio, auth, crypto e views existentes; Capacitor Preferences para persistência nativa; plugins de câmera/push/haptics sem novo código nativo.
- **URL Híbrida:** `VITE_BACK_NODE_URL` define o padrão de build; `@capacitor/preferences` permite sobrescrever em runtime sem recompilar — essencial para operadores que apontam para seus próprios servidores.
- **Consequências:** ✅ Zero duplicação de lógica; ✅ build único para web + Android; ❌ WebView (não runtime nativo puro); ❌ performance ligeiramente abaixo de React Native para animações complexas.

---

## 17. Prontidão para Produção e Limitações Conhecidas

### 17.1 Checklist por Capacidade

| Capacidade | Estado | Go? |
|---|---|---|
| Envelopes `data-conf` / `back-conf` | 🟡 Criptografia implementada; schema `created_at/expires_at` diverge | ⛔ Alinhar schema + policy de expiração |
| Isolamento multi-tenant | 🟡 Filtro HMAC/token/nonce em rotas relevantes | ⛔ Testes adversariais completos |
| Exposição de rede | 🟡 bind 127.0.0.1 padrão implementado | ⛔ Proxy HTTPS + CORS restrito em produção |
| iFood | ✅ Distributed OAuth + Catalog API v2.0 | 🟡 Somente credenciais de produção; sandbox não disponível |
| Uber Eats | 🟡 Adaptador sandbox completo | ⛔ Pedidos/webhooks/produção não implementados |
| Rappi / 99Food / Keeta | ⛔ Adaptadores não implementados | ⛔ |
| Agentes n8n | 🟡 Workflows implementados; chat público usa cadeia interna | 🟡 Revisar isolamento antes de produção |
| Backup/restore | 🟡 Script implementado | ⛔ Exercício (drill) em ambiente isolado não executado |
| APK Android | 🟡 Capacitor configurado; build Android a gerar | 🟡 Testar instalação no dispositivo |
| Rate limiting | ⛔ Não implementado | ⛔ |
| TLS automático (Let's Encrypt) | ⛔ Nginx configurado; gestão de cert manual | 🟡 |
| Vault / Sealed Secrets | ⛔ Usa .env files | 🟡 Avaliar para produção crítica |
| Testes de carga | ⛔ Não executados | ⛔ |

### 17.2 Limitações Importantes

- **iFood:** endereços de API fixos em produção (`merchant-api.ifood.com.br`). Não há seleção de sandbox. Qualquer credencial configurada é tratada como produção.
- **Uber Eats:** somente sandbox (`test-api.uber.com`). Pedidos, webhooks e produção não habilitados.
- **Catálogo → iFood:** imagens não são enviadas; deleção local não remove remotamente; templates desconhecidos são bloqueados.
- **Chat público:** usa Ollama + RAG internamente. O agente não deve inventar dados ausentes do catálogo; para alergias, sempre recomenda confirmar com a loja.
- **WebSocket tenant:** campo presente no back-conf, mas funcionalidade não implementada no servidor.
- **Tauri Desktop:** apenas configuração inicial presente; sem crate Rust ou ícones para gerar instalador.
- **Android Keystore:** tokens armazenados via `@capacitor/preferences` (SharedPreferences MODE_PRIVATE). EncryptedSharedPreferences (Keystore) não integrado nesta versão.
- **Fila offline:** inexistente. Mutações requerem conexão ativa.
- **n8n no chat público:** desabilitado por padrão (`N8N_ENABLED=false`). Manter assim até avaliação concluída.

---

## Sobre o Projeto

**AlEx Grid v2.4** — Plataforma multi-tenant de gestão inteligente para delivery.

Desenvolvido e mantido por **Alam Izaguirre (A.I.)**.

> "Todos os deliveries gerenciados em um só lugar."

Logo: `docs/assets/logo.svg`

---

*© 2026 AlEx Grid — Powered by Alam Izaguirre A.I.*
