# Architecture Decision Records (ADRs)

## ADR-001: Multi-Tenant Architecture with HMAC Authentication

**Status**: Accepted
**Date**: 2024-01-15
**Deciders**: Platform Team

### Context
Need to support multiple tenants (restaurants/restaurant groups) with strong isolation and authentication.

### Decision
- Each tenant gets unique `tenant_id` and HMAC credentials
- All API requests require `X-Tenant-ID`, `X-Timestamp`, `X-Nonce`, `X-Signature` headers
- Signature: `HMAC-SHA256(tenant_secret, timestamp + nonce + body)`
- Nonce replay protection with 5-minute window
- Tenant context propagated via `TenantContextHolder` (ThreadLocal)

### Consequences
- ✅ Strong tenant isolation
- ✅ Replay attack protection
- ✅ No shared secrets between tenants
- ❌ Client complexity (must implement HMAC)
- ❌ Clock sync required (NTP)

---

## ADR-002: Cryptographic Envelopes (data-conf / back-conf)

**Status**: Accepted
**Date**: 2024-01-15
**Deciders**: Platform Team

### Context
Secure communication between Data-Node and Back-Node, and secure storage of tenant credentials.

### Decision
**data-conf** (Data-Node → Back-Node):
- AES-256-GCM for payload encryption
- PBKDF2 (100k iterations) for key derivation from passphrase
- Ed25519 for envelope signing
- Structure: `{header, payload, signature}`

**back-conf** (Tenant credentials at rest):
- AES-256-GCM encryption
- Per-tenant key derived from master `tenant_credentials.key`
- Ed25519 for integrity verification

### Consequences
- ✅ End-to-end encryption
- ✅ Forward secrecy via key rotation
- ✅ Tamper evidence via signatures
- ❌ Key management complexity
- ❌ Performance overhead (~5-10ms per envelope)

---

## ADR-003: Hybrid LLM Router (Ollama + Groq + Optional Claude)

**Status**: Accepted
**Date**: 2024-01-20
**Deciders**: Platform Team, AI Team

### Context
Need cost-effective, private, low-latency LLM inference with quality fallbacks.

### Decision
**Primary**: Ollama (llama3.1:8b) - Local, free, private, <100ms latency
**Fallback**: Groq (llama-3.1-70b) - Free tier, better quality, ~500ms latency
**Premium**: Claude API (optional) - Best quality, paid, for complex tasks

**Routing Logic**:
| Task Type | Primary | Fallback | Premium |
|-----------|---------|----------|---------|
| CHAT | Ollama | Groq | Claude |
| RAG_QUERY | Ollama | Groq | - |
| CATALOG_SYNC | Ollama | Groq | - |
| DELIVERY_WEBHOOK | Ollama | Groq | - |
| AGENT_EXECUTION | Ollama | Groq | Claude |
| SUMMARIZATION | Ollama | Groq | - |
| CODE_GENERATION | Groq | Ollama | Claude |

**Health Checks**: Periodic `/health` calls, circuit breaker on failures

### Consequences
- ✅ 90%+ requests served free locally
- ✅ Quality fallback for complex tasks
- ✅ No vendor lock-in
- ❌ Operational complexity (Ollama maintenance)
- ❌ Model version management

---

## ADR-004: Single Partner Account with Branch Merchant Mapping

**Status**: Accepted
**Date**: 2024-01-20
**Deciders**: Platform Team, Business Team

### Context
Optimize delivery partner costs - one iFood/Uber Eats account serving multiple branches.

### Decision
- One master account per delivery partner per tenant
- Each branch gets unique `merchant_id` mapped to master account
- Platform-level integration stores master credentials
- Branch-level mapping stores `merchant_id` per branch
- Orders routed via `merchant_id` → branch lookup
- Shared driver pool across all branches

**Schema**:
```sql
tenant_platform_delivery_integrations  -- Master config (1 per partner)
tenant_delivery_branch_merchants       -- Branch merchant_id mapping
tenant_delivery_drivers                -- Shared driver pool
tenant_delivery_branch_drivers         -- Branch-driver assignments
```

### Consequences
- ✅ Single partner subscription cost
- ✅ Centralized credential management
- ✅ Shared driver pool optimization
- ✅ Simplified webhook handling
- ❌ Partner must support multi-merchant
- ❌ Branch isolation requires careful routing

---

## ADR-005: Idempotent Webhook Processing

**Status**: Accepted
**Date**: 2024-01-20
**Deciders**: Platform Team

### Context
Delivery partners retry webhooks; must process exactly once.

### Decision
- Deduplication key: `partner + event_type + partner_event_id`
- Store in `delivery_webhook_events` table with 24h TTL
- Status: `pending` → `processing` → `completed`/`failed`
- Unique constraint on deduplication key
- Retry with exponential backoff (max 3 retries)

### Consequences
- ✅ Exactly-once processing
- ✅ Automatic duplicate rejection
- ✅ Visibility into webhook status
- ❌ Storage growth (cleanup job needed)
- ❌ Slight latency on first request

---

## ADR-006: Network Security - Bind to 127.0.0.1 by Default

**Status**: Accepted
**Date**: 2024-01-15
**Deciders**: Security Team, Platform Team

### Context
Minimize attack surface in containerized deployment.

### Decision
- All services bind to `127.0.0.1` by default
- Explicit opt-in for public exposure via `BIND_ADDRESS=0.0.0.0`
- Nginx reverse proxy for external access
- Inter-service communication via Docker network
- No direct external access to backend ports

### Consequences
- ✅ Reduced attack surface
- ✅ Defense in depth
- ✅ Compliance-friendly
- ❌ Requires nginx for external access
- ❌ Local development needs port forwarding

---

## ADR-007: CORS Hardening - Explicit Origins Only

**Status**: Accepted
**Date**: 2024-01-15
**Deciders**: Security Team

### Context
Prevent CORS misconfiguration vulnerabilities.

### Decision
- Remove nginx wildcard CORS (`*`)
- Configure explicit origins in Spring Boot `CorsConfig`
- Per-environment origin configuration
- Credentials allowed only for configured origins
- Preflight caching for performance

### Consequences
- ✅ No wildcard CORS vulnerability
- ✅ Explicit control per environment
- ❌ Must update config for new frontend domains
- ❌ Slightly more config management

---

## ADR-008: Frontend - Tauri Desktop App with Secure Storage

**Status**: Accepted
**Date**: 2024-01-25
**Deciders**: Frontend Team, Security Team

### Context
Provide native desktop app with secure credential storage.

### Decision
- Tauri v1 with Rust backend
- Secure storage via `tauri-plugin-store` + OS keychain
- AES-256-GCM + PBKDF2 for web fallback
- Offline queue with outbox pattern
- WCAG 2.1 AA accessibility

**Storage Abstraction**:
```typescript
// Unified API across Tauri/Capacitor/Web
SecureStorage.set(key, value)
SecureStorage.get(key)
```

### Consequences
- ✅ Native security (Keychain/Keystore)
- ✅ Offline-first capability
- ✅ Single codebase for web/desktop/mobile
- ❌ Rust compilation complexity
- ❌ Platform-specific testing needed

---

## ADR-009: Key Rotation Automation

**Status**: Accepted
**Date**: 2024-01-30
**Deciders**: Security Team, Platform Team

### Context
Automate cryptographic key rotation with zero downtime.

### Decision
- Transition period (default 7 days) with dual-key validity
- Automated backup before rotation
- Manifest tracking for audit/rollback
- Tenant notification via webhook
- Cleanup after transition period

**Key Types & Rotation**:
| Key | Algorithm | Rotation | Special Handling |
|-----|-----------|----------|------------------|
| Data-Node Ed25519 | Ed25519 | 90 days | data-conf signing |
| Back-Node Ed25519 | Ed25519 | 90 days | back-conf signing |
| Tenant Credentials | AES-256 | 90 days | Re-encrypt all credentials |
| JWT Secret | HS256 | 90 days | Invalidate all sessions |

### Consequences
- ✅ Zero-downtime rotation
- ✅ Audit trail
- ✅ Rollback capability
- ✅ Automated cleanup
- ❌ Complexity in transition logic
- ❌ Tenant credential re-encryption needed

---

## ADR-010: CI/CD Pipeline with Security Gates

**Status**: Accepted
**Date**: 2024-01-30
**Deciders**: Platform Team, DevOps Team

### Context
Ensure code quality, security, and reliable deployments.

### Decision
**Pipeline Stages**:
1. **Lint**: shellcheck, hadolint, spotless, eslint, tsc
2. **Test**: Unit (backend+frontend), Integration (Testcontainers)
3. **Security**: Trivy (containers), OWASP Dependency Check, Syft (SBOM), TruffleHog (secrets)
4. **Build**: Docker multi-arch, Tauri bundles, Frontend dist
5. **Deploy Staging**: Auto on `develop`
6. **E2E**: Playwright on staging
7. **Promote Production**: Manual approval on `main`

**Quality Gates**:
- All stages must pass
- No critical/high vulnerabilities
- Test coverage > 80%
- SBOM generated for each release

### Consequences
- ✅ Automated quality enforcement
- ✅ Security scanning integrated
- ✅ Reliable deployments
- ❌ Pipeline complexity
- ❌ Longer feedback loop (~20 min)

---

## ADR-011: Observability Stack

**Status**: Accepted
**Date**: 2024-01-15
**Deciders**: Platform Team

### Decision
- **Metrics**: Prometheus + Grafana
- **Logs**: Loki + Grafana
- **Traces**: Tempo + Grafana
- **Alerting**: Alertmanager → PagerDuty
- **Health**: Spring Actuator + custom endpoints

### Consequences
- ✅ Full observability
- ✅ Unified Grafana dashboards
- ✅ OpenTelemetry compatible
- ❌ Resource overhead
- ❌ Operational complexity

---

## ADR-012: Database - PostgreSQL with Flyway Migrations

**Status**: Accepted
**Date**: 2024-01-15
**Deciders**: Platform Team

### Decision
- PostgreSQL 16 for primary data
- Flyway for versioned migrations
- Elasticsearch for search/analytics
- Connection pooling via HikariCP
- Read replicas for scaling (future)

### Consequences
- ✅ ACID compliance
- ✅ Rich SQL features
- ✅ Migration versioning
- ❌ Single writer bottleneck
- ❌ Migration coordination needed

---

## ADR-013: Offline-First Frontend with Outbox Pattern

**Status**: Accepted
**Date**: 2024-01-25
**Deciders**: Frontend Team

### Decision
- Mutations queued locally when offline
- Background sync when online
- Conflict resolution: server-wins with manual override option
- Exponential backoff retry (max 5 retries)
- IndexedDB for web, native SQLite for Tauri/Capacitor

### Consequences
- ✅ Works offline
- ✅ No data loss on connectivity issues
- ✅ Good UX for mobile/field use
- ❌ Conflict resolution complexity
- ❌ Eventual consistency

---

## ADR-014: Accessibility - WCAG 2.1 AA Compliance

**Status**: Accepted
**Date**: 2024-01-25
**Deciders**: Frontend Team, Product Team

### Decision
- Semantic HTML5
- Focus management (trap, roving tabindex)
- Live regions for announcements
- Color contrast ratios (4.5:1 normal, 3:1 large)
- Keyboard navigation for all interactions
- Automated testing with axe-core

### Consequences
- ✅ Legal compliance
- ✅ Better UX for all users
- ✅ SEO benefits
- ❌ Development overhead
- ❌ Design constraints

---

## ADR-015: Delivery Driver Pool with Priority Allocation

**Status**: Accepted
**Date**: 2024-01-20
**Deciders**: Platform Team, Operations Team

### Decision
- Shared driver pool across branches
- Priority-based allocation (distance, rating, availability)
- Per-branch driver assignment with capacity limits
- Real-time location tracking (future)

**Allocation Algorithm**:
1. Filter available drivers in branch
2. Score by: distance (50%), rating (30%), current load (20%)
3. Assign highest score
4. Fallback to platform pool if branch empty

### Consequences
- ✅ Optimized driver utilization
- ✅ Faster delivery times
- ✅ Fair distribution
- ❌ Algorithm tuning needed
- ❌ Real-time location dependency

---

## Summary Table

| ADR | Title | Status | Impact |
|-----|-------|--------|--------|
| 001 | Multi-Tenant HMAC Auth | Accepted | High |
| 002 | Cryptographic Envelopes | Accepted | High |
| 003 | Hybrid LLM Router | Accepted | High |
| 004 | Single Partner Account | Accepted | High |
| 005 | Idempotent Webhooks | Accepted | Medium |
| 006 | Network Security | Accepted | High |
| 007 | CORS Hardening | Accepted | Medium |
| 008 | Tauri Desktop App | Accepted | Medium |
| 009 | Key Rotation | Accepted | High |
| 010 | CI/CD Pipeline | Accepted | Medium |
| 011 | Observability | Accepted | Medium |
| 012 | PostgreSQL + Flyway | Accepted | Medium |
| 013 | Offline-First Frontend | Accepted | Medium |
| 014 | WCAG 2.1 AA | Accepted | Low |
| 015 | Driver Pool Allocation | Accepted | Medium |