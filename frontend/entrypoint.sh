#!/bin/sh
# Entrypoint to process nginx template with environment variables

# Substitute environment variables in nginx template
envsubst '${BACKEND_HOST} ${BACKEND_PORT} ${BACKEND_PROTOCOL}' \
  < /etc/nginx/nginx.conf.template \
  > /etc/nginx/nginx.conf

# Start nginx
exec nginx -g "daemon off;"
