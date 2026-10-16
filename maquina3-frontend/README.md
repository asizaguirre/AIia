# Máquina 3 — Front-end leve (Nginx proxy, sem Node)
# Projeto 100% independente: só precisa de Docker + este diretório.
# A interface e as APIs passam pelo proxy da M3 até a Máquina 2. Jamais exponha Postgres/ES.

## Opção A (padrão, já configurada aqui): Nginx proxy
```bash
./start.sh   # gera nginx.conf, sobe o proxy e valida /healthz + /api/health
# Equivalente manual:
# cp .env.proxy.example .env.proxy
# BACKEND_URL=http://10.119.60.104:8080 ./generate-nginx.sh
# docker compose --env-file .env.proxy up -d
```
Rotas: interface, arquivos estáticos e `/api/*`, `/public/*`, `/actuator/*` → M2.
O proxy escuta na porta `3000` da VM3. O endereço por IP privado é mostrado por
`./subir-tudo.sh ips`; para usar `http://aiex.com:3000/`, o DNS precisa apontar
para o endereço alcançável da VM3, não para o IP da VM2 (ou o cliente precisa
de uma entrada local em `hosts`). Se o IP privado da VM3 abre, mas o domínio dá
`ERR_CONNECTION_REFUSED`, verifique para qual IP `aiex.com` resolve, se a porta
`3000` está encaminhada e se o firewall permite a conexão. Iniciar a stack não
configura DNS nem encaminhamento de portas.

Para um teste apenas na rede local, confira o IP da VM3 com `./subir-tudo.sh
ips` e adicione no arquivo `hosts` do computador que abre o navegador uma linha
`<IP-PRIVADO-DA-VM3> aiex.com`. No Linux/macOS, o arquivo é `/etc/hosts`; no
Windows, `C:\Windows\System32\drivers\etc\hosts`. Use o IP da VM3, não o da
VM2. Se esse computador não tiver rota para a rede privada Multipass, será
necessário configurar uma rota/rede acessível em vez da entrada local.
Se o `hosts` local já tiver uma entrada de `aiex.com`, escolha a opção 10 no
menu do `./subir-tudo.sh` para atualizá-la ao IP atual da VM3 sem reiniciar os
containers. O script pede autorização `sudo` e não cria nem altera registros
DNS públicos.

## Login Google (Erro 400 `origin_mismatch`)

No Google Cloud Console, abra **APIs e serviços → Credenciais → ID do cliente
OAuth 2.0** cujo ID é retornado por `/api/auth/config`. Para o proxy padrão,
cadastre em **Origens JavaScript autorizadas**:

```text
http://aiex.com:3000
```

Uma origem inclui esquema, domínio e porta, sem caminho final. Se acessar a
interface diretamente pela porta `8080`, cadastre também
`http://aiex.com:8080`. Cadastre sempre a origem que aparece na barra de
endereço, usando um domínio público válido (não um IP privado `10.x.x.x`).
Confirme que está editando o mesmo cliente OAuth retornado por
`http://aiex.com:3000/api/auth/config`. O ID atual deste projeto é
`599790018760-j3nqa9ke0r88m7f1cs0aoki4aoe7ck18.apps.googleusercontent.com`.
Aguarde a propagação e recarregue a página. Em produção, use HTTPS e cadastre a
origem HTTPS correspondente.

O login com Google Identity Services usa o ID do cliente, não o segredo do
cliente. Nunca coloque nem versione o segredo no frontend ou no repositório.
Se o DNS público não deve expor a VM, use uma entrada local de `hosts` para
resolver `aiex.com` ao IP privado da VM3 em cada computador cliente que tenha
rota para a rede Multipass. Para acesso fora dessa rede, configure DNS,
firewall/encaminhamento e HTTPS apropriados; não exponha a porta de teste
diretamente à Internet.

## Opção B (app Node próprio): Web / Mobile
```bash
cp .env.example .env   # NEXT_PUBLIC_API_URL=http://10.119.60.104:8080
npm install
npm run build && npm run start
# Mobile: npx cap run android --target <IP_DO_DISPOSITIVO_OU_EMULADOR>
```

## Sessão admin via proxy (caminho CLI: M3 → M2)
```bash
./admin.sh login asizaguirre@gmail.com  # cola JWT do login Google e confere a conta
./admin.sh session                       # valida via proxy
./admin.sh logout                        # apaga o token local
```
O comando não autentica apenas pelo endereço de e-mail. Primeiro entre com
Google pela origem que você cadastrou; depois copie
`sessionStorage.alexAccessToken` daquela aba e cole quando o script solicitar.
Alternativamente, forneça o token por `ALEX_ADMIN_TOKEN` sem passá-lo como
argumento de linha de comando.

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
