# Frontend AIEX

Cliente independente em React, TypeScript e Vite, executável como Web/PWA.
O frontend não hospeda API nem acessa
PostgreSQL/Elasticsearch diretamente; autentica e envia operações tenant-scoped
ao Back-Node.

## Desenvolvimento

Use Node.js 22 ou superior e npm compatível com o lockfile do projeto
(Capacitor 8 requer Node.js 22).

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Por padrão, o Vite atende somente `http://127.0.0.1:8080`
e encaminha `/api` ao gateway do Back-Node em `http://127.0.0.1:3001`.
A API Spring direta usa `http://127.0.0.1:8081`. Ajuste
`BACK_NODE_PROXY_TARGET` em `.env.local` se a porta do gateway for diferente.
O host exato `aiex.com` é permitido no Vite; `VITE_ALLOWED_HOSTS` pode incluir
outros hosts exatos. Para abrir `http://aiex.com:8080/`, DNS/firewall/NAT devem
encaminhar a porta 8080 ao host do Vite. O servidor Vite fala HTTP; para usar
HTTPS em domínio próprio, configure um proxy TLS na porta pública HTTPS que
encaminhe para `http://localhost:8080/`.
No acesso local, use `http://localhost:8080/` (não HTTPS). O alias
`http://aiex.com:8080/` pode carregar a página, mas navegadores não consideram
esse domínio HTTP um contexto seguro e desabilitam Web Crypto, necessário para
ativar o back-conf e assinar as requisições. Em outro dispositivo, use ngrok ou
um proxy TLS e abra a URL HTTPS pública. Ao usar ngrok ou
outro túnel TLS, abra a URL HTTPS fornecida pelo túnel sem acrescentar `:8080`;
essa porta é apenas o destino HTTP local do túnel.
Não exponha o servidor de desenvolvimento diretamente à Internet; para acesso
público use um gateway HTTPS restrito e preferencialmente o build de produção.
O gateway API/Ollama dos stacks Docker usa a porta 3001 por padrão para não
conflitar com o Frontend.

### Usar como aplicativo local

Inicie o Back-Node e o Frontend localmente:

```bash
./scripts/deploy.sh start
```

Abra `http://localhost:8080/` no Chrome ou Edge e use a opção **Instalar
AlEx Grid** do navegador (ou **Instalar página como app** no menu). O app
continua local; chamadas `/api` são encaminhadas pelo Vite ao Back-Node em
`127.0.0.1:3001` (gateway padrão; a API direta fica em `127.0.0.1:8081`). O
shell e assets ficam disponíveis offline, mas login,
operações e dados continuam exigindo os serviços locais em execução.

O projeto contém apenas a configuração inicial do Tauri, sem o crate Rust e
os ícones necessários para gerar um instalador desktop nativo. Portanto, o
caminho pronto para uso local hoje é o PWA instalável no navegador.

### Variáveis de ambiente

| Variável | Uso |
|---|---|
| `VITE_BACK_NODE_URL` | URL HTTPS de outra origem para a API; vazio usa a mesma origem e o proxy `/api` do Vite em desenvolvimento. É incluída no bundle e nunca deve conter credenciais. |
| `BACK_NODE_PROXY_TARGET` | Alvo local do proxy `/api` do Vite. Não é compilado para o frontend. |
| `DEPLOY_FRONTEND_PORT` | Porta local do Vite gerenciado ou iniciado por `dev:tunnel` (padrão 8080). |
| `NGROK_DOMAIN` | Domínio reservado opcional do túnel ngrok. Configure no ambiente do shell ao iniciar o túnel. |
| `VITE_ALLOWED_HOSTS` | Hosts exatos adicionais aceitos pelo servidor de desenvolvimento (`aiex.com` já é permitido). Não use curinga. |

Não coloque tokens, PINs, secrets de API, passphrases ou o `back-conf` em
variáveis `VITE_*`, `.env` versionado, código ou logs.

## Expor uma instância de desenvolvimento

Instale o ngrok CLI e configure a conta/authtoken por meio do mecanismo oficial
do próprio ngrok. Em um ambiente local isolado, execute:

```bash
cd frontend
BACK_NODE_PROXY_TARGET=http://127.0.0.1:3001 npm run dev:tunnel
```

O script inicia o Vite somente em loopback, verifica a resposta local e abre o
túnel para a porta `8080` (ou `DEPLOY_FRONTEND_PORT`). Chamadas `/api` atravessam o proxy Vite até o
Back-Node local. O ngrok recebe `--host-header=rewrite`, sem liberar uma lista
arbitrária de hosts no servidor Vite.

Para uma URL estável em desenvolvimento, reserve e valide um domínio no
provedor ngrok e execute:

```bash
NGROK_DOMAIN=www.aiex.com \
BACK_NODE_PROXY_TARGET=http://127.0.0.1:3001 \
npm run dev:tunnel
```

`www.aiex.com` só pode ser usado se o domínio estiver sob controle do operador
e aceito/reservado na conta do provedor. No painel DNS do domínio, crie os
registros exatamente indicados pelo ngrok para o domínio customizado (em geral
um CNAME para o hostname atribuído pelo provedor; não invente nem reutilize um
destino de outra conta). Conclua a validação de propriedade, aguarde DNS/TLS e
confirme que o domínio reservado aparece na conta antes de iniciar o comando.
O estado deste repositório não comprova propriedade, DNS ou disponibilidade de
`www.aiex.com`.

Para que o `back-conf` emitido em desenvolvimento funcione a partir de outros
dispositivos, configure `PUBLIC_API_ENDPOINT` no Back-Node com a URL HTTPS
estável que esses dispositivos alcançam. Com ngrok temporário, esse endereço
muda e precisa ser atualizado; por isso, para testes de vários dispositivos
prefira domínio reservado e ambiente de dados não produtivo. Autorize a origem
HTTPS exata também na configuração Google OAuth. Nunca use túnel de
desenvolvimento para credenciais ou dados reais de produção.

### Publicação

Para produção, compile com `npm run build` e publique `dist/` em hosting
estático/CDN ou no reverse proxy. Configure o gateway público para servir os
assets do frontend e encaminhar `/api/*` ao gateway/API Back-Node por TLS.
Alternativamente, defina `VITE_BACK_NODE_URL` para uma API HTTPS separada e
configure CORS, origem confiável da chave do `back-conf` e OAuth no servidor.
`www.aiex.com` requer DNS, certificado TLS e domínio efetivamente controlado;
ngrok é uma opção de túnel, não substitui o gateway de produção.

Não exponha Vite, portas de API sem gateway, PostgreSQL, Elasticsearch ou
Ollama diretamente à Internet.

## Fluxos do cliente

- Google Identity Services é usado para autenticar a identidade; o Back-Node
  valida a credencial e emite a sessão de aplicação.
- Cadastro de negócio fica pendente até revisão administrativa. Depois da
  aprovação, o proprietário informa o PIN para receber o `back-conf`.
- O importador limita o arquivo a 1 MB, verifica assinatura Ed25519 contra a
  chave publicada pelo Back-Node, valida hash e parâmetros criptográficos e
  decifra o payload com WebCrypto. Credenciais do tenant permanecem apenas na
  memória da sessão web e precisam ser importadas novamente após recarregar a
  página.
- A gestão de delivery apresenta checklists, persiste onboarding,
  configurações e credenciais no Back-Node e inclui **Produtos**, com edição,
  fotos e exportação JSON. O cardápio iFood é criado e mantido no Portal do
  Parceiro; depois de autorizar a loja, seus itens simples podem ser importados
  para centralização no Grid. A importação não altera o catálogo iFood e pode
  ser repetida sem duplicar os itens importados. Itens com opções/grupos ou
  dados fora do formato do catálogo central são informados como ignorados;
  imagens do menu público precisam ser enviadas separadamente no Grid.
  Uber Eats tem um adaptador limitado ao sandbox: salva credenciais cifradas,
  inicia consentimento OAuth em uma janela auxiliar, valida o `state` e troca
  o código de uso único no Back-Node. O usuário seleciona uma loja retornada
  pela autorização e, depois de validar o acesso, pode publicar o catálogo
  com horários semanais configurados. Cadastre no dashboard Uber o Redirect
  URI exibido no Hub (`<origem do frontend>/?uber_eats_callback=1`) exatamente
  como aparece. O URI precisa corresponder à origem do frontend em uso; com
  ngrok temporário, cadastre a URL atual ou use domínio estável. O consentimento
  usa `eats.pos_provisioning`; chamadas de loja/cardápio usam
  `client_credentials` com `eats.store`. Acesso pode exigir escopos e aprovação
  da Uber. Pedidos, webhooks e produção não estão habilitados. Se a janela de
  autorização retornar erro, verifique o Redirect URI e as permissões no
  dashboard. Nunca envie Client Secret em chat; se foi exposto, revogue e gere
  outro antes de configurá-lo localmente. 99Food, Rappi e Keeta ainda dependem
  de adaptadores oficiais antes de validar requisitos ou publicar por API.
  A aba **Entrega Própria** salva raio, tarifas, limite de frete grátis e prazo
  por negócio; essa regra é usada pelo menu público e pedidos ficam bloqueados
  se a entrega estiver desativada ou fora da cobertura. A aba **Cotação em
  Tempo Real** só exibirá preços retornados por APIs oficiais; atualmente não
  há integração de entregadores com cotação habilitada, então nenhum preço
  simulado é apresentado.
  O **Menu público** permite personalizar e
  publicar uma página compartilhável. Clientes podem enviar pedidos sem
  pagamento online; a loja confirma manualmente e os valores são recalculados
  no Back-Node. Imagens JPEG/PNG são reduzidas no navegador e limitadas a
  500 KB. Credenciais não são exibidas novamente pelo cliente.
- O chat privado de agentes usa Ollama e RAG do tenant; URL de webhook n8n é
  apenas metadado de referência. O assistente de um cardápio público usa os
  produtos disponíveis daquele menu e não exige credenciais do visitante.

## Operação offline

O CSS, o shell e os assets de build são locais. O service worker é gerado pelo
Vite com precache dos arquivos de produção e mantém a navegação shell
disponível offline. A autenticação Google, emissão/importação autenticada de
`back-conf`, pedidos e gravações exigem conexão.

Enquanto a sessão ativa estiver em memória, a última lista de pedidos pode ser
lida offline: o snapshot local é cifrado com AES-GCM por uma chave HKDF derivada
do segredo HMAC do tenant, usando o `tenant_id` como contexto autenticado. O
segredo não é armazenado no IndexedDB e o snapshot de um tenant não pode ser
decifrado com a chave de outro. O cliente não enfileira nem promete sincronizar
gravações offline.

## Build e shells nativos

Para validar o build web, execute `npm run build` e `npm run preview`.
Os comandos Tauri ainda não geram um desktop nativo: falta o crate Rust e os
ícones exigidos pelo bundle. Capacitor exige os toolchains móveis nativos. O
runtime web mantém segredos apenas em memória; este projeto ainda não integra
Keychain, Android Keystore ou um plugin de secure storage nativo.
