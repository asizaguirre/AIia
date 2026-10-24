# Arquitetura do AlEx Grid

Este documento descreve a topologia mantida neste workspace. O `docker-compose.yml` de cada nó é a fonte de verdade para os serviços provisionados.

## Componentes de runtime

| Perfil | Serviços definidos no Compose | Função |
|---|---|---|
| `data-node` | PostgreSQL 16, Elasticsearch 8.15.3 e Logstash | Persistência relacional, índices e sincronização CDC |
| `back-node` | API Spring Boot, Ollama e Nginx | API e serviços de aplicação, inferência local e gateway |
| `full-node` | Os serviços de dados e aplicação em uma rede Compose | Instalação unificada; `docker-compose.gpu.yml` habilita reserva de GPU NVIDIA |

`full-node` constrói a API a partir de `back-node/backend/`, mantendo uma única cópia do código Java.

```mermaid
flowchart LR
    FE[Frontend React / PWA / shells nativos] --> GW[Nginx]
    GW --> API[API Spring Boot]
    API --> PG[(PostgreSQL)]
    API --> ES[(Elasticsearch)]
    API --> OL[Ollama]
    LS[Logstash CDC] --> ES
    PG --> LS
```

Na implantação distribuída, `back-node` conecta-se aos serviços de dados configurados para o cluster. No perfil `full-node`, os serviços compartilham a rede Docker definida pelo Compose. O frontend acessa a API; não se conecta diretamente aos bancos.
O Nginx dos dois perfis resolve `backend_api` pelo DNS interno do Docker em runtime, evitando que uma diferença de poucos instantes na ordem de inicialização impeça a configuração do gateway.

## Perfis de implantação

- **`data-node/`**: Compose, inicialização SQL, mappings Elasticsearch, pipeline Logstash e utilitários de exportação/importação de `data-conf`.
- **`back-node/`**: API Java/Spring Boot, Nginx, Ollama, utilitários de administração e configuração do nó.
- **`full-node/`**: Compose unificado, detecção de hardware, utilitários e compose adicional para hosts NVIDIA.
- **`frontend/`**: aplicação React/TypeScript compilada com Vite; contém manifest e service worker de PWA, além de configurações Tauri e Capacitor.

## Configuração e segurança

Os templates em `configs/templates/` documentam os envelopes de configuração. Os utilitários dos nós implementam operações de cifragem, validação e assinatura; as políticas estão em `configs/security/`. Configurações e chaves reais são locais e devem permanecer fora do controle de versão.

O instalador de cada nó prepara seu `.env` local e o Compose recebe os valores pelo ambiente. O `data-conf` conecta o Back-Node ao Data-Node; a API exige PostgreSQL como fonte autoritativa para negócios, tenants, nonces, agentes n8n e delivery. O `back-conf` contém credenciais cifradas por PIN, assinatura Ed25519 e configuração do endpoint. Consulte o [guia do Back-Node](../back-node/README.md) para as rotas, requisitos de autenticação e dados ainda não suportados por adaptadores externos.

## Integrações opcionais

O runtime padrão **não** provisiona n8n. A API permite registrar metadados de agentes isolados por tenant; `shared/n8n-workflows/` contém exemplos para uma instância externa, que precisam ser configurados e revisados antes do uso. Eles não são dependências de `data-node`, `back-node` ou `full-node`. Adaptadores comerciais para plataformas de delivery não estão incluídos; a API mantém estrutura de integração e pedidos sem declarar uma sincronização externa fictícia.

CUDA só é usada quando o dispositivo NVIDIA e o runtime de GPU estão disponíveis para o Docker dentro do host ou da VM. Em caso contrário, o instalador usa CPU; não há garantia de GPU quando o hipervisor não a expõe ao guest.

Os PDFs em `docs/manuals/` são material de referência, não especificações normativas do runtime atual.

## Pastas compartilhadas e operação

- `shared/schemas/`: schemas JSON compartilhados.
- `shared/n8n-workflows/`: exemplos opcionais para integração externa.
- `shared/requirements.txt`: dependência Python usada nos utilitários criptográficos.
- `configs/security/` e `configs/templates/`: políticas e modelos de configuração.
- `scripts/deploy.sh`: ponto de entrada para deploy distribuído local, Full-Node unificado ou instalação de um componente por host; também gerencia instalação, imagens, inicialização, parada e status. Não provisiona máquinas remotas.
