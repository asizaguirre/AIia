# 📦 DATA-NODE — Instalador e Runtime da Fonte da Verdade

O **Data-Node** é a camada central e fonte da verdade da arquitetura AlEx Grid. Ele é responsável pelo armazenamento transacional, índices vetoriais do RAG e sincronização contínua (CDC).

---

## 🚀 Instalação Rápida (Standalone)

Em uma máquina dedicada (ou VM limpa Ubuntu/Debian/RHEL/CentOS):

```bash
git clone <seu-repo> /opt/alex-data-node
cd /opt/alex-data-node/data-node
chmod +x install.sh
./install.sh
```

O instalador irá:
1. Validar e otimizar parâmetros do kernel (`vm.max_map_count >= 262144`).
2. Criar/reutilizar as credenciais de banco no `.env` (modo `0600`).
3. Subir os serviços em Docker:
   - **PostgreSQL 16**: Armazenamento transacional e multi-tenant.
   - **Elasticsearch 8.15**: Motor de busca e RAG vetorial (kNN dense_vector 768d).
   - **Logstash CDC**: Pipeline de replicação em tempo real do Postgres para o ES.
4. Provisionar os esquemas e índices com isolamento de tenants.
5. Gerar o par de chaves assimétricas **Ed25519** do nó.
6. Criar o envelope criptográfico **`data-conf.enc`** (AES-256-GCM + PBKDF2) protegido por senha mestra.

A chave AES do envelope é derivada da passphrase via PBKDF2 e não é gravada em
texto puro. Na reexecução, o instalador informa quando a chave de assinatura ou
envelopes já existem; reutilizá-los preserva a identidade do nó e os arquivos
anteriores. Substituição do envelope requer escolha explícita. A chave
`tenant_credentials.key` pertence ao Back-Node/Full-Node, que a utiliza para
cifrar credenciais de tenant; o Data-Node não precisa armazená-la.

---

## 🔐 Exportação do `data-conf`

Para exportar (ou regerar) o arquivo de configuração criptografado a qualquer momento:

```bash
./bin/data-conf-tool export
```

Opções disponíveis:
- `-p, --passphrase`: Passphrase mestra para derivar a chave AES-256 (solicitada interativamente se omitida).
- `-o, --output`: Nome do arquivo de saída (padrão: `data-conf.enc`).
- `--ip`: Forçar um IP ou domínio específico a ser anunciado ao Back-Node.

### Inspecionar Metadados Sem Abrir o Cifrado:
```bash
./bin/data-conf-tool inspect data-conf.enc
```

### Validar Integridade e Assinatura Digital:
```bash
./bin/data-conf-tool verify data-conf.enc
```

O comando `verify` sem fingerprint valida consistência da assinatura, mas não
autentica a identidade do emissor. Para também autenticar, informe
`--trusted-fingerprint` ou defina `DATA_NODE_TRUSTED_FINGERPRINT`.
O exportador exibe o fingerprint SHA-256 da chave pública Ed25519. Entregue
esse fingerprint ao operador do Back-Node por um canal independente do arquivo
(por exemplo, presencialmente ou por um canal corporativo autenticado). Não use
um fingerprint recebido junto do próprio `data-conf` como raiz de confiança.

---

## 🔄 Como o Back-Node Consome o `data-conf`

Na máquina do **Back-Node**:
1. Copie o arquivo `data-conf.enc` gerado pelo Data-Node.
2. Obtenha o fingerprint confiável do operador do Data-Node por canal independente.
3. Execute o instalador do Back-Node, que importa o envelope antes de subir a API:
   ```bash
   cd /opt/alex-back-node
   DATA_NODE_TRUSTED_FINGERPRINT=FINGERPRINT_DE_16_HEX \
     ./install.sh /caminho/seguro/data-conf.enc
   ```
4. Digite a **Passphrase Mestra** quando solicitada. O instalador compara o
   fingerprint informado com a chave pública do envelope, valida a assinatura
   Ed25519 e o hash SHA-256, decifra as credenciais em memória e grava o `.env`
   com permissões `0600`.

Para importar sem executar o instalador, use
`./bin/back-node-tool import-data-conf /caminho/data-conf.enc
--trusted-fingerprint FINGERPRINT_DE_16_HEX --env-out .env` dentro do diretório
do Back-Node.
