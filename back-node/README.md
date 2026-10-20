# Back-Node

O Back-Node hospeda a API Spring Boot, autenticação, cadastro/aprovação de negócios, RAG e APIs tenant-scoped. PostgreSQL é a fonte única de verdade para cadastros, tenants, nonces, agentes n8n e integrações de delivery. Arquivos JSON locais não são uma fonte válida para esse estado.

## Instalação

O instalador requer Docker, um `data-conf` emitido pelo Data-Node e acesso ao PostgreSQL/Elasticsearch configurados no envelope:

```bash
./install.sh /caminho/cluster.data-conf
```

Antes de importar, obtenha o fingerprint Ed25519 do Data-Node por um canal
independente do arquivo. Informe-o quando solicitado ou defina
`DATA_NODE_TRUSTED_FINGERPRINT` no ambiente de execução do instalador. A
verificação da assinatura sem esse fingerprint não autentica a identidade do
emissor.

O instalador cria chaves Ed25519 e uma chave AES de 256 bits para cifragem em repouso em `keys/`, com permissões restritas. Também solicita `ADMIN_EMAILS`, `GOOGLE_CLIENT_ID` e URL pública do nó. Configure TLS para endpoints públicos; HTTP só é aceito em `localhost`. Não copie nem versione `.env`, `keys/` ou arquivos `.conf`.

O Full-Node executa o mesmo backend e provisiona as chaves durante `full-node/install.sh`. O n8n é opcional e não é iniciado pelos Compose padrão.

## Cadastro e aprovação

1. O proprietário autentica-se com Google Identity Services. O Back-Node verifica a credencial e emite JWT de sessão de 8 horas para a identidade verificada.
2. A identidade pode registrar e consultar o próprio negócio mesmo antes da liberação geral de acesso. O cadastro recebe `PENDING_APPROVAL`; não há token de negócio nessa etapa.
3. Um administrador autenticado aprova ou rejeita a solicitação.
4. Após aprovação, o proprietário autenticado reapresenta o PIN. A API verifica o PIN usando PBKDF2-HMAC-SHA256 (600.000 iterações), aplica bloqueio após falhas repetidas e emite um envelope `back-conf` AES-256-GCM assinado com Ed25519.
5. O token e o segredo HMAC ficam cifrados no PostgreSQL; o token bruto não é retornado por rotas de status ou aprovação. O proprietário baixa e importa o `back-conf`.

Rotas principais (sob `/api`):

| Método | Rota | Acesso |
|---|---|---|
| `POST` | `/access/verify` | Pública; verifica a credencial Google |
| `POST` | `/business/register` | JWT de identidade verificada |
| `GET` | `/business/my` | JWT; retorna somente o próprio negócio |
| `POST` | `/business/back-conf` | JWT do proprietário + PIN |
| `GET` | `/admin/business/pending` | Administrador |
| `POST` | `/admin/business/{id}/approve` | Administrador |
| `POST` | `/admin/business/{id}/reject` | Administrador |
| `GET` | `/auth/config` | Pública; configuração de GIS e chave pública Ed25519 |

O cliente valida a assinatura do envelope contra a chave pública publicada por HTTPS em `/api/auth/config`, além de validar integridade, versão, validade, parâmetros KDF e tag AES-GCM. O endpoint público precisa apontar para o mesmo Back-Node que emitiu o arquivo. WebSocket tenant não está implementado; o campo correspondente no envelope fica vazio.

## Autenticação e isolamento tenant

As rotas sob `/api/tenant/` exigem os cabeçalhos `X-Tenant-ID`, `X-Tenant-Token`, `X-Timestamp`, `X-Nonce` e `X-Signature`. A assinatura é HMAC-SHA256 de `tenant_id:timestamp:nonce:body`, usando o segredo entregue somente dentro do `back-conf`. A API valida o token contra hash armazenado, limita a diferença de relógio a cinco minutos e persiste o nonce para impedir replay.

Rotas tenant implementadas:

- `POST /api/tenant/rag/search`: busca textual/vetorial sempre filtrada pelo `tenant_id` autenticado.
- `GET|POST|DELETE /api/tenant/agents`: gestão isolada de metadados de agentes.
- `POST /api/tenant/agents/{id}/chat`: verifica a propriedade do agente, consulta somente o RAG do tenant e executa pelo Ollama local.
- `/api/tenant/delivery`: onboarding, configuração/listagem de plataformas, pedidos (`GET|POST /orders`) e estado por tenant.
- O onboarding e detalhes de pedidos são cifrados em repouso com AES-256-GCM; credenciais de plataformas também são cifradas com chave mestra local, não derivada do token do cliente.

O catálogo contém checklists e estrutura de armazenamento, mas não inclui adaptadores comerciais de iFood, 99Food, Rappi, Uber Eats ou Keeta. A rota de sincronização retorna `501 ADAPTER_NOT_CONFIGURED` em vez de afirmar uma sincronização que não ocorreu. URLs de webhook são armazenadas como metadados; não são invocadas pelo chat. Workflows n8n não são provisionados automaticamente. WebSocket tenant ainda não está implementado.

## Fonte de dados e migrações

Flyway aplica `V7__tenant_source_of_truth.sql` após as migrações anteriores. A API requer PostgreSQL configurado pelo `data-conf`; o instalador do Back-Node interrompe antes de subir containers se a conexão não estiver disponível. Os antigos subcomandos CLI que alteravam estado tenant em arquivos JSON foram desativados para evitar divergência da fonte de verdade.

## Desenvolvimento e validação

```bash
cd backend
mvn test
```

O frontend usa as rotas de mesmo host por padrão. Para implantação separada, defina `VITE_BACK_NODE_URL` na compilação e configure CORS/proxy para encaminhar `/api` ao Back-Node, preservando HTTPS e a origem confiável da chave pública.
