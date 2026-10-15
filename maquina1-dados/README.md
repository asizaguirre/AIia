# Máquina 1 — Persistência & Busca (PostgreSQL + Elasticsearch + Kibana + Logstash CDC)
# Projeto 100% independente: só precisa de Docker + este diretório.
# Consumidores: Máquina 2 (`maquina2-backend`) via portas 5432 (SQL) e 9200 (ES).

## 1. Pré-requisitos
- Docker Engine 24+ e plugin `docker compose` (`docker compose version`)
- Portas livres: 5432 (Postgres), 9200 (Elasticsearch), 5601 (Kibana)
- `M1_BIND_IP=127.0.0.1` restringe o acesso ao host local por padrão. O
  orquestrador configura automaticamente o IP atual da VM Multipass.
- ~3.8 GB RAM total nesta VM: Elasticsearch configurado com heap de 512 MB

## 2. Instalação (5 min)
```bash
./start.sh   # cria .env na 1ª vez, valida a senha, sobe tudo e faz healthchecks
# Na 1ª execução ele cria o .env e pede para editar a senha; rode de novo após editar.
```

Para subir a stack de teste nas duas VMs, execute `./subir-tudo.sh up` no host do
Multipass. O orquestrador inicia as VMs desligadas, instala Docker e as regras
de firewall da M1, descobre os IPs atuais e só inicia a M2 depois que os serviços
de dados estiverem saudáveis. Não há M3 neste ambiente de teste.

## 2b. Sessão admin da infra
```bash
./admin.sh init            # gera senha forte (se placeholder) + valida Postgres/ES/Kibana
./admin.sh status          # revalida Postgres, Elasticsearch e Kibana
./admin.sh reset-password  # troca a senha (cuidado: banco já inicializado exige recriar volume)
```

## 3. Verificar se subiu
```bash
docker compose ps
curl -u elastic http://localhost:9200/_cluster/health   # solicita a senha; deve responder "green" ou "yellow"
curl http://localhost:5601/api/status | head -c 300; echo
PGPASSWORD=SUA_SENHA psql -h localhost -U app_user -d app_db -c '\dt'
# Tabelas esperadas: pages, users, access_requests, custom_agents, clientes
```

## 4. O que cada serviço faz
| Serviço | Porta | Papel |
|---|---|---|
| `postgres` | 5432 | **Fonte da verdade**: tabelas `pages/users/access_requests/custom_agents/clientes` (criadas via `init-db.sql`) |
| `elasticsearch` | 9200 | **Leitura rápida**: índices `public_pages` e `clientes` (+ busca vetorial/RAG `dense_vector` 768) |
| `kibana` | 5601 | Gestão visual do Elastic (Data Views, consultas, dashboards) |
| `logstash` | — | CDC frio: `SELECT ... FROM clientes WHERE updated_at > :sql_last_value` a cada 30s → índice `clientes` (`doc_as_upsert`; `deleted_at` preenchido vira `delete`) |

> O caminho quente de `pages` é a projeção in-app do backend da Máquina 2
> (`refresh=wait_for`, <2s). O Logstash aqui cuida só de `clientes`/analytics.

## 5. Segurança / rede (VMs Multipass)
- O endereço atual da M2 e o endereço de origem do host administrador são
  descobertos automaticamente pelo orquestrador. A M1 aceita Postgres e
  Elasticsearch somente da M2 e Kibana somente do host administrador.
  O `subir-tudo.sh up --only=m1` instala e habilita uma regra persistente na
  cadeia `DOCKER-USER`; para configurar manualmente na M1:

  ```bash
  sudo ./configure-firewall.sh install <IP-ATUAL-DA-M2> <IP-DO-HOST-ADMIN>
  sudo systemctl status m1-docker-firewall.service
  sudo iptables -S M1-DOCKER-FILTER
  ```

  A regra persiste após reinicialização e reaplica após reinícios do Docker.
  Ela filtra portas publicadas pelo Docker antes do encaminhamento: 5432/9200
  aceitam somente o IP descoberto da M2, e 5601 somente o host administrador
  descoberto pelo host. O orquestrador atualiza as regras se os IPs mudarem.
  UFW isoladamente não é suficiente
  para essas portas publicadas pelo Docker. Valide de M2 e também de um endereço
  não autorizado depois de iniciar os serviços.
- Mantenha `POSTGRES_PASSWORD` forte e exclusivo.

### Autenticação do Elasticsearch

O Elasticsearch 8.15.3 já inclui X-Pack Security; não existe pacote separado
para instalar. O `start.sh` habilita `xpack.security.enabled`, gera credenciais
aleatórias quando faltarem e configura usuários distintos para a API da M2,
ingestão/monitoramento do Logstash e Kibana. Os segredos ficam somente no `.env` local (permissão `600`)
ou em `.deploy.secrets` quando a stack é criada por `subir-tudo.sh`; não os
copie para o README, terminal compartilhado ou repositório.

Suba a stack por `./start.sh` — não basta executar `docker compose restart
elasticsearch`, pois isso não cria/configura os usuários de serviço. O healthcheck,
Logstash, Kibana e a API da M2 já usam suas credenciais próprias. Não use
`docker compose down -v`: isso apagaria os volumes de dados.

Para consultar o cluster sem colocar a senha no comando ou no histórico do Bash,
use `curl -u elastic http://localhost:9200/_cluster/health`; o `curl` solicitará
a senha interativamente. A API HTTP ainda usa `http://` nesta rede privada; não
exponha a porta 9200 a redes não confiáveis. Para acesso fora da rede isolada,
configure TLS/certificados antes.

## 6. Operação
```bash
docker compose logs -f logstash        # acompanhar CDC
docker compose logs -f postgres
docker compose down                    # parar (mantém dados nos volumes)
docker compose down -v                 # APAGA todos os dados (cuidado!)
```

## 7. Conteúdo deste diretório
```
maquina1-dados/
  start.sh                      # sobe tudo + healthchecks (uso: ./start.sh [--rebuild])
  admin.sh                      # admin da infra: init|status|reset-password
  docker-compose.yml            # os 4 serviços
  .env.example                  # copie para .env e configure
  init-db.sql                   # schema inicial (tabelas + triggers updated_at)
  elasticsearch/mappings/       # mappings de referência (public_pages, clientes)
  logstash/Dockerfile           # imagem com plugins jdbc + elasticsearch
  logstash/pipeline/logstash.conf  # pipeline CDC de clientes
  README.md                     # este guia
```
