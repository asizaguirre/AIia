# AlEx Grid

Plataforma composta por três perfis de implantação — `data-node`, `back-node` e `full-node` — e um frontend independente. Os serviços de backend são empacotados com Docker Compose; o frontend usa React, TypeScript e Vite.

## Arquitetura

| Diretório | Responsabilidade | Serviços/recursos principais |
|---|---|---|
| [`data-node/`](./data-node/) | Persistência e busca/RAG | PostgreSQL, Elasticsearch e Logstash |
| [`back-node/`](./back-node/) | API e serviços de aplicação | Spring Boot, Ollama e Nginx; integrações opcionais |
| [`full-node/`](./full-node/) | Perfil unificado | Serviços de dados e aplicação na mesma máquina, com compose GPU opcional |
| [`frontend/`](./frontend/) | Aplicação cliente | React, TypeScript, Vite, PWA e configurações Tauri/Capacitor |
| [`shared/`](./shared/) | Recursos compartilhados | Schemas, workflows opcionais de n8n e dependências Python |
| [`configs/`](./configs/) | Modelos de configuração segura | Políticas de segurança e templates `.conf` |
| [`docs/`](./docs/) | Documentação | Arquitetura canônica e manuais de referência |
| [`scripts/`](./scripts/) | Operação do workspace | Gerenciador `deploy.sh` |

O n8n **não** é iniciado pelos arquivos Compose. Os workflows em `shared/n8n-workflows/` são exemplos para uso com uma instância externa opcional. Consulte [a arquitetura detalhada](./docs/ARQUITETURA.md).

## Onboarding e isolamento

Negócios autenticados via Google ficam pendentes até aprovação administrativa. Após aprovação, o proprietário informa novamente o PIN para baixar e ativar o `back-conf`; token e segredo HMAC não são retornados por rotas de status. PostgreSQL é a fonte autoritativa para cadastro, tenant, nonces anti-replay, agentes e integrações. Rotas `/api/tenant/**` validam token, assinatura HMAC, timestamp e nonce; RAG, chat local de agentes e delivery usam o tenant autenticado para delimitar as consultas. Agentes podem guardar uma URL de referência n8n, mas o webhook não é invocado nesta versão.

O Back-Node cifra credenciais sensíveis em repouso e publica a chave Ed25519 para validação dos envelopes por HTTPS. Checklists e estrutura de armazenamento de delivery estão disponíveis, mas adaptadores comerciais para iFood, 99Food, Rappi, Uber Eats e Keeta ainda não estão implementados; sincronização externa não é simulada como sucesso.

## Instalação e operação dos nós

Execute a partir da raiz do repositório:

```bash
./scripts/deploy.sh install full-node
./scripts/deploy.sh start full-node
./scripts/deploy.sh status full-node
```

Para topologia distribuída, instale e inicie `data-node` e `back-node` em suas respectivas máquinas:

```bash
./scripts/deploy.sh install data-node
./scripts/deploy.sh start data-node

./scripts/deploy.sh install back-node
./scripts/deploy.sh start back-node
```

Cada instalador prepara o ambiente local. Segredos e arquivos `.env` são gerados localmente e não devem ser versionados. Os utilitários de nó ficam em `data-node/bin/`, `back-node/bin/` e `full-node/bin/`.
O instalador do Back-Node solicita `data-conf`, administradores, Google OAuth Client ID e endpoint público; não inicia sem PostgreSQL configurado.

## Frontend

```bash
cd frontend
npm install
npm run dev
npm run build
```

Os scripts de Tauri e Capacitor estão definidos em `frontend/package.json`. Builds nativos também dependem das ferramentas e plataformas correspondentes instaladas no ambiente.

## Segurança e configuração

- [`configs/security/`](./configs/security/) contém políticas relacionadas à segurança.
- [`configs/templates/`](./configs/templates/) contém modelos para configurações criptografadas.
- Chaves privadas, `.env`, arquivos `.enc`, `.data-conf` e `.back-conf` são dados de runtime; não os publique nem os adicione ao Git.
- [`shared/requirements.txt`](./shared/requirements.txt) lista a dependência Python usada pelos utilitários criptográficos.

## Documentação

- [Arquitetura do sistema](./docs/ARQUITETURA.md)
- [Limpeza e remoções de legado](./docs/WORKSPACE-CLEANUP.md)
- [Manuais de referência](./docs/manuals/README.md)
