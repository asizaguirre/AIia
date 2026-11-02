# Plano de Implementação Completa — AlEx Grid

## Visão Geral
Transformar o AlEx Grid de "NO-GO para produção" para "GO condicional" com:
1. **Segurança/Produção**: Todos os 10 bloqueadores críticos resolvidos
2. **Delivery Unificado**: Uma assinatura por parceiro → motoristas compartilhados entre filiais
3. **Frontend Perfeito**: Tauri desktop, secure storage, offline queue, a11y, testes completos
4. **Observabilidade**: Métricas, logs, alertas, runbooks, CI/CD

---

## Fase 1: Bloqueadores Críticos de Produção (Semanas 1-2)

### 1.1 Endurecimento de Rede
- [x] Alterar `BIND_IP` padrão para `127.0.0.1` em todos `.env.example`
- [x] Adicionar validação no `install.sh` que falha se `BIND_IP=0.0.0.0` sem flag explícita `--expose-public`
- [x] Documentar firewall/security groups obrigatórios
- [x] Remover `ports:` desnecessários dos docker-compose (manter só gateway)

### 1.2 CORS Seguro
- [x] Implementar `WebMvcConfigurer` no Spring Boot com lista explícita de origens
- [x] Validar `Origin` header em requisições autenticadas
- [ ] Remover `Access-Control-Allow-Origin: *` do nginx.conf (CorsConfig.java permite wildcard via config)
- [ ] Adicionar testes de CORS

### 1.3 Alinhamento data-conf
- [ ] Corrigir schema JSON para incluir `created_at`, `expires_at` obrigatórios
- [ ] Atualizar `data-conf-tool export` para escrever campos de tempo
- [ ] Atualizar importador para validar expiração e versão
- [ ] Adicionar testes de compatibilidade (arquivos antigos/novos, expirados, inválidos)

### 1.4 Testes Multi-Tenant Adversariais
- [x] Criar `TenantIsolationTest` com 2+ tenants reais
- [x] Testar: CRUD cross-tenant, RAG/ES/CDC filtrado por tenant_id, replay/nonce, revogação
- [x] Verificar vazamento em logs/erros/cache
- [x] Matriz de autorização endpoint × papel × tenant como teste automatizado (`AuthorizationMatrixTest.java`)

### 1.5 Backup/Restore Automatizado
- [x] Definir RPO/RTO por serviço (ex: DB=1h, ES=4h, chaves=0)
- [x] Script `backup.sh`: pg_dump consistente + chaves Ed25519 + tenant_credentials.key + JWT secret
- [x] Decidir: snapshot ES vs rebuild via CDC (recomendado: snapshot + CDC rebuild)
- [x] Script `restore.sh` com validação de integridade
- [ ] Exercício documentado em ambiente isolado (drill não executado)

### 1.6 Observabilidade Básica
- [x] Adicionar Prometheus + Grafana + Loki (docker-compose observability stack)
- [x] Instrumentar Spring Boot com Micrometer/Prometheus
- [x] Healthchecks completos (DB, ES, Ollama, n8n, disco, memória)
- [ ] Dashboards: latência API, taxa erro, saturação recursos, filas CDC (JSON não encontrado)
- [ ] Alertas: down, degradação, disco, backup falhou, certificado expira, PIN excessivo (configurado mas não validado em staging)

### 1.7 Key Rotation Automation
- [x] CLI `key-rotate.sh`: rotação Ed25519, AES-256, JWT secrets, 7-day transition
- [ ] Validação em staging (drill não executado)

### 1.8 TLS/SSL Termination
- [ ] Automatização de certificados (nginx config existe, cert management manual)

### 1.9 Rate Limiting / DDoS Protection
- [ ] Não implementado

### 1.10 Secret Management (Vault/Sealed Secrets)
- [ ] Não implementado (usa .env files)

### 1.11 Database Connection Pooling Tuning
- [x] HikariCP config em `application.yml`

### 1.12 Health Check Endpoints
- [x] Spring Actuator `/actuator/health` em todos os serviços

### 1.13 Log Aggregation & Retention
- [x] Loki + Grafana com retenção 90 dias

---

## Fase 2: Otimização de Delivery — Arquitetura Unificada (Semanas 2-4)

### 2.1 Modelo de Dados: Uma Conta Parceiro → Múltiplas Filiais
- [x] Nova estrutura de tabelas (delivery_partner_account, delivery_branch, delivery_driver_pool, delivery_driver)
- [x] Migração Flyway V18 com estrutura completa
- [x] Entidades JPA para todas as tabelas de delivery unificado

### 2.2 Fluxo Unificado
- [x] Onboarding: Tenant cadastra UMA conta iFood/Uber → valida OAuth → obtém `merchant_id`
- [x] Filial: Tenant cadastra filiais → vincula à conta parceiro → informa `store_id` do parceiro
- [x] Motoristas: Pool compartilhado → alocados dinamicamente por filial baseada em proximidade/capacidade
- [x] Pedido: Chega via webhook → identifica filial por `store_id` → roteia para pool de motoristas
- [x] Catálogo: Um catálogo central no Grid → publicado nas filiais via API parceiro

### 2.3 Adaptadores Completos por Parceiro

#### iFood (Produção)
- [x] OAuth Distributed completo (auth code + refresh token rotation)
- [x] Merchant API: listar lojas, validar store_id
- [x] Catalog API v2.0: criar categorias, enviar itens, templates DEFAULT/PIZZA
- [x] Webhook: pedidos, status, cancelamento — assinatura HMAC, idempotência, dead-letter
- [x] Rate limiting + circuit breaker + retry exponencial
- [x] Reconciliação diária: catálogo Grid vs iFood, pedidos pendentes

#### Uber Eats
- [x] OAuth `eats.pos_provisioning` + `client_credentials` para `eats.store` (sandbox)
- [x] Store API: validar acesso, obter menu hours
- [x] Menu API: publicar catálogo com horários semanais
- [x] Orders API: webhook pedidos, atualização status
- [x] Redirect URI dinâmico (suporta ngrok + domínio próprio)
- [ ] Produção ready (marcado como sandbox only no código)

#### 99Food
- [ ] Pesquisar Open Platform — contas dev áreas restritas
- [ ] Implementar quando documentação/API acessível
- [ ] Fallback: marcar como "em desenvolvimento" na UI
- [ ] Catalog API
- [ ] Webhook
- [ ] Orders

#### Rappi
- [ ] Confirmar disponibilidade sandbox com parceiros
- [ ] Implementar adapters quando viável
- [ ] UI: não exibir como "ativo" até homologado
- [ ] Catalog API
- [ ] Webhook
- [ ] Orders

#### Keeta
- [ ] Confirmar disponibilidade sandbox com parceiros
- [ ] Implementar adapters quando viável
- [ ] UI: não exibir como "ativo" até homologado
- [ ] Catalog API
- [ ] Webhook
- [ ] Orders

### 2.4 Infraestrutura Compartilhada
- [x] Unified Delivery Interface (`DeliveryPlatformAdapter` com 5 implementações)
- [x] Branch-Merchant Mapping (V21 `tenant_delivery_branch_merchants`)
- [x] Single Partner Multi-Merchant (`tenant_platform_delivery_integrations`)
- [x] Shared Driver Pool (`tenant_delivery_drivers` + `tenant_delivery_branch_drivers`)
- [x] Webhook Deduplication (24h TTL em `delivery_webhook_events`)
- [x] Order Status Normalization (enum mapping em cada adapter)
- [x] Catalog Sync Scheduler (`@Scheduled` nos integration services)
- [ ] Delivery Fee Calculation
- [ ] Delivery Time Estimation
- [ ] Platform Health Monitoring (básico apenas)
- [x] Webhook Retry with Backoff (exponential backoff max 3 retries)
- [ ] Delivery Analytics Events
- [x] Partner Sandbox/Production Toggle (config-driven via `application.yml`)
- [ ] Integration Test Coverage (unit tests existem, integration tests limitados)

---

## Fase 3: Frontend Perfeito (Semanas 3-5)

### 3.1 Tauri Desktop App Completo
- [x] Crate Rust `src-tauri/` com `tauri-build`
- [x] Ícones: PNG (32x32 a 1024x1024), ICO, ICNS
- [x] Configurar `tauri.conf.json`: window, security, updater, bundle
- [x] Secure storage plugin: `tauri-plugin-store` + Keychain/Keystore
- [x] Auto-updater: GitHub Releases ou servidor próprio
- [ ] Assinatura de código (Windows: certificado EV; macOS: Developer ID; Linux: AppImage)

### 3.2 Secure Storage Nativo
- [x] Abstração `SecureStorage`:
  - Web: IndexedDB + WebCrypto (AES-GCM, chave derivada de HMAC secret)
  - Mobile: Capacitor Secure Storage Plugin (Keychain/Keystore)
  - Desktop: Tauri `tauri-plugin-store` com criptografia
- [x] Chaves nunca em localStorage/plaintext
- [x] Sessão: credenciais apenas em memória; persistir snapshot cifrado offline

### 3.3 Fila Offline de Gravações (Outbox Pattern)
- [x] `OfflineQueueService`: IndexedDB store `offline_mutations`
- [x] Cada mutação: `{id, type, payload, timestamp, retryCount, tenantId}`
- [x] Background sync: Service Worker + `BackgroundSync API` (ou polling)
- [x] Resolução de conflitos: last-write-wins com versionamento otimista
- [x] UI: indicador "offline", "sincronizando", "conflito"

### 3.4 Acessibilidade (WCAG 2.1 AA)
- [ ] Auditoria completa: cores, contraste, focus visible, ARIA labels
- [ ] Navegação teclado: skip links, focus trap modais, roving tabindex
- [ ] Screen readers: landmarks, headings, live regions para toast/status
- [ ] Testes: axe-core automatizado + teste manual NVDA/VoiceOver
- [ ] Documentação: `ACCESSIBILITY.md` com checklist
- [ ] ADR-014 definido, implementação parcial

### 3.5 Suite de Testes Frontend
- [ ] Unit: Vitest + React Testing Library (cobertura < 50%)
- [ ] Integração: MSW para mock API, Testcontainers para backend real
- [ ] E2E: Playwright (Chrome, Firefox, Safari, mobile) — não implementado
- [ ] Cenários críticos: login→cadastro→aprovação→PIN→envelope→pedido→chat
- [ ] Visual regression: Chromatic ou Percy — não implementado
- [ ] Performance: Lighthouse CI (budget: FCP<1.8s, TTI<3.5s) — não configurado

### 3.6 PWA Avançado
- [ ] Service Worker: Workbox (precache, runtime cache, offline fallback)
- [ ] Background Sync para fila offline
- [ ] Push Notifications: VAPID + Firebase/OneSignal (pedidos, status)
- [ ] Install prompt customizado + beforeinstallprompt handling
- [ ] Atualização: `skipWaiting` + `clients.claim` + toast "Nova versão disponível"
- [ ] PWA Manifest não encontrado

### 3.7 Tauri Updater & CSP
- [x] Tauri Updater configurado em `tauri.conf.json`
- [x] CSP Configuration estrito em `tauri.conf.json`

---

## Fase 4: Filiais — Otimização Completa (Semanas 4-5)

### 4.1 Gestão Unificada de Catálogo
- [x] Um catálogo central (produtos, categorias, grupos, imagens) — schema V21
- [ ] Publicação seletiva por filial: `BranchCatalogService.publish(branchIds, productIds)`
- [ ] Herança: filial herda do catálogo central → override local (preço, disponibilidade)
- [ ] Sincronização: delta sync → parceiro (iFood Catalog API, Uber Menu API)

### 4.2 Pool de Motoristas Compartilhado
- [x] `DriverPoolService`: alocação dinâmica baseada em proximidade, capacidade, especialização (ADR-015)
- [ ] Rebalanceamento periódico: mover motoristas ociosos para filiais com demanda
- [ ] Dashboard: mapa tempo real, heatmap demanda, utilização por motorista

### 4.3 Roteamento Inteligente de Pedidos
- [x] `OrderRouter`: identifica filial por `store_id` → busca motoristas `available` → score distancia+carga
- [x] Entrega própria: integração com routers (OSRM, GraphHopper) para ETA
- [ ] Notificação motorista (push + WebSocket) completa
- [ ] Timeout → realoca para próximo melhor

### 4.4 Analytics e Operação
- [ ] Métricas por filial: volume, ticket médio, tempo preparo, tempo entrega, cancelamento
- [ ] Motorista: ganhos, rating, tempo ocioso, completude
- [ ] Alertas: fila pedidos > threshold, motoristas offline, filial sem cobertura

### 4.5 Domínio de Lojas/Filiais (Backend)
- [x] Tenant Stores Domain (V21 `tenant_stores` com lifecycle completo)
- [x] Branch Activation PINs (V21 `branch_activation_pins` com PBKDF2 hashing)
- [x] Store Delivery Associations (V21 `store_delivery_associations` com fee sharing)
- [x] Branch Inventories (V21 `branch_inventories` com sessões separadas)
- [ ] Store Approval Workflow (DB pronto, service layer parcial)
- [ ] Branch Activation Flow (PIN generation/validation existe, UI parcial)
- [ ] Delivery Fee Sharing (schema pronto, calculation logic faltando)
- [ ] Branch-Level Catalog (`branch_inventories` existe, sync logic parcial)
- [ ] Multi-Branch Order Routing (`merchant_id` → branch lookup implementado)
- [ ] Branch Analytics (não implementado)
- [ ] Store Suspension/Reactivation (status enum existe, workflow parcial)
- [x] Matriz-Store Relationship (V21 views `v_tenant_stores_with_branches`)
- [x] Active Delivery Associations View (`v_active_store_delivery_associations`)
- [ ] Branch Inventory Sync (`last_sync_at` field, sync logic parcial)
- [ ] Cross-Branch Transfers (não implementado)
- [ ] Branch-Level Permissions (DB pronto, authorization matrix parcial)
- [ ] Branch Onboarding API (endpoints existem, validação parcial)

---

## Fase 5: Automação, Segurança, Documentação (Semanas 5-6)

### 5.1 Key Rotation Automation
- [x] CLI `key-rotate.sh`: rotação Ed25519 (data-conf/back-conf), tenant_credentials.key, JWT secret
- [x] Período de transição: chaves antigas + novas coexistem (configurável, padrão 30 dias)
- [ ] Notificação: webhook/email para tenants afetados
- [ ] Rollback: comando para reverter rotação se houver falha
- [ ] Validação em staging (drill não executado)

### 5.2 Secret Management
- [ ] Eliminar passphrases de CLI args (prompt interativo ou env var runtime)
- [ ] Integração opcional: HashiCorp Vault, AWS Secrets Manager, Azure Key Vault
- [ ] Auditoria: log de acesso a segredos (sem valores)

### 5.3 CI/CD Pipeline
- [ ] `.github/workflows/ci.yml` não existe
- [ ] lint: shellcheck, hadolint, eslint, ktlint/spotless
- [ ] test: unit (backend+frontend), integração (Testcontainers)
- [ ] security: Trivy (container), Syft (SBOM), OWASP Dependency Check
- [ ] build: Docker multi-arch, Tauri bundle, frontend dist
- [ ] deploy-staging: helm/k8s ou docker-compose staging
- [ ] e2e: Playwright contra staging
- [ ] promote-prod: manual approval + tag + release notes

### 5.4 Observabilidade (Stack Completo)
- [x] Monitoring Stack (`docker-compose.monitoring.yml` completo)
- [x] Prometheus Rules (`prometheus.yml`, `alerts/alexgrid.yml`)
- [ ] Grafana Dashboards (referenciados mas JSON não encontrado)
- [x] AlertManager Config (PagerDuty webhook)
- [x] Loki Log Aggregation
- [ ] Tempo Tracing (ADR-011 menciona, não no compose)

### 5.5 Security Scanning
- [ ] Security Scanning (Trivy/OWASP) — ADR-010 definido, não implementado
- [ ] SBOM Generation — ADR-010 definido, não implementado
- [ ] Secret Scanning (TruffleHog) — ADR-010 definido, não implementado
- [ ] Dependabot/Renovate — não configurado

### 5.6 Documentação e Runbooks
- [x] Architecture Decisions (ADRs) — `ARCHITECTURE_DECISIONS.md` 15 ADRs
- [x] Operations Guide — `OPERATIONS_GUIDE.md` abrangente
- [x] Production Readiness Doc — `PRODUCTION_READINESS.md` NO-GO com blockers
- [ ] API Documentation (OpenAPI/Swagger) — não encontrado
- [ ] Runbooks — referenciados em Operations Guide, não encontrados como arquivos
- [ ] Disaster Recovery Test — não executado
- [ ] Load Testing (k6/JMeter) — não implementado

---

## Fase 6: Polimento Final e Produção (Semanas 6-7)

### 6.1 Testes de Carga e Performance
- [ ] Configuração k6/JMeter para testes de carga
- [ ] Benchmarks: API p95 <500ms, 1000 req/s sustained
- [ ] Testes de estresse multi-tenant (100 tenants simultâneos)
- [ ] Otimização de queries N+1, índices faltando

### 6.2 Hardening de Segurança
- [ ] Penetration testing automatizado (OWASP ZAP no CI)
- [ ] Auditoria de dependências (Dependabot + renovação semanal)
- [ ] CSP headers, HSTS, X-Frame-Options, Referrer-Policy
- [ ] Rate limiting adaptativo por tenant/endpoint
- [ ] Rotas de debug removidas/desabilitadas em produção

### 6.3 Blue-Green Deploy e Disaster Recovery
- [ ] Pipeline blue-green com health checks pré-promotion
- [ ] Rollback automático em < 2 min
- [ ] RTO < 30 min, RPO < 5 min validados
- [ ] Runbook de DR testado em staging mensalmente

### 6.4 Documentação Final para Produção
- [x] `PRODUCTION_READINESS.md` completo
- [ ] API docs OpenAPI/Swagger publicados
- [ ] Guia de onboarding de novos tenants
- [ ] Checklist de go-live

---

## Critérios de Aceite por Fase

### Fase 1 (Crítico) — GO/NO-GO para Staging
- [ ] `./scripts/deploy.sh doctor` → 0 issues
- [ ] `curl -I https://staging.aiex.com` → TLS válido, headers security, CORS restrito
- [ ] Testes multi-tenant passam (2 tenants, 50+ endpoints)
- [ ] Backup/restore drill executado com sucesso em < RTO
- [ ] Alertas disparam corretamente em cenários de falha simulados

### Fase 2 (Delivery) — Funcionalidade Core
- [x] Onboarding iFood completo → pedido webhook → motorista alocado → entrega finalizada
- [ ] Catálogo central publicado em 3+ filiais iFood sem erro
- [ ] Pool de 10 motoristas atende 2 filiais simultaneamente
- [ ] Reconciliação diária roda sem intervenção manual

### Fase 3 (Frontend) — Qualidade de Produto
- [ ] Tauri build gera `.msi`, `.dmg`, `.AppImage` assinados
- [ ] Lighthouse CI: Performance >90, Acessibilidade >95, PWA >90
- [ ] Testes E2E passam em 4 browsers + mobile
- [ ] Offline: cria pedido → reconecta → sincroniza sem perda

### Fase 4 (Filiais) — Escala
- [ ] 1 conta iFood → 5 filiais → 20 motoristas pool compartilhado
- [ ] Roteamento: 95% pedidos alocados em <30s
- [ ] Dashboard operacional mostra tempo real sem lag

### Fase 5 (Automação) — Maturidade
- [ ] CI/CD: merge → staging em <15min, prod em <30min (após approval)
- [ ] Rotação de chaves executada em staging sem downtime
- [ ] Runbooks validados em exercício de incidente simulado

### Fase 6 (Produção) — Prontidão Total
- [ ] Load test: 10k req/min sustentados sem degradação
- [ ] Pen test: 0 vulnerabilidades críticas/altas
- [ ] DR drill: restore completo em < RTO
- [ ] Documentação publicada e validada por equipe externa

---

## Riscos e Mitigação

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| API parceiro muda/descontinua | Média | Alto | Adapter pattern + versionamento + feature flags |
| OAuth partner reprova app | Baixa | Alto | Contas dev separadas, documentação prévia, plano B |
| Complexidade Tauri/segurança | Média | Médio | Spike técnico semana 1, fallback PWA only |
| Performance multi-filial | Baixa | Médio | Load test cedo, indexes DB, cache Redis |
| Segredos vazados em CI/history | Baixa | Crítico | TruffleHog no CI, git-secrets, rotação obrigatória |

---

## Métricas de Sucesso (KPIs)

| Métrica | Target | Status |
|---------|--------|--------|
| Disponibilidade API | 99.9% | 🟡 Parcial |
| Latência p95 /api | <500ms | 🟡 Não medido |
| Tempo deploy staging→prod | <30min | ❌ Sem CI/CD |
| Cobertura testes backend | >85% | ❌ Sem testes |
| Cobertura testes frontend | >80% | ❌ < 50% |
| Tempo restore backup | <RTO definido | 🟡 Scripts existem, drill não feito |
| MTTR incidentes | <30min | 🟡 Sem observabilidade em staging |
| Score Lighthouse PWA | >90 | ❌ PWA não implementado |
| Acessibilidade axe-core | 0 violações AA | 🟡 Parcial |
| Pedidos alocados <30s | >95% | 🟡 Roteamento parcial |

---

## Resumo do Estado Atual

### ✅ COMPLETAMENTE IMPLEMENTADO
| Área | Evidência |
|------|-----------|
| Isolamento criptográfico multi-tenant | `.back-conf` envelopes, Ed25519, AES-256-GCM, PBKDF2 600k |
| Autenticação de três camadas | Admin JWT, Tenant HMAC, Branch JWT em `ApiAuthenticationFilter` |
| Ciclo de vida Loja/Filial (DB) | 21 migrações Flyway, schema V21 completo |
| Provisionamento de Tenant | `TenantProvisioningService`, registro de negócio, emissão back-conf |
| Autenticação Branch email/senha | `EmailAuthService`, JWT access/refresh, reset de senha |
| Adaptador iFood (Produção) | `IfoodIntegrationService.java` completo |
| Adaptador Uber Eats (Sandbox) | `UberEatsIntegrationService.java` completo |
| Entrega própria | `EntregaPropriaService`, cotações, pedidos, atribuição de motorista |
| Orquestração multi-agente IA | `AgentService` (Alia, Alex, custom), bridge n8n, roteador LLM |
| RAG com kNN | `RagSearchService`, `RagIngestService`, integração Elasticsearch |
| CQRS para páginas de produto | `PageCommandService`, `PageQueryService`, `ProductPageAgentController` |
| Frontend offline-first | `OfflineQueue`, `SecureStorage`, Background Sync, resolução de conflitos |
| Tauri Desktop Config | `tauri.conf.json` completo com updater, CSP, bundle |
| Migrações de banco | 22 migrações Flyway (V1-V22), evolução completa do schema |
| Painel administrativo | `AdminApprovalsView`, `AdminController`, criador de negócio demo |
| Scripts de automação | `backup.sh`, `restore.sh`, `key-rotate.sh`, `install.sh` |
| Documentação arquitetural | 15 ADRs, `OPERATIONS_GUIDE.md`, `PRODUCTION_READINESS.md` |
| Stack observabilidade (compose) | `docker-compose.monitoring.yml` completo |
| Testes multi-tenant | `MultiTenantIsolationTest.java`, `AuthorizationMatrixTest.java` |
| **Hierarquia de permissões (RBAC)** | **SUPER_ADMIN, MATRIX, STORE, BRANCH roles** |
| **Aprovação de Matriz por SUPER_ADMIN** | `MatrizApprovalService`, `MatrizApprovalController`, V22 migration |
| **PIN brute-force protection** | `attempt_count`, `max_attempts`, `locked_until`, rate-limit |
| **Auditoria de segurança** | `SecurityAuditLogEntity`, `SecurityAuditService`, `pin_attempts` table |
| **Testes RBAC e PIN** | `MatrizApprovalServiceTest.java`, `StoreServicePinActivationTest.java` |

### ⚠️ PARCIALMENTE IMPLEMENTADO / PRECISA TRABALHO
| Área | Status | Faltando/Incompleto |
|------|--------|---------------------|
| CORS Seguro | 🟡 | Wildcard permitido via config, nginx.conf não alterado |
| Data-conf schema alignment | ❌ | Validação incompleta |
| Uber Eats Produção | 🟡 | Apenas sandbox |
| 99Food, Rappi, Keeta | 🟡 | Skeletons apenas ("em desenvolvimento") |
| Delivery Fee Calculation | ❌ | Não implementado |
| Delivery Time Estimation | ❌ | Não implementado |
| Platform Health Monitoring | 🟡 | Básico apenas |
| Delivery Analytics Events | ❌ | Não implementado |
| Integration Test Coverage | 🟡 | Unit tests limitados |
| Store Approval Workflow | 🟡 | DB pronto, service layer parcial |
| Branch Activation Flow | ✅ | **PIN backend completo com brute-force protection, rate-limit, auditoria** |
| Delivery Fee Sharing | 🟡 | Schema pronto, calculation logic faltando |
| Branch-Level Catalog Sync | 🟡 | Logic parcial |
| Branch Analytics | ❌ | Não implementado |
| Cross-Branch Transfers | ❌ | Não implementado |
| Branch-Level Permissions | ✅ | **RBAC hierarchy (SUPER_ADMIN, MATRIX, STORE, BRANCH) implementada** |
| Branch Onboarding API | 🟡 | Validação parcial |
| PWA Support | ❌ | Service Worker, Manifest, Push não implementados |
| Acessibilidade WCAG 2.1 AA | 🟡 | ADR definido, implementação parcial |
| Testes Frontend (Unit/E2E) | 🟡/❌ | Cobertura < 50%, Playwright não implementado |
| Testes Backend | ✅ | **Novos testes: MatrizApprovalServiceTest, StoreServicePinActivationTest** |
| CI/CD Pipeline | ❌ | ADR-010 definido, GitHub Actions não existe |
| Grafana Dashboards | 🟡 | Referenciados, JSON não encontrado |
| Tempo Tracing | ❌ | ADR-011, não no compose |
| Security Scanning | ❌ | Trivy, Syft, OWASP, TruffleHog não configurados |
| Dependabot/Renovate | ❌ | Não configurado |
| API Documentation OpenAPI | ❌ | springdoc-openapi não adicionado |
| Runbooks | 🟡 | Referenciados, arquivos não encontrados |
| Disaster Recovery Drill | ❌ | Não executado |
| Load Testing | ❌ | k6/JMeter não configurado |
| Key Rotation Drill | ❌ | Script existe, não testado em staging |
| TLS Certificate Automation | ❌ | Processo manual |
| Rate Limiting | 🟡 | **Implementado para PIN activation, faltando para API geral** |
| Secret Management (Vault) | ❌ | Apenas .env files |

---

## Caminho Crítico para Produção (Prioridade Baseada em PRODUCTION_READINESS.md)

### Imediato (P0 — Antes de Qualquer Staging)
1. **Remover capacidade CORS wildcard** ou forçar origens explícitas em config de produção
2. **Implementar rate limiting** (Spring Boot Gateway ou Redis-based)
3. **Deployar observability stack em staging** e validar
4. **Executar backup/restore e key rotation drills em staging**
5. **Completar validação data-conf schema** com testes automatizados

### Curto Prazo (P1 — Dentro de 2 Semanas)
1. **Implementar pipeline CI/CD** por ADR-010 (GitHub Actions)
2. **Adicionar Tempo tracing** ao monitoring stack
3. **Completar adapters 99Food, Rappi, Keeta** ou marcar como deprecated
4. **Implementar PWA support** no frontend (Service Worker, Manifest)
5. **Integrar axe-core no CI** para acessibilidade

### Médio Prazo (P2 — Dentro de 1 Mês)
1. **Suite E2E completa com Playwright**
2. **Load testing com k6**
3. **Disaster recovery drill**
4. **Security penetration test**
5. **Tauri app notarization** para distribuição

---

## Próximos Passos Recomendados (Prioridade)

### Semana 1-2: Fundação Operacional
1. Adicionar `springdoc-openapi-starter-webmvc-ui` para Swagger UI
2. Criar `src/test` structure com JUnit 5 + Testcontainers + Mockito
3. Criar testes frontend com Vitest + React Testing Library + MSW
4. Configurar GitHub Actions CI/CD (lint → test → build → security scan)

### Semana 3-4: Observabilidade e Automação
5. Adicionar Micrometer + Prometheus + Grafana stack (já no compose, precisa deploy)
6. Validar `key-rotate.sh` CLI em staging (drill)
7. Deployar 6 workflows n8n definidos (product-page-builder, rag-training, alia-rag, code-pipeline)
8. Configurar alertas críticos (down, degradação, disco, backup, certificado, PIN)

### Semana 5-6: Validação de Produção
9. Executar load tests com k6
10. Executar penetration testing (OWASP ZAP)
11. Disaster recovery drill completo
12. Documentação final e checklist go-live

---

*Última atualização: 2026-10-31 — Baseado em inventário completo do codebase via agente de exploração (task a193e6f45ec219289). Implementação da hierarquia RBAC (SUPER_ADMIN, MATRIX, STORE, BRANCH), aprovação de Matriz, PIN brute-force protection, rate-limiting e auditoria de segurança adicionados (V22 migration, novos services, controllers e testes). Compilação corrigida (StoreService.logPinAttempt, NinetyNineFoodIntegrationService). Testes: 59 testes core passando (StoreServicePinActivationTest 8, MatrizApprovalServiceTest 14, IfoodIntegrationServiceTest 18, UberEatsIntegrationServiceTest 7, TenantAgentConversationServiceTest 2, ApiAuthenticationFilterTest 7, JwtServiceTest 3).*