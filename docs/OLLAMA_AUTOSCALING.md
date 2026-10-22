# Ollama no AlEx Grid: GPU primary e helpers CPU

Back-Node e Full-Node executam uma instância Ollama principal (`ollama`).
Quando o Docker expõe uma NVIDIA, o Full-Node usa seu overlay GPU existente e
o Back-Node seleciona o overlay equivalente no start; caso contrário, a
instância principal executa em CPU. Até dois helpers CPU-only são declarados
no mesmo Compose com o profile `ollama-scale`, reutilizam o volume de modelos
do primary e são criados em standby pelo start. Eles têm limites padrão de
4 CPUs e 3 GiB de RAM cada; o primary tem 6 CPUs e 6 GiB. No Full-Node esses
limites são deliberadamente conservadores porque a RAM também atende
PostgreSQL, Elasticsearch, Logstash e API. Ajuste-os apenas após medir o pico
de memória e mantenha margem para o host.

`OLLAMA_NUM_PARALLEL` é a concorrência por instância, não a contagem de
threads. O padrão `1` limita a memória adicional de contextos simultâneos.
`OLLAMA_MAX_LOADED_MODELS=1`, fila limitada e contexto 4096 também reduzem
pressão de RAM/VRAM. O Ollama não recebe uma configuração global `num_thread`
por esse Compose; quando necessário, `num_thread` é uma opção de geração da
API (`options.num_thread`). Nos helpers, o limite de CPU do container também
restringe a capacidade de execução. `OLLAMA_HELPER_CPUSET` pode fixar helpers
em IDs lógicos selecionados, mas determine esses IDs no próprio host antes de
configurá-lo; não presuma que P-cores são sempre `0-15`. Em Linux, confira
`/sys/devices/system/cpu/cpu*/topology/core_type` (1 = Core/P-core, 2 =
Atom/E-core, quando esse atributo é disponibilizado) e confirme os resultados
com `lscpu -e=CPU,CORE,MAXMHZ`; a numeração pode variar por kernel e host.
O CUDA é desativado nos helpers com
`CUDA_VISIBLE_DEVICES=-1` e `NVIDIA_VISIBLE_DEVICES=void`; apenas o primary
recebe a reserva NVIDIA.

## Roteamento e TLS

O roteamento público conserva a porta: `https://aiex.com:<porta>` termina TLS
no proxy de entrada e encaminha para `http://localhost:<mesma porta>` (ou para
o serviço Docker publicado nessa porta). O Compose publica a API e o gateway
nas portas já configuradas e publica Ollama através do listener `11434` do
gateway, não diretamente pelo container Ollama. Configure `PUBLIC_HOST=aiex.com`
e as portas correspondentes no `.env`; os exemplos são
[`back-node/.env.ollama.example`](../back-node/.env.ollama.example) e
[`full-node/.env.ollama.example`](../full-node/.env.ollama.example). O Nginx
interno recebe HTTP; o proxy de entrada deve terminar TLS e aplicar as regras
de firewall. Recomenda-se manter o bind de Ollama em `127.0.0.1` e permitir a
porta pública de inferência apenas a clientes confiáveis. O frontend continua
chamando somente a API Spring Boot; não acessa Ollama nem os bancos.

O backend mantém um único endpoint interno, `http://gateway:11434`. O Nginx
balanceia esse endpoint entre instâncias saudáveis, portanto a API Spring
Boot e seu contrato não conhecem os helpers nem a política de escala.

## Operação

Mescle o bloco `.env.ollama.example` apropriado no `.env` local existente,
preservando todas as credenciais. Não versione `.env`. O start do nó cria os
containers helper em standby e reconcilia o upstream Nginx:

```bash
cd back-node   # ou full-node
./start.sh
python3 ../scripts/ollama-autoscaler.py --project back-node --run
```

Para Full-Node, use `--project full-node`. O monitor executa em primeiro
plano: rode-o sob systemd/supervisor se desejar operação contínua e encerre-o
com o supervisor antes de manutenção. `--prepare` é idempotente; `--status`
mostra saúde, CPU/RAM relativa aos limites e membros do pool:

```bash
python3 ../scripts/ollama-autoscaler.py --project back-node --prepare
python3 ../scripts/ollama-autoscaler.py --project back-node --status
```

O monitor amostra a cada 20 segundos por padrão. Se CPU normalizada do limite
ou memória do primary chegar a 80%, inicia o próximo helper, aguarda o
healthcheck e só então o adiciona ao upstream. Com primary e todos os helpers
saudáveis abaixo de 40% por três amostras consecutivas, retira o último helper
do pool, aguarda 60 segundos para drenar requisições e o para (não o remove).
Há cooldown padrão de 75 segundos entre ações. Limites e dreno são
configuráveis no `.env`. O primary nunca é parado pelo autoscaler. As métricas
Docker representam uso do container; uso de VRAM da GPU deve ser acompanhado
separadamente.

Para conferir o serviço principal e a GPU:

```bash
docker compose ps
docker exec back_node_ollama ollama list   # full-node: fn_ollama
docker exec back_node_ollama ollama ps
nvidia-smi
```

Faça geração simultânea contra a porta `11434` para produzir carga no primary:

```bash
for i in 1 2 3 4; do
  curl -sS http://127.0.0.1:11434/api/generate \
    -H 'Content-Type: application/json' \
    -d '{"model":"qwen2.5:3b","prompt":"Escreva uma explicação longa sobre sistemas distribuídos.","stream":false,"options":{"num_ctx":4096}}' \
    >/tmp/ollama-load-"$i".json &
done
wait
```

O gatilho só ocorre se CPU ou memória do primary ultrapassar os limites por
tempo suficiente para uma amostra. Observe `--status` e
`logs/ollama-autoscale.log`. O descarte do helper do pool precede seu stop;
um pedido excepcionalmente longo pode exceder o período de dreno. O Compose
não inicia helpers se você subir os serviços diretamente sem o script
`--prepare`; use os scripts de start do projeto para manter a configuração
Nginx sincronizada.

## Modelo e limites operacionais

O volume compartilhado evita baixar o mesmo modelo outra vez, mas cada
instância que carrega o modelo consome sua própria RAM/VRAM. Em um Full-Node
de ~31 GiB, não aumente helpers ou contexto sem observar `docker stats`,
`free -h`, heap/health do Elasticsearch e `nvidia-smi`. O limite do container
reduz o risco de OOM global, mas um modelo/contexto acima do limite pode fazer
o próprio Ollama ser encerrado por OOM. Para evitar downloads durante o teste,
baixe o modelo pelo primary antes de iniciar carga.
