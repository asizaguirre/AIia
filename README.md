# AIEX Platform

Plataforma distribuída composta por Data-Node, Back-Node e Frontend independente. O Full-Node combina os dois nós de backend em uma instalação única. O PostgreSQL é a fonte autoritativa para negócios, tenants, agentes e integrações; Elasticsearch mantém os índices usados pela busca/RAG.

## Arquitetura

```text
Frontend (PWA / Desktop / Mobile)
   └── HTTPS / API tenant assinada ──> Back-Node
                                       ├── PostgreSQL (estado autoritativo)
                                       ├── Elasticsearch (busca/RAG)
                                       └── Ollama (inferência local)

Data-Node: PostgreSQL + Elasticsearch + Logstash
Full-Node: serviços de Data-Node e Back-Node na mesma máquina
```

| Diretório | Responsabilidade |
|---|---|
| [`data-node/`](./data-node/) | PostgreSQL, Elasticsearch, Logstash/CDC, índice de busca/RAG e emissão de `data-conf`. |
| [`back-node/`](./back-node/) | API Spring Boot, autenticação, cadastro/aprovação, isolamento tenant, agentes, delivery e emissão de `back-conf`. |
| [`full-node/`](./full-node/) | Instalação combinada; reutiliza o código da API em `back-node/backend/`. |
| [`frontend/`](./frontend/) | Aplicação React/TypeScript/Vite para Web/PWA e shells Tauri/Capacitor; não acessa diretamente bancos de dados. |
| [`shared/`](./shared/) | Schemas dos envelopes e workflows de exemplo para n8n externo. |
| [`configs/`](./configs/) | Templates de configuração e documentação de segurança. |
| [`docs/`](./docs/) | Arquitetura, operação, prontidão de produção, histórico de limpeza e manuais de referência. |
| [`scripts/`](./scripts/) | Comandos unificados de instalação e ciclo de vida dos nós. |

## Fluxos e limites implementados

### Configuração dos nós

- O Data-Node exporta `data-conf` para configurar a conexão do Back-Node.
- O Back-Node valida/importa o envelope e configura a conexão com o cluster.
- O Full-Node inicializa os serviços juntos e pode exportar `data-conf` para um Back-Node remoto.
- Os envelopes atuais usam AES-256-GCM com PBKDF2-HMAC-SHA256 e assinatura Ed25519. Consulte os guias de nó e schemas para formatos e limitações. O frontend valida a assinatura do `back-conf` usando a chave pública obtida do Back-Node emissor.
- Arquivos `.env`, chaves privadas, passphrases e envelopes de configuração não devem ser versionados ou enviados por canais inseguros.

### Cadastro e isolamento

1. O usuário autentica com Google Identity Services; o Back-Node verifica a credencial.
2. O cadastro do negócio fica pendente e não recebe token de tenant nesta etapa.
3. Um administrador autenticado aprova/rejeita a solicitação.
4. Após aprovação e validação do PIN, o proprietário solicita e importa o `back-conf`.
5. Requisições tenant usam token e HMAC com timestamp/nonce. PostgreSQL é a fonte autoritativa; não use os arquivos JSON antigos como registro de tenants.

O frontend inclui gestão de agentes, delivery, produtos e pedidos. O cardápio iFood é criado no Portal do Parceiro e pode ser importado para centralização no Grid; outras plataformas ainda dependem de adaptadores oficiais. Back-Node e Full-Node incluem n8n para testes locais (painel somente em loopback); o chat ainda usa Ollama e não chama webhooks automaticamente. `./scripts/deploy.sh rebuild <nó>` reconstrói somente o serviço principal do nó selecionado, e `./scripts/deploy.sh logs back-node` consulta os logs de integração do parceiro iFood sem credenciais.

### Hardware

O instalador do Full-Node detecta CPU, memória, virtualização e GPU NVIDIA. A composição com GPU só é selecionada quando o Docker consegue acessar uma GPU; sem isso, usa-se CPU. Em VM, CUDA depende da configuração de passthrough e dos drivers/runtime no host e no guest. A detecção não certifica compatibilidade nem desempenho.

## Instalação e operação

Requisitos gerais: Linux suportado, Docker Engine com Compose plugin, OpenSSL, Python 3 e `cryptography` para operações de envelope. Os instaladores podem solicitar elevação e ajustar `vm.max_map_count` para Elasticsearch.

### Menu de deploy

Execute sem argumentos em um terminal para abrir o menu numérico:

```bash
./scripts/deploy.sh
# ou diretamente a sessão da VM/host atual
./scripts/deploy.sh vm
```

O menu de VM/host permite instalar, preparar imagens, iniciar, parar e consultar
status individualmente ou operar o fluxo distribuído na ordem Data-Node →
Back-Node → Frontend. `./scripts/deploy.sh start all`, `stop all` e
`status all` executam esse fluxo; o Frontend iniciado pelo gerenciador roda em
segundo plano e pode ser parado/status consultado pelo mesmo menu. O Full-Node
é uma topologia alternativa e fica fora de `all`, pois compartilha portas e
serviços de dados com Data/Back-Node.

Para executar instalação e inicialização em sequência, use o submenu
**Instalar e iniciar uma topologia** ou escolha um perfil pela linha de comando:

```bash
./scripts/deploy.sh deploy distributed
./scripts/deploy.sh deploy full-node
./scripts/deploy.sh deploy node back-node
```

`distributed` instala Data-Node, Back-Node e Frontend neste host; `full-node`
instala a stack unificada; `node` opera um componente local. Para nós em hosts
separados, rode `deploy node <componente>` no host de cada nó e transfira o
`data-conf` do Data-Node ao Back-Node por canal seguro. O deploy distribuído
não provisiona máquinas remotas. Não escolha Full-Node junto com Data/Back no
mesmo host: as stacks compartilham portas e serviços de dados.

Para terminar TLS publicamente em `:5173`, configure o proxy
`https://aiex.com:5173` para encaminhar a `http://localhost:3000/`.
O acesso HTTP direto `http://aiex.com:3000/` serve o
Frontend atual; o gateway interno de API/Ollama usa a porta 3001.
Se `aiex.com` apontar para um IP antigo no `/etc/hosts`, atualize o alias local
para o endereço LAN atual com `sudo ./scripts/deploy.sh host`. Para acesso a
partir de outros dispositivos, configure também esse nome no DNS do roteador
(e reserve o IP LAN no DHCP); o arquivo `/etc/hosts` só afeta este computador.

O Full-Node atualmente executa os serviços via Docker Compose. O modo host
nativo para PostgreSQL, Elasticsearch, Logstash, Ollama e API ainda não é
implementado; o gerenciador não apresenta containers como se fossem serviços
nativos. Instalar um nó individualmente significa instalar sua stack suportada
atual. A sessão da VM opera a VM/host onde o script é executado, mas não cria
VMs no hypervisor nem no provedor cloud.

O preparo de imagens requer que os nós Docker já tenham sido instalados ao
menos uma vez, pois usa os arquivos `.env` gerados pelos instaladores. O
diagnóstico do host é somente leitura: não provisiona VMs em provedores ou
hypervisors. Crie/configure as VMs na plataforma escolhida e execute nelas o
fluxo correspondente.

### Full-Node

```bash
./scripts/deploy.sh install full-node
./scripts/deploy.sh start full-node
./scripts/deploy.sh status full-node
./scripts/deploy.sh stop full-node
```

### Instalação distribuída

No host do Data-Node:

```bash
./scripts/deploy.sh install data-node
./scripts/deploy.sh start data-node
```

Transfira o `data-conf` ao host do Back-Node por canal seguro. No Back-Node:

```bash
./scripts/deploy.sh install back-node
./scripts/deploy.sh start back-node
```

O instalador do Back-Node solicita/importa o arquivo do Data-Node e pede configuração administrativa, Google OAuth e endpoint público. Revise o README específico de cada nó antes da instalação e proteja os arquivos locais de ambiente e as chaves.

## Frontend

```bash
cd frontend
npm ci
npm run dev
npm run build
```

O frontend agora compila seus estilos localmente, gera um service worker com precache do bundle e cifra o snapshot offline de pedidos por tenant. Somente leituras do snapshot são offline; autenticação e mutações exigem rede, e não há fila de gravação/sincronização offline.

Para expor uma instância isolada de desenvolvimento via ngrok, use `npm run dev:tunnel` em `frontend/`. O proxy Vite encaminha `/api` ao Back-Node local. Domínio reservado, DNS, autorização OAuth e endpoint HTTPS precisam ser configurados pelo operador; a disponibilidade/propriedade de `www.aiex.com` não é presumida. Veja o [guia do Frontend](./frontend/README.md) antes de expor qualquer instância. Para shells nativos, consulte scripts Tauri e Capacitor em [`frontend/package.json`](./frontend/package.json). `VITE_BACK_NODE_URL` pode configurar uma API em outra origem; valores `VITE_*` são incorporados no build e nunca devem conter segredos.

O frontend tem manifest, service worker e IndexedDB. O cache offline suporta leitura do snapshot cifrado de pedidos; não existe fila de mutações nem sincronização de escrita offline. Para desenvolvimento, o Vite aceita o host exato `aiex.com`, serve em `http://localhost:3000/` e encaminha `/api` ao Back-Node local. Configure DNS (ou resolução local de `aiex.com`) para apontar ao host do Frontend. Vite não termina TLS: `https://aiex.com:5173` requer um proxy HTTPS nessa porta encaminhando à porta local 3000. Para produção, use um reverse proxy/hosting com TLS e encaminhe interface e `/api` corretamente. Ngrok pode servir para desenvolvimento/homologação; domínio customizado, DNS, TLS, OAuth e CORS precisam ser configurados no provedor e no Back-Node. Não exponha o servidor Vite, bancos ou Ollama diretamente à Internet.

## Dependências e ferramentas

- Frontend: dependências em `frontend/package.json` e lockfile npm.
- Backend: dependências Java em `back-node/backend/pom.xml`.
- Utilitários dos nós: dependência Python `cryptography` em `shared/requirements.txt`.
- Back-Node e Full-Node incluem n8n privado de teste, com dados em volume persistente e painel ligado somente a `127.0.0.1`. O webhook de exemplo precisa ser importado/publicado pelo script documentado no [guia do Back-Node](./back-node/README.md). Workflows em `shared/n8n-workflows/` continuam sendo exemplos para instâncias externas.

## Documentação

- [Guia técnico completo do sistema](./docs/GUIA_TECNICO.md)
- [Guia de Ollama com GPU e autoscaling CPU](./docs/OLLAMA_AUTOSCALING.md)
- [Checklist de prontidão para produção](./docs/PRODUCTION_READINESS.md)
- [Guia do Data-Node](./data-node/README.md)
- [Guia do Back-Node](./back-node/README.md)
- [Guia do Full-Node](./full-node/README.md)
- [Guia do Frontend](./frontend/README.md)
- [Configuração local de n8n e webhook de teste](./back-node/README.md#n8n-local-para-testes)
- [Schemas compartilhados](./shared/schemas/)
- [Política de rotação de chaves](./configs/security/KEY_ROTATION.md)
- [Histórico de limpeza do workspace](./docs/WORKSPACE-CLEANUP.md)

## Estado de produção

Este repositório não declara prontidão automática para produção. Antes do go-live, resolva os bloqueadores no [checklist de prontidão](./docs/PRODUCTION_READINESS.md), incluindo testes de isolamento, backups/restauração, monitoramento, validação de publicação HTTPS, segurança operacional e homologação de adaptadores externos.

## Ollama com GPU e autoscaling CPU

Back-Node e Full-Node mantêm um endpoint lógico de inferência pelo Nginx;
helpers CPU-only podem escalar sob carga sem alterar a API ou o frontend.
TLS/roteamento público mantém o mapeamento `https://aiex.com:PORT` para o
serviço local publicado na mesma `PORT`. Veja o
[guia de autoscaling do Ollama](docs/OLLAMA_AUTOSCALING.md) para configuração,
limites conservadores, operação e testes.
