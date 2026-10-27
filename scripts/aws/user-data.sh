#!/usr/bin/env bash
# user-data.sh — Boot automático de instância EC2 para AlEx Grid (Full-Node)
# Cole este script no campo "User data" ao criar a instância EC2.
# Compatível com: Ubuntu 22.04 LTS / Ubuntu 24.04 LTS (arm64 ou x86_64)
set -euo pipefail
exec > /var/log/alexgrid-bootstrap.log 2>&1

echo "[1/7] Atualizando pacotes..."
apt-get update -qq
apt-get install -y -qq git curl ca-certificates gnupg lsb-release python3 python3-pip openssl

echo "[2/7] Instalando Docker..."
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -qq
apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable docker
usermod -aG docker ubuntu

echo "[3/7] Ajustando parâmetros do kernel para Elasticsearch..."
sysctl -w vm.max_map_count=262144
echo "vm.max_map_count=262144" >> /etc/sysctl.conf

echo "[4/7] Clonando repositório AlEx Grid..."
# ⚠️  SUBSTITUA a URL abaixo pelo endereço do seu repositório
REPO_URL="https://github.com/SEU_USUARIO/AIia-main.git"
git clone --depth 1 "$REPO_URL" /opt/alexgrid
chown -R ubuntu:ubuntu /opt/alexgrid

echo "[5/7] Instalando dependências Python..."
pip3 install --quiet cryptography

echo "[6/7] Configurando serviço systemd para reinício automático..."
cat > /etc/systemd/system/alexgrid.service << 'SERVICE'
[Unit]
Description=AlEx Grid Full-Node
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/alexgrid
ExecStart=/opt/alexgrid/scripts/deploy.sh start full-node
ExecStop=/opt/alexgrid/scripts/deploy.sh stop full-node
User=ubuntu
Environment=HOME=/home/ubuntu

[Install]
WantedBy=multi-user.target
SERVICE
systemctl daemon-reload
systemctl enable alexgrid

echo "[7/7] Bootstrap concluído."
echo "Próximo passo: sudo -u ubuntu bash /opt/alexgrid/full-node/install.sh"
