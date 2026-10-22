# Checklist de prontidão para produção

**Produto:** AlEx Grid

**Data da avaliação do repositório:** 20 de outubro de 2026
**Escopo:** inspeção estática dos arquivos, Compose, scripts e documentação
presentes no workspace. Não representa auditoria independente, teste em
staging, certificação de segurança, validação de domínio ou comprovação de
operação de produção.

> ## Decisão atual: NO-GO para produção
>
> Há implementações úteis de configuração criptográfica, autenticação,
> isolamento tenant no backend, PWA, persistência e detecção de CUDA. Porém, o
> workspace não comprova operação segura de produção. Em particular, a
> configuração atual publica portas internas em interfaces amplas, o gateway
> tem CORS `*`, faltam testes de isolamento, backup/restore ensaiado,
> monitoramento operacional e adaptadores reais de delivery. Não exponha o
> sistema com os valores padrão até resolver os bloqueadores desta lista.

## Como usar e interpretar

- **✅ Implementado no código:** existe implementação/configuração no
  repositório. Não significa validação no ambiente final.
- **🟡 Parcial:** há uma base, mas falta teste, endurecimento, integração ou
  procedimento operacional.
- **⬜ Pendente:** não foi encontrada evidência suficiente no workspace.
- **⛔ Bloqueador:** item que deve ser concluído e evidenciado antes de liberar
  a capacidade correspondente em produção.

Marque as caixas somente após anexar evidência verificável (log de execução
sem segredos, resultado de teste, configuração aprovada ou registro do
exercício). Um checklist preenchido por leitura de código não substitui
validação de ambiente. Para cada item concluído, registre responsável, data,
ambiente e artefato de evidência no processo operacional da equipe.

## 1. Resumo executivo por capacidade

| Área | Estado atual | Decisão para produção |
|---|---|---|
| Envelopes `data-conf` e `back-conf` | 🟡 Criptografia e verificações estão implementadas; há divergência de schema e lacunas de operação/rotação. | ⛔ Alinhar e testar formato, custódia, rotação e recuperação. |
| Isolamento de tenants | 🟡 Filtro HMAC/token/nonce e escopo por tenant existem em rotas relevantes. | ⛔ Testes adversariais de isolamento por endpoint e RAG são obrigatórios. |
| Exposição de rede | ⛔ Compose publica por padrão PostgreSQL, Elasticsearch, Ollama e API em `0.0.0.0`; gateway tem CORS curinga e não termina TLS. | ⛔ Restringir bind/firewall e publicar somente gateway protegido por TLS e CORS restrito. |
| Frontend/ngrok/domínio | 🟡 Vite, proxy de desenvolvimento e script ngrok estão preparados. | ⛔ Validar propriedade/DNS/TLS/OAuth e separar túnel de produção. |
| Integrações de delivery | 🟡 Onboarding, metadados, pedidos internos e credenciais cifradas existem. | ⛔ Adaptadores comerciais não existem; não anunciar sincronização externa. |
| Agentes n8n | 🟡 Metadados e chat RAG tenant-scoped existem. | ⛔ n8n não é provisionado e webhook não é invocado pelo runtime. |
| Hardware/CUDA | ✅ Detecção e seleção condicional CPU/CUDA existem. | 🟡 Homologar hardware/VM, carga, drivers e comportamento de fallback. |
| Backup e recuperação | ⬜ Não há procedimento completo automatizado/documentado nem restore comprovado. | ⛔ Definir RPO/RTO, incluir todas as chaves e fazer exercício de restauração. |
| Monitoramento e resposta | 🟡 Healthchecks parciais e Actuator restrito existem. | ⛔ Falta observabilidade operacional, alertas e exercício de incidentes. |
| Testes de carga/falha | 🟡 Há testes unitários pontuais de backend. | ⛔ Não foram encontrados testes abrangentes de integração, carga ou resiliência. |
| Limpeza do workspace | 🟡 `.gitignore` cobre classes de segredos/build; há estado local e JSON legado que requer triagem. | ⛔ Revisar diff, segredos históricos, arquivos rastreados e artefatos antes do release. |

## 2. Arquivos de configuração, chaves e credenciais

### Estado observado

| Verificação | Estado | Evidência e trabalho restante |
|---|---|---|
| `data-conf` cifrado | ✅ Implementado no exportador com PBKDF2-HMAC-SHA256 (600.000 iterações), AES-256-GCM, salt de 32 bytes e nonce de 12 bytes. | Testar vetores e limites em todas as plataformas de instalação suportadas. |
| Assinatura do `data-conf` | ✅ Ed25519 e SHA-256 de ciphertext; importador do Back-Node requer fingerprint confiável. | Distribuir fingerprint por canal independente e registrar custódia. O comando `verify` isolado sem fingerprint não autentica a identidade do emissor. |
| `back-conf` cifrado e assinado | ✅ Emissão após aprovação/PIN; PBKDF2-HMAC-SHA256, AES-256-GCM e assinatura Ed25519 do Back-Node. | Validar fluxo integral em staging, expiração, revogação e troca de chave. |
| Verificação no frontend | ✅ Tamanho máximo de 1 MiB, hash, parâmetros, validade, chave confiável publicada pelo servidor, assinatura e tag GCM são validados. | Testar arquivos inválidos/limites e confirmar que nenhuma falha deixa sessão parcial ativa. |
| Schema vs. exportador `data-conf` | ⛔ Divergência conhecida. O schema requer `created_at`/`expires_at`; exportador atual não escreve esses campos e importador não impõe expiração. | Alinhar schema, exportador, importador e política de validade; adicionar testes de compatibilidade antes de produção. |
| Permissões de `.env` e chaves | ✅ Instaladores criam alguns arquivos com modos restritos (`0600`) e diretórios com acesso limitado. | Verificar em instalação real, dono/grupo, volumes Docker, backups, cópias e permissões após atualização/restauração. |
| Passphrase de `data-conf` | 🟡 O exportador aceita argumento ou variável de ambiente; instalador atual passa a passphrase como argumento. | Preferir prompt interativo ou mecanismo de segredo protegido; eliminar exposição em process list, shell history, CI e logs. |
| Rotação e revogação | 🟡 Há orientação em `configs/security/KEY_ROTATION.md`; runtime não garante rotação automatizada nem período de transição. | Implementar e ensaiar processo de substituição/revogação dos certificados e credenciais, incluindo clientes já emitidos. |
| Chave mestra de credenciais tenant | 🟡 Chave AES local protege dados de delivery/onboarding em repouso. | Backup cifrado, recuperação e rotação da chave ainda precisam ser demonstrados; perder a chave torna dados cifrados ilegíveis. |
| Transporte e retenção dos envelopes | ⬜ Não há evidência de canal corporativo, inventário de cópias ou política de retenção implementados. | Definir entrega autenticada, armazenamento temporário, descarte seguro, responsáveis e resposta a perda/exposição. |

### Critérios obrigatórios de aceite

- [ ] Publicar e versionar a especificação real dos envelopes, campos
  obrigatórios, codificação, dados associados, limites de KDF, validade e
  compatibilidade.
- [ ] Corrigir a divergência schema/exportador/importador de `data-conf` e
  validar arquivos antigos e novos.
- [ ] Testar: ciphertext adulterado, assinatura inválida, chave/fingerprint
  divergente, PIN incorreto, envelope expirado, versão não suportada, campos
  ausentes, KDF fora dos limites, Base64 malformado e arquivo acima do limite.
- [ ] Confirmar que uma importação malsucedida não grava `.env`, não ativa
  credenciais parciais e não deixa segredos em memória além do necessário.
- [ ] Demonstrar entrega/backup cifrado e recuperação das chaves privadas
  Ed25519, `tenant_credentials.key`, segredo JWT e passphrases, com custódia
  separada e acesso auditado.
- [ ] Ensaiar troca de chave pública confiável e reemissão/rotação de
  `back-conf`; documentar impacto e revogação de configurações anteriores.
- [ ] Remover passphrases de argumentos de processo, histórico de shell,
  pipeline CI, saída de debug e telemetria.

## 3. Isolamento de tenants e autenticação

### Implementado

- O filtro de API tenant exige `X-Tenant-ID`, `X-Tenant-Token`,
  `X-Timestamp`, `X-Nonce` e `X-Signature`.
- O token bruto não é usado como registro autoritativo; a API valida credencial
  do tenant no PostgreSQL, verifica HMAC-SHA256 da mensagem
  `tenant_id:timestamp:nonce:body`, restringe desvio temporal a cinco minutos
  e persiste nonces para proteção contra replay.
- O PostgreSQL é fonte autoritativa para cadastros, tenants, nonces, agentes e
  delivery. JSONs antigos não devem ser usados como fonte atual.
- Controllers de agentes/delivery usam tenant autenticado; associação de
  agente a integração é validada quanto à propriedade do tenant.

### Lacunas que bloqueiam liberação

| Verificação | Estado | Critério de aceite |
|---|---|---|
| Teste negativo de leitura/escrita entre tenants | ⬜ | Com dois tenants A/B, tokens válidos de A não podem ler, alterar, excluir ou inferir dados de B em nenhuma rota, resposta ou erro. |
| Busca RAG e índices Elasticsearch/CDC | 🟡 Código contém consultas tenant-scoped; prova abrangente de índices/CDC não foi encontrada. | Teste de integração contra serviços reais confirma filtro obrigatório em ingestão, busca, atualização e exclusão. |
| Rotas administrativas e autorização | 🟡 Há verificações de papel nas rotas de negócio. | Inventariar todos endpoints e garantir autorização server-side, identidade mínima, trilha auditável e ausência de bypass por parâmetros de e-mail. |
| Replay, concorrência e nonce | ✅ Verificação no filtro implementada. | Testar requests repetidos concorrentes, relógio desviado, nonce reutilizado e assinatura/corpo alterados em integração. |
| Revogação de token/segredo | ⬜ | Definir operação de revogação e comprovar que novas requisições são negadas e clientes conseguem reemitir/importar credencial. |
| Cache e mensagens de erro | 🟡 Cache offline usa tenant como contexto; não há prova completa de não exposição por logs/erros. | Verificar cache, exportações, observabilidade, headers e erros para vazamento de IDs, payloads ou dados cross-tenant. |

### Checklist de aceite

- [ ] Inventariar todos controllers, rotas, consultas SQL, buscas Elasticsearch,
  jobs CDC, caches e ferramentas administrativas.
- [ ] Criar matriz de autorização endpoint × papel × tenant; manter como teste.
- [ ] Executar testes com pelo menos dois tenants para listagem, CRUD,
  onboarding, credenciais, pedidos, agentes/chat, RAG, busca, erros/not-found e
  operações concorrentes.
- [ ] Validar tenant exclusivamente a partir de autenticação server-side; não
  confiar em `tenant_id` do corpo, query string ou estado da interface.
- [ ] Testar tenant/token divergentes, assinatura alterada, nonce repetido,
  timestamps antigos/futuros, revogação e expiração.
- [ ] Revisar logs para que tokens, HMAC, payloads empresariais e credenciais
  não sejam registrados em claro.

## 4. Rede, frontend e exposição ngrok → `www.aiex.com`

### Estado observado

- ✅ O frontend é independente e oferece build Vite, manifest/PWA, service
  worker, shell Tauri e Capacitor.
- ✅ O script `frontend/scripts/dev-tunnel.sh` mantém Vite em loopback e
  encaminha `/api` pelo proxy Vite; `NGROK_DOMAIN`, `BACK_NODE_PROXY_TARGET`,
  `VITE_BACK_NODE_URL` e `VITE_ALLOWED_HOSTS` estão documentados/configuráveis.
- ✅ A documentação deixa claro que `www.aiex.com` depende de controle do
  domínio, reserva/validação no ngrok e registros DNS indicados pelo provedor.
- ⛔ O script ngrok é para desenvolvimento/homologação. A existência do script
  não valida domínio, DNS, certificado, OAuth ou proteção da API.
- ⛔ O Nginx versionado inclui `Access-Control-Allow-Origin: *` e escuta HTTP
  na porta 80; não é configuração de terminação TLS ou política CORS adequada
  para produção.
- ⛔ Os Compose publicam por padrão portas de PostgreSQL, Elasticsearch,
  Ollama, API e Data-Node em `0.0.0.0`. Isso requer correção de bind, firewall
  e desenho de rede antes de expor o host.
- 🟡 O frontend offline-first mantém shell/assets e snapshot cifrado de
  pedidos, mas login/mutações dependem de rede; não existe fila offline de
  gravações.

### Checklist para desenvolvimento via ngrok

- [ ] Usar apenas dados de teste, contas OAuth de desenvolvimento e tenants
  descartáveis; não publicar credenciais reais ou ambientes produtivos.
- [ ] Executar `cd frontend && BACK_NODE_PROXY_TARGET=http://127.0.0.1:8080 npm run dev:tunnel`.
- [ ] Confirmar que API, bancos e Ollama não ficam expostos diretamente pelo
  túnel; o túnel deve apontar somente para Vite.
- [ ] Para domínio estável, reservar e validar o hostname na conta ngrok e
  criar no DNS os registros exatamente indicados pelo provedor.
- [ ] Autorizar a origem HTTPS exata no Google OAuth e verificar fluxo de
  login/callback a partir de outro dispositivo.
- [ ] Se o `back-conf` for importado em dispositivo remoto, configurar
  `PUBLIC_API_ENDPOINT` com endpoint HTTPS acessível a esse dispositivo,
  emitir novo envelope e validar importação/chamada autenticada.
- [ ] Não usar ngrok temporário como endereço persistente: a URL muda e
  envelopes que codificam endpoint não são atualizados automaticamente.
- [ ] Encerrar túnel e processo de desenvolvimento após o teste; remover
  credenciais e dados descartáveis segundo política local.

### Checklist para produção em domínio próprio

- [ ] Confirmar domínio e DNS sob controle da organização. `www.aiex.com` é
  uma possibilidade/documentação, não uma propriedade ou reserva comprovada
  por este projeto.
- [ ] Publicar assets estáticos em host/CDN ou gateway de produção com TLS,
  certificado válido, renovação automática e política de headers.
- [ ] Remover CORS curinga; permitir somente origens explícitas necessárias e
  validar preflight para `Authorization` e cabeçalhos HMAC tenant.
- [ ] Terminar TLS no reverse proxy gerenciado; encaminhar `/api/*` a backend
  privado e não servir Vite dev server publicamente.
- [ ] Vincular PostgreSQL, Elasticsearch, Ollama e API a interfaces/rede
  privadas; aplicar firewall/security groups e verificar portas externas com
  varredura autorizada.
- [ ] Configurar `PUBLIC_API_ENDPOINT` com URL HTTPS real do Back-Node antes de
  emitir `back-conf`; testar domínio/certificado a partir de redes externas.
- [ ] Definir `VITE_BACK_NODE_URL` somente quando API usar origem distinta;
  lembrar que variáveis `VITE_*` são incorporadas no bundle e nunca podem
  conter credenciais.
- [ ] Configurar OAuth com origens de produção exatas; revisar CORS, CSP,
  cookies/session, redirect URIs e política de conteúdo.
- [ ] Testar PWA em browsers e dispositivos suportados, online/offline,
  atualização do service worker, assets antigos e perda de conexão.
- [ ] Registrar evidência de TLS, DNS, CORS, headers, endpoints, teste de
  autenticação e revisão de superfície pública.

## 5. CUDA e hardware

### Estado observado

- ✅ `full-node/bin/hardware-detector` detecta virtualização, CPU/threads,
  SIMD, memória, armazenamento, endereço de rede, NVIDIA/CUDA e capacidade de
  usar GPU em container.
- ✅ Full-Node escolhe Compose com GPU quando GPU NVIDIA e `docker run --gpus
  all` funcionam; caso contrário usa CPU.
- 🟡 A detecção estima heap Elasticsearch e threads, mas não comprova capacidade
  sustentada, compatibilidade de modelo ou desempenho em produção.
- ⬜ Não foi encontrada evidência de homologação em hardware/VM de produção,
  teste de aquecimento, falha de driver ou operação prolongada.

### Checklist de aceite

- [ ] Registrar modelo/arquitetura de CPU, RAM, disco, GPU, VRAM, driver,
  compute capability, versão Docker e `nvidia-container-toolkit`.
- [ ] Em VM, comprovar passthrough de GPU e visibilidade no host, guest e
  containers. Sem isso, aceitar formalmente operação CPU e estimar capacidade.
- [ ] Executar `./full-node/bin/hardware-detector --json` e
  `docker run --rm --gpus all alpine echo GPU_OK` no host alvo.
- [ ] Exercitar carga real do modelo Ollama escolhido, concorrência, latência,
  VRAM/RAM e consumo térmico/energia; definir limites e alertas.
- [ ] Confirmar fallback CPU previsível após remoção/inacessibilidade da GPU e
  reinício seguro após falha do container.
- [ ] Revisar valores de heap Elasticsearch e limites de threads com o perfil
  real; não usar heurísticas do detector como dimensionamento final.
- [ ] Planejar atualização/reversão de driver, toolkit, imagens e modelo, com
  versões fixadas e janela de manutenção.

## 6. Integrações de delivery e n8n

| Capacidade | Estado | Critério para uso em produção |
|---|---|---|
| Checklists/cadastro de parceiros | ✅ A tela e APIs mantêm guias e onboarding por tenant. | Validar dados e requisitos diretamente com cada fornecedor e responsável jurídico/comercial. |
| Credenciais de API | 🟡 UI envia secrets ao Back-Node, que declara cifragem em repouso. | Testar cifra, permissões da chave, logs, respostas, rotação, backup e recuperação. |
| Catálogo e sync | ⛔ Adaptadores oficiais não estão implementados; endpoint pode retornar `501 ADAPTER_NOT_CONFIGURED`. | Não habilitar como integração operacional até implementar contrato, OAuth, rate limit, retries, idempotência, reconciliação e homologação do fornecedor. |
| Pedidos externos | ⛔ Não há comprovação de ingestão real de marketplaces. Os pedidos são os registrados pela API interna. | Implementar/verificar webhooks ou polling oficial, deduplicação, assinatura, ordenação, estados e conciliação. |
| Pedido/status interno | ✅ API e Kanban permitem registrar e avançar pedidos internos. | Definir regras de transição, autorização, trilha auditável e teste de concorrência antes de operação. |
| Agentes n8n | 🟡 Registro, vínculo por tenant e chat via Ollama/RAG existem. | A instância n8n não é provisionada e URL webhook é metadado; não existe execução automática confirmada. |

### Checklist de aceite

- [ ] Definir quais plataformas e operações serão lançadas; não exibir integração
  não homologada como conectada.
- [ ] Obter credenciais e homologação oficial de cada fornecedor; validar
  escopos mínimos, limites, termos e fluxo de revogação.
- [ ] Implementar adaptador isolado por fornecedor com timeout, retry
  controlado, circuit breaker, idempotência, deduplicação e backoff.
- [ ] Validar assinatura e timestamp de webhooks recebidos; limitar tamanho de
  payload e evitar SSRF/redirects para endpoints internos.
- [ ] Implementar reconciliação de pedidos/catálogo, rastreamento de
  correlação, dead-letter/reprocessamento e política de conflitos.
- [ ] Testar credenciais incorretas/expiradas, rate limiting, indisponibilidade,
  respostas parciais e duplicatas.
- [ ] Para n8n, provisionar separadamente, proteger credenciais, TLS,
  autenticação do webhook, segregação por tenant, allowlist de destinos,
  auditoria e limites de execução.
- [ ] Demonstrar que exclusão/alteração de agente invalida vínculos ou os
  trata de forma segura; provar que nenhum tenant pode chamar workflow de
  outro.

## 7. Backup e recuperação

### Estado observado

- ⬜ Não foi encontrada rotina completa de backup/restore, retenção definida,
  RPO/RTO aprovado ou evidência de recuperação testada.
- ✅ PostgreSQL, Elasticsearch, Logstash e Ollama têm volumes Docker nomeados.
  Volume persistente não é backup.
- ⛔ Chaves e configurações locais são essenciais para recuperar dados
  cifrados; perdê-las pode impossibilitar acesso a credenciais/onboarding e
  reemissão de envelopes.

### Checklist obrigatório antes do go-live

- [ ] Definir e aprovar RPO/RTO por serviço e por tipo de dado.
- [ ] Criar backup consistente do PostgreSQL (incluindo roles/grants e
  migrações) e definir backup/rebuild de índices Elasticsearch/CDC.
- [ ] Incluir `.env` necessário, chaves Ed25519, `tenant_credentials.key`,
  segredos JWT e material de confiança em backup cifrado e acesso separado.
- [ ] Decidir se Elasticsearch é restaurado de snapshot ou reconstruído a
  partir de PostgreSQL/CDC; documentar sequência e consistência.
- [ ] Incluir workflows n8n/configuração externa se forem utilizados e definir
  backup separado de credenciais.
- [ ] Armazenar cópias fora do host/conta de produção, cifrar em trânsito e
  repouso, controlar acesso, retenção e imutabilidade quando exigida.
- [ ] Implementar alertas de falha de backup, idade do último backup, espaço e
  erro de snapshot.
- [ ] Fazer exercício documentado de restauração completa em ambiente isolado,
  incluindo chaves, conectividade, migrações, autenticação e acesso tenant.
- [ ] Medir tempo real de restauração, validar integridade/contagens e aprovar
  RPO/RTO alcançados; repetir em periodicidade definida.
- [ ] Provar que backups e relatórios não contêm passphrases em claro nem são
  acessíveis ao mesmo comprometimento que o host principal.

## 8. Monitoramento, alertas e operação

### Estado observado

- ✅ Compose de dados tem healthchecks para PostgreSQL e Elasticsearch.
- 🟡 Backend inclui Spring Actuator, mas configuração expõe apenas `health` e
  `info`, com detalhes de health ocultos.
- ⬜ Não há evidência de stack de métricas/logs/traces, SLOs, alertas
  configurados, on-call ou runbooks completos.
- ⛔ Nginx e Compose atuais não devem ser considerados gateway de produção
  endurecido.

### Checklist de aceite

- [ ] Definir SLIs/SLOs para disponibilidade e latência de frontend, API,
  login, operações tenant, RAG, Ollama e integrações externas.
- [ ] Monitorar saúde e saturação de CPU, RAM, swap, disco/inodes, GPU/VRAM,
  containers, pool de conexões, locks/queries PostgreSQL, heap/cluster
  Elasticsearch, filas/atraso CDC e latência Ollama.
- [ ] Coletar logs estruturados centralizados e correlacionáveis sem dados
  pessoais desnecessários, tokens, HMACs, PINs, passphrases ou payloads
  sensíveis.
- [ ] Definir retenção, controle de acesso, auditoria e proteção contra
  alteração dos logs.
- [ ] Alertar sobre indisponibilidade, degradação, armazenamento, falha de
  backup, erro de migration, certificado próximo do vencimento, tentativas
  excessivas de PIN e anomalias de autenticação/replay.
- [ ] Revisar e restringir acesso a Actuator/health/info; não expor endpoints
  operacionais detalhados publicamente.
- [ ] Criar runbooks para queda de API, banco, Elasticsearch, Ollama, falha
  CUDA, comprometimento de chave, tenant suspeito, recuperação de backup e
  indisponibilidade do provedor.
- [ ] Validar que `start.sh`, `status.sh` e `install.sh` carregam `.env` com
  `ES_JAVA_OPTS` contendo espaços, tanto no formato legado sem aspas quanto
  entre aspas, sem interpretar argumentos como comandos de shell.
- [ ] Exercitar alerta/on-call e processo de incidente antes da abertura ao
  público.

## 9. Testes de carga, segurança e falha

### Estado observado

- ✅ Existem testes unitários pontuais de backend para filtro de autenticação,
  JWT, entrega própria e sessão administrativa.
- ⬜ Não foram encontrados testes frontend no workspace.
- ⬜ Não foram encontrados testes sistemáticos de integração multi-tenant,
  teste de carga, caos/falha ou aceitação end-to-end.
- 🟡 `npm run build` é uma verificação TypeScript/build, não teste funcional ou
  de segurança.

### Plano mínimo de validação

- [ ] Executar testes unitários e registrar versão/revisão de código.
- [ ] Adicionar testes de integração com PostgreSQL e Elasticsearch reais ou
  ambientes equivalentes, incluindo migrations e CDC.
- [ ] Testar fluxos Google login → cadastro → aprovação/rejeição → PIN →
  emissão/importação do envelope.
- [ ] Implementar a matriz de isolamento da seção 3 e verificar requests
  concorrentes/replay.
- [ ] Testar caminhos do frontend em desktop e mobile: erros de rede, expiração
  de sessão, importação segura, navegação, acessibilidade essencial, PWA
  offline e atualização de service worker.
- [ ] Definir carga-alvo e cenário: usuários simultâneos, taxa de login,
  pedidos, agentes/chat, busca RAG, tamanho de payload, pico e duração.
- [ ] Rodar carga gradual e pico em staging representativo; registrar
  throughput, p50/p95/p99, erros, CPU, RAM, disco, pool DB, heap ES e VRAM.
- [ ] Estabelecer limites de aceite e corrigir gargalos antes de reteste.
- [ ] Testar falha e recuperação: reinício/crash de API, PostgreSQL,
  Elasticsearch, Logstash, Ollama, gateway, rede, disco cheio, GPU ausente,
  certificado expirado, timeout de provedor e restore.
- [ ] Verificar ausência de perda/duplicação de pedidos e consistência após
  falha, quando esses fluxos forem ativados.
- [ ] Fazer análise de dependências/SBOM, CVEs e revisão de configuração de
  containers antes de congelar release.
- [ ] Conservar relatórios e configuração do teste, sem credenciais ou dados
  pessoais reais.

## 10. Limpeza final do workspace e release

### Estado observado

- ✅ `.gitignore` cobre `.env`, chaves privadas, `.enc`, `.data-conf`,
  `.back-conf`, builds, dependências e caches.
- 🟡 `docs/WORKSPACE-CLEANUP.md` registra limpeza histórica e ressalta que
  arquivos JSON legados podem conter estado a revisar.
- ⛔ O worktree da avaliação contém alterações locais preexistentes, arquivos
  removidos e arquivos não rastreados. Não é um estado de release limpo e não
  se deve descartar essas mudanças sem revisão/autorização.
- ⛔ O histórico registra a remoção de `.deploy.secrets` que continha valores
  sensíveis versionados. Remover um arquivo não remove seu conteúdo do
  histórico Git nem invalida credenciais que possam ter sido expostas.

### Checklist pré-release

- [ ] Fazer `git status --short` e revisar cada arquivo modificado, removido e
  não rastreado; determinar dono, intenção e inclusão no release.
- [ ] Não usar `git reset`, checkout destrutivo ou limpeza ampla para obter
  árvore limpa; preservar mudanças legítimas e remover somente artefatos
  específicos confirmados como descartáveis.
- [ ] Rodar varredura de segredos no conteúdo atual e no histórico Git
  (incluindo `.deploy.secrets`); se houve exposição, rotacionar credenciais e
  avaliar remoção controlada do histórico conforme política.
- [ ] Inspecionar JSONs de `back-node/config/` e `full-node/config/`; não
  presumir que sejam dados fictícios ou seguro de versionar. Migrar/arquivar
  com autorização e mascarar/revogar segredos encontrados.
- [ ] Confirmar `.env`, `keys/`, `*.key`, envelopes, dumps, logs, bancos,
  `node_modules/`, `dist/` e `target/` não entram no commit/imagem de release.
- [ ] Conferir que arquivos públicos `*.pub` não revelam material privado ou
  configuração não destinada a publicação; confirmar que chaves privadas
  permanecem fora da imagem/repositório.
- [ ] Verificar tags, submódulos, dependências, lockfiles, licenças, imagens e
  versões de runtime que compõem a release.
- [ ] Confirmar que nenhum script de instalação imprime segredos ou utiliza
  credenciais padrão/de desenvolvimento.
- [ ] Revisar os comandos de instalação por efeitos no host (instalação de
  pacotes, `sysctl`, Docker, firewall, arquivos) e aprovar em mudança
  operacional.
- [ ] Construir artefatos a partir de checkout limpo e imutável; registrar
  hash, commit/tag, SBOM, resultados de teste e aprovações.
- [ ] Separar configuração de desenvolvimento, staging e produção. Não
  promover `.env` nem dados de um ambiente a outro.

## 11. Bloqueadores antes do go-live

Cada item abaixo precisa de responsável e evidência. Enquanto um bloqueador
aplicável estiver aberto, a decisão continua **NO-GO**.

1. ⛔ **Endurecer rede e gateway:** eliminar exposição pública padrão de
   PostgreSQL, Elasticsearch, Ollama e API; restringir binds/firewall; retirar
   CORS `*`; operar atrás de reverse proxy TLS com origem explicitamente
   permitida.
2. ⛔ **Corrigir e validar envelopes:** resolver campos de tempo divergentes
   do `data-conf`, completar testes adversariais, documentar validade e
   garantir canal independente de confiança.
3. ⛔ **Testar isolamento:** implementar testes multi-tenant abrangentes para
   todos endpoints, SQL, RAG, Elasticsearch, CDC, agentes, delivery, erros e
   concorrência.
4. ⛔ **Criar backup/restore:** aprovar RPO/RTO, incluir dados e chaves
   indispensáveis, armazenar cópia fora do host e demonstrar restauração
   completa.
5. ⛔ **Operação observável:** implantar logs/métricas/alertas, runbooks e
   on-call; testar alertas e resposta a incidentes.
6. ⛔ **Homologar a exposição pública:** comprovar domínio/DNS/TLS, configuração
   OAuth/CORS, endpoint embutido em `back-conf`, atualização de PWA e testes de
   acesso externo. `www.aiex.com` não é automaticamente controlado ou
   reservado.
7. ⛔ **Definir escopo real de delivery:** ou retirar alegação/controles de
   “integração ativa”, ou implementar e homologar adaptadores de marketplace,
   webhooks, sincronização, idempotência e reconciliação.
8. ⛔ **Formalizar n8n:** se necessário para o lançamento, provisionar e
   proteger serviço/workflows e implementar execução autenticada isolada.
   Atualmente, webhooks são metadados e não são chamados automaticamente.
9. ⛔ **Carga e falha:** definir capacidade e executar carga, testes de
   resiliência, recuperação e segurança em staging comparável à produção.
10. ⛔ **Higiene do release:** revisar worktree/histórico e configs JSON
    legadas, invalidar/rotacionar segredos anteriormente expostos e construir
    release reproduzível sem arquivos locais sensíveis.

## 12. Aprovação de go-live

Preencher somente após conclusão das evidências:

| Aprovação | Responsável | Data | Evidência |
|---|---|---|---|
| Engenharia/arquitetura |  |  |  |
| Segurança |  |  |  |
| Operações/backup/restore |  |  |  |
| Produto/integrações externas |  |  |  |
| Aprovação final de release |  |  |  |

**Decisão final:** ☐ GO ☐ NO-GO

**Riscos aceitos e aprovador:** __________________________________________
**Versão/commit e ambiente aprovados:** ___________________________________
