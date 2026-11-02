# Incident Response Runbook

## Overview
Standardized incident response procedures for AlEx Grid platform.

## Severity Levels

| Level | Definition | Response Time | Escalation |
|-------|------------|---------------|------------|
| **SEV-1** | Complete outage, data loss, security breach | 15 min | Immediate - Page on-call + management |
| **SEV-2** | Major feature degraded, partial outage | 30 min | Page on-call |
| **SEV-3** | Minor issue, workaround exists | 2 hours | Assign to team |
| **SEV-4** | Cosmetic, low impact | Next business day | Track in backlog |

## Incident Lifecycle

```
DETECT → TRIAGE → RESPOND → RESOLVE → REVIEW
```

### 1. DETECT
- Alert from monitoring (Prometheus, Grafana, logs)
- Customer report
- Automated health check failure

### 2. TRIAGE
- Determine severity (SEV-1 to SEV-4)
- Assign incident commander
- Create incident channel (Slack/Teams)
- Start incident timeline

### 3. RESPOND
- Implement mitigation/workaround
- Communicate status to stakeholders
- Coordinate fix development

### 4. RESOLVE
- Deploy fix
- Verify resolution
- Close incident

### 5. REVIEW
- Post-incident review (within 48 hours)
- Document root cause
- Create action items
- Update runbooks

## Common Incidents & Responses

### Back-Node Down (SEV-1)

**Symptoms:**
- Health check failing
- 5xx errors on API
- No response on port 8080

**Diagnosis:**
```bash
# Check container status
docker-compose ps back-node

# Check logs
docker-compose logs back-node --tail=100

# Check resources
docker stats back-node

# Check dependencies
curl -f http://postgres:5432
curl -f http://elasticsearch:9200/_cluster/health
curl -f http://ollama:11434/api/tags
```

**Mitigation:**
```bash
# Restart service
docker-compose restart back-node

# If OOM, increase memory
docker-compose up -d --scale back-node=2  # If using swarm

# If DB connection issue
docker-compose restart postgres
```

**Resolution:**
- Fix root cause (code, config, resource)
- Deploy fix
- Verify health

### Data-Node Down (SEV-1)

**Symptoms:**
- Health check failing
- Encryption/decryption failures in Back-Node logs
- `data-conf` verification errors

**Diagnosis:**
```bash
docker-compose ps data-node
docker-compose logs data-node --tail=100
docker stats data-node
```

**Mitigation:**
```bash
docker-compose restart data-node

# Verify keys accessible
ls -la data-node/keys/
```

### Frontend Down (SEV-2)

**Symptoms:**
- Nginx returning 5xx
- Static assets not loading
- SPA routing broken

**Diagnosis:**
```bash
docker-compose ps frontend
docker-compose logs frontend --tail=50
curl -f http://localhost/health
```

**Mitigation:**
```bash
docker-compose restart frontend
# Or rebuild
docker-compose up -d --build frontend
```

### Database Issues (SEV-1/SEV-2)

**Symptoms:**
- Connection pool exhausted
- Slow queries
- Migration failures
- Disk full

**Diagnosis:**
```bash
# Check connections
docker-compose exec postgres psql -U alex -c "SELECT count(*) FROM pg_stat_activity;"

# Check locks
docker-compose exec postgres psql -U alex -c "SELECT * FROM pg_locks WHERE NOT granted;"

# Check disk
df -h /var/lib/postgresql/data

# Check slow queries
docker-compose exec postgres psql -U alex -c "SELECT * FROM pg_stat_statements ORDER BY mean_time DESC LIMIT 10;"
```

**Mitigation:**
```bash
# Kill long-running queries
docker-compose exec postgres psql -U alex -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'active' AND now() - query_start > interval '5 minutes';"

# Increase connection pool
# Edit application.yml: spring.datasource.hikari.maximum-pool-size

# Add read replica (long-term)
```

### Elasticsearch Issues (SEV-2)

**Symptoms:**
- Cluster health RED/YELLOW
- Search not working
- Indexing failures

**Diagnosis:**
```bash
curl -f http://localhost:9200/_cluster/health?pretty
curl -f http://localhost:9200/_cat/indices?v
curl -f http://localhost:9200/_cat/shards?v
```

**Mitigation:**
```bash
# Restart Elasticsearch
docker-compose restart elasticsearch

# Force shard allocation
curl -X POST "localhost:9200/_cluster/reroute" -H 'Content-Type: application/json' -d'
{
  "commands": [
    { "allocate_replica": { "index": "index-name", "shard": 0, "node": "node-name", "accept_data_loss": true } }
  ]
}'
```

### Ollama/LLM Issues (SEV-2)

**Symptoms:**
- AI features not working
- Timeout errors
- Model not found

**Diagnosis:**
```bash
curl -f http://ollama:11434/api/tags
curl -f http://ollama:11434/api/ps
docker-compose logs ollama --tail=50
```

**Mitigation:**
```bash
# Pull model if missing
docker-compose exec ollama ollama pull llama3.1:8b

# Restart Ollama
docker-compose restart ollama

# Fallback to Groq (automatic via LlmRouterService)
```

### Delivery Webhook Failures (SEV-2)

**Symptoms:**
- Orders not syncing
- Webhook retries exhausted
- Idempotency conflicts

**Diagnosis:**
```bash
# Check webhook events table
docker-compose exec postgres psql -U alex -c "SELECT * FROM delivery_webhook_events WHERE status = 'failed' ORDER BY created_at DESC LIMIT 20;"

# Check specific partner
docker-compose logs back-node | grep -i "ifood\|uber\|99food"
```

**Mitigation:**
```bash
# Retry failed webhooks
docker-compose exec postgres psql -U alex -c "UPDATE delivery_webhook_events SET status = 'pending', retry_count = 0 WHERE status = 'failed' AND created_at > NOW() - INTERVAL '24 hours';"

# Check partner API status
# iFood: https://status.ifood.com.br
# Uber Eats: https://status.uber.com
```

### Security Incident (SEV-1)

**Types:**
- Unauthorized access
- Data breach
- Credential compromise
- DDoS attack

**Immediate Actions:**
1. **Isolate**: Block suspicious IPs, revoke compromised tokens
2. **Assess**: Determine scope of compromise
3. **Contain**: Rotate affected keys (see key-rotation runbook)
4. **Investigate**: Check audit logs, access logs
5. **Notify**: Legal, compliance, affected tenants

**Key Rotation Emergency:**
```bash
# Rotate all keys immediately
./scripts/key-rotate.sh rotate-all --transition-days 1 --force

# Notify all tenants
./scripts/key-rotate.sh notify-tenants --tenant-webhook-url https://tenant.example.com/webhook
```

## Communication Templates

### Internal Alert (Slack)
```
🚨 INCIDENT [SEV-X]: <Title>
**Impact**: <Description>
**Status**: Investigating / Mitigating / Resolved
**Commander**: @username
**Channel**: #incident-<id>
**Started**: <timestamp>
```

### Customer Communication
```
Subject: [AlEx Grid] Service Disruption - <Service>

We are experiencing an issue with <service> that may impact <functionality>.
Our team is investigating and working on a resolution.

**Impact**: <Specific impact>
**Workaround**: <If available>
**ETA**: <Estimated time>

We will provide updates every 30 minutes.
Status page: https://status.alex-grid.example.com
```

### Post-Incident Report Template
```markdown
# Incident Report: INC-<ID>

## Summary
- **Date**: YYYY-MM-DD
- **Duration**: X hours Y minutes
- **Severity**: SEV-X
- **Services Affected**: <list>

## Timeline
- HH:MM - Detection
- HH:MM - Triage complete
- HH:MM - Mitigation deployed
- HH:MM - Resolution deployed
- HH:MM - Verified resolved

## Root Cause
<Technical root cause analysis>

## Impact
- <Number> tenants affected
- <Number> orders delayed
- <Description of user impact>

## Action Items
- [ ] <Action> - Owner - Due date
- [ ] <Action> - Owner - Due date

## Lessons Learned
<What went well, what didn't, what to improve>
```

## Escalation Contacts

| Role | Contact | Availability |
|------|---------|--------------|
| On-Call Engineer | oncall@alex-grid.example.com | 24/7 |
| Platform Lead | platform-lead@alex-grid.example.com | Business hours |
| Engineering Manager | eng-manager@alex-grid.example.com | Business hours |
| Security Team | security@alex-grid.example.com | 24/7 for security |
| Legal/Compliance | legal@alex-grid.example.com | Business hours |

## Tools & Access

| Tool | Purpose | Access |
|------|---------|--------|
| Grafana | Metrics & dashboards | All engineers |
| Loki | Log aggregation | All engineers |
| Tempo | Distributed tracing | All engineers |
| PagerDuty | Alerting & on-call | On-call rotation |
| StatusPage | Customer communication | Platform team |
| GitHub | Code & deployments | All engineers |

## Post-Incident Process

1. **Within 1 hour**: Incident closed, initial notes saved
2. **Within 24 hours**: Post-incident review scheduled
3. **Within 48 hours**: Post-incident review completed
4. **Within 1 week**: Action items implemented or tracked
5. **Monthly**: Incident trend analysis

## References
- [Deployment Runbook](deployment.md)
- [Key Rotation Runbook](key-rotation.md)
- [Architecture Decisions](../ARCHITECTURE_DECISIONS.md)