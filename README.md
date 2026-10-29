# AlEx Grid — Plataforma de IA e Delivery Multi-Tenant

> **Powered by Alam Izaguirre (A.I.)**

AlEx Grid é uma plataforma distribuída para gestão inteligente de negócios de delivery, com inferência LLM local (Ollama), orquestração de workflows (n8n), busca semântica (Elasticsearch + RAG kNN) e isolamento criptográfico por tenant.

---

## Arquitetura

```
┌──────────────────────────────────────────────────────────────────┐
│                        FRONTEND (PWA/Desktop/Mobile)              │
│  React + TypeScript + Vite · Tailwind CSS · Capacitor · Tauri     │
│  • Painel do lojista  • Cardápio público  • Kanban de pedidos     │
└────────────────────────────┬─────────────────────────────────────┘
                             │ HTTPS / HMAC-SHA256 (tenant token)
┌────────────────────────────▼─────────────────────────────────────┐
│                     BACK-NODE (API + IA)                          │
│  Spring Boot 3 · Java 21+ · Docker                               │
│                                                                   │
│  ┌─────────────┐  ┌──────────────┐  ┌────────────────────────┐  │
│  │ REST API    │  │  Ollama      │  │  n8n (workflow engine) │  │
│  │ /api/...   │  │  qwen2.5:3b  │  │  webhooks internos     │  │
│  │ Multi-tenant│  │  GPU/CPU     │  │  127.0.0.1:5678        │  │
│  └──────┬──────┘  └──────────────┘  └────────────────────────┘  │
│         │ Nginx Gateway (porta 3001)                              │
└─────────┼────────────────────────────────────────────────────────┘
          │ rede Docker (alex_data_net)
┌─────────▼────────────────────────────────────────────────────────┐
│                     DATA-NODE (dados + busca)                     │
│  PostgreSQL 16  ·  Elasticsearch 8  ·  Logstash (CDC/RAG)        │
│  Fonte autoritativa de tenants, pedidos, catálogo e embeddings    │
└──────────────────────────────────────────────────────────────────┘
```

**Topologias disponíveis:**
| Topologia | Quando usar |
|---|---|
| `full-node` | Tudo em 1 máquina (≥ 8 GB RAM). Mais simples para início. |
| `distributed` | Data-Node + Back-Node + Frontend em máquinas separadas. Escala horizontal. |
| `node <componente>` | Instala/opera um componente individualmente. |

---

## Estrutura do Repositório

| Diretório | Responsabilidade |
|---|---|
| `data-node/` | PostgreSQL, Elasticsearch, Logstash CDC, índice RAG kNN, emissão de `data-conf` |
| `back-node/` | API Spring Boot, IA (Ollama), n8n, autenticação, isolamento tenant, delivery, emissão de `back-conf` |
| `full-node/` | Stack unificada data + back em uma máquina |
| `frontend/` | SPA React/TypeScript — painel do lojista + cardápio público |
| `shared/` | Schemas dos envelopes criptográficos, workflows n8n de referência |
| `scripts/` | Gerenciador unificado de deploy (`deploy.sh`) |
| `docs/` | Guias técnicos, arquitetura, segurança, operação |
| `configs/` | Templates de configuração e política de rotação de chaves |

---

## Fluxos Principais

### Autenticação e Isolamento Multi-Tenant

```
1. Usuário → Google OAuth → Back-Node valida credencial
2. Negócio cadastrado → estado PENDING (sem token ainda)
3. Admin aprova via painel → token HMAC gerado
4. Proprietário importa back-conf (AES-256-GCM + PBKDF2 + Ed25519)
5. Sessão ativa → HMAC-SHA256 assina cada request (X-Tenant-Id / X-Signature / X-Nonce)
6. Back-Node valida assinatura e injeta TenantAuthentication na requisição
```

### Agentes de IA (n8n + Ollama)

```
Frontend → POST /api/public/delivery-menu/{slug}/agent-chat
         → PublicMenuAssistantService.answer()
              ├── findPublicAgent(tenantId)     [busca agente configurado no BD]
              ├── answerWithLlm()               [Ollama qwen2.5:3b com contexto do catálogo]
              │    └── OllamaClient.generate()  → http://gateway:11434/api/generate
              └── answerRuleBased()             [fallback rule-based sem LLM]

n8n Webhooks ativos (porta 5678):
  POST /webhook/menu-chat          → Assistente de Cardápio (Ollama Direct)
  POST /webhook/agent-chat         → Alia RAG Agent
  POST /webhook/product-page-agent → Product Page Builder CQRS
  POST /webhook/rag-training       → Ingestão contínua de embeddings
```

### CQRS para Páginas de Produto

```
Write side: PageCommandService → PostgreSQL + Elasticsearch (via embedding)
Read  side: PageQueryService   → Elasticsearch (BM25 + kNN) com fallback Postgres
Agente:     POST /api/agent/pages/chat → instrução natural → Ollama → JSON plan → CQRS
```

---

## Deploy Rápido

O sistema pode ser executado inteiramente na sua máquina, sem contratar
hospedagem ou informar cartão de crédito. Para uma apresentação fora da rede
local, o túnel gratuito do ngrok disponibiliza o Frontend local por HTTPS; os
serviços continuam rodando na sua máquina.

```bash
# Primeira instalação local (configure os dados solicitados pelo instalador)
./scripts/deploy.sh install all

# Inicie a API, os dados e o Frontend
./scripts/deploy.sh start

# Para apresentar remotamente:
./scripts/deploy.sh tunnel

# Ao terminar
./scripts/deploy.sh stop
```

O comando publica somente o Frontend. O Vite encaminha as chamadas `/api` ao
Back-Node local em `http://127.0.0.1:8080` por padrão; não crie um túnel para a
API nem configure `VITE_BACK_NODE_URL` para apontar ao computador do visitante.
O túnel opcional requer uma conta gratuita do ngrok e o authtoken configurado
localmente no CLI; não é necessário contratar plano pago nem reservar domínio.
A URL temporária muda a cada execução. Mantenha a máquina ligada e conectada
à Internet durante a apresentação. Não exponha diretamente as portas do banco,
Elasticsearch, Ollama ou n8n.

### Pré-requisitos

- Linux x86_64 ou aarch64
- Docker Engine + Compose plugin
- OpenSSL, Python 3 + `cryptography`
- Node.js 22+ (apenas para o frontend)
- 6 GB RAM mínimo (8 GB recomendado com Ollama)

---

## Frontend

```bash
cd frontend
npm ci
npm run dev          # desenvolvimento local (porta 3000)
npm run build        # build de produção → dist/
npm run dev:tunnel   # expõe via ngrok com proxy Vite
```

**Variáveis de ambiente do frontend:**
| Variável | Descrição |
|---|---|
| `VITE_BACK_NODE_URL` | URL do Back-Node (vazio = mesma origem). Nunca colocar segredos aqui. |
| `VITE_DEMO_MODE=true` | Ativa dados mock completos sem precisar de back-conf |

---

## Segurança

- **Envelope `data-conf`:** AES-256-GCM + PBKDF2-HMAC-SHA256 (600k iterações) + assinatura Ed25519. Fingerprint de 16 chars validado por canal independente.
- **Envelope `back-conf`:** mesma criptografia; decifrado somente na memória do browser (WebCrypto API), nunca gravado em localStorage.
- **Requisições tenant:** HMAC-SHA256 com `X-Tenant-Id`, `X-Nonce`, `X-Timestamp`, `X-Signature`. Replay bloqueado por janela de tempo.
- **n8n:** painel acessível somente em `127.0.0.1:5678`. Webhooks internos na rede Docker.
- **Ollama:** exposto somente via Nginx interno na rede Docker. Não acessível da internet.
- **Arquivos `.env` e chaves privadas:** nunca versionados; sempre `chmod 600`.

Consulte [`configs/security/KEY_ROTATION.md`](./configs/security/KEY_ROTATION.md) para política de rotação.

---

## Documentação

| Documento | Conteúdo |
|---|---|
| [`docs/GUIA_TECNICO.md`](./docs/GUIA_TECNICO.md) | Guia técnico completo do sistema |
| [`docs/ARQUITETURA.md`](./docs/ARQUITETURA.md) | Diagramas e decisões de arquitetura |
| [`docs/OLLAMA_AUTOSCALING.md`](./docs/OLLAMA_AUTOSCALING.md) | Ollama com GPU e autoscaling CPU |
| [`docs/PRODUCTION_READINESS.md`](./docs/PRODUCTION_READINESS.md) | Checklist para produção |
| [`back-node/README.md`](./back-node/README.md) | Operação do Back-Node |
| [`data-node/README.md`](./data-node/README.md) | Operação do Data-Node |
| [`frontend/README.md`](./frontend/README.md) | Guia do Frontend |
| [`shared/schemas/`](./shared/schemas/) | Schemas dos envelopes criptográficos |

---

## Estado e Limitações

- **Assistente de cardápio:** responde via Ollama LLM quando há agente configurado; fallback rule-based sem LLM.
- **iFood:** adaptador OAuth e catálogo implementados, mas configurados para URLs de produção; ambiente sandbox não está configurado neste repositório.
- **Uber Eats:** adaptador de sandbox implementa OAuth `client_credentials`, valida a loja de teste e publica catálogo com horários explicitamente configurados. Exige escopo/aprovação e Store ID provisionado; pedidos, webhooks e produção não estão habilitados.
- **99Food:** a Open Platform informa contas de desenvolvimento e testes em áreas restritas a parceiros autorizados; adaptador ainda não implementado.
- **Rappi / Keeta:** adaptadores não implementados; disponibilidade de sandbox precisa ser confirmada diretamente com os parceiros.
- **n8n:** 6 workflows ativos (Assistente, Alia RAG, Alex Pipeline, RAG Training, Product Page Builder, Webhook Test). Painel somente em loopback.
- **Prontidão para produção:** revise o [checklist](./docs/PRODUCTION_READINESS.md) antes do go-live.

---

*AlEx Grid © 2026 — Powered by Alam Izaguirre (A.I.)*
