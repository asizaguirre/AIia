# AlEx Grid - Admin Portal & Port Optimization Plan

## Integração obrigatória no painel administrativo existente

Não criar um segundo portal, outra rota de login ou uma autenticação Google
duplicada. O usuário `ADMIN_EMAILS` já autenticado deve continuar entrando no
painel administrativo existente (`AdminApprovalsView`). A administração da
infraestrutura deve ficar dentro desse mesmo painel, na aba **Administração**,
entre **Loja de Testes** e **Pendentes**. Dentro dela, usar seções para
**Infraestrutura** e **Visão Global**, reutilizando `AdminPortalView`,
`SuperAdminDashboardView` e os fluxos de aprovação existentes.

Os links antigos de infraestrutura e dashboard global devem abrir a mesma
página unificada, selecionando a seção correspondente. Não remover nem duplicar
aprovações de negócios/matriz, cadastro da loja de testes, auditoria ou
observabilidade já existentes.

### Regra de funcionalidade

Primeira entrega funcional: `GET /health`, `GET /services`, `GET /ports`,
`POST /ports/check` e `GET /metrics` existem no Back-Node e verificam a sessão
administrativa no servidor. A interface mostra probes reais das dependências,
métricas do processo JVM e os mapeamentos de portas recebidos do Compose.
Desligado/indisponível é apresentado como tal; não se usam dados simulados. A
varredura de processos do host e métricas de host/rede ainda não estão
disponíveis dentro do container.

As demais rotas de gestão listadas abaixo ainda não existem. Não apresentar
uma ação como funcional enquanto sua rota não existir, não validar autorização
administrativa no servidor e não executar a operação real com resultado
verificável. Erros de API devem ser apresentados na interface; não substituir
falhas por dados simulados ou estados de sucesso.

Antes de habilitar controle de containers, rebuild, alteração de ambiente,
backup ou restore, implementar um executor de infraestrutura com operações
allowlist, autenticação administrativa verificada pelo Back-Node e auditoria
de usuário/ação/resultado. Não aceitar comandos, caminhos, nomes de serviço ou
configuração arbitrários do cliente. Manter a API administrativa acessível
somente por loopback ou VPN confiável; não montar o socket Docker diretamente
no backend sem uma camada de privilégio mínimo. Se o mecanismo seguro para uma
operação ainda não estiver implantado, desabilitar o controle e indicar o
requisito na tela.

### Instrução de implementação

> Integre a administração completa de infraestrutura ao painel administrativo
> existente. Não crie outro portal, outra página de login nem autenticação
> Google duplicada. Adicione a aba Administração entre Loja de Testes e
> Pendentes e reúna nela a infraestrutura e a visão global, reutilizando as
> telas, serviços e fluxos existentes. Implemente e valide as APIs necessárias
> no Back-Node; controles devem realizar operações reais, ser autorizados no
> servidor apenas para administradores, registrar auditoria e nunca aceitar
> comandos arbitrários. Preserve o login Google e os fluxos administrativos
> atuais. Atualize esta documentação e os testes. Não declare como funcional
> qualquer ação sem endpoint implementado e validação de ponta a ponta.

## Current Port Architecture (Before)

| Service | Port | Scope | Notes |
|---------|------|-------|-------|
| Frontend (Vite) | 3000 | Host | Dev server only |
| Back-Node API | 8080 | Container | Internal only |
| Gateway (Nginx) | 3001 | Host | Main entry point |
| Gateway → API | 8080 | Container | Proxy pass |
| Ollama | 11434 | Host+Container | Exposed via gateway |
| n8n | 5678 | Host | Bound to 127.0.0.1 |
| PostgreSQL | 5432 | Host+Container | Data-Node |
| Elasticsearch | 9200 | Host+Container | Data-Node |

**Issues**: Multiple nodes using same ports, no central port registry, no web management UI, deploy.sh is CLI-only.

---

## Optimized Port Architecture (After)

### Single-Node Deployment (Full-Node / All-in-One)
| Service | Port | Bind IP | Description |
|---------|------|---------|-------------|
| **Admin Portal** | **8080** | 127.0.0.1 | Main web UI (React + API) |
| **API Gateway** | **8443** | 127.0.0.1 | HTTPS API entry (TLS termination) |
| **Public API** | **8081** | 0.0.0.0 | HTTP API for external access |
| **Ollama** | **11434** | 127.0.0.1 | LLM inference |
| **n8n** | **5678** | 127.0.0.1 | Workflow automation |
| **PostgreSQL** | **5432** | 127.0.0.1 | Primary database |
| **Elasticsearch** | **9200** | 127.0.0.1 | Vector search |
| **Prometheus** | **9090** | 127.0.0.1 | Metrics |
| **Grafana** | **3001** | 127.0.0.1 | Dashboards |
| **Loki** | **3100** | 127.0.0.1 | Log aggregation |
| **Portainer** | **9443** | 127.0.0.1 | Docker management UI |

### Distributed Deployment (Data-Node + Back-Node)
| Node | Service | Port | Bind IP |
|------|---------|------|---------|
| **Data-Node** | PostgreSQL | 5432 | 127.0.0.1 |
| **Data-Node** | Elasticsearch | 9200 | 127.0.0.1 |
| **Data-Node** | Logstash | 5044 | 127.0.0.1 |
| **Back-Node** | Admin Portal | 8080 | 127.0.0.1 |
| **Back-Node** | API Gateway | 8443 | 127.0.0.1 |
| **Back-Node** | Public API | 8081 | 0.0.0.0 |
| **Back-Node** | Ollama | 11434 | 127.0.0.1 |
| **Back-Node** | n8n | 5678 | 127.0.0.1 |
| **Frontend** | Vite Dev | 5173 | 127.0.0.1 |

---

## Admin Portal Features

### 1. Dashboard (Landing Page)
- System health overview (all services status)
- Real-time metrics (CPU, Memory, Disk, Network)
- Active alerts/notifications
- Quick actions (start/stop/restart all)

### 2. Service Management
- **Container Grid**: Visual status of all containers
- **Actions**: Start, Stop, Restart, Rebuild, View Logs
- **Health Checks**: Per-service health endpoints
- **Resource Usage**: CPU/Memory per container

### 3. Port Management
- **Port Registry**: Visual map of all ports
- **Conflict Detection**: Real-time port conflict scanner
- **Port Reconfiguration**: Change ports via UI (updates .env + docker-compose)
- **Reservation System**: Reserve ports for future services

### 4. Deployment Manager
- **Topology Selector**: Full-Node vs Distributed
- **Install Wizard**: Step-by-step guided installation
- **Environment Manager**: Edit .env files with validation
- **Backup/Restore**: One-click backup of all data volumes
- **Update Manager**: Pull latest images, rebuild, rolling updates

### 5. Observability
- **Logs Viewer**: Real-time logs with filtering (by service, level, search)
- **Metrics Dashboard**: Pre-built Grafana dashboards embedded
- **Trace Viewer**: Distributed tracing (future)
- **Alert Manager**: Configure notification rules

### 6. Security & Access
- **Google OAuth**: Admin login via Google (existing)
- **Role-Based Access**: SUPER_ADMIN, ADMIN, OPERATOR
- **Audit Log**: All admin actions logged
- **API Key Management**: Generate/revoke service tokens

### 7. Multi-Tenant Management (Existing)
- Business approvals
- Matriz approvals
- Tenant provisioning
- Branch management

---

## Technical Implementation

### Backend: New AdminPortalController
```
/api/admin/portal/
├── GET    /health              → System health summary
├── GET    /services            → List all services with status
├── POST   /services/{id}/start
├── POST   /services/{id}/stop
├── POST   /services/{id}/restart
├── POST   /services/{id}/rebuild
├── GET    /services/{id}/logs
├── GET    /ports               → Port registry
├── POST   /ports/check         → Check conflicts
├── PUT    /ports/{port}        → Reconfigure port
├── GET    /deploy/status       → Deployment status
├── POST   /deploy/install      → Run installation
├── POST   /deploy/backup       → Create backup
├── POST   /deploy/restore      → Restore backup
├── GET    /config              → Current .env config
├── PUT    /config              → Update .env config
├── GET    /metrics             → System metrics
├── GET    /audit-logs          → Admin audit trail
```

### Frontend: New AdminPortalView
- React + TypeScript + Tailwind (consistent with existing)
- Real-time updates via WebSocket or polling
- Responsive design (mobile-friendly)
- Dark mode support
- Integrated with existing GoogleAuthService

### Docker Integration
- Use Docker Engine API (unix socket) or `docker compose` CLI via exec
- For security: dedicated docker socket proxy (tecnativa/docker-socket-proxy)
- Or: shell out to `docker compose` commands (simpler, matches existing deploy.sh)

---

## File Changes Required

### Backend (Java)
1. `AdminPortalController.java` - New REST controller
2. `DockerService.java` - Service for Docker operations
3. `PortRegistryService.java` - Port management
4. `DeploymentService.java` - Installation/backup/restore
5. `SystemMetricsService.java` - Metrics collection
6. Update `ApiAuthenticationFilter` - Add admin portal endpoints

### Frontend (React/TypeScript)
1. `AdminPortalView.tsx` - Main portal view
2. `components/` - Reusable UI components
3. `hooks/` - Custom hooks for portal data
4. `services/` - API client for portal endpoints
5. Update `App.tsx` - Add portal route for admins
6. Update `Navbar.tsx` - Add portal link for admins

### Infrastructure
1. `docker-compose.admin.yml` - Admin portal services
2. Update nginx configs for new ports
3. Update `.env.example` files
4. Update `deploy.sh` - Integrate with portal

### Configuration
1. Port allocation constants
2. Service definitions registry
3. Health check endpoints mapping

---

## Security Considerations

1. **Admin Portal ONLY on 127.0.0.1** (or VPN/Tailscale)
2. **Google OAuth required** - no local auth
3. **Role-based**: Only ADMIN_EMAILS can access
4. **Audit logging**: Every action logged with user, timestamp, result
5. **Rate limiting**: On all mutating endpoints
6. **CSRF protection**: Double-submit cookie pattern
7. **Content Security Policy**: Strict headers

---

## Migration Path

1. **Phase 1**: Add backend endpoints (non-breaking)
2. **Phase 2**: Build frontend portal view
3. **Phase 3**: Integrate with existing deploy.sh
4. **Phase 4**: Update all docker-compose files with new ports
5. **Phase 5**: Update documentation and install scripts
6. **Phase 6**: Testing and rollout