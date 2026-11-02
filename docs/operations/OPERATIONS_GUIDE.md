# Operations Guide

## System Overview

AlEx Grid is a multi-tenant delivery platform with three core components:

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Frontend      │────▶│   Back-Node     │────▶│   Data-Node     │
│   (React/Tauri) │     │   (Spring Boot) │     │   (Spring Boot) │
└─────────────────┘     └─────────────────┘     └─────────────────┘
         │                       │                       │
         ▼                       ▼                       ▼
   ┌─────────┐             ┌─────────────┐         ┌──────────┐
   │ Nginx   │             │ PostgreSQL  │         │ Encrypt  │
   │ Reverse │             │ Elasticsearch│        │ Keys     │
   │ Proxy   │             │   Ollama    │         │          │
   └─────────┘             │   Groq API  │         └──────────┘
                           └─────────────┘
```

## Service Details

### Frontend
- **Technology**: React 18, TypeScript, Vite, Tauri
- **Port**: 80 (nginx), 8080 (dev), 4173 (preview)
- **Health**: `/health`
- **Config**: `nginx.conf`, `.env` (VITE_API_URL)

### Back-Node
- **Technology**: Spring Boot 3.5, Java 21
- **Port**: 8080 (container), 8081 (host API), 3001 (gateway host default)
- **Health**: `/actuator/health`
- **Metrics**: `/actuator/prometheus`
- **Config**: `application.yml`, `.env`

### Data-Node
- **Technology**: PostgreSQL 16, Elasticsearch 8, Logstash
- **Ports**: 5432 (PostgreSQL), 9200 (Elasticsearch)
- **Health**: Docker health checks (`docker compose ps`)
- **Config**: `data-node/docker-compose.yml`, `.env`, service configs

### Supporting Services
| Service | Port | Purpose |
|---------|------|---------|
| PostgreSQL | 5432 | Primary database |
| Elasticsearch | 9200 | Search & analytics |
| Ollama | 11434 | Local LLM inference |
| Nginx | 80/443 | Reverse proxy, SSL termination |

## Daily Operations

### Morning Checklist (09:00)
- [ ] Check Grafana dashboards (all services green)
- [ ] Review overnight alerts
- [ ] Verify backup completion
- [ ] Check disk space on all nodes
- [ ] Review error rates in logs

### Evening Checklist (18:00)
- [ ] Verify deployment status (if any)
- [ ] Check resource utilization trends
- [ ] Confirm log rotation completed
- [ ] Review security alerts

### Weekly Tasks
- [ ] Review capacity planning metrics
- [ ] Check for security updates
- [ ] Verify disaster recovery procedures
- [ ] Update documentation if needed

### Monthly Tasks
- [ ] Apply OS/security patches
- [ ] Rotate keys (per key rotation runbook)
- [ ] Database maintenance (vacuum, analyze)
- [ ] Review and update runbooks
- [ ] Capacity planning review

## Monitoring & Alerting

### Key Dashboards
- **System Overview**: All services health, request rates, error rates
- **Backend Performance**: Latency percentiles, throughput, JVM metrics
- **Database**: Connections, query performance, replication lag
- **Business**: Active tenants, orders/minute, delivery success rate
- **Security**: Failed auth attempts, webhook failures, key rotation status

### Critical Alerts
| Alert | Condition | Severity | Action |
|-------|-----------|----------|--------|
| ServiceDown | Health check failing > 1m | SEV-1 | Page on-call |
| HighErrorRate | 5xx > 5% for 5m | SEV-2 | Investigate |
| DatabaseConnections | > 80% pool used | SEV-2 | Scale or optimize |
| DiskSpace | > 85% used | SEV-2 | Cleanup or expand |
| KeyExpiring | < 14 days | SEV-3 | Schedule rotation |
| WebhookFailures | > 10% failed | SEV-2 | Check partner status |

## Common Operational Tasks

### Restart a Service
```bash
# Back-Node
cd back-node && docker-compose restart back-node

# Data-Node
cd data-node && docker-compose restart data-node

# Frontend
cd frontend && docker-compose restart frontend

# All active services (distributed Compose projects)
./scripts/deploy.sh stop
./scripts/deploy.sh start
```

### View Logs
```bash
# Follow logs
docker-compose logs -f back-node

# Last 100 lines
docker-compose logs --tail=100 back-node

# Filter by level
docker-compose logs back-node | grep ERROR
```

### Scale Services (Docker Swarm)
```bash
# Scale back-node to 3 replicas
docker-compose up -d --scale back-node=3

# Scale down
docker-compose up -d --scale back-node=1
```

### Database Operations
```bash
# Connect to PostgreSQL
docker-compose exec postgres psql -U alex -d alex_grid

# Run migration manually
docker-compose exec back-node java -jar app.jar flyway:migrate

# Backup
docker-compose exec postgres pg_dump -U alex alex_grid > backup_$(date +%Y%m%d).sql

# Restore
docker-compose exec -T postgres psql -U alex alex_grid < backup_20240115.sql
```

### Elasticsearch Operations
```bash
# Cluster health
curl -s http://localhost:9200/_cluster/health?pretty

# List indices
curl -s http://localhost:9200/_cat/indices?v

# Force merge (optimize)
curl -X POST "localhost:9200/_forcemerge?max_num_segments=1"

# Clear cache
curl -X POST "localhost:9200/_cache/clear"
```

### Ollama Operations
```bash
# List models
curl -s http://localhost:11434/api/tags

# Pull model
curl -X POST http://localhost:11434/api/pull -d '{"name":"llama3.1:8b"}'

# Check running models
curl -s http://localhost:11434/api/ps

# Restart Ollama
docker-compose restart ollama
```

### Key Management
```bash
# Check key status
./scripts/key-rotate.sh list

# Rotate keys (with 14-day transition)
./scripts/key-rotate.sh rotate-all --transition-days 14

# Emergency rollback
./scripts/key-rotate.sh rollback rot_20240115_120000

# Cleanup expired
./scripts/key-rotate.sh cleanup
```

## Troubleshooting Guide

### High Latency
1. Check JVM GC metrics (G1GC pause times)
2. Check database query performance
3. Check external API latency (Ollama, Groq, delivery partners)
4. Check network (docker network, nginx upstream)
5. Consider scaling horizontally

### Memory Issues
```bash
# Check container memory
docker stats --no-stream

# Check JVM heap
curl -s http://localhost:8081/actuator/metrics/jvm.memory.used | jq

# Increase heap (in docker-compose.yml)
environment:
  - JAVA_OPTS=-Xmx2g -XX:MaxRAMPercentage=75.0
```

### Database Connection Exhaustion
1. Check connection pool settings
2. Look for connection leaks (long-running transactions)
3. Increase pool size: `spring.datasource.hikari.maximum-pool-size`
4. Check for stuck queries: `pg_stat_activity`

### Webhook Processing Delays
1. Check `delivery_webhook_events` table for backlog
2. Verify partner API status
3. Check idempotency conflicts
4. Increase processing concurrency if needed

### TLS/SSL Issues
```bash
# Check certificate expiry
openssl x509 -in /etc/nginx/certs/cert.pem -text -noout | grep "Not After"

# Renew Let's Encrypt
certbot renew --nginx

# Test SSL
openssl s_client -connect api.alex-grid.example.com:443 -servername api.alex-grid.example.com
```

## Backup & Disaster Recovery

### Backup Schedule
| Data | Frequency | Retention | Location |
|------|-----------|-----------|----------|
| PostgreSQL | Daily 02:00 | 30 days | S3/MinIO |
| Elasticsearch | Daily 03:00 | 7 days | S3/MinIO |
| Keys/Configs | On change | 90 days | Git/Vault |
| Application logs | Continuous | 90 days | Loki |

### Recovery Procedures

#### Full System Recovery
1. Provision new infrastructure
2. Restore PostgreSQL from latest backup
3. Restore Elasticsearch snapshots
4. Deploy application containers
5. Verify health checks
6. Update DNS

#### Partial Recovery (Single Service)
```bash
# Back-Node recovery
docker-compose down back-node
docker-compose pull back-node
docker-compose up -d back-node
# Wait for Flyway migrations
# Verify health
```

#### Data Corruption Recovery
1. Identify corruption scope
2. Restore from last known good backup
3. Replay transactions from WAL (if available)
4. Verify data integrity
5. Monitor for anomalies

## Security Operations

### Certificate Management
- Monitor expiry (alert at 30 days)
- Auto-renew via certbot/Let's Encrypt
- Store in Docker secrets or Kubernetes secrets
- Rotate annually or on compromise

### Secret Rotation
- JWT Secret: 90 days (see key rotation runbook)
- Database passwords: 90 days
- Delivery partner credentials: Per partner policy
- API keys: 90 days or on compromise

### Vulnerability Management
- Weekly: Trivy container scans
- Monthly: Dependency check (OWASP)
- On CVE: Assess impact, patch within SLA
  - Critical: 24 hours
  - High: 72 hours
  - Medium: 2 weeks
  - Low: Next release

## Capacity Planning

### Current Baseline (per tenant)
| Resource | Baseline | Scale Trigger |
|----------|----------|---------------|
| Back-Node CPU | 500m | > 70% sustained |
| Back-Node Memory | 1Gi | > 80% sustained |
| Data-Node CPU | 250m | > 70% sustained |
| Data-Node Memory | 512Mi | > 80% sustained |
| PostgreSQL | 2 vCPU, 4GiB | > 70% CPU, > 80% mem |
| Elasticsearch | 2 vCPU, 4GiB | > 70% CPU, > 80% mem |

### Scaling Triggers
- **Horizontal**: CPU > 70% for 10 min, or request latency p99 > 2s
- **Vertical**: Memory > 80% sustained
- **Database**: Connections > 80%, or query latency p99 > 500ms

## Deployment Procedures

See [Deployment Runbook](RUNBOOKS/deployment.md)

## Incident Response

See [Incident Response Runbook](RUNBOOKS/incident-response.md)

## Key Rotation

See [Key Rotation Runbook](RUNBOOKS/key-rotation.md)

## Configuration Reference

### Back-Node application.yml (Key Sections)
```yaml
server:
  port: 8080
  address: 127.0.0.1  # Bind to localhost only

spring:
  datasource:
    hikari:
      maximum-pool-size: 20
      minimum-idle: 5
  flyway:
    enabled: true
  elasticsearch:
    uris: http://elasticsearch:9200

app:
  cors:
    allowed-origins:
      - https://app.alex-grid.example.com
      - https://admin.alex-grid.example.com
  llm:
    router:
      ollama-url: http://ollama:11434
      groq-api-key: ${GROQ_API_KEY}
      claude-api-key: ${CLAUDE_API_KEY}
```

### Environment Variables (.env)
```bash
# Required
SPRING_PROFILES_ACTIVE=production
DATABASE_URL=jdbc:postgresql://postgres:5432/alex_grid
DATABASE_USERNAME=alex
DATABASE_PASSWORD=secure_password
ELASTICSEARCH_URIS=http://elasticsearch:9200
JWT_SECRET=base64_encoded_64_char_secret

# Optional
OLLAMA_BASE_URL=http://ollama:11434
GROQ_API_KEY=gsk_xxx
CLAUDE_API_KEY=sk-ant-xxx
BIND_ADDRESS=127.0.0.1  # Change to 0.0.0.0 for public exposure
```

## Useful Commands Quick Reference

```bash
# System status
docker-compose ps
docker stats --no-stream

# Health checks
curl -f http://localhost:8081/actuator/health
curl -f http://localhost/health
docker compose -f data-node/docker-compose.yml ps

# Logs
docker-compose logs -f --tail=100 back-node

# Database
docker-compose exec postgres psql -U alex -d alex_grid

# Key rotation
./scripts/key-rotate.sh list
./scripts/key-rotate.sh rotate-all --dry-run

# Cleanup
docker system prune -f
docker volume prune -f
```

## Contact & Escalation

| Issue Type | Primary | Secondary |
|------------|---------|-----------|
| Platform/Infra | Platform Team | On-Call Engineer |
| Application Bugs | Backend Team | Platform Team |
| Frontend Issues | Frontend Team | Platform Team |
| Security | Security Team | Platform Lead |
| Data/Database | Platform Team | DBA (if available) |
| Delivery Partners | Operations Team | Platform Team |

---
*Last Updated: 2024-01-30*
*Version: 2.0*