# Arquitetura e organização do repositório

O runtime mantido neste repositório é distribuído em três componentes: Data-Node,
Back-Node e Frontend. O Docker Compose de cada node é a fonte de verdade dos
serviços ativos. A antiga stack `full-node` está preservada em `archive/` como
referência histórica e não é alvo de instalação, deploy ou autoscaling.

## Componentes ativos

| Diretório | Responsabilidade |
|---|---|
| `data-node/` | PostgreSQL, Elasticsearch, Logstash/CDC, mappings, schemas e templates de `data-conf`. |
| `back-node/` | API Spring Boot, Ollama, n8n, Nginx/gateway, workflows, schemas/templates de `back-conf` e configuração de aplicação. |
| `frontend/` | UI React/TypeScript/Vite, painel administrativo e páginas públicas. |
| `docs/` | Documentação única, organizada por arquitetura, implementação, operação, runbooks, manuais e nodes. |
| `scripts/` | Automação de deploy, backup/restore, rotação e validações do workspace. |
| `archive/full-node/` | Compose/configuração antiga, somente para consulta; não representa um node ativo. |
| `archive/typescript-delivery-prototype/` | Adaptadores TypeScript não referenciados pelo runtime ou por projeto de build; preservados como protótipo histórico. |

O Frontend acessa somente a API do Back-Node. O Back-Node liga-se aos serviços
de dados usando a configuração importada do Data-Node. Ollama e n8n pertencem
ao Back-Node; o n8n é publicado somente em loopback. O Data-Node é responsável
pela persistência e índices, e não contém a API da aplicação.

## Mapa de configuração

| Antes | Depois | Responsabilidade |
|---|---|---|
| `shared/schemas/data-conf.schema.json` | `data-node/config/schemas/data-conf.schema.json` | Contrato do envelope emitido pelo Data-Node. |
| `shared/schemas/back-conf.schema.json` | `back-node/config/schemas/back-conf.schema.json` | Contrato do envelope emitido pelo Back-Node. |
| `configs/templates/cluster.data-conf.template.json` | `back-node/config/templates/back-conf.template.json` | Template do envelope de aplicação assinado pelo Back-Node. |
| `configs/templates/tenant.back-conf.template.json` | `data-node/config/templates/data-conf.template.json` | Template do envelope do cluster de dados. |
| `configs/security/KEY_ROTATION.md` | `docs/runbooks/key-rotation.md` | Procedimento operacional centralizado na documentação. |
| `shared/n8n-workflows/*.json` | `back-node/config/n8n-workflows/` | Workflows importados pelo n8n local do Back-Node. |
| `.env` e exemplos por componente | Mantidos em `data-node/`, `back-node/` e `frontend/` | Configuração local não versionada; cada serviço lê apenas as variáveis do seu owner. |
| Nginx/gateway | `back-node/nginx/` | Gateway e roteamento da API/Ollama, montados pelo Compose do Back-Node. |
| Monitoring e Compose do antigo Full-Node | `archive/full-node/` | Material histórico, não ativo; nenhum script atual deve depender dele. |
| `src/` (adaptadores TS sem consumidores) | `archive/typescript-delivery-prototype/` | Preservados como protótipo; o runtime de delivery ativo pertence à API Java do Back-Node. |
| `shared/` e `configs/` | Removidos após realocação | Não havia código-fonte efetivamente compartilhado que justificasse esses diretórios. |

Os `.env` reais não são movidos nem versionados nesta reorganização: o Data-Node
mantém credenciais e portas de dados; o Back-Node mantém variáveis da API,
Ollama, n8n e credenciais importadas do `data-conf`; o Frontend mantém somente
variáveis públicas de build, sem segredos. Arquivos de monitoring do Full-Node
permanecem arquivados, pois não há stack ativa que os consuma.

## Árvore ativa

```text
data-node/
  config/
    schemas/
    templates/
  docker-compose.yml
  ...
back-node/
  backend/
  config/
    n8n-workflows/
    schemas/
    templates/
  nginx/
  docker-compose.yml
  ...
frontend/
docs/
  architecture/
  implementation/
  manuals/
  nodes/
  operations/
  runbooks/
scripts/
archive/
  full-node/                        # histórico; fora dos fluxos ativos
  typescript-delivery-prototype/    # fonte sem consumidor/build ativo
```

## Operação

Use `./scripts/deploy.sh` ou os scripts locais dos nodes. Os alvos ativos do
deploy são `data-node`, `back-node`, `frontend` e `all`. O Compose do
Back-Node monta `./config/n8n-workflows` no container; os utilitários de setup
leem a mesma pasta. O teste de alinhamento do envelope usa o schema em
`data-node/config/schemas/`.

O Compose não termina TLS público por padrão. Configure um proxy/firewall
externo e restrinja as portas de dados, gateway e inferência ao ambiente
confiável. Consulte os guias de cada node e os runbooks em `docs/`.
