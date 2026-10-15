# Máquina 3 (`10.119.60.224`) — Front-end leve (Nginx proxy, sem Node)
# Projeto 100% independente: só precisa de Docker + este diretório.
# O front fala SOMENTE com a API da Máquina 2 (`10.119.60.104:8080`). Jamais com Postgres/ES.

## Opção A (padrão, já configurada aqui): Nginx proxy
```bash
./start.sh   # gera nginx.conf, sobe o proxy e valida /healthz + /api/health
# Equivalente manual:
# cp .env.proxy.example .env.proxy
# BACKEND_URL=http://10.119.60.104:8080 ./generate-nginx.sh
# docker compose --env-file .env.proxy up -d
```
Rotas: `/api/*`, `/public/*`, `/actuator/*` → M2; `/` → landing estática.

## Opção B (app Node próprio): Web / Mobile
```bash
cp .env.example .env   # NEXT_PUBLIC_API_URL=http://10.119.60.104:8080
npm install
npm run build && npm run start
# Mobile: npx cap run android --target <IP_DO_DISPOSITIVO_OU_EMULADOR>
```

## Sessão admin via proxy (caminho real do usuário: M3 → M2)
```bash
./admin.sh login admin@...   # login via http://localhost:3000/api/admin/login
./admin.sh session            # valida via proxy
./admin.sh logout             # apaga o token local
```

## Conteúdo deste diretório
```
maquina3-frontend/
  start.sh                # sobe o proxy (gera nginx.conf + healthchecks)
  admin.sh                # sessão admin via proxy: login|session|logout
  docker-compose.yml      # opção A: Nginx proxy (imagem nginx:1.27-alpine)
  .env.proxy.example      # BACKEND_URL + FRONTEND_PORT
  generate-nginx.sh       # gera nginx.conf a partir do template
  nginx.conf.template     # template (versionado); nginx.conf é gerado (ignorado)
  .env.example            # opção B: URL da M2 para app Node próprio
  README.md               # este guia
```
