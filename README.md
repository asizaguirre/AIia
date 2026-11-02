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

**Topologia mantida:** Data-Node + Back-Node + Frontend, executáveis juntos
num host ou distribuídos entre hosts. A antiga stack `full-node` está
preservada em `archive/full-node/` apenas para consulta histórica.

---

## Estrutura do Repositório

| Diretório | Responsabilidade |
|---|---|
| `data-node/` | PostgreSQL, Elasticsearch, Logstash CDC, índice RAG kNN, emissão de `data-conf` |
| `back-node/` | API Spring Boot, IA (Ollama), n8n, autenticação, isolamento tenant, delivery, emissão de `back-conf` |
| `frontend/` | SPA React/TypeScript — painel do lojista + cardápio público |
| `docs/` | Documentação técnica única e centralizada |
| `scripts/` | Automação de deploy, backup/restore, rotação e validação |
| `archive/full-node/` | Configuração histórica, fora do runtime ativo |
| `archive/typescript-delivery-prototype/` | Protótipo TypeScript sem consumidor/build ativo |

Schemas/templates pertencem ao node que os produz; workflows n8n e Nginx
pertencem ao `back-node/config/` e `back-node/nginx/`. Cada `.env` local
permanece no diretório do seu componente e não deve ser versionado.

---

## 📚 Documentação

> **Toda a documentação técnica está centralizada em [`docs/`](./docs/README.md)**

### Navegação Rápida

| Objetivo | Documento |
|----------|-----------|
| Entender a arquitetura geral | [`docs/architecture/ARQUITETURA.md`](./docs/architecture/ARQUITETURA.md) |
| Ver decisões técnicas (ADRs) | [`docs/architecture/ARCHITECTURE_DECISIONS.md`](./docs/architecture/ARCHITECTURE_DECISIONS.md) |
| Guia técnico completo | [`docs/architecture/GUIA_TECNICO.md`](./docs/architecture/GUIA_TECNICO.md) |
| Planejar próxima feature | [`docs/implementation/IMPLEMENTATION_PLAN.md`](./docs/implementation/IMPLEMENTATION_PLAN.md) |
| Plano do Admin Portal | [`docs/implementation/ADMIN_PORTAL_PLAN.md`](./docs/implementation/ADMIN_PORTAL_PLAN.md) |
| Deploy e operações | [`docs/operations/OPERATIONS_GUIDE.md`](./docs/operations/OPERATIONS_GUIDE.md) |
| Checklist produção | [`docs/operations/PRODUCTION_READINESS.md`](./docs/operations/PRODUCTION_READINESS.md) |
| Responder a incidente | [`docs/runbooks/incident-response.md`](./docs/runbooks/incident-response.md) |
| Deploy passo-a-passo | [`docs/runbooks/deployment.md`](./docs/runbooks/deployment.md) |
| Documentação por node | [`docs/nodes/`](./docs/nodes/README.md) |

### Índice Completo
- [Arquitetura](./docs/architecture/README.md)
- [Implementação](./docs/implementation/README.md)
- [Operações](./docs/operations/README.md)
- [Runbooks](./docs/runbooks/README.md)
- [Manuais](./docs/manuals/README.md)
- [Nodes](./docs/nodes/README.md)

---

## Deploy Rápido

O sistema pode ser executado inteiramente na sua máquina, sem contratar hospedagem ou informar cartão de crédito.

```bash
# Primeira instalação local
./scripts/deploy.sh install all

# Inicie a API, os dados e o Frontend
./scripts/deploy.sh start

# Para apresentar remotamente:
./scripts/deploy.sh tunnel

# Ao terminar
./scripts/deploy.sh stop
```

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

Consulte [`docs/runbooks/key-rotation.md`](./docs/runbooks/key-rotation.md) para política de rotação.

---

## Estado e Limitações

- **Assistente de cardápio:** responde via Ollama LLM quando há agente configurado; fallback rule-based sem LLM.
- **iFood:** adaptador OAuth e catálogo implementados, mas configurados para URLs de produção; ambiente sandbox não está configurado neste repositório.
- **Uber Eats:** adaptador de sandbox implementa OAuth `client_credentials`, valida a loja de teste e publica catálogo com horários explicitamente configurados. Exige escopo/aprovação e Store ID provisionado; pedidos, webhooks e produção não estão habilitados.
- **99Food:** a Open Platform informa contas de desenvolvimento e testes em áreas restritas a parceiros autorizados; adaptador ainda não implementado.
- **Rappi / Keeta:** adaptadores não implementados; disponibilidade de sandbox precisa ser confirmada diretamente com os parceiros.
- **n8n:** executado pelo Back-Node; workflows versionados em `back-node/config/n8n-workflows/`. Painel somente em loopback.
- **Prontidão para produção:** revise o [checklist](./docs/operations/PRODUCTION_READINESS.md) antes do go-live.

---

*AlEx Grid © 2026 — Powered by Alam Izaguirre (A.I.)*