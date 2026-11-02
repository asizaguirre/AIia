# Key Rotation Runbook

## Overview
This runbook covers the rotation of cryptographic keys used in the AlEx Grid platform.

## Key Types

| Key | Purpose | Algorithm | Rotation Frequency |
|-----|---------|-----------|-------------------|
| Data-Node Ed25519 | data-conf signing/verification | Ed25519 | 90 days |
| Back-Node Ed25519 | back-conf signing/verification | Ed25519 | 90 days |
| Tenant Credentials | AES-256-GCM for delivery credentials | AES-256 | 90 days |
| JWT Secret | JWT token signing | HS256 | 90 days |

## Standard Rotation Procedure

### 1. Pre-Rotation Checklist
- [ ] Verify current key status: `./scripts/key-rotate.sh list`
- [ ] Confirm transition period (default: 7 days)
- [ ] Notify stakeholders of upcoming rotation
- [ ] Ensure backup storage has capacity
- [ ] Verify webhook endpoints for tenant notifications

### 2. Execute Rotation

#### Rotate All Keys (Recommended)
```bash
./scripts/key-rotate.sh rotate-all --transition-days 14
```

#### Rotate Individual Keys
```bash
# Data-Node keys
./scripts/key-rotate.sh rotate-data-node --transition-days 14

# Back-Node keys
./scripts/key-rotate.sh rotate-back-node --transition-days 14

# Tenant credentials key
./scripts/key-rotate.sh rotate-tenant-credentials --transition-days 14

# JWT secret
./scripts/key-rotate.sh rotate-jwt-secret --transition-days 14
```

### 3. Dry Run (Test First)
```bash
./scripts/key-rotate.sh rotate-all --dry-run
```

### 4. Post-Rotation Verification
- [ ] Verify new keys are active: `./scripts/key-rotate.sh list`
- [ ] Check manifest files in `.key-rotation/`
- [ ] Verify tenant notifications sent (check logs)
- [ ] Monitor application logs for errors
- [ ] Validate data-conf/back-conf envelopes still work

### 5. Transition Period
During the transition period (default 7 days):
- Old keys remain valid for verification
- New keys used for signing
- Monitor for any verification failures

### 6. Cleanup
After transition period ends:
```bash
./scripts/key-rotate.sh cleanup
```

## Emergency Rollback

If issues detected during transition:

```bash
# List available rotations
./scripts/key-rotate.sh list

# Rollback specific rotation
./scripts/key-rotate.sh rollback rot_20240115_120000
```

Rollback restores the previous key from backup and updates manifest status.

## Tenant Credentials Key Rotation - Special Handling

**⚠️ CRITICAL**: Rotating the tenant credentials key requires re-encryption of ALL stored delivery credentials.

### Procedure:
1. Rotate key: `./scripts/key-rotate.sh rotate-tenant-credentials`
2. Run credential migration script (to be created)
3. Verify all tenants can still access delivery APIs
4. Monitor for decryption errors in logs

## JWT Secret Rotation - Special Handling

**⚠️ CRITICAL**: Rotating JWT secret invalidates ALL active sessions.

### Procedure:
1. Rotate secret: `./scripts/key-rotate.sh rotate-jwt-secret`
2. Users will need to re-authenticate after transition period
3. Consider scheduling during low-traffic period
4. Communicate to users in advance

## Monitoring & Alerts

### Key Expiration Alerts
Set up monitoring for:
- Key age > 80 days (warning)
- Key age > 90 days (critical)
- Transition period ending in 24h

### Verification Failure Alerts
Monitor logs for:
- `data-conf verification failed`
- `back-conf verification failed`
- `JWT validation failed`
- `AES decryption failed`

## Troubleshooting

### Issue: Verification failures after rotation
**Cause**: Old key not in transition period or transition period ended
**Fix**: Check transition period, extend if needed, or rollback

### Issue: Tenant notifications not delivered
**Cause**: Webhook URL misconfigured or endpoint down
**Fix**: Verify webhook URL, check endpoint health, retry notification

### Issue: Backup files missing
**Cause**: Cleanup ran prematurely or disk issue
**Fix**: Check `.key-rotation/` directory, restore from system backup if needed

## Automation

### Scheduled Rotation (Cron)
Add to crontab for automatic rotation:
```bash
# Rotate all keys every 90 days at 2 AM on the 1st
0 2 1 */3 * /home/alam/workspace/AIia-main/scripts/key-rotate.sh rotate-all --transition-days 14

# Cleanup expired keys daily at 3 AM
0 3 * * * /home/alam/workspace/AIia-main/scripts/key-rotate.sh cleanup
```

### CI/CD Integration
The CI/CD pipeline includes key rotation validation in the security stage.

## References
- [Key Rotation Script](../scripts/key-rotate.sh)
- [Architecture Decision: Key Management](../ARCHITECTURE_DECISIONS.md#key-management)
- [Data-Conf Specification](../../data-node/config/schemas/data-conf.schema.json)