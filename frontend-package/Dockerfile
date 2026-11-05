FROM nginx:1.27-alpine

RUN apk add --no-cache gettext

COPY nginx.conf.template /etc/nginx/nginx.conf.template
COPY dist/ /usr/share/nginx/html/

USER nginx:nginx

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/health || exit 1

ENTRYPOINT ["/bin/sh", "-ec"]
CMD ["envsubst '${API_UPSTREAM}' < /etc/nginx/nginx.conf.template > /tmp/nginx.conf && nginx -t -c /tmp/nginx.conf && exec nginx -c /tmp/nginx.conf -g 'daemon off;'"]
