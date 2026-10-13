#!/bin/bash
# Gera nginx.conf a partir do template + BACKEND_URL (ex.: http://10.119.60.104:8080)
set -e
BACKEND_URL="${BACKEND_URL:?Defina BACKEND_URL. Ex.: BACKEND_URL=http://10.119.60.104:8080 ./generate-nginx.sh}"
HOST_PORT="${BACKEND_URL#http://}"
HOST_PORT="${HOST_PORT#https://}"
sed -e "s#__BACKEND_HOST__#${HOST_PORT}#g" -e "s#__BACKEND_URL__#${BACKEND_URL}#g" \
  nginx.conf.template > nginx.conf
echo "nginx.conf gerado -> ${BACKEND_URL}"
