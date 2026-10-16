# Máquina 2 — Backend + IA (Ollama CPU) + RAG + Admin
# Projeto 100% independente: só precisa de Docker + este diretório.
# O backend grava no Postgres e lê/projeta no Elasticsearch da Máquina 1.
# ATENÇÃO: esta VM não tem GPU — o Ollama sobe em CPU (`gpus: all` comentado no compose).

## 1. Pré-requisitos
- Docker Engine 24+ e plugin `docker compose`
- A Máquina 1 no ar e acessível nas portas 5432 e 9200 (firewall libera somente esta VM)
- Porta livre: 8080 (API); Ollama fica somente na rede interna do Docker
- Java/Maven **não** são necessários aqui (o build roda dentro do Docker).
## 2. Instalação
```bash
./start.sh   # valida M1 + .env, sobe tudo, baixa modelos e valida healthcheck
# Flag: ./start.sh --skip-models (pula ollama pull)
```

Para subir as três VMs Multipass de teste, execute `./subir-tudo.sh` no host
(menu) ou `./subir-tudo.sh up`. O script instala Docker se necessário e descobre
os IPs atuais; não dependa de endereços copiados de VMs antigas. Nesta fase a
API fica acessível somente na rede privada Multipass
(`http://<IP-ATUAL-DA-M2>:8080`), não pela Internet.
O acesso externo por celular/PC será configurado depois com HTTPS e uma entrada
segura; não encaminhe a porta 8080 pública neste teste.

Neste ambiente de teste, acesse a interface pelo proxy da M3. O endereço por
IP privado é mostrado por `./subir-tudo.sh ips`; para usar `aiex.com`, configure
DNS ou uma entrada de `hosts` no cliente para apontar à VM3. Se o IP funciona e
`aiex.com:3000` recusa a conexão, verifique resolução DNS, rota, firewall e
encaminhamento da porta: o orquestrador não configura esses itens. Autorize a
origem exata usada no navegador (esquema, domínio e porta) em **Origens
JavaScript autorizadas** do mesmo cliente OAuth cujo ID está em
`GOOGLE_CLIENT_ID`; não use o IP privado como origem OAuth.

## 3. Baixar os modelos de IA (LLM + embeddings)
```bash
docker exec -it ollama_cuda ollama pull nomic-embed-text
docker exec -it ollama_cuda ollama pull qwen2.5:3b
# (O backend também faz pull + warmup com keep_alive=-1 automaticamente.)
```
O perfil padrão usa Qwen 3B para a VM de teste com 4 GB de RAM. Use um modelo
7B apenas em uma máquina com mais memória (recomendado: 8 GB ou mais).

## 4. Verificar + autenticação
```bash
curl http://localhost:8080/api/health
# {"status":"UP","application":"AlEx AI Platform v2"}
```

O acesso à interface exige Google Sign-In. O backend valida a assinatura,
issuer, audiência, expiração e `email_verified` do Google ID token antes de
consultar `ADMIN_EMAILS`/a lista de usuários e emitir um JWT próprio de 8 horas.
As rotas `/api/**` são privadas por padrão; ficam públicas somente health,
configuração do Google, troca inicial da credencial e conteúdo/chat de páginas
públicas. Endpoints administrativos e operações globais exigem papel admin.

`JWT_SECRET` (mínimo 32 bytes) e `ADMIN_EMAILS` são obrigatórios; não há segredo
ou administrador padrão no backend. A interface guarda o JWT apenas em
`sessionStorage` e o envia como Bearer. Para usar o CLI, faça login Google e
importe o JWT de `sessionStorage.alexAccessToken`:

```bash
./admin.sh login                 # cola o JWT sem exibi-lo
./admin.sh session               # valida o papel admin na API
./admin.sh logout                # apaga o token local
```

Nunca use um e-mail digitado como prova de identidade. As rotas de API
restringem parâmetros de identidade à conta do token; rotas globais de
administração, pipeline, dados compartilhados e CRUD de clientes são apenas
para administradores. Por padrão, o CORS aceita apenas same-origin; defina
`FRONTEND_URL` com uma ou mais origens HTTPS separadas por vírgula somente se
o frontend estiver hospedado em outro domínio.

O chat das páginas públicas permanece sem login por definição do produto.
Antes de publicar esse endpoint na Internet, configure limitação de taxa e
proteção contra abuso; também configure domínio/TLS e políticas de segurança
do frontend. A stack Multipass atual continua privada e não constitui, por si
só, um deployment público pronto para produção.

## 5. Migração única do JSON antigo → Postgres (se você já usava a v2 monolito)
```bash
# Com o backend PARADO, rode de qualquer máquina com acesso à Máquina 1:
M1_IP="$(multipass info "${M1_VM:-maquina1-dados}" | awk '/IPv4:/{print $2; exit}')"
pip install psycopg2-binary
POSTGRES_URL=postgresql://app_user:SENHA@${M1_IP}:5432/app_db \
  python3 scripts/migrate-json-to-postgres.py
# Idempotente (ON CONFLICT DO NOTHING). Depois suba o backend normalmente.
```

## 6. Endpoints principais (todos na porta 8080)
| Método | Rota | Papel |
|---|---|---|
| GET | `/api/health` | público |
| GET | `/api/auth/config` | público |
| POST | `/api/access/verify` | credencial Google válida |
| POST | `/api/admin/login` | Google verificado + admin |
| GET | `/api/auth/session` | usuário autenticado |
| GET | `/api/admin/session` | administrador |
| GET/POST | `/api/pages?email=` | usuário autenticado (dono) ou admin |
| GET | `/api/pages/{slug}`, `/public/{slug}` | leitura pública |
| POST | `/api/pages/{slug}/chat` | público; limitar taxa antes de expor |
| POST | `/api/agent/pages/chat` | usuário autenticado |
| GET | `/api/agent/pages`, `/search` | usuário autenticado (dono) ou admin |
| GET/POST | `/api/clientes?email=` | apenas admin |
| GET/POST/PUT/DELETE | `/api/delivery/**` | usuário autenticado; proprietário validado pelo serviço |
| POST | `/api/chat`, `/api/upload` | usuário autenticado |
| `/api/admin/**`, `/api/db`, `/api/pipeline/run` | operações administrativas | apenas admin |

O Elasticsearch protegido da Máquina 1 usa o usuário de serviço
`platform_service`. Configure `ELASTICSEARCH_USERNAME` e
`ELASTICSEARCH_PASSWORD` no `.env` da M2 (o orquestrador central gera e envia
esses valores automaticamente). Não desative a autenticação para fazer a API
subir.

### Entrega própria

As tabelas `configuracao_entrega_loja`, `pedido` e `item_pedido` são criadas
automaticamente pela migração Flyway `V4__delivery_own_store.sql` quando
`POSTGRES_URL` está configurado. Nenhum modelo de IA ou GPU participa do fluxo:
cotação, validação de cobertura, cálculo do total e idempotência são operações
determinísticas do backend.

O `restaurantId` é um UUID gerado pelo sistema chamador. Cada configuração fica
vinculada ao e-mail proprietário; leitura, cotação e pedidos verificam essa
vinculação. Os endpoints usam o mesmo parâmetro `email` e as mesmas verificações
de acesso já adotadas pelos endpoints de clientes e páginas.

Os parâmetros `email` permanecem por compatibilidade com os endpoints existentes,
mas o filtro central compara seus valores com a identidade autenticada do JWT.
Sem Bearer válido, a API responde `401`; identidade divergente ou papel
insuficiente responde `403`. A interface pública de páginas continua acessível
sem login apenas nas rotas de leitura/renderização e chat público.

```http
PUT /api/delivery/restaurants/{restaurantId}/configuration?email=loja@example.com
Content-Type: application/json

{
  "ativo": true,
  "raioMaximoKm": 5.00,
  "taxaBase": 15.00,
  "valorPedidoMinimoFreteGratis": 100.00
}
```

```http
POST /api/delivery/quotes?email=loja@example.com
Content-Type: application/json

{
  "restauranteId": "UUID-DO-RESTAURANTE",
  "valorPedido": 99.00,
  "distanciaKm": 2.50
}
```

```http
POST /api/delivery/orders?email=loja@example.com
Idempotency-Key: checkout-123
Content-Type: application/json

{
  "restauranteId": "UUID-DO-RESTAURANTE",
  "plataforma": "SITE",
  "enderecoEntrega": "Rua A, 100",
  "distanciaKm": 2.50,
  "itens": [
    { "nome": "Produto", "quantidade": 2, "precoUnitario": 30.00 }
  ]
}
```

O frete grátis só é aplicado depois de validar se a distância está dentro da
cobertura. O valor total do pedido é o subtotal dos itens mais a taxa calculada; a distância
informada também é persistida no pedido.
Repetir a mesma chave para o mesmo pedido retorna o registro existente; tentar
reutilizá-la para outro pedido resulta em `409 Conflict`.

Para validar a lógica sem PostgreSQL:
`mvn -f backend/pom.xml -Dtest=EntregaPropriaServiceTest test`.

## 7. Operação
```bash
docker compose logs -f backend_rag_admin
docker compose logs -f ollama
docker compose down        # parar (mantém ollama_data)
```

## 8. Conteúdo deste diretório
```
maquina2-backend/
  start.sh         # sobe tudo (valida M1/.env, ollama, modelos, healthcheck)
  admin.sh         # importa/valida sessão JWT: login|session|logout
  docker-compose.yml   # ollama (CPU) + backend_rag_admin (build ./backend)
  .env.example         # copie para .env; subir-tudo.sh configura os IPs atuais
  backend/             # código-fonte Spring Boot (pom.xml, src/, Dockerfile)
  scripts/migrate-json-to-postgres.py  # migração única do legado JSON
  README.md            # este guia
```
