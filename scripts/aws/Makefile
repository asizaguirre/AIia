# Makefile — Deploy remoto do AlEx Grid na AWS
# Uso: make deploy HOST=ec2-xx-xx-xx-xx.compute-1.amazonaws.com KEY=~/.ssh/sua-chave.pem
#
HOST     ?= INSIRA_IP_OU_DNS_EC2
KEY      ?= ~/.ssh/alexgrid.pem
USER     ?= ubuntu
SSH      := ssh -i $(KEY) -o StrictHostKeyChecking=no $(USER)@$(HOST)
SCP      := scp -i $(KEY) -o StrictHostKeyChecking=no
REPO_DIR := /opt/alexgrid

.PHONY: ping sync install start stop status logs tunnel

ping:
	$(SSH) "echo 'Conexão OK'"

# Sincroniza código local para a EC2 (exclui node_modules, .git, dados)
sync:
	rsync -avz --progress \
	  --exclude '.git' --exclude 'node_modules' --exclude '*/dist' \
	  --exclude '*/data' --exclude '*.log' \
	  -e "ssh -i $(KEY) -o StrictHostKeyChecking=no" \
	  $(CURDIR)/../../ $(USER)@$(HOST):$(REPO_DIR)/

install: sync
	$(SSH) "cd $(REPO_DIR) && sudo bash full-node/install.sh"

start:
	$(SSH) "cd $(REPO_DIR) && bash scripts/deploy.sh start full-node"

stop:
	$(SSH) "cd $(REPO_DIR) && bash scripts/deploy.sh stop full-node"

status:
	$(SSH) "cd $(REPO_DIR) && bash scripts/deploy.sh status"

logs:
	$(SSH) "cd $(REPO_DIR)/full-node && docker compose logs --tail=100 -f backend_api"

# Abre túnel SSH para acessar localmente as portas da EC2
tunnel:
	ssh -i $(KEY) -N \
	  -L 3001:localhost:3001 \
	  -L 3000:localhost:3000 \
	  -L 5678:localhost:5678 \
	  $(USER)@$(HOST)
