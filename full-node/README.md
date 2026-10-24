# Full-Node

O Full-Node combina PostgreSQL, Elasticsearch, Logstash, a API Back-Node e Ollama numa rede Docker. Funciona em servidor físico ou VM; CUDA só é ativada quando o host/hipervisor expõe GPU NVIDIA funcional ao Docker dentro do nó. Sem isso, o instalador usa CPU.

## Instalação

```bash
./install.sh
```

O instalador detecta hardware, inicializa a stack, gera as chaves Ed25519 e a chave de cifragem AES de 256 bits, e solicita administradores, Google OAuth Client ID e endpoint público. Para endpoint externo, use HTTPS e configure o reverse proxy TLS. Proteja `.env`, `keys/` e volumes de dados.

Em uma reexecução, a inicialização reconhece a instalação existente e
preserva `.env`, `keys/.master_passphrase` e `data-conf.enc`. A chave
`keys/tenant_credentials.key` é criada com 32 bytes e permissões `0600`.
Quando ela já existe, o instalador oferece reutilizá-la (recomendado) ou
cancelar; não oferece rotação automática, pois isso pode tornar credenciais já
cifradas irrecuperáveis. Faça backup cifrado dos segredos e dados antes de
qualquer manutenção.

Antes de instalar ou iniciar, os scripts verificam se as portas publicadas pelo
Full-Node (5432, 9200, 11434, 8080 e 3001 por padrão) já pertencem a outros
containers e interrompem a operação sem pará-los. Data-Node/Back-Node e
Full-Node são topologias alternativas quando usam as mesmas portas; faça
backup e escolha qual stack deve atender os dados antes de parar ou migrar
serviços existentes.
O Elasticsearch do Full-Node usa hostname explícito resolvível na rede Docker.

`PUBLIC_API_ENDPOINT` apenas informa à aplicação o endereço público; não
configura TLS. Para usar `https://aiex.com:8080`, deve existir um proxy TLS
terminando HTTPS nessa porta e encaminhando à API HTTP interna. A configuração
padrão do Compose não habilita TLS diretamente na porta 8080.

O Ollama principal é roteado pelo Nginx na porta canônica configurada, e até
dois helpers CPU-only podem ser ativados pelo autoscaler. O backend continua
usando apenas o endpoint interno único do gateway; o frontend fala somente
com a API. O proxy TLS público deve preservar o mapeamento
`https://aiex.com:PORT` → serviço local publicado em `PORT`. Veja o
[guia de autoscaling do Ollama](../docs/OLLAMA_AUTOSCALING.md).

## Cadastro de negócios

O negócio é cadastrado pela interface autenticada com Google, aprovado pelo administrador na tela **Aprovações** e ativado pelo proprietário informando novamente o PIN para emitir/importar o `back-conf`. O estado de cadastro, tenant, nonces, agentes e delivery fica no PostgreSQL. O antigo comando local `create-tenant` está desativado para não criar um segundo registro fora da base.

## Operação

Diagnóstico de hardware:

```bash
./bin/hardware-detector
./bin/hardware-detector --json
```

Exportar `data-conf` para conectar um Back-Node remoto:

```bash
./bin/full-node-tool export-data-conf
```

Auditar um envelope recebido:

```bash
./bin/full-node-tool probe-remote /caminho/arquivo.enc --pin 123456
```

Gerenciar containers:

```bash
./status.sh
./stop.sh
./start.sh
```

O runtime inclui n8n para testes locais, com UI publicada somente em
`127.0.0.1:5678` e volume persistente separado. Depois de criar a conta
administradora, importe e publique o workflow de teste:

```bash
../back-node/bin/setup-n8n-test-webhook.sh --project full-node
```

A URL de referência para chamadas entre containers é
`http://n8n:5678/webhook/alex-grid-n8n-test`. A conversa dos agentes continua
usando Ollama e não chama esse webhook automaticamente. Não exponha a porta
5678 diretamente à Internet.

O n8n usa armazenamento persistente de binários no volume e poda automática
de execuções antigas (168 horas ou 10.000 registros, o que ocorrer primeiro)
para evitar crescimento ilimitado do volume. `N8N_CONCURRENCY_PRODUCTION_LIMIT`
limita a concorrência de workflows de produção (padrão 5). Ajuste essas opções
no `.env` de acordo com RAM/CPU disponíveis; aumentar concorrência sem reservar
memória e CPU pode degradar o Ollama e o Elasticsearch. O preparo de imagens
inclui também n8n, gateway e helpers de inferência para evitar downloads durante
a inicialização.

Ao final da instalação, os endereços pedidos são apresentados como referências:

- `http://aiex.com:8080`: API em HTTP direto; exige DNS e firewall encaminhados.
- `https://aiex.com:8080`: API através de proxy que termine TLS nessa porta.
- `http://aiex.com:3000/`: Frontend Vite; configure DNS/firewall para apontar
  ao host e inicie com `./scripts/deploy.sh start frontend`.
- `https://aiex.com:5173`: Frontend através de proxy TLS nessa porta; encaminhe
  o proxy para `http://localhost:3000/`.

Compose não configura certificados TLS por padrão. Não exponha serviços sem
configurar DNS, firewall, autenticação e proxy reverso conforme seu ambiente.
O gateway Docker que encaminha API/Ollama usa a porta 3001 por padrão, sem
ocupar a porta 3000 do Frontend.

A API compartilhada com o Back-Node inclui Distributed OAuth do iFood e
teste/publicação explícita do catálogo na loja de teste autorizada; outros
marketplaces ainda não têm adaptadores. Veja o [guia do Back-Node](../back-node/README.md)
para o fluxo e as limitações.
