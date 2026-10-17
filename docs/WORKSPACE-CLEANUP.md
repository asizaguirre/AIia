# Limpeza do workspace

Este registro descreve a consolidação do workspace em torno dos perfis `data-node`, `back-node`, `full-node` e `frontend`.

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

- A descrição da arquitetura foi centralizada em `docs/ARQUITETURA.md`; `ARQUITETURA.md` na raiz permanece como atalho.
- As árvores antigas `maquina1-dados/`, `maquina2-backend/` e `maquina3-frontend/` foram substituídas pelos diretórios nomeados por papel. O código Java é mantido uma vez em `back-node/backend/` e reutilizado pelo `full-node`.
- `shared/n8n-workflows/` foi mantido como material opcional para instâncias externas. O n8n não é um serviço provisionado pelos Compose.
- `docs/manuals/Modelo de Arquitetura do Sistema e Guia de Integração.pdf` foi mantido como referência histórica, não normativa.
- Chaves, `.env`, configurações de tenant e arquivos criptografados foram preservados; são dados de runtime e não devem ser tratados como arquivos descartáveis.
