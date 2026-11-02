# Ollama proxy server (port 11434) - managed by ollama-autoscaler
server {
    listen 11434;
    server_name aiex.com localhost _;

    client_max_body_size 100m;

    location / {
        set $ollama_upstream ollama:11434;
        proxy_pass http://$ollama_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_connect_timeout 10s;
        proxy_send_timeout 600s;
        proxy_read_timeout 600s;
    }
}
