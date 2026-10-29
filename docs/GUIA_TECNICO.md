# Guia técnico do AlEx Grid

Este guia descreve a arquitetura e a operação implementadas neste repositório.
Ele é destinado a desenvolvedores, operadores e administradores que precisam
instalar, configurar ou estender o sistema. Onde uma integração ainda não está
implementada, isso é indicado explicitamente: estrutura de cadastro não
significa integração operacional com um fornecedor externo.

## 1. Visão geral

O AlEx Grid é composto por uma aplicação cliente independente e serviços
backend que podem ser distribuídos ou instalados juntos. O PostgreSQL é a fonte
autoritativa para cadastros, tenants, nonces de autenticação, agentes e
integrações de delivery. Elasticsearch serve consultas de busca/RAG; Logstash
mantém o pipeline CDC. Ollama fornece inferência local ao Back-Node.

```mermaid
flowchart LR
    U[Desktop / Mobile / Browser / PWA] -->|HTTPS| GW[Nginx / reverse proxy]
    GW --> API[Back-Node · Spring Boot]
    API --> PG[(PostgreSQL)]
    API --> ES[(Elasticsearch · busca/RAG)]
    API --> OL[Ollama · inferência]
    PG --> LS[Logstash CDC]
    LS --> ES
    FE[Frontend independente] -. opcional em host estático .-> U
    DATA[Data-Node] -. implantação distribuída .-> PG
```

O frontend não acessa diretamente PostgreSQL, Elasticsearch ou Ollama. Ele
consome as APIs do Back-Node. No perfil distribuído, o Back-Node conecta-se ao
Data-Node por endpoints e credenciais importados de `data-conf`. No Full-Node,
os serviços compartilham a instalação e a rede Docker.

### Componentes principais

| Caminho | Responsabilidade |
|---|---|
| `data-node/` | PostgreSQL, Elasticsearch, Logstash/CDC, mappings e ferramentas do `data-conf`. |
| `back-node/` | API Java/Spring Boot, gateway Nginx, autenticação, cadastro, tenancy, delivery, agentes e RAG. |
| `full-node/` | Compose unificado, instalação e detecção de hardware; reutiliza o backend de `back-node/backend/`. |
| `frontend/` | React, TypeScript e Vite; Web/PWA, shell Tauri e shell Capacitor. |
| `shared/schemas/` | Schemas JSON publicados para os envelopes de configuração. |
| `shared/n8n-workflows/` | Exemplos de workflows para implantação n8n externa e opcional. |
| `configs/` | Templates e material de segurança. |
| `scripts/deploy.sh` | Entrada unificada para instalação e ciclo de vida dos perfis. |

## 2. Perfis de instalação

Os arquivos Compose em cada diretório definem os serviços realmente
provisionados. Os scripts podem solicitar privilégios para dependências ou
ajustes do host; revise-os antes de executar em máquinas compartilhadas.
Docker Engine e o plugin Docker Compose são necessários. Os instaladores dos
nós usam Linux e Python 3 com `cryptography` para utilitários de configuração.

### Menu de deploy

Execute `./scripts/deploy.sh` em um terminal para abrir o menu numérico. As
opções permitem verificar requisitos do host/VM, preparar imagens Docker,
instalar um componente e iniciar/parar/consultar os nós. As subopções de
seleção de nó também são numéricas; na sessão VM/host, a opção 8 abre os logs
recentes de integração do parceiro iFood para Back-Node ou Full-Node. Os
comandos diretos continuam disponíveis, incluindo `./scripts/deploy.sh doctor`
e `./scripts/deploy.sh images all`.

O diagnóstico de host é somente leitura e não cria VMs. O provisionamento
depende do provedor ou hypervisor escolhido. A preparação de imagens requer
Docker/Compose, arquivos `.env` já criados e daemon Docker acessível; ela baixa
as imagens publicadas e constrói os serviços locais dos três perfis de nó.
O Frontend não possui imagem Docker neste repositório.

### Data-Node

Use quando dados e aplicação devem ficar em máquinas distintas. Provisiona
PostgreSQL 16, Elasticsearch 8.x e Logstash/CDC. O instalador prepara o
ambiente, chaves do nó, schemas/mappings e um `data-conf` para importar no
Back-Node.

```bash
./scripts/deploy.sh install data-node
./scripts/deploy.sh start data-node
./scripts/deploy.sh status data-node
```

Equivalente a executar `./data-node/install.sh`, `start.sh` e `status.sh`
diretamente no diretório do nó. O host precisa ter `vm.max_map_count` de pelo
menos `262144` para Elasticsearch. Proteja o `.env`, o diretório `keys/` e os
volumes; não exponha as portas de banco ou Elasticsearch à Internet.
O instalador preserva chaves/envelopes existentes por padrão. A chave AES do
`data-conf` é derivada da passphrase e não é armazenada. A chave
`tenant_credentials.key` é gerada no Back-Node/Full-Node, onde é usada pela
API, e não deve ser copiada para o Data-Node.

### Back-Node

Use para executar API e inferência em um host separado do Data-Node. Durante a
instalação, importe o `data-conf` do cluster de dados, informe e valide o
fingerprint confiável do emissor, configure e-mail(s) administrativo(s),
Google Client ID e endpoint público.

```bash
DATA_NODE_TRUSTED_FINGERPRINT=0123456789ABCDEF \
  ./back-node/install.sh /caminho/seguro/cluster.data-conf
./scripts/deploy.sh start back-node
./scripts/deploy.sh status back-node
```

Substitua o fingerprint pelo valor obtido do operador do Data-Node por um canal
independente. O Back-Node sobe API Spring Boot, Ollama e gateway Nginx. O
instalador cria, quando ausentes, chaves Ed25519 do Back-Node, chave local de
cifragem de dados e segredo JWT. Confirme os valores do `.env` e proteja
`back-node/keys/` antes de operar.

### Full-Node

Use para uma instalação combinada em uma única máquina ou VM. Reúne os
serviços de dados e aplicação, inicializa configurações locais e seleciona
CPU ou CUDA de acordo com a detecção do host e o acesso à GPU pelo Docker.
Reexecutar a inicialização preserva `.env`, passphrase mestra e `data-conf`.
A chave persistente de cifragem é reutilizada ou a instalação é cancelada; não
há rotação automática, pois isso pode invalidar credenciais já cifradas.

```bash
./scripts/deploy.sh install full-node
./scripts/deploy.sh start full-node
./scripts/deploy.sh status full-node
```

Diagnóstico:

```bash
./full-node/bin/hardware-detector
./full-node/bin/hardware-detector --json
```

Para conectar um Back-Node remoto, o Full-Node também oferece
`./full-node/bin/full-node-tool export-data-conf`.

### Operação comum

```bash
./scripts/deploy.sh status full-node
./scripts/deploy.sh stop full-node
./scripts/deploy.sh start full-node
```

Use o mesmo alvo (`data-node`, `back-node` ou `full-node`) em cada operação.
O comando `install` inicializa e configura o nó; `start`, `stop` e `status`
delegam aos scripts locais. Para o frontend, `install frontend` instala
dependências npm, `start frontend` inicia o servidor Vite e `status frontend`
indica se existe o diretório de build `dist/`.

## 3. Envelopes de configuração

Os envelopes são JSON com conteúdo sensível cifrado em Base64. O hash SHA-256
detecta corrupção, a assinatura Ed25519 autentica o conteúdo assinado e o
AES-GCM protege a confidencialidade e autenticidade do payload. O fingerprint
da chave pública precisa ser validado por um canal independente quando o
modelo de confiança requer autenticação da identidade do nó.

### `data-conf`

O Data-Node exporta o envelope usando `data-node/bin/data-conf-tool`. Ele
transporta parâmetros necessários para o Back-Node conectar ao PostgreSQL e ao
Elasticsearch, incluindo hosts, portas, nomes de banco/índice, usuários e
senhas.

Características implementadas:

- `magic`: `ALEXDATA`; versão atual do exportador: `2.0.0`.
- KDF: PBKDF2-HMAC-SHA256, 600.000 iterações, salt aleatório de 32 bytes e
  chave derivada de 256 bits.
- Cifra: AES-256-GCM com nonce de 12 bytes; os dados associados vinculam
  `magic`, versão e `cluster_id`.
- Assinatura: Ed25519 sobre o digest SHA-256 dos dados associados, salt, nonce
  e ciphertext.
- Integridade: SHA-256 do ciphertext.
- O arquivo gerado recebe permissões `0600` pelo exportador.

Comandos:

```bash
cd data-node
./bin/data-conf-tool export
./bin/data-conf-tool inspect cluster.data-conf
./bin/data-conf-tool verify cluster.data-conf
```

Prefira executar `export` sem `--passphrase` para receber o valor pelo prompt
interativo. O utilitário também aceita a passphrase em argumento ou variável de
ambiente para automação; esses canais podem expor o segredo a ferramentas de
processo, logs ou ambiente do host e não devem ser usados em máquinas
multiusuário sem uma proteção operacional apropriada. O instalador atual do
Data-Node passa a passphrase como argumento ao exportador; revise esse
comportamento antes de executar a instalação em um host compartilhado.

`verify` sem fingerprint verifica consistência criptográfica, mas não prova
quem é o emissor. Para confiar na origem, compare o fingerprint Ed25519 com
valor entregue pelo operador do Data-Node fora do próprio arquivo. O
importador do Back-Node exige esse fingerprint:

```bash
cd back-node
./bin/back-node-tool import-data-conf /caminho/cluster.data-conf \
  --trusted-fingerprint 0123456789ABCDEF \
  --env-out .env
```

Depois de decifrar, o importador escreve as variáveis de conexão em `.env`,
com modo restrito, para uso pelos containers do Back-Node.

**Divergência conhecida:** `shared/schemas/data-conf.schema.json` declara
`created_at` e `expires_at` como campos obrigatórios, mas o exportador atual não
os inclui no envelope; o importador atual tampouco aplica uma política de
expiração ao arquivo. Não dependa desses campos para validade ou revogação até
que schema, exportador e importador sejam alinhados e testados em conjunto.

### `back-conf`

O Back-Node emite o envelope do negócio aprovado depois que o proprietário
autenticado informa o PIN. O cliente precisa do arquivo e do PIN para ativar
uma sessão tenant.

Características implementadas:

- `magic`: `ALEXBACK`; versão atual: `2.0.0`.
- KDF: PBKDF2-HMAC-SHA256, 600.000 iterações, salt aleatório de 32 bytes.
- Cifra: AES-256-GCM com nonce de 12 bytes e dados associados contendo
  `ALEXBACK:2.0.0:<tenant_id>`.
- Assinatura Ed25519 do Back-Node e hash SHA-256 do ciphertext.
- Campos públicos incluem tenant, negócio, proprietário, datas do envelope,
  parâmetros criptográficos, assinatura e payload cifrado.
- Payload cifrado contém endpoint primário, endpoint WebSocket, token do
  tenant, segredo HMAC e rotas permitidas.
- O endpoint do Back-Node precisa ser HTTPS, exceto HTTP em loopback. A API
  bloqueia tentativas excessivas de PIN.

No frontend, `BackConfManager` limita o arquivo de importação a 1 MiB, verifica
versão/expiração/parâmetros, confere hash, consulta a chave pública confiável do
Back-Node por `/api/auth/config`, verifica a assinatura e só então tenta
decifrar com o PIN via WebCrypto. As credenciais ficam apenas em memória; uma
recarga exige nova importação. Trate o envelope como credencial sensível mesmo
estando cifrado.

O endpoint `PUBLIC_API_ENDPOINT` do Back-Node é incluído no envelope. Defina-o
com um endereço HTTPS alcançável pelos clientes, antes da emissão dos arquivos.
Alterar o domínio posteriormente não reescreve envelopes já emitidos.

## 4. Cadastro, aprovação e sessão do negócio

1. O frontend carrega Google Identity Services e solicita uma credencial de
   identidade.
2. `POST /api/access/verify` valida a credencial no Back-Node, que devolve um
   JWT de sessão da aplicação; o cliente guarda esse JWT em `sessionStorage`.
3. O usuário envia o cadastro do negócio por `POST /api/business/register`.
   O registro é criado como `PENDING_APPROVAL`, sem token de tenant.
4. O administrador autenticado consulta
   `GET /api/admin/business/pending` e aprova ou rejeita em
   `POST /api/admin/business/{protocol}/approve` ou
   `POST /api/admin/business/{protocol}/reject`.
5. O proprietário autenticado consulta `GET /api/business/my`. Depois de
   aprovado, envia o PIN em `POST /api/business/back-conf`.
6. A API verifica o PIN, emite o envelope e o frontend pode validá-lo, baixar
   uma cópia e ativá-lo na sessão atual.

O PIN de ativação aceita de 6 a 8 dígitos. O backend mantém hash do PIN
derivado com PBKDF2 e limita tentativas inválidas. Administradores aprovam
solicitações; a aprovação não exibe o token ou segredo do tenant. A emissão do
`back-conf` ocorre no fluxo autenticado do proprietário, após aprovação.

### APIs tenant e isolamento

O `primary_endpoint` no payload do `back-conf` termina em `/api/tenant`. O
cliente assina requisições com:

| Cabeçalho | Conteúdo |
|---|---|
| `X-Tenant-ID` | Identificador do tenant autenticado. |
| `X-Tenant-Token` | Token do tenant, comparado no servidor com hash persistido. |
| `X-Timestamp` | Época em segundos; tolerância atual de cinco minutos. |
| `X-Nonce` | Valor aleatório de uso único; o backend persiste nonce consumido. |
| `X-Signature` | HMAC-SHA256 de `tenant_id:timestamp:nonce:body`. |

O segredo HMAC é conhecido pelo cliente apenas após decifrar o `back-conf`.
No servidor, o filtro autentica tenant/token, valida janela de tempo, compara
assinatura em tempo constante e rejeita replay. A autorização deve sempre ser
feita pelo tenant autenticado no backend; nunca se deve confiar em um
`tenant_id` fornecido apenas no corpo ou na interface.

O PostgreSQL é a fonte autoritativa de negócios, tenants e estado associado.
Arquivos JSON legados em diretórios `config/` não substituem esse registro.
Queries de RAG e operações dos controllers tenant devem continuar filtradas
pelo tenant derivado da autenticação.

## 5. Delivery e pedidos

O hub do frontend contém abas de cadastro, checklists, configuração de
integrações, cardápio e pedidos.
Os checklists atuais são disponibilizados pelo Back-Node para iFood, 99Food,
Rappi, Uber Eats/Direct e Keeta. O formulário de onboarding coleta dados
empresariais, bancários, de endereço e do responsável e os envia para
`/api/tenant/delivery/onboarding`.

O Back-Node cifra o onboarding em repouso. A tela de configuração permite
registrar Merchant ID/ID da loja, Client ID, Client Secret, API key e agente
responsável por pedidos. Para iFood e Uber Eats, as lojas vêm das autorizações
OAuth disponíveis no adaptador; outras plataformas permitem informar o ID,
mas não passam a ter integração funcional sem adaptador. Credenciais são
cifradas em repouso com a chave de credenciais local do Back-Node; respostas de
listagem expõem estado e indicador de proteção, não os segredos armazenados.
Escolher um agente é validado no servidor para garantir que pertence ao tenant
atual.

A seção **Entrega Própria** salva, por tenant, ativação, raio máximo, taxa base,
adicional por quilômetro, limite de frete grátis e prazo previsto em
`tenant_own_delivery_settings`, via
`/api/tenant/delivery/own-delivery/configuration`. A prévia calcula a política
local configurada. O menu público usa essa tarifa e bloqueia o pedido quando a
entrega está desativada ou fora do raio. Não existem preços fictícios para
Uber Direct, 99Entrega, Lalamove, Loggi ou iFood Entrega no cálculo. A aba
**Cotação em Tempo Real** não mostra valores simulados: no estado atual,
nenhuma integração implementada retorna cotação oficial de entregadores.

O cadastro empresarial formata CNPJ, CPF e CEP e consulta ViaCEP ao sair do
campo de CEP. A consulta preenche logradouro, bairro, cidade e UF quando
disponíveis, sem bloquear o preenchimento manual em caso de indisponibilidade.
O CEP é enviado como dado do onboarding; não é buscado em nome do usuário sem
ação no formulário.

Itens do cardápio são persistidos em `tenant_delivery_catalog_items`, sempre
filtrados pelo tenant autenticado. O usuário pode criar, editar, remover e
exportar um JSON canônico direcionado a iFood, 99Food, Rappi, Uber Eats/Direct
ou Keeta. A opção de dados sintéticos é local ao tenant e serve para validar a
interface/API, não são credenciais nem itens enviados ao parceiro.

Pedidos internos são lidos e escritos por `/api/tenant/delivery/orders`. Os
detalhes de cada pedido são cifrados em repouso. O frontend fornece quadro
Kanban por estado e cache local cifrado para leitura offline durante a sessão
ativa.

### iFood — adaptador em produção

O Back-Node implementa o fluxo Distributed OAuth do iFood e o módulo Catalog
API v2.0. Atualmente, os endereços de autenticação e API estão fixos em
`merchant-api.ifood.com.br`; o projeto não tem seleção nem configuração de
endpoints de sandbox. Trate qualquer credencial configurada como acesso a
produção e não use credenciais de teste até que um ambiente de sandbox seja
implementado e validado. O segredo é enviado à API do Back-Node e armazenado
cifrado por tenant; não é devolvido na listagem nem enviado diretamente pelo
navegador ao iFood.

1. Obtenha uma aplicação e credenciais autorizadas para o ambiente que o
   adaptador suporta atualmente.
2. Em **APIs e agentes**, salve as credenciais. Gere o código temporário. O responsável da loja acessa o Portal do Parceiro
   [para autorizar a aplicação](https://portal.ifood.com.br/apps/code), digita
   o código gerado e concede as permissões solicitadas. Confirme que a loja e
   as permissões são adequadas para produção.
3. Informe no Grid o authorization code fornecido pelo Portal. O Back-Node
   troca o código e o verifier por tokens; verifier, access token e refresh
   token ficam cifrados no registro da integração.
4. Busque as lojas autorizadas e vincule a loja correta. O
   Back-Node obtém e valida o Merchant ID pela Merchant API; não é preciso
   copiá-lo manualmente.
5. Use **Testar acesso e listar catálogos** para conferir a conexão.
6. Cadastre/revise o catálogo interno. Em **Cardápio**, **Publicar catálogo
   local** exige autorização/conexão ativa e confirmação explícita; usa os
   endpoints de escrita do Catalog API v2.0 implementados para criar categorias
   ausentes e enviar itens. A API pode recusar gravações conforme as permissões
   concedidas e homologação da aplicação. Revise o resultado no Portal do
   Parceiro; o Grid não garante que toda aplicação tenha acesso de escrita.
   Imagens do menu público não são enviadas ao iFood.
   O Grid preserva os IDs do item e do produto ao importar, editar e publicar
   novamente; também usa o tipo da categoria iFood no item enviado. Após
   atualizar uma instalação existente, importe o catálogo novamente antes de
   editar/publicar itens que já tinham sido importados, para registrar os IDs
   remotos e evitar que o iFood rejeite a troca de `productId`.
   Para categorias do tipo Pizza, o Grid consulta a configuração completa da
   categoria e envia os tamanhos, massas e bordas disponíveis junto ao item.
   Configure ao menos uma opção de cada tipo no Portal do Parceiro antes de
   publicar; o Grid não inventa opções ou preços de pizza.

O Merchant ID pode ser consultado pela rota oficial `GET
/merchant/v1.0/merchants`, mas o Grid faz essa consulta após o consentimento e
apresenta uma seleção segura das lojas às quais a aplicação tem acesso. Nunca
cole Client Secret em chat, issue ou documentação. Se ele for exposto,
revogue/rotacione-o no portal Developer e atualize a credencial no Grid.

A autorização e a solicitação de publicação foram implementadas conforme as páginas oficiais
de [autenticação Distributed](https://developer.ifood.com.br/en-US/docs/food/guides/modules/authentication/distributed)
e [endpoints do catálogo](https://developer.ifood.com.br/en-US/docs/food/guides/modules/catalog/endpoints).
O uso dos endpoints de escrita depende dos escopos concedidos à aplicação e das
regras/homologação do iFood; sucesso da solicitação não substitui a revisão do
catálogo no Portal. Remover um item do catálogo interno não o remove
automaticamente do iFood; a gestão de exclusões remotas fica fora deste fluxo.
O identificador do merchant precisa pertencer a uma loja autorizada para essa
aplicação. Os logs de integração registram também a mensagem segura devolvida
em erros HTTP do iFood, junto ao request ID, para diagnosticar recusas de
autorização sem registrar credenciais enviadas na requisição.

Na importação, grupos declarados como uma escolha obrigatória (`min=1`,
`max=1`), com opções nomeadas e preço próprio, são convertidos em produtos
separados, com o nome da opção/tamanho preservado. Adicionais
opcionais/combináveis, opções sem preço individual ou dados incompletos não
são convertidos em um produto potencialmente incorreto: a tela informa o
motivo por item e a ação sugerida.

### Uber Eats — adaptador somente para sandbox

O adaptador usa os hosts oficiais de teste `sandbox-auth.uber.com` e
`test-api.uber.com`. No Hub de Delivery, informe o Application ID no campo
Client ID e o Client Secret; credenciais e tokens são cifrados no Back-Node e
nunca devolvidos ao frontend. O Hub inicia consentimento OAuth
`authorization_code` em uma janela auxiliar, valida um `state` de uso único
com validade de 10 minutos e troca o código no Back-Node. Lojas retornadas pela
autorização podem ser selecionadas e vinculadas ao tenant.

Cadastre no dashboard Uber o Redirect URI exibido no Hub exatamente como
aparece (`<origem do frontend>/?uber_eats_callback=1`). O URI precisa
corresponder à origem do frontend em uso; com ngrok temporário, cadastre a URL
atual ou use domínio estável. O consentimento usa `eats.pos_provisioning`;
validação de loja e publicação usam OAuth `client_credentials` com o escopo
`eats.store`. O token de loja é cifrado junto às credenciais do tenant e
reutilizado até cinco minutos antes da expiração.

Depois de selecionar uma loja, use **Validar credenciais e loja de teste**.
Antes de publicar, selecione explicitamente os dias e horários de atendimento.
O endpoint de substituição de menus pode alterar a disponibilidade da loja;
por segurança, o Grid não inventa horários nem usa 24 horas como padrão.
Cada dia aceita um intervalo que não atravessa a meia-noite. O catálogo enviado
contém somente itens marcados como disponíveis e converte valores em centavos;
itens indisponíveis são omitidos. Revise o resultado na loja sandbox. Pedidos,
webhooks e endpoints de produção não fazem parte deste adaptador, e o fluxo não
foi validado contra uma conta ou endpoint real da Uber.

A Uber informa que acesso a APIs/scopes pode exigir aprovação, acordos e
whitelisting. A configuração mostrada no dashboard, por si só, não comprova
permissão para chamar os endpoints. Consulte os guias oficiais de
[autenticação](https://developer.uber.com/docs/eats/guides/authentication),
[sandbox](https://developer.uber.com/docs/eats/sandbox),
[lojas](https://developer.uber.com/docs/eats/guides/store-integration) e
[cardápios](https://developer.uber.com/docs/eats/guides/menu-integration).
Nunca cole Client Secret em chat, issue ou documentação. Se exposto, revogue-o
no dashboard, gere outro e atualize-o diretamente no Hub local.

99Food, Rappi e Keeta ainda não têm adaptadores comerciais implementados. O
cadastro de suas credenciais não ativa conexão nem sincroniza catálogos ou
importa pedidos; a solicitação pode retornar `501 ADAPTER_NOT_CONFIGURED`.
Pedidos disponíveis continuam sendo os registrados pela API local.

Para validar as mudanças no Back-Node, reconstruir somente a imagem da API
aplica também a migração pendente do catálogo:

```bash
cd back-node
docker compose build backend_api
docker compose up -d --no-deps backend_api
```

## 6. Agentes n8n e token do negócio

O frontend permite criar, listar, testar e remover agentes associados ao
tenant ativo. A API usa `/api/tenant/agents` e filtra registros pelo tenant
autenticado. O agente criado precisa ter nome, papel e URL HTTP(S) de webhook;
o servidor rejeita URL com credenciais embutidas ou fragmento.

Os registros são chamados de agentes n8n e guardam URL de webhook como
metadado de referência. Back-Node e Full-Node incluem uma instância n8n
opcional para testes locais, com editor publicado somente no loopback do host
(`127.0.0.1:5678`) e armazenamento persistente. O workflow de teste pode ser
importado e publicado por `back-node/bin/setup-n8n-test-webhook.sh`; consulte o
[guia do Back-Node](../back-node/README.md#n8n-local-para-testes). A URL na rede
Compose é `http://n8n:5678/webhook/alex-grid-n8n-test`. Não exponha essa porta
diretamente à Internet.

O chat de teste verifica o agente para o tenant e usa a busca RAG daquele
negócio junto ao Ollama local; **não chama o webhook cadastrado
automaticamente**. Workflows em `shared/n8n-workflows/` são exemplos para
instâncias externas; qualquer integração operacional de webhook exige
implementação e proteção explícitas.

Uma plataforma de delivery pode guardar um `n8n_order_agent_id`. O Back-Node
verifica a propriedade do agente, mas o vínculo não implica execução de
workflow ou roteamento automático de pedidos no estado atual.

## 7. Hardware, virtualização e CUDA

`full-node/bin/hardware-detector` analisa tipo de virtualização, arquitetura e
threads de CPU, extensões SIMD, memória, armazenamento, endereço de rede,
GPU NVIDIA, driver/CUDA, compute capability e suporte a GPU pelo Docker. Use
`--json` para obter o relatório estruturado.

O Full-Node seleciona CUDA apenas se detectar GPU NVIDIA e um teste de
container `docker run --gpus all` bem-sucedido. A composição
`docker-compose.gpu.yml` acrescenta reserva de GPU para o serviço Ollama.
Quando o host ou Docker não disponibiliza a GPU, o instalador usa CPU; detecção
de hardware não garante desempenho ou compatibilidade de modelo.

Em VM, passthrough, driver NVIDIA no host e guest, Docker Engine e
`nvidia-container-toolkit` precisam estar corretamente configurados. Se a GPU
for detectada mas o teste Docker falhar, valide o runtime NVIDIA e repita:

```bash
./full-node/bin/hardware-detector --json
docker run --rm --gpus all alpine echo GPU_OK
```

O detector também estima heap do Elasticsearch a partir da RAM e número
recomendado de threads. Revise esses valores para a carga real; não substituem
dimensionamento, testes de carga nem monitoramento.

## 8. Frontend independente, PWA e publicação

O frontend está em `frontend/`, compilado por Vite e sem dependência de
servidores embutidos no backend. A mesma aplicação Web pode ser instalada como
PWA; configurações Tauri e Capacitor fornecem shells Desktop e Mobile. Os
assets estáticos e o shell ficam disponíveis via service worker. O cache de
pedidos usa AES-GCM com chave derivada via HKDF do segredo HMAC e contexto do
tenant. Não há fila de gravações offline: autenticação, mutações e sincronismo
exigem conexão.

Desenvolvimento:

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

Variáveis:

| Variável | Finalidade |
|---|---|
| `VITE_BACK_NODE_URL` | Origem HTTPS da API quando frontend e API não compartilham origem; vazia usa `/api` relativo. Valor `VITE_*` entra no bundle. |
| `BACK_NODE_PROXY_TARGET` | Destino interno do proxy `/api` no Vite durante desenvolvimento. Não é enviado ao bundle. |
| `NGROK_DOMAIN` | Domínio público reservado do túnel; opcional. |
| `VITE_ALLOWED_HOSTS` | Hosts exatos autorizados no Vite, separados por vírgula; normalmente não é necessário com o tunnel script. |

Não coloque PIN, token, passphrase, segredo de API ou `back-conf` em variáveis
`VITE_*`, código fonte ou arquivos `.env` versionados.

### Túnel local com ngrok

Instale/configure o CLI ngrok de acordo com o provedor. O script
`frontend/scripts/dev-tunnel.sh` inicia o Vite em `127.0.0.1:3000`, espera a
resposta local e expõe essa porta; `/api` continua passando pelo proxy para o
Back-Node local:

```bash
cd frontend
BACK_NODE_PROXY_TARGET=http://127.0.0.1:8080 npm run dev:tunnel
```

Sem `NGROK_DOMAIN`, o ngrok atribui uma URL temporária. Para domínio estável,
primeiro reserve o hostname na conta ngrok e valide o controle DNS conforme as
instruções atuais do provedor:

```bash
cd frontend
NGROK_DOMAIN=www.aiex.com \
BACK_NODE_PROXY_TARGET=http://127.0.0.1:8080 \
npm run dev:tunnel
```

`www.aiex.com` é apenas exemplo de configuração: só funcionará se o operador
controlar o domínio, tiver reservado/validado esse hostname no ngrok e tiver
criado os registros DNS exatos indicados no painel do provedor (normalmente
CNAME). Este repositório não comprova propriedade, disponibilidade, DNS ou
reserva do domínio.

O túnel expõe o serviço de desenvolvimento e deve ser usado apenas em
ambientes de teste. Para que outros dispositivos usem o `back-conf`, o
`PUBLIC_API_ENDPOINT` do Back-Node deve apontar para o endereço HTTPS da API
alcançável por esses dispositivos. Se o endpoint do back-conf for uma API
separada da URL pública do frontend, configure também `VITE_BACK_NODE_URL` no
build e configure CORS, OAuth e proxy. Autorize a origem exata em Google OAuth.
Não use túnel público com dados ou credenciais reais.

### Produção com domínio próprio

1. Publique `frontend/dist/` em hosting estático, CDN ou reverse proxy.
2. Aponte o DNS do domínio controlado para o hosting/gateway de produção e
   instale certificado TLS válido.
3. Configure o gateway para servir o frontend e encaminhar `/api/*` ao
   Back-Node por rede privada/TLS; ou compile com `VITE_BACK_NODE_URL` apontando
   para uma API HTTPS separada.
4. Configure `PUBLIC_API_ENDPOINT` no Back-Node para a URL HTTPS pública da
   API, não necessariamente a URL do site estático.
5. Atualize as origens autorizadas do Google OAuth e as políticas de CORS para
   as origens exatas de produção.
6. Compile e teste a versão destinada à publicação:

```bash
cd frontend
npm ci
npm run build
```

Ngrok é ferramenta de túnel para desenvolvimento/homologação, não substitui
gateway de produção, política de acesso, observabilidade ou operação TLS.
Nunca exponha diretamente Vite, API sem gateway, PostgreSQL, Elasticsearch,
Logstash ou Ollama à Internet.

## 9. Segurança e boas práticas

- **Rede:** HTTPS em qualquer endpoint público. Mantenha bancos, Elasticsearch,
  Logstash e Ollama em rede privada; publique apenas o gateway necessário.
- **Segredos:** proteja `.env`, arquivos `.conf`, chaves privadas e chave
  `tenant_credentials.key`; permissões restritas e backups cifrados com
  custódia separada. Não registre PIN, tokens, HMAC, passphrases ou payloads
  decifrados em logs.
- **Transporte de configuração:** transfira envelopes por canal autenticado e
  valide fingerprint por canal independente. Cifra e assinatura não protegem
  contra uma chave de confiança obtida do mesmo arquivo adulterado.
- **Acesso:** use e-mails administrativos mínimos e contas Google protegidas
  por MFA; revise a lista de administradores e o Google Client ID antes de
  publicar.
- **Tenant:** derive tenant no backend a partir de token validado. Adicione
  testes negativos com dois tenants para cada query, endpoint, índice, agente,
  integração e pedido. Não trate IDs enviados pelo frontend como autorização.
- **Replay:** mantenha relógios do servidor sincronizados. Não remova validação
  de timestamp, nonce ou HMAC para contornar falha de integração.
- **Cliente:** segredos do tenant ficam na memória web, mas podem ser acessados
  por XSS enquanto a sessão estiver ativa. Use CSP restritiva, revise
  dependências e não hospede scripts de terceiros desnecessários. O suporte a
  Keychain/Android Keystore ainda não está integrado aos shells nativos.
- **Offline:** apenas shell/assets e snapshot criptografado de pedidos estão
  disponíveis offline. Não prometa mutações ou sincronização posterior.
- **Operação:** monitore espaço em disco, saúde dos containers, backups,
  restauração, logs, expiração de certificados e disponibilidade de Postgres,
  Elasticsearch e Ollama. Ensaiar recuperação é parte da instalação.
- **Chaves:** consulte `configs/security/KEY_ROTATION.md`. Rotação automatizada
  e período de transição não são capacidades garantidas pelo runtime; faça
  ensaio controlado em staging antes de alterar chaves de produção.
- **Estado de produção:** este guia não é certificação de prontidão. Consulte
  `docs/PRODUCTION_READINESS.md` e resolva os bloqueadores ali listados antes
  do go-live.

## 10. Referências para continuar

- [Data-Node](../data-node/README.md)
- [Back-Node e APIs](../back-node/README.md)
- [Full-Node](../full-node/README.md)
- [Frontend e túnel](../frontend/README.md)
- [Checklist de prontidão de produção](./PRODUCTION_READINESS.md)
- [Schemas dos envelopes](../shared/schemas/)
- [Templates de configuração](../configs/templates/)
- [Política de rotação de chaves](../configs/security/KEY_ROTATION.md)

## 11. Desenvolvimento e diagnóstico inicial

Frontend:

```bash
cd frontend
npm ci
npm run build
```

O frontend requer Node.js 22 ou superior conforme as dependências de
Capacitor. Backend:

```bash
cd back-node/backend
mvn test
```

Para validar o estado do runtime, comece pelos scripts do perfil e pelo estado
do Compose:

```bash
./scripts/deploy.sh status back-node
cd back-node
docker compose ps
docker compose logs --tail=100 backend_api
```

Pistas para problemas comuns:

- **API indisponível:** confira se `backend_api` está saudável, se o endpoint e
  porta publicados coincidem com o gateway e se os serviços de dados estão
  acessíveis a partir do container.
- **Falha na conexão com PostgreSQL/Elasticsearch:** confira se o `data-conf`
  foi importado, se host/porta do payload são alcançáveis a partir do Back-Node
  e se as credenciais não foram rotacionadas sem atualizar a configuração.
- **Login Google não inicializa:** confirme `GOOGLE_CLIENT_ID`, as origens e
  redirects registrados no Google Identity Services, a origem HTTPS do site e
  a disponibilidade de `/api/auth/config`.
- **Importação de `back-conf` falha na assinatura:** confirme que o frontend
  consulta o Back-Node emissor correto em `/api/auth/config`; não aceite nem
  substitua a chave pública por uma chave fornecida pelo próprio envelope.
- **Requisições tenant retornam não autorizadas:** importe de novo um envelope
  válido, confira endpoint/relógio do sistema e não reutilize nonce. Se o token
  foi revogado, emita outro envelope pelo fluxo autenticado do proprietário.
- **CUDA não selecionada:** confira `nvidia-smi`, drivers, passthrough quando
  aplicável e o teste `docker run --rm --gpus all alpine echo GPU_OK`; CPU é o
  fallback esperado quando o runtime GPU não está disponível.
- **PWA sem rede:** o service worker mantém assets locais; login, pedidos
  remotos e gravações ainda dependem de conexão. Uma gravação offline não é
  sincronizada automaticamente.

Antes de escalar um incidente, registre versões e mensagens de erro sem
incluir tokens, PINs, passphrases, conteúdo decifrado ou credenciais nos logs
compartilhados.
