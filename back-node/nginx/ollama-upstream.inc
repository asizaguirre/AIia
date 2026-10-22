upstream ollama_backends {
    server ollama:11434 max_fails=2 fail_timeout=10s;
}
