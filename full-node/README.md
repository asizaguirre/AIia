# Full-Node

O Full-Node combina PostgreSQL, Elasticsearch, Logstash, a API Back-Node e Ollama numa rede Docker. Funciona em servidor físico ou VM; CUDA só é ativada quando o host/hipervisor expõe GPU NVIDIA funcional ao Docker dentro do nó. Sem isso, o instalador usa CPU.

## Instalação

```bash
./install.sh
```

O instalador detecta hardware, inicializa a stack, gera as chaves Ed25519 e a chave de cifragem AES de 256 bits, e solicita administradores, Google OAuth Client ID e endpoint público. Para endpoint externo, use HTTPS e configure o reverse proxy TLS. Proteja `.env`, `keys/` e volumes de dados.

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

O runtime não sobe n8n e não contém adaptadores comerciais de iFood, 99Food, Rappi, Uber Eats ou Keeta. Veja o [guia do Back-Node](../back-node/README.md) para as APIs multi-tenant e limitações atuais.
