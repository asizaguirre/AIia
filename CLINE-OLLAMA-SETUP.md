# Setup Cline + Ollama Local (RTX 3050 8GB)

## O que foi feito (11/10/2026)

1. **Extensao Cline** `saoudrizwan.claude-dev@4.1.23` instalada e verificada
2. **Modelo otimizado** `cline-qwen2.5-coder-7b` criado via Modelfile:
   - Base: `qwen2.5-coder:7b` (tem `tools` nativo, essencial p/ agente)
   - `temperature 0.2` — tool-calls deterministicos
   - `num_ctx 16384` — testado com 100% do modelo na GPU (5.5GB) junto com desktop
   - System prompt reforca tool-calling nativo
3. **Perfil Plan otimizado para GPU** `cline-deepseek-r1-8b-plan` criado via
   `cline-deepseek-r1-8b-plan.Modelfile`:
   - Base: `deepseek-r1:8b`
   - `num_ctx 8192` — testado com 100% do modelo na GPU; o perfil padrao em
     32K dividia a inferencia entre CPU e GPU.
4. **Cline**: configure modelos Ollama separados para Plan e Act, conforme abaixo.
5. **Keep-alive 24h**: modelo fica na VRAM (`ollama ps` -> UNTIL 24h)
   - Persistente via `/etc/systemd/system/ollama.service.d/keepalive.conf`
   - NOTA: precisa `sudo systemctl daemon-reload && sudo systemctl restart ollama`
     para valer apos reboot. Modelo recarrega sozinho no primeiro uso mesmo sem isso.
6. **`.clinerules`**: pede implementacao usando ferramentas reais, verificacao das
   edicoes e respostas em portugues; nao exige MCP para arquivos locais.

## Como usar (abra o VS Code)

1. Recarregue a janela do VS Code para o Cline ler as preferencias atualizadas.
2. Clique no icone **Cline** na barra lateral.
3. Em **Settings > Plan & Act**, confirme **Use different models for Plan and
   Act** e Ollama nos dois modos:
   - Plan: `cline-deepseek-r1-8b-plan`
   - Act: `cline-qwen2.5-coder-7b`
   Se o perfil Plan ainda nao existir no Ollama, crie-o uma vez no host:
   ```bash
   ollama create cline-deepseek-r1-8b-plan \
     -f /home/alam/workspace/cline-deepseek-r1-8b-plan.Modelfile
   ```
   O contexto de Plan foi reduzido de 32K para 8K para caber integralmente na
   VRAM desta RTX 3050. Para tarefas que precisem analisar muito mais contexto,
   divida a tarefa ou aceite que o Ollama possa usar CPU.
   Criar o perfil no Ollama nao altera a selecao salva pelo Cline: enquanto
   Plan continuar apontando para `deepseek-r1:8b`, ele pode continuar usando
   32K e dividir o modelo entre CPU e GPU. Selecione explicitamente o perfil
   `cline-deepseek-r1-8b-plan` no Cline.
4. Antes de enviar uma tarefa que altera arquivos, confira se o seletor do
   compositor esta em **Act**. Plan apenas analisa e nao pode editar.
5. Quando solicitado, aprove as operacoes de leitura, edicao e comandos do Cline.
6. Teste com uma tarefa pequena que peça uma alteracao real em um arquivo deste
   workspace e confirme o diff antes de iniciar uma tarefa maior.

## CUDA na IDE (VS Code + Cline + Ollama)

O VS Code e a extensao Cline nao executam inferencia CUDA. O Ollama e quem usa a
GPU NVIDIA para gerar as respostas; o Cline envia as requisicoes para a API do
Ollama. Portanto, CUDA deve funcionar no host onde o Ollama esta rodando.

1. No host com a RTX 3050, confirme que o driver NVIDIA reconhece a GPU:
   ```bash
   nvidia-smi
   ```
   Se o comando falhar ou nao listar a GPU, resolva o driver antes de configurar
   o Cline. Nao instale um toolkit CUDA por tentativa; primeiro verifique os
   requisitos oficiais da versao do Ollama instalada.
2. Mantenha o Ollama no host com acesso a GPU e confirme que sua API responde em
   `http://localhost:11434`. Em **Cline > Settings > Plan & Act**, selecione
   Ollama e configure a URL base da API para esse endereco. Se o VS Code estiver
   conectado por SSH, WSL ou container, `localhost` pode apontar para esse
   ambiente, nao para o host que executa o Ollama; configure uma URL acessivel
   entre os dois ambientes, sem expor a API publicamente.
3. Use os modelos ja criados para Plan e Act e confirme que foram carregados:
   ```bash
   ollama ps
   ```
   Nesta maquina, os dois perfis foram testados e `ollama ps` confirmou
   `100% GPU`: Plan DeepSeek-R1 8B com contexto 8192 e Act Qwen2.5-Coder 7B com
   contexto 16384. Cada modelo pode ser carregado sob demanda; ao trocar entre
   eles, confira qual esta ativo. Use tambem `nvidia-smi` para observar VRAM.
   Se aparecer `CPU/GPU` em vez de `100% GPU`, reduza o contexto ou feche outros
   processos que estejam ocupando VRAM.
4. CUDA acelera a inferencia local suportada pelo Ollama; nao acelera por si so
   o VS Code, a coordenacao do CrewAI, chamadas HTTP aos provedores nem os
   entregadores. A M2 em Multipass nao tem GPU passthrough nesta stack: mantenha
   `gpus: all` comentado em `maquina2-backend/docker-compose.yml`. Para usar a
   GPU do host em agentes, aponte-os para o Ollama acessivel no host ou planeje
   explicitamente um host de inferencia com GPU; nao presuma que a VM M2 use a
   placa local.
5. Em geral, GPU acelera a geracao de tokens de LLM em relacao a CPU, mas o
   ganho depende do modelo, contexto, memoria e concorrencia. Neste host, os
   testes de fumaca geraram aproximadamente 38.5 tokens/s no Qwen 7B (16K) e
   34.8 tokens/s no DeepSeek-R1 8B (8K), ambos com `100% GPU`; esses valores
   curtos confirmam funcionamento, nao sao comparativo CPU/GPU nem benchmark
   representativo.

## Prompts para Plan e Act: entrega, agentes CrewAI e GPU

Envie primeiro o prompt de Plan. Revise o plano e confirme o escopo antes de
mudar para Act e enviar o segundo prompt.

### Prompt para Plan

```text
Analise este workspace e planeje, sem editar arquivos nem instalar ou alterar
software, como otimizar o uso de GPU NVIDIA/CUDA para os agentes que planejamos
orquestrar com CrewAI na iteracao de compra e entrega descrita abaixo.

## Experiencia desejada do cliente
Cada pagina de restaurante criada na plataforma deve exibir uma entrada fixa,
persistente e responsiva para o carrinho (por exemplo, barra/botao fixo com
quantidade e subtotal). Ela deve continuar acessivel durante a navegacao pelas
paginas daquele restaurante e abrir o carrinho correto, sem misturar itens de
restaurantes diferentes. No carrinho/checkout, o cliente deve poder escolher
retirada no estabelecimento ou entrega e, para entrega, ver as modalidades
disponiveis para aquele restaurante e endereco: plataformas como iFood, 99,
Keeta e Uber, quando oficialmente integraveis/disponiveis, e entrega propria
do comercio com custo de envio configurado. Mostrar custos e estimativas de
prazo de forma clara antes da confirmacao. O cliente escolhe a modalidade e
confirma o pedido; o agente nao deve escolher, cobrar, contratar ou enviar o
pedido silenciosamente.

## Trabalho dos agentes de entrega
Os agentes deverao, quando houver acesso oficialmente autorizado, consultar
cotacoes/opcoes de entrega compativeis com o endereco, comparar entregadores/
ofertas por proximidade, preco total e prazo estimado, e apresentar opcoes
claras ao cliente. Planeje como normalizar resultados diferentes dos provedores,
respeitar area de cobertura, validade da cotacao, taxas e indisponibilidade.
Para entrega propria, planeje como o restaurante configura disponibilidade,
area atendida e custo de envio. Nao presuma que qualquer provedor ofereca
busca de entregador por distancia, cotacao instantanea, checkout externo ou
contratacao por API: valide cada capacidade em documentacao oficial e no acesso
da conta. Sem API/acesso confirmado, nao simule disponibilidade real; proponha
um fallback explicito, como ocultar a modalidade, configuracao manual do
comercio ou fluxo fora da plataforma, sujeito a aprovacao.

Comece verificando o que realmente existe no repositorio: configuracao de IDE e
Cline, Ollama e modelos, servicos Java/Python, qualquer codigo/dependencia de
CrewAI, paginas de restaurante, carrinho, checkout, pedidos e entrega, e a
topologia de deploy. Nao presuma que CrewAI ou integracoes oficiais com iFood,
99, Keeta ou Uber ja estejam implementados. Considere que a GPU indicada para
este ambiente e uma RTX 3050 de 8 GB no host, enquanto as VMs Multipass da stack
nao tem GPU passthrough; confirme no codigo e na configuracao antes de concluir.

Separe claramente:
- inferencia de LLM/embeddings local que pode usar CUDA via Ollama;
- orquestracao, ferramentas e chamadas de rede, que nao ficam aceleradas por
  CUDA;
- uso da GPU no host da IDE versus uso na M2/container/VM;
- recursos que dependem de drivers, memoria, modelos, acesso oficial aos
  provedores ou decisoes de arquitetura ainda nao tomadas.

Compare opcoes sem adicionar complexidade desnecessaria: Ollama local no host
com GPU, Ollama em um host/servico dedicado com GPU, e CPU como fallback.
Avalie concorrencia entre agentes, VRAM/contexto, carregamento e keep-alive de
modelos, limite de paralelismo, fila/backpressure e se agentes podem compartilhar
um servidor/modelo. Nao recomende expor a API Ollama sem protecao na rede publica.
As decisoes de checkout, calculo/configuracao do frete, autenticacao do cliente,
pagamento e persistencia do carrinho que nao estejam especificadas devem ser
marcadas como perguntas ou decisoes pendentes; nao invente comportamento de
pagamento nem cobre sem consentimento explicito.

Entregue: (1) estado atual observado e lacunas; (2) fluxo do cliente desde a
pagina do restaurante ate retirada/entrega e confirmacao; (3) arquitetura
recomendada para entrada fixa do carrinho, estado do carrinho, checkout,
cotacoes e adaptadores de provedores; (4) matriz por iFood, 99, Keeta, Uber e
entrega propria, marcando busca por proximidade, preco/cotacao, ETA, cobertura,
contratacao, cancelamento e eventos como "confirmada", "a verificar" ou "fora
do escopo", com fonte oficial; (5) mudancas de arquivos/dependencias propostas,
justificadas; (6) plano incremental para medir latencia, throughput, VRAM/uso
de GPU e comportamento com varios agentes, com baseline CPU e fallback; (7)
testes e criterios de aceite mensuraveis, incluindo carrinho persistente em
todas as paginas do restaurante, isolamento por restaurante, escolha de
retirada/entrega, custos/estimativas visiveis, cotacao expirada, nenhuma opcao
disponivel, falha de provedor e confirmacao antes de contratar/enviar pedido;
(8) riscos, acessos externos necessarios e perguntas bloqueantes. Nao implemente
nada nesta fase. Nao invente APIs, credenciais, cotacoes ou disponibilidade real
de entregadores. Siga as regras do workspace e nao mostre nem solicite segredos.
```

### Prompt para Act

```text
Implemente neste workspace somente o plano aprovado na etapa Plan para a
experiencia de compra/entrega do cliente e a otimizacao CUDA/GPU dos agentes
CrewAI. Antes de editar, releia o plano aprovado e os arquivos envolvidos. Se
nao houver plano aprovado ou faltar uma decisao que altere significativamente a
arquitetura (incluindo pagamento, frete, persistencia/autenticacao do carrinho
ou acesso aos provedores), pare e pergunte; nao invente o escopo.

Implemente em etapas pequenas, seguindo os padroes existentes e evitando
dependencias/servicos novos que nao sejam necessarios. Garanta:
- em cada pagina de restaurante criada, uma entrada fixa e responsiva para abrir
  o carrinho daquela loja; preservar o carrinho durante navegacao/atualizacao de
  pagina conforme o plano aprovado e impedir mistura de itens entre restaurantes;
- no carrinho/checkout, permitir retirada ou entrega e exibir somente modalidades
  realmente disponiveis para a loja/endereco. Para entrega, exibir opcoes oficiais
  (iFood, 99, Keeta, Uber, quando integraveis) e/ou entrega propria do comercio,
  com o custo de envio configurado/calculado e estimativa apresentada antes da
  confirmacao. Nao listar como ativa uma modalidade sem configuracao, cobertura
  ou resposta valida do provedor;
- agentes podem buscar e comparar cotacoes/ofertas por proximidade, preco total
  e prazo somente pelas APIs oficiais e autorizadas disponiveis. Apresentar as
  opcoes e criterios ao cliente; nao escolher automaticamente nem prometer que
  uma API localiza entregadores individuais quando ela nao oferece essa funcao;
- solicitar confirmacao explicita do cliente antes de criar/contratar uma
  entrega ou enviar o pedido. Revalidar cotacao/valor se expirar ou mudar e
  solicitar nova aprovacao para qualquer alteracao de custo;
- inferencia GPU via Ollama apenas nos ambientes com GPU NVIDIA e suporte
  comprovado; fallback CPU funcional para a M2/Multipass sem GPU;
- configuracao por ambiente, sem credenciais em codigo, logs ou exemplos reais;
- limites de concorrencia/fila adequados a VRAM e ao modelo/contexto medidos,
  evitando carregar copias desnecessarias do modelo ou causar OOM;
- chamadas dos agentes ao Ollama por configuracao de endpoint, sem expor a API
  Ollama publicamente;
- integracoes com iFood, 99, Keeta, Uber ou outros provedores somente por
  interfaces oficiais e acessos autorizados. Use mocks/test doubles nos testes;
  nao use scraping, endpoints privados ou automacao de aplicativos. Se faltar
  acesso, implemente somente o fallback aprovado e identifique claramente que
  nao ha cotacao/entrega real;
- nenhuma acao externa com efeito em pedidos ou mensagens sem as confirmacoes e
  autorizacoes definidas no plano aprovado.

Nao afirme que CUDA acelera a orquestracao CrewAI ou chamadas de rede. Se CrewAI
nao existir ainda, adicione-o somente se isso fizer parte do plano aprovado.
Preserve os fluxos existentes, atualize a documentacao diretamente relacionada
e nao altere segredos, drivers ou configuracao global do sistema sem aprovacao.

Execute os testes, verificacoes e benchmarks seguros definidos no plano. Compare
os resultados com o baseline quando o hardware estiver disponivel; nao invente
medicoes se nao puder executar CUDA neste ambiente. Corrija falhas causadas pelas
mudancas. Ao final, resuma arquivos alterados, como configurar/verificar o uso
da GPU (incluindo `ollama ps` e `nvidia-smi` quando aplicavel), resultados reais,
fallback CPU, limitacoes e quaisquer passos manuais restantes.
```

## Modelos e MCP

- MCP **nao e necessario** para editar arquivos desta workspace: o Cline fornece
  as ferramentas de leitura e edicao. MCP serve para integrar outros servicos.
- `qwen2.5-coder:7b` e `deepseek-r1:8b` anunciam suporte a ferramentas no Ollama.
  Para edicao de codigo local, o Qwen Coder e a escolha padrao deste workspace.
- Neste perfil, Plan usa `cline-deepseek-r1-8b-plan` (base `deepseek-r1:8b`,
  contexto 8K, para caber integralmente na GPU) e Act usa
  `cline-qwen2.5-coder-7b` para implementar.
- `deepseek-coder-v2:16b` nao anuncia suporte a ferramentas na instalacao atual;
  nao o use como modelo de agente que precisa editar arquivos.
- `ollama run` e uma conversa direta com o modelo; sozinho, Ollama nao le nem
  grava arquivos da workspace. Use o modelo por meio do Cline em modo Act.
- A API do Ollama anuncia suporte a ferramentas para o Qwen Coder, mas a chamada
  de ferramenta de verificacao nesta sessao expirou apos 90 segundos enquanto
  outro modelo estava carregado. Confirme a primeira edicao pequena no Cline
  depois de recarregar o VS Code; nao trate apenas a capacidade declarada como
  prova de que a ferramenta foi executada.

## Comandos uteis

```bash
ollama ps                          # ver modelo carregado
ollama list                        # listar modelos
ollama run cline-qwen2.5-coder-7b  # chat manual p/ teste
code --list-extensions | grep claude-dev
```

## Limitacoes honestas (modelo local 7B)

- Bem mais fraco que Claude Sonnet p/ tarefas agenticas complexas.
- Qwen2.5-Coder as vezes emite tool-call como texto JSON em vez de chamada
  estruturada — o system prompt mitiga, mas pode falhar em tarefas longas.
- Se travar em loop: simplifique a tarefa, ou use OpenRouter + Claude Sonnet pago.
- Modelos 14b/16b que voce tem NAO servem: 14b nao cabe na VRAM livre (~2GB),
  deepseek-16b nao tem `tools`.

## Comandos da stack

`admin.sh rebuild_all` nao e um comando valido e nao inicia o Ollama local.
Use `./admin.sh start-all` para ligar a stack das VMs (requer sessao admin);
`--rebuild-m1` reconstrui somente a VM M1. O servico Ollama local e separado.

## Alternativa: recriar o modelo

```bash
cd /home/alam/workspace
ollama create cline-qwen2.5-coder-7b -f cline-ollama-Modelfile
ollama create cline-deepseek-r1-8b-plan \
  -f cline-deepseek-r1-8b-plan.Modelfile
```
