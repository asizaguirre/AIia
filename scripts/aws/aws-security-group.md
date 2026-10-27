# Regras do Security Group para AlEx Grid

## Entrada (Inbound Rules)

| Tipo       | Protocolo | Porta | Fonte          | Descrição                        |
|------------|-----------|-------|----------------|----------------------------------|
| SSH        | TCP       | 22    | Seu IP / 0.0.0.0/0 | Acesso SSH (restrinja ao seu IP) |
| HTTP       | TCP       | 80    | 0.0.0.0/0      | Redirecionamento para HTTPS      |
| HTTPS      | TCP       | 443   | 0.0.0.0/0      | Frontend + API (via Nginx/Certbot) |
| Custom TCP | TCP       | 3001  | 0.0.0.0/0      | API Gateway (uso temporário/dev) |
| Custom TCP | TCP       | 3000  | 0.0.0.0/0      | Frontend dev (uso temporário)    |

## Saída (Outbound Rules)
Mantenha "All traffic → 0.0.0.0/0" (padrão AWS).

## HTTPS com domínio próprio (recomendado para produção)
1. Associe um Elastic IP à instância
2. Configure um registro A no seu DNS apontando para o Elastic IP
3. Na instância, instale Certbot:
   ```
   sudo apt install certbot python3-certbot-nginx
   sudo certbot --nginx -d api.seudominio.com
   ```
4. Atualize PUBLIC_API_ENDPOINT:
   ```
   ./scripts/deploy.sh aws   (opção 3)
   ```
