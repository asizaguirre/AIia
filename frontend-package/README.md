# AlEx Grid Frontend Package

Pacote autônomo para servir os assets compilados do frontend React por Nginx e encaminhar `/api` e `/ws` ao Back-Node.

## Requisitos

- Docker Engine
- Docker Compose v2

## Instalação

```bash
./install.sh
```

O padrão publica o frontend apenas em `127.0.0.1:8080`, encaminhando as chamadas para `http://192.168.0.101:3001`. Ajuste `.env` antes de executar o instalador se o Back-Node estiver em outro endereço.

Para disponibilizar o frontend na rede local, altere `FRONTEND_BIND_IP` para `0.0.0.0` e restrinja o acesso com o firewall da máquina. O `API_UPSTREAM` precisa ser alcançável a partir do container; um Back-Node que escuta somente em loopback não pode ser acessado por este proxy Docker.

No checkout completo, `./scripts/deploy.sh start`, `stop` e `status` também gerenciam e verificam este container. `./scripts/deploy.sh rebuild frontend` recompila o React em modo de produção, atualiza `dist/` e reconstrói o container Nginx.

## Atualizar os assets

No checkout do repositório, gere os assets e copie a saída atualizada para `frontend-package/dist/`:

```bash
cd frontend
npm ci
VITE_BACK_NODE_URL=' ' VITE_DEMO_MODE=false npm run build
cd ..
rm -rf frontend-package/dist
cp -a frontend/dist frontend-package/dist
```

O espaço em `VITE_BACK_NODE_URL` sobrescreve um valor que possa existir em `frontend/.env`; o frontend remove espaços com `trim()` e mantém as chamadas no mesmo domínio, onde o Nginx encaminha `/api` e `/ws`. `VITE_DEMO_MODE=false` mantém o modo real. Depois, execute `./install.sh` novamente para reconstruir a imagem. A pasta `dist/` incluída neste pacote permite copiá-lo para outra máquina sem Node.js ou o código-fonte do frontend.
