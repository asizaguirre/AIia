# Workflows n8n opcionais (AlEx Grid)

Esta pasta contém exemplos de workflows para instalações que integrem um serviço n8n externo com a plataforma e o Ollama. O n8n não é instalado nem iniciado pelos `docker-compose` de `data-node`, `back-node` ou `full-node`; esses arquivos não fazem parte do runtime padrão.

Importe e adapte um workflow somente depois de configurar e proteger sua própria instância n8n, endpoints, credenciais e controles de isolamento por tenant. Os exemplos não substituem a validação de segurança da integração.

## Visão Geral dos Agentes

| Arquivo de Workflow | Agente | Função Principal | Modelo Ollama Recomendado |
|---|---|---|---|
| `alia-rag-agent.json` | **Alia** | Especialista em Conhecimento, RAG híbrido (BM25 + kNN vetorial), consulta à Fonte da Verdade e parametrização do Alex | `qwen2.5:3b` |
| `alex-code-pipeline.json` | **Alex** | Engenharia de Software, geração de código de alta performance (CSS Grid/Flexbox, debounce 150ms) e pipeline de testes | `qwen2.5-coder:7b` ou `qwen2.5:3b` |
| `product-page-builder-agent.json` | **Product Page Builder** | Geração e manutenção de páginas comerciais com CQRS via linguagem natural | `qwen2.5:3b` (modo JSON estruturado) |
| `rag-training-ingestion.json` | **Ingestão & Treinamento RAG** | Chunking de texto, geração de embeddings vetoriais (768 dimensões) e indexação no Elasticsearch e PostgreSQL | `nomic-embed-text` |

---

## 1. Conexão com o Ollama

Os fluxos vêm configurados para se comunicar com o Ollama através das variáveis de ambiente:
- **Dentro de uma rede Docker compartilhada com Ollama**: `http://ollama:11434`
- **Acesso direto ao host com GPU (CUDA)**: `http://host.docker.internal:11434`

### Parâmetros usados nos exemplos:
- **Temperatura**:
  - `0.3` para Alia (respostas naturais com contexto fidedigno ao RAG).
  - `0.1` para Alex e Product Page Builder (estrito determinismo sintático e JSON válido).
- **Context Window (`num_ctx`)**: `4096`.

Esses valores são sugestões dos exemplos, não garantem desempenho e devem ser ajustados ao modelo e ao hardware da instalação.

---

## 2. Endpoints e Webhooks dos Workflows

Ao ativar os workflows no n8n, os seguintes webhooks ficam disponíveis:

### 1. Alia (RAG + Conhecimento)
- **Método**: `POST`
- **URL**: `http://<HOST_N8N>:5678/webhook/agent-chat`
- **Payload**:
```json
{
  "agent": "alia",
  "message": "Quais são as regras de entrega para o restaurante?",
  "email": "usuario@alexai.com"
}
```

### 2. Alex (Engenharia de Software)
- **Método**: `POST`
- **URL**: `http://<HOST_N8N>:5678/webhook/alex-agent`
- **Payload**:
```json
{
  "screenConfig": {
    "title": "Cadastro de Produtos",
    "fields": [
      { "name": "titulo", "label": "Título do Item", "type": "text" },
      { "name": "preco", "label": "Preço (R$)", "type": "number" }
    ],
    "submitAction": "Produto salvo com sucesso!"
  }
}
```

### 3. Product Page Builder (CQRS)
- **Método**: `POST`
- **URL**: `http://<HOST_N8N>:5678/webhook/product-page-agent`
- **Payload**:
```json
{
  "email": "asizaguirre@gmail.com",
  "instruction": "Crie a página do meu restaurante com pizza artesanal, preço 55 reais e WhatsApp 5511999999999"
}
```

### 4. Treinamento e Ingestão RAG
- **Método**: `POST`
- **URL**: `http://<HOST_N8N>:5678/webhook/rag-ingest`
- **Payload**:
```json
{
  "title": "Políticas de Frete e Atendimento",
  "text": "Conteúdo integral do documento para divisão em vetores...",
  "agent": "alia"
}
```

---

## 3. Como Importar os Workflows em uma instância n8n externa

### Atendimento do cardápio público

O chat público do cardápio executa o agente do tenant pela mesma lógica do teste de agentes da plataforma:
busca híbrida no RAG isolado pelo tenant e resposta pelo Ollama, usando o nome e a função do agente.
O contexto da conversa, menu, catálogo, carrinho e status de pedido confirmado é acrescentado ao prompt.
O `webhook_url` cadastrado é usado por integrações n8n específicas; ele não substitui esse fluxo RAG + Ollama.

### Opção A: Interface Web do n8n
1. Acesse a interface da instância n8n externa configurada.
2. No menu lateral, clique em **Workflows** -> **Import from File**.
3. Selecione qualquer um dos arquivos `.json` desta pasta.
4. Ative o workflow no canto superior direito (**Active**).

### Opção B: Importação Automática via CLI
Dentro do container n8n da sua própria instalação, com os arquivos acessíveis no caminho informado:
```bash
docker exec -it <container-n8n> n8n import:workflow --input=/data/n8n-workflows/alia-rag-agent.json
docker exec -it <container-n8n> n8n import:workflow --input=/data/n8n-workflows/alex-code-pipeline.json
docker exec -it <container-n8n> n8n import:workflow --input=/data/n8n-workflows/product-page-builder-agent.json
docker exec -it <container-n8n> n8n import:workflow --input=/data/n8n-workflows/rag-training-ingestion.json
```
