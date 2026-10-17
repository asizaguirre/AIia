# 🔄 Política e Protocolo de Rotação de Chaves (Key Rotation)

> **Documento de Conformidade**: AlEx Grid Security Compliance (AGSC-SEC-005)
> **Escopo**: Rotação de Chaves Assimétricas Ed25519, Tokens de Tenant e Segredos HMAC

> **Status**: Este documento define orientação operacional. O workspace não automatiza os períodos de validade nem o procedimento de grace period descrito abaixo; valide o suporte do runtime antes de aplicar uma rotação em produção.

---

## 1. Ciclo de Vida e Validade das Chaves

| Tipo de Chave | Periodicidade de Rotação | Mecanismo de Revogação | Impacto de Indisponibilidade |
| :--- | :--- | :--- | :--- |
| **Par Ed25519 do Data-Node** | 12 a 24 meses | Emissão de novo `cluster.data-conf` | Requer reinício do Back-Node com nova importação |
| **Par Ed25519 do Back-Node** | 12 meses | Re-assinatura de novos `.back-conf` | Nulo (Frontend valida chave pública do emissor embutida) |
| **Tenant Token (`tk_live_...`)** | 6 a 12 meses (ou sob suspeita) | Atualização no `tenants_registry.json` | Requer nova exportação e importação do `.back-conf` |
| **HMAC Secret (`hmac_sec_...`)** | 6 a 12 meses | Atualização simultânea com o Token | Requisições com segredo antigo rejeitadas |

---

## 2. Protocolo de Rotação Sem Parada Operacional (Grace Period)

Para rotacionar o token de um tenant sem derrubar operações de delivery em andamento:
1. **Geração de Novo Token com Chave Secundária**:
   O Back-Node registra no `tenants_registry.json` a chave antiga como `previous_token` com uma janela de carência (`grace_period_hours: 48`).
2. **Emissão do Novo `.back-conf`**:
   O administrador emite o novo arquivo criptografado com o PIN do lojista.
3. **Aceitação Híbrida**:
   Durante 48 horas, o filtro de autenticação stateless (`RequestSigner`) aceita tanto requisições assinadas com a chave anterior quanto com a nova.
4. **Desativação Final**:
   Após o lojista importar o novo `.back-conf` no terminal ou após 48h, a chave anterior é revogada permanentemente.
