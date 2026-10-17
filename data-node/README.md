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
2. Gerar chaves criptográficas fortes em `.env` (modo `0600`).
3. Subir os serviços em Docker:
   - **PostgreSQL 16**: Armazenamento transacional e multi-tenant.
   - **Elasticsearch 8.15**: Motor de busca e RAG vetorial (kNN dense_vector 768d).
   - **Logstash CDC**: Pipeline de replicação em tempo real do Postgres para o ES.
4. Provisionar os esquemas e índices com isolamento de tenants.
5. Gerar o par de chaves assimétricas **Ed25519** do nó.
6. Criar o envelope criptográfico **`data-conf.enc`** (AES-256-GCM + PBKDF2) protegido por senha mestra.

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

---

## 🔄 Como o Back-Node Consome o `data-conf`

Na máquina do **Back-Node**:
1. Copie o arquivo `data-conf.enc` gerado pelo Data-Node.
2. Execute o utilitário de importação:
   ```bash
   ./bin/import-data-conf data-conf.enc --env-out .env
   ```
3. Digite a **Passphrase Mestra**.
4. O utilitário:
   - Valida o hash SHA-256 do arquivo.
   - Valida a assinatura digital Ed25519 do cluster.
   - Decifra as credenciais apenas na memória RAM.
   - Gera o arquivo `.env` seguro configurado para o Back-Node iniciar sua API.
