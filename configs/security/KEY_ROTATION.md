# 🔄 Política e Protocolo de Rotação de Chaves (Key Rotation)

> **Escopo**: Orientação operacional para chaves Ed25519, tokens de tenant e segredos HMAC.

> **Status:** orientação, não uma capacidade automatizada do runtime. O projeto não implementa o grace period abaixo; não aplique o procedimento sem validar e testar uma implementação apropriada.

---

## 1. Ciclo de Vida e Validade das Chaves

| Tipo de chave | Política de rotação | Situação no runtime |
| :--- | :--- | :--- |
| **Par Ed25519 do Data-Node** | Definir conforme risco e operação | Exportador/importador existentes; rotação e confiança raiz exigem procedimento operacional testado |
| **Par Ed25519 do Back-Node** | Definir conforme risco e operação | Usado para assinar `back-conf`; validar troca da chave pública confiável nos clientes |
| **Token de tenant** | Rotacionar ao suspeitar de exposição e conforme política aprovada | Armazenado como hash no PostgreSQL; procedimento automatizado de rotação não está documentado como suportado |
| **Segredo HMAC** | Rotacionar junto ao token se houver comprometimento | Emitido no envelope e validado pelo backend; coordenar atualização do cliente e revogação |

## Procedimento mínimo antes de rotacionar

1. Identifique a chave afetada, tenants e serviços consumidores sem imprimir o segredo em logs ou tickets.
2. Defina janela de manutenção e canal seguro para emitir/importar novos envelopes.
3. Faça backup cifrado e testado das chaves necessárias para recuperação, com custódia separada do ambiente.
4. Implemente e teste a rotação no backend antes de prometer transição sem indisponibilidade. O runtime atual não documenta aceitação simultânea de token antigo e novo.
5. Emita e valide um novo envelope; confirme operação do proprietário e revogue a credencial anterior.
6. Registre responsáveis e resultado sem registrar valores secretos.

Se houver comprometimento, priorize revogação e contenção, mesmo que isso cause indisponibilidade. Faça um exercício de rotação e recuperação em staging antes de produção.
