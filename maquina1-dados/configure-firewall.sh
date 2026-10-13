#!/usr/bin/env bash
set -euo pipefail

readonly INSTALLED_SCRIPT="/usr/local/sbin/m1-docker-firewall"
readonly UNIT_FILE="/etc/systemd/system/m1-docker-firewall.service"

valid_ipv4() {
  local ip="$1" octet
  [[ "$ip" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || return 1
  IFS=. read -r -a octets <<< "$ip"
  for octet in "${octets[@]}"; do
    (( 10#$octet <= 255 )) || return 1
  done
}

if [[ "${EUID}" -ne 0 ]]; then
  exec sudo -n "$0" "$@"
fi

apply_rules() {
  local m2_ip="$1" admin_source_ip="$2"
  command -v iptables >/dev/null 2>&1 || {
    echo "ERRO: iptables não está instalado." >&2
    return 1
  }
  iptables -nL DOCKER-USER >/dev/null 2>&1 || {
    echo "ERRO: cadeia DOCKER-USER indisponível; confirme que o Docker está ativo." >&2
    return 1
  }

  iptables -N M1-DOCKER-FILTER 2>/dev/null || true
  iptables -F M1-DOCKER-FILTER
  if ! iptables -C DOCKER-USER -j M1-DOCKER-FILTER 2>/dev/null; then
    iptables -I DOCKER-USER 1 -j M1-DOCKER-FILTER
  fi

  local ingress
  ingress="$(ip -o route get "$m2_ip" | awk '{for (i = 1; i <= NF; i++) if ($i == "dev") {print $(i + 1); exit}}')"
  [[ -n "$ingress" ]] || {
    echo "ERRO: não foi possível detectar a interface de entrada da M2." >&2
    return 1
  }

  local port allowed_ip label
  for entry in "5432:$m2_ip:postgres" "9200:$m2_ip:elasticsearch" "5601:$admin_source_ip:kibana"; do
    IFS=: read -r port allowed_ip label <<< "$entry"
    iptables -A M1-DOCKER-FILTER -i "$ingress" -p tcp \
      -m conntrack --ctorigdstport "$port" ! -s "$allowed_ip" \
      -m comment --comment "m1-source-filter-$label" -j DROP
  done
  iptables -A M1-DOCKER-FILTER -j RETURN
}

case "${1:-install}" in
  install)
    m2_ip="${2:-}"
    admin_source_ip="${3:-}"
    valid_ipv4 "$m2_ip" || {
      echo "Uso: $0 install <IPv4-da-M2> <IPv4-do-host-admin>" >&2
      exit 2
    }
    valid_ipv4 "$admin_source_ip" || {
      echo "Uso: $0 install <IPv4-da-M2> <IPv4-do-host-admin>" >&2
      exit 2
    }
    install -D -m 0750 "$0" "$INSTALLED_SCRIPT"
    cat > "$UNIT_FILE" <<UNIT
[Unit]
Description=Restrict M1 Docker-published data ports by source IP
Requires=docker.service
After=docker.service
PartOf=docker.service

[Service]
Type=oneshot
ExecStart=$INSTALLED_SCRIPT apply $m2_ip $admin_source_ip
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT
    systemctl daemon-reload
    systemctl enable m1-docker-firewall.service
    if systemctl is-active --quiet m1-docker-firewall.service; then
      systemctl restart m1-docker-firewall.service
    else
      systemctl start m1-docker-firewall.service
    fi
    ;;
  apply)
    m2_ip="${2:-}"
    admin_source_ip="${3:-}"
    valid_ipv4 "$m2_ip" && valid_ipv4 "$admin_source_ip" || {
      echo "Uso: $0 apply <IPv4-da-M2> <IPv4-do-host-admin>" >&2
      exit 2
    }
    apply_rules "$m2_ip" "$admin_source_ip"
    ;;
  *)
    echo "Uso: $0 install <IPv4-da-M2> <IPv4-do-host-admin>" >&2
    exit 2
    ;;
esac
