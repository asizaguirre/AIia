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

O Full-Node antigo está arquivado e não é suportado pelos scripts ativos. O
n8n local do Back-Node é provisionado pelo Compose, com interface publicada
somente em `127.0.0.1:5678`, dados persistidos e limites conservadores de
recursos. Temporariamente, as páginas públicas executam o mesmo agente interno
do tenant diretamente no Ollama, com RAG isolado por tenant; o n8n não participa
desse chat. O workflow `public-menu-assistant` permanece apenas como opção
desativada para avaliação futura.

Ollama é acessado pela API através de um único endpoint interno no gateway;
helpers CPU-only podem ser ativados pelo autoscaler sem alterar o contrato da
API ou permitir acesso direto do frontend. A URL externa mantém o mapeamento
`https://aiex.com:PORT` → serviço local publicado na mesma porta. Consulte o
[guia de Ollama e autoscaling](../operations/OLLAMA_AUTOSCALING.md).
O Frontend React/Vite ocupa a porta 3000; o gateway Docker de API/Ollama usa
3001 por padrão (`GATEWAY_PORT` pode personalizar essa porta).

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
- Rotas públicas `/api/public/delivery-menu/{slug}/agent-chat` e `/api/public/delivery-menu/{slug}/delivery-options` usam o slug de um cardápio publicado da matriz ou filial. O agente e o comportamento publicados vêm da matriz do tenant; catálogo e disponibilidade permanecem específicos da página/filial. O chat reutiliza a execução interna Ollama + RAG, com contexto filtrado por tenant, sem chamar n8n. O atendente pode responder perguntas gerais, mas não deve inventar fatos da loja: quando políticas, preços, ingredientes, horários, endereço ou prazos não estão nos dados publicados, deve explicar a limitação e pedir confirmação. Para alergias, recomenda confirmar diretamente com a loja.
- `GET|PUT /api/tenant/public-assistant`, `POST /api/tenant/public-assistant/test` e `POST /api/tenant/public-assistant/publish`: fluxo MATRIX-only para salvar rascunho por tenant, testar personalidade/políticas/base de conhecimento com um agente já existente e publicar uma cópia separada do rascunho. Todas as páginas públicas do tenant, inclusive filiais, usam a configuração publicada da matriz.
- `/api/tenant/delivery`: onboarding, configuração/listagem de plataformas, pedidos (`GET|POST /orders`) e estado por tenant.
- iFood: Distributed OAuth, teste de leitura de catálogos e publicação explícita do catálogo interno somente para o merchant autorizado. Client Secret, verifier e tokens ficam cifrados no Back-Node; o browser recebe somente o código temporário e metadados não secretos.
- O onboarding e detalhes de pedidos são cifrados em repouso com AES-256-GCM; credenciais de plataformas também são cifradas com chave mestra local, não derivada do token do cliente.

No Hub de Delivery, configure o Client ID e Client Secret da aplicação **Distributed de teste** do iFood — o Merchant ID não é necessário nesta etapa. Gere o código temporário, autorize a aplicação pelo Portal do Parceiro e envie o authorization code de volta ao Grid. Após o consentimento, o Grid lista as lojas autorizadas pela Merchant API e permite selecionar a loja de teste; o Merchant ID é validado e salvo pelo Back-Node. Teste a listagem dos catálogos antes de publicar. **Publicar catálogo local** é uma ação separada, confirmada pelo operador; ela usa os endpoints de escrita do Catalog API v2.0 implementados no Back-Node para criar categorias ausentes e enviar itens. A gravação pode ser recusada conforme as permissões concedidas e as regras de homologação do iFood; sucesso da solicitação não substitui a revisão no Portal. Imagens usadas no menu público do Grid não são enviadas ao iFood. Apagar um item do Grid não o apaga remotamente. Use somente o merchant de teste permitido pela aplicação de teste. Nunca compartilhe Client Secret em chats ou documentação; se exposto, rotacione-o no portal Developer. Consulte a [documentação iFood de autenticação Distributed](https://developer.ifood.com.br/en-US/docs/food/guides/modules/authentication/distributed), [Merchant API](https://developer.ifood.com.br/en-US/docs/references) e [Catalog API v2.0](https://developer.ifood.com.br/en-US/docs/food/guides/modules/catalog/endpoints).

Na importação, grupos declarados como uma escolha obrigatória (`min=1`, `max=1`), com opções nomeadas e preço próprio, são convertidos em produtos separados, preservando a opção/tamanho no nome. Adicionais opcionais/combináveis, preço de variação ausente ou dados incompletos não são transformados em produtos potencialmente incorretos: **Cardápio** lista o item, o motivo e a ação recomendada.

O publicador reconhece os templates iFood `DEFAULT` e `PIZZA`, tomando `template` da categoria como fonte do tipo do item para evitar incompatibilidade. Para Pizza, configure no Portal do Parceiro pelo menos um tamanho, uma massa e uma borda disponíveis. O Grid lê essas opções da categoria e as envia com o item; se faltarem, interrompe a publicação com uma orientação em vez de enviar um payload inválido. Templates desconhecidos são bloqueados explicitamente, sem tentar enviá-los como itens comuns.

As demais plataformas ainda não incluem adaptadores comerciais; a sincronização retorna `501 ADAPTER_NOT_CONFIGURED` em vez de afirmar uma operação inexistente. URLs de webhook são armazenadas como metadados; não são invocadas pelo chat. Workflows n8n não são provisionados automaticamente. WebSocket tenant ainda não está implementado.

### n8n local (não usado pelo chat público no momento)

O serviço n8n é iniciado junto ao Back-Node, mas a interface é vinculada
somente ao loopback do host. O chat público não chama n8n; mantenha
`N8N_ENABLED=false` para que o agente interno Ollama + RAG seja usado. A
configuração de webhook e o workflow de atendente ficam desativados enquanto
o agente interno estiver em avaliação.

```bash
cd back-node
grep '^N8N_ENABLED=' .env
```

O serviço n8n pode continuar ativo para outros fluxos administrativos. O
workflow de smoke test independente continua disponível:

```bash
cd back-node
./bin/setup-n8n-test-webhook.sh
curl -X POST http://127.0.0.1:5678/webhook/alex-grid-n8n-test
```

Resposta esperada: `{"ok":true,"message":"Webhook de teste do AlEx Grid respondeu com sucesso."}`.
Em **Studio de Agentes**, a URL de referência correspondente na rede Docker é
`http://n8n:5678/webhook/alex-grid-n8n-test`. O endpoint não tem autenticação
porque o serviço está limitado ao host local e ao uso de teste; não exponha a
porta `5678` diretamente à Internet. Se o workflow ou a porta forem
personalizados, ajuste a URL de acordo. O container persiste seu banco local e
a chave de cifragem no volume `back_node_n8n_data`.

O runtime guarda binários de execução no volume, poda execuções antigas após
168 horas ou ao ultrapassar 10.000 registros e limita a concorrência padrão de
workflows de produção a 5. Ajuste `N8N_DEFAULT_BINARY_DATA_MODE`,
`EXECUTIONS_DATA_MAX_AGE`, `EXECUTIONS_DATA_PRUNE_MAX_COUNT` e
`N8N_CONCURRENCY_PRODUCTION_LIMIT` em `.env` conforme a capacidade do host;
concorrência maior precisa de CPU/RAM adicionais e pode competir com Ollama.

## Fonte de dados e migrações

Flyway aplica automaticamente as migrações pendentes até `V17__delivery_order_archive_and_branches.sql`, incluindo catálogo, configurações de categoria, filiais e arquivamento de pedidos. A API requer PostgreSQL configurado pelo `data-conf`; o instalador do Back-Node interrompe antes de subir containers se a conexão não estiver disponível. Os antigos subcomandos CLI que alteravam estado tenant em arquivos JSON foram desativados para evitar divergência da fonte de verdade.

Para reconstruir e reiniciar somente a API após mudanças locais, sem iniciar
nem recriar os demais serviços:

```bash
./scripts/deploy.sh rebuild back-node
```

O comando constrói e recria apenas `backend_api`, preservando os serviços e
volumes existentes. O comando consulta stdout/stderr do serviço `backend_api` pelo Docker Compose e
filtra os registros de falha iFood; ele informa separadamente se o container
não existe, se o Docker não permite ler logs ou se a janela não contém falhas.

Se `/api/tenant/delivery/branches` ou
`/api/tenant/delivery/categories/configs` responder `404 Not Found`, reconstrua
a API no host que atende o endpoint configurado no `back-conf`:

```bash
./scripts/deploy.sh rebuild back-node
```

Essas rotas são registradas no controller da API junto de `/catalog` e
`/platforms`. Um `404` apenas nessas rotas normalmente indica que o container
está executando uma versão antiga; uma migration de banco ausente causa erro
de inicialização/SQL, não `404` de mapeamento. Depois do rebuild, confira os
logs e recarregue o frontend.
Para coletar somente registros de falhas upstream do iFood das últimas 24 horas:

```bash
./scripts/deploy.sh logs back-node
```

Reproduza o erro e execute novamente o comando. Os registros
`IFOOD_UPSTREAM_FAILURE` incluem método, rota, operação, status HTTP e request
ID do iFood quando disponível; falhas de transporte também são registradas com
status `unavailable`. Os registros não incluem token, corpo ou credenciais.
Ajuste a janela/limite com `DEPLOY_LOG_SINCE` e `DEPLOY_LOG_TAIL`.

Os comandos direcionados também aceitam `data-node` (reconstrói somente
`logstash`) e `frontend` (gera o build de produção). Não há alvo `all` para
`rebuild`: assim os demais serviços não são
reiniciados acidentalmente.

## Desenvolvimento e validação

```bash
cd backend
mvn test
```

O frontend usa as rotas de mesmo host por padrão. Para implantação separada, defina `VITE_BACK_NODE_URL` na compilação e configure CORS/proxy para encaminhar `/api` ao Back-Node, preservando HTTPS e a origem confiável da chave pública.
