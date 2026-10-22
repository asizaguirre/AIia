#!/usr/bin/env bash

load_full_node_env() {
  local env_file="$1"
  local line
  local value
  local escaped

  [[ -r "$env_file" ]] || {
    printf 'Arquivo de configuração não pode ser lido: %s\n' "$env_file" >&2
    return 1
  }

  set -a
  source <(
    while IFS= read -r line || [[ -n "$line" ]]; do
      if [[ "$line" == ES_JAVA_OPTS=* ]]; then
        value="${line#*=}"
        if [[ "$value" == \"*\" ]]; then
          value="${value:1:${#value}-2}"
        elif [[ "$value" == \'*\' ]]; then
          value="${value:1:${#value}-2}"
        fi
        printf -v escaped '%q' "$value"
        printf 'ES_JAVA_OPTS=%s\n' "$escaped"
      else
        printf '%s\n' "$line"
      fi
    done < "$env_file"
  )
  local status=$?
  set +a
  return "$status"
}
