# Limpeza do workspace

Este registro mantém o histórico das revisões. O layout vigente é descrito em
[Arquitetura e organização do repositório](../architecture/ARQUITETURA.md);
registros anteriores abaixo refletem o estado da época e não definem os alvos
ativos de deploy.

## Removido

| Item | Motivo |
|---|---|
| `scripts/subir-tudo.sh` | Orquestrava o layout legado `maquina1-dados`/`maquina2-backend`, Multipass e nomes de containers que não correspondem aos Compose atuais. |
| `scripts/admin.sh` | Dependia da topologia antiga de duas VMs e verificava serviços não provisionados (como Kibana). Operações de lifecycle ficam em `scripts/deploy.sh`; administração de negócio fica nos utilitários dos nós. |
| `docs/CLINE-OLLAMA-SETUP.md` e `shared/ollama/cline-*.Modelfile` | Configuração específica de uma máquina/extensão Cline, sem participação no runtime e sem referências de execução na stack. |
| `lucide-react`, `clsx`, `tailwind-merge` e `@capacitor/preferences` | Não eram importados pelo código do frontend. |
| `requests` em `shared/requirements.txt` | Não era importado pelos utilitários Python do workspace. |
| Lombok em `back-node/backend/pom.xml` | Não havia imports nem anotações Lombok no código Java. |
| `docs/manuals/Prompts-Plan-Act-Entrega-CrewAI-GPU.pdf` | Material de prompts de planejamento, não documentação do runtime atual. |
| Campo `version` dos arquivos Compose | A versão legada do formato é ignorada pelo Docker Compose atual e só gerava avisos. |
| Anotação ampla de retorno em `BackConfManager.base64ToUint8` | Mantinha o tipo `Uint8Array` genérico e impedia o build com os tipos atuais de WebCrypto; a inferência preserva o buffer compatível sem conversão ou cast. |
| Artefatos de build Maven em `back-node/backend/target/` | Saída compilada/testes, regenerável e não necessária como fonte do projeto. |

## Consolidado ou preservado

- A descrição da arquitetura foi centralizada em `docs/ARQUITETURA.md`; o antigo `ARQUITETURA.md` da raiz foi removido.
- As árvores antigas `maquina1-dados/`, `maquina2-backend/` e `maquina3-frontend/` foram substituídas pelos diretórios nomeados por papel. O código Java é mantido uma vez em `back-node/backend/` e reutilizado pelo `full-node`.
- `shared/n8n-workflows/` foi mantido como material opcional para instâncias externas. O n8n não é um serviço provisionado pelos Compose.
- `docs/manuals/Modelo de Arquitetura do Sistema e Guia de Integração.pdf` foi mantido como referência histórica, não normativa.
- Chaves, `.env`, configurações de tenant e arquivos criptografados foram preservados; são dados de runtime e não devem ser tratados como arquivos descartáveis.

---

## Sessão de Limpeza — Outubro 2026 (Reinício com Arquitetura Oficial AIEX)

### Removido

| Item | Motivo |
|---|---|
| `tatus` (raiz) | Arquivo órfão contendo um git diff de uma sessão de limpeza anterior. Sem valor de código ou documentação. |
| `.deploy.secrets` (raiz) | Arquivo com senhas e segredos em texto claro versionado acidentalmente (PostgreSQL, JWT, Elasticsearch). Removido por segurança. Senhas devem existir apenas em `.env` local não versionado. |
| `ARQUITETURA.md` (raiz) | Arquivo de redirecionamento duplicado (apenas dizia "veja docs/ARQUITETURA.md"). O `README.md` principal já linka para a documentação correta. |
| `back-node/backend/target/` | Diretório de build Maven (113 MB): JAR compilado, classes, relatórios de teste. Artefato regenerável, sem valor no repositório. |
| `frontend/dist/` | Build de produção do Vite. Artefato regenerável via `npm run build`. |

### Atualizado

| Item | Mudança |
|---|---|
| `README.md` (raiz) | Reescrito completamente para refletir a Arquitetura Oficial AIEX: nós, segurança, multi-tenant, fluxo de cadastro, hardware automático e exposição via ngrok. |
| `.gitignore` | Expandido: adicionadas entradas para `.venv/`, `tatus`, `cluster.data-conf` e `__pycache__/`. Reorganizado por seções comentadas. |
| `docs/WORKSPACE-CLEANUP.md` | Atualizado com esta entrada. |

### Preservado sem alteração

- Todo o código-fonte: `data-node/`, `back-node/`, `full-node/`, `frontend/src/`, `shared/`.
- Chaves e arquivos de configuração runtime (`.env`, `*.enc`, `*.key`, `*.pub`).
- `docs/ARQUITETURA.md`, manuais PDF, schemas JSON.
- Workflows n8n opcionais em `shared/n8n-workflows/`.
- Scripts operacionais: `deploy.sh` e scripts de cada nó.

---

## Revisão de limpeza — Outubro 2026

### Ações desta revisão

| Item | Ação | Motivo |
|---|---|---|
| `README.md` da raiz | Reescrito | Alinhado aos serviços e limites do runtime: PostgreSQL como fonte autoritativa, Elasticsearch como índice de busca/RAG, n8n externo e adaptadores comerciais pendentes. |
| `back-node/status.sh` e `full-node/status.sh` | Removida a exibição de tenants a partir de `tenants_registry.json` | Esses JSON não são fonte autoritativa; a API usa PostgreSQL. Evita que o relatório de status apresente um retrato divergente do estado real. |
| `configs/security/KEY_ROTATION.md` | Corrigido | Retiradas instruções de grace period e atualização de `tenants_registry.json` que não são capacidades implementadas no runtime. |
| `.gitignore` | Incluído `.cache/` | Evita que cache local gerado seja incorporado ao repositório. |

### Dependências e estrutura

- Não foram removidas dependências declaradas nesta revisão: os pacotes do frontend têm imports ou suportam scripts Tauri/Capacitor; `cryptography` é usado pelos utilitários Python; as dependências Java pesquisadas têm usos no backend.
- A separação existente `data-node/`, `back-node/`, `full-node/`, `frontend/`, `shared/`, `configs/`, `docs/` e `scripts/` já corresponde às responsabilidades da arquitetura. Nenhuma movimentação de diretórios foi feita para evitar quebrar caminhos dos Compose e scripts.
- `frontend/package-lock.json` foi mantido para instalações reprodutíveis.

### Preservado deliberadamente

- Os JSONs versionados em `back-node/config/` e `full-node/config/` não foram apagados: podem conter estado operacional ou histórico de negócios. O runtime documentado usa PostgreSQL; antes de remover esses arquivos, confirmar que não há dados a migrar ou arquivar.
- Diretórios e arquivos não rastreados preexistentes (por exemplo, caches locais) não foram apagados. `.cache/` passa a ser ignorado para commits futuros.
- Alterações locais preexistentes no backend, remoções já presentes no worktree e `docs/PRODUCTION_READINESS.md` foram preservados.

### Validação recomendada

Executar `npm ci && npm run build` em `frontend/` e `mvn test` em `back-node/backend/`. Revisar `git status --short` antes de commit; não incluir `.env`, chaves, `*.enc`, dados de negócio ou artefatos de build.

---

## Reorganização por ownership

O runtime mantido usa `data-node/`, `back-node/` e `frontend/`. O antigo
Full-Node e o protótipo TypeScript de delivery foram preservados sob
`archive/`; deploy, backup, restore e autoscaling não os tratam como ativos.

| Antes | Depois | Ação |
|---|---|---|
| `shared/schemas/data-conf.schema.json` | `data-node/config/schemas/` | Movido para o node dono do envelope de dados. |
| `shared/schemas/back-conf.schema.json` | `back-node/config/schemas/` | Movido para o node dono do envelope de aplicação. |
| `configs/templates/cluster.data-conf.template.json` | `back-node/config/templates/back-conf.template.json` | Renomeado conforme o envelope ALEXBACK que contém. |
| `configs/templates/tenant.back-conf.template.json` | `data-node/config/templates/data-conf.template.json` | Renomeado conforme o envelope ALEXDATA que contém. |
| `configs/security/KEY_ROTATION.md` | `docs/runbooks/key-rotation.md` | Política/procedimento mantido na documentação central. |
| `shared/n8n-workflows/*.json` | `back-node/config/n8n-workflows/` | Workflows agora ficam com o Compose e o setup n8n que os consomem. |
| `shared/requirements.txt` | Removido | Não havia consumidor de `pip install -r`; os instaladores dos nodes verificam/instalam `cryptography`. |
| `configs/` e `shared/` | Removidos | Não restou código compartilhado que justifique diretório próprio. |
| Scripts/alvos `full-node` | Nodes ativos | Removido suporte a runtime legado; arquivos históricos permanecem arquivados. |
| `src/` | `archive/typescript-delivery-prototype/` | Sem imports fora do próprio conjunto nem configuração de build; preservado sem atribuir-lhe status de runtime. |

`.env` e exemplos continuam no diretório de cada componente: Data-Node mantém
configuração de banco/índice, Back-Node mantém configuração da API/LLM/n8n e
credenciais importadas do `data-conf`, e Frontend contém somente variáveis
públicas de build. Envelopes gerados pelo Data-Node permanecem sob seu node,
pois instaladores e importadores ainda os localizam nesse caminho.

Nginx/gateway fica em `back-node/nginx/`; o Compose já monta os workflows de
`back-node/config/n8n-workflows/`. Os arquivos de monitoring da antiga stack
unificada não são ativos e foram preservados junto ao material arquivado.
