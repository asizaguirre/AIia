# Deployment Runbook

## Overview
This runbook covers deployment procedures for AlEx Grid platform components.

## Deployment Targets

| Environment | Branch | Trigger | Approval |
|-------------|--------|---------|----------|
| Staging | `develop` | Auto on push | None |
| Production | `main` | Manual + approval | Required |

## Pre-Deployment Checklist

### All Environments
- [ ] All CI checks pass (lint, test, security)
- [ ] Database migrations reviewed
- [ ] Configuration changes documented
- [ ] Rollback plan prepared
- [ ] Stakeholders notified

### Production Only
- [ ] Staging validation completed
- [ ] E2E tests pass on staging
- [ ] Performance baseline verified
- [ ] Security scan clean
- [ ] Change advisory board approval (if required)

## Deployment Procedures

### Docker Compose

The supported deployment uses the Data-Node and Back-Node Compose projects.
They can run on one host or on separate hosts; there is no active unified
`full-node` Compose target.

#### Data-Node
```bash
cd data-node
docker compose pull
docker compose up -d --build
docker compose ps
```

**Back-Node:**
```bash
cd back-node
docker compose pull
docker compose up -d --build
docker compose ps
```

**Frontend** is built and served independently:
```bash
cd frontend
npm ci
npm run build
```

Alternatively, run `./scripts/deploy.sh install all` and
`./scripts/deploy.sh start` for the supported local workflow.

### Kubernetes Deployment (Future)

```bash
# Apply manifests
kubectl apply -k k8s/overlays/staging
# or
kubectl apply -k k8s/overlays/production

# Wait for rollout
kubectl rollout status deployment/back-node
kubectl rollout status deployment/data-node
kubectl rollout status deployment/frontend
```

## Configuration Management

### Environment Variables

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `SPRING_PROFILES_ACTIVE` | Spring profile | Yes | `production` |
| `DATABASE_URL` | PostgreSQL connection | Yes | - |
| `DATABASE_USERNAME` | DB username | Yes | - |
| `DATABASE_PASSWORD` | DB password | Yes | - |
| `ELASTICSEARCH_URIS` | Elasticsearch URLs | Yes | - |
| `JWT_SECRET` | JWT signing secret | Yes | - |
| `OLLAMA_BASE_URL` | Ollama API endpoint | No | `http://ollama:11434` |
| `GROQ_API_KEY` | Groq API key | No | - |
| `CLAUDE_API_KEY` | Anthropic API key | No | - |

### Secrets Management
- Store secrets in `.env` files (never commit)
- Use Docker secrets in swarm mode
- Use Kubernetes secrets in K8s
- Rotate per key rotation runbook

## Database Migrations

### Automatic (Flyway)
Migrations run automatically on application startup.

### Manual (if needed)
```bash
# Check migration status
docker-compose exec back-node flyway info

# Repair (if checksum mismatch)
docker-compose exec back-node flyway repair

# Baseline (fresh DB)
docker-compose exec back-node flyway baseline
```

## Health Checks

### Service Endpoints
| Service | Health Endpoint | Expected Response |
|---------|----------------|-------------------|
| Back-Node | `/actuator/health` | `{"status":"UP"}` |
| Data-Node | `/actuator/health` | `{"status":"UP"}` |
| Frontend | `/health` | `healthy` |

### Dependency Checks
```bash
# PostgreSQL
pg_isready -h localhost -p 5432

# Elasticsearch
curl -f http://localhost:9200/_cluster/health

# Ollama
curl -f http://localhost:11434/api/tags
```

## Rollback Procedures

### Docker Compose Rollback
```bash
# Tag current version before deploy
docker tag back-node:latest back-node:backup-$(date +%Y%m%d-%H%M%S)

# Rollback
docker-compose down
docker tag back-node:backup-YYYYMMDD-HHMMSS back-node:latest
docker-compose up -d
```

### Database Rollback
```bash
# Flyway undo (requires Flyway Teams)
flyway undo

# Manual: restore from backup
pg_restore -d alex_grid backup.dump
```

## Post-Deployment Verification

### Smoke Tests
```bash
# API health
curl -f https://api.alex-grid.example.com/actuator/health

# Frontend loads
curl -f https://alex-grid.example.com/

# Authentication flow
curl -X POST https://api.alex-grid.example.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test"}'

# Delivery webhook endpoint
curl -X POST https://api.alex-grid.example.com/api/delivery/webhook/ifood \
  -H "Content-Type: application/json" \
  -d '{}'
```

### Monitoring Checks
- [ ] All services UP in Prometheus/Grafana
- [ ] No error rate spike in logs
- [ ] Latency within baseline
- [ ] Business metrics normal (orders, active tenants)

## Incident Response

### Deployment Failure
1. Stop deployment: `docker-compose down` or `kubectl rollout undo`
2. Assess impact
3. Execute rollback procedure
4. Notify stakeholders
5. Create incident report

### Performance Degradation
1. Check resource usage (CPU, memory, disk)
2. Check database connections
3. Check external API latency (Ollama, Groq, delivery partners)
4. Scale horizontally if needed
5. Consider feature flags to reduce load

## Maintenance Windows

| Task | Frequency | Window | Duration |
|------|-----------|--------|----------|
| Security patches | Monthly | Sunday 02:00-04:00 | 30 min |
| Key rotation | Quarterly | Sunday 02:00-04:00 | 1 hour |
| Database maintenance | Monthly | Sunday 03:00-05:00 | 1 hour |
| Log rotation | Weekly | Daily 03:00 | 15 min |

## Contact Information

| Role | Contact | Escalation |
|------|---------|------------|
| Platform Team | platform-team@alex-grid.example.com | Primary |
| On-Call Engineer | oncall@alex-grid.example.com | Secondary |
| Security Team | security@alex-grid.example.com | Security incidents |

## References
- [Key Rotation Runbook](key-rotation.md)
- [Architecture Decisions](../ARCHITECTURE_DECISIONS.md)
- [Operations Guide](../OPERATIONS_GUIDE.md)