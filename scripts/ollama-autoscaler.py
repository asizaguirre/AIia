#!/usr/bin/env python3
"""Scale CPU-only Ollama helpers and update the node's Nginx upstream."""

from __future__ import annotations

import argparse
import json
import logging
import logging.handlers
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = {
    "back-node": {
        "directory": ROOT / "back-node",
        "gateway": "gateway",
        "upstream_file": ROOT / "back-node/nginx/ollama-upstream.inc",
    },
    "full-node": {
        "directory": ROOT / "full-node",
        "gateway": "gateway",
        "upstream_file": ROOT / "full-node/nginx/ollama-upstream.inc",
    },
}
HELPERS = ("ollama-helper-1", "ollama-helper-2")
PRIMARY = "ollama"
LOW_CYCLES_REQUIRED = 3


class AutoscalerError(RuntimeError):
    pass


def configure_logging(project: str) -> logging.Logger:
    log_dir = PROJECTS[project]["directory"] / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("ollama-autoscaler")
    logger.setLevel(logging.INFO)
    formatter = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    file_handler = logging.handlers.RotatingFileHandler(
        log_dir / "ollama-autoscale.log",
        maxBytes=5 * 1024 * 1024,
        backupCount=3,
    )
    file_handler.setFormatter(formatter)
    stream_handler = logging.StreamHandler(sys.stdout)
    stream_handler.setFormatter(formatter)
    logger.addHandler(file_handler)
    logger.addHandler(stream_handler)
    return logger


def run(
    command: list[str],
    *,
    cwd: Path,
    check: bool = True,
    capture: bool = True,
) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        command,
        cwd=cwd,
        check=False,
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )
    if check and result.returncode:
        detail = (result.stderr or result.stdout or "").strip()
        raise AutoscalerError(
            f"Comando falhou ({result.returncode}): {' '.join(command)}"
            + (f"\n{detail}" if detail else "")
        )
    return result


def compose(project: str, *args: str, check: bool = True) -> subprocess.CompletedProcess[str]:
    return run(
        ["docker", "compose", *args],
        cwd=PROJECTS[project]["directory"],
        check=check,
    )


def container_id(project: str, service: str) -> str | None:
    result = compose(
        project,
        "--profile",
        "ollama-scale",
        "ps",
        "--all",
        "--quiet",
        service,
        check=False,
    )
    if result.returncode:
        return None
    return next((line.strip() for line in result.stdout.splitlines() if line.strip()), None)


def inspect_container(container: str) -> dict[str, Any] | None:
    result = run(["docker", "inspect", container], cwd=ROOT, check=False)
    if result.returncode:
        return None
    try:
        return json.loads(result.stdout)[0]
    except (json.JSONDecodeError, IndexError, TypeError):
        return None


def is_healthy(container: str) -> bool:
    details = inspect_container(container)
    if not details:
        return False
    state = details.get("State", {})
    return state.get("Status") == "running" and state.get("Health", {}).get("Status") == "healthy"


def wait_until_healthy(container: str, timeout: int = 180) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        details = inspect_container(container)
        if not details:
            return False
        state = details.get("State", {})
        if state.get("Status") != "running":
            return False
        if state.get("Health", {}).get("Status") == "healthy":
            return True
        time.sleep(3)
    return False


def healthy_services(project: str) -> list[str]:
    services = [PRIMARY, *HELPERS]
    active: list[str] = []
    for service in services:
        container = container_id(project, service)
        if container and is_healthy(container):
            active.append(service)
    return active


def render_upstream(services: list[str]) -> str:
    lines = ["upstream ollama_backends {"]
    for service in services:
        lines.append(f"    server {service}:11434 max_fails=2 fail_timeout=10s;")
    lines.append("}")
    return "\n".join(lines) + "\n"


def reload_gateway(project: str) -> None:
    compose(project, "exec", "-T", "gateway", "nginx", "-t")
    compose(project, "exec", "-T", "gateway", "nginx", "-s", "reload")


def set_upstream(
    project: str,
    services: list[str],
    logger: logging.Logger,
    *,
    force_reload: bool = False,
) -> None:
    if not services:
        raise AutoscalerError("Nenhum serviço Ollama saudável; upstream Nginx não será zerado.")
    upstream_file: Path = PROJECTS[project]["upstream_file"]
    previous_config = upstream_file.read_text()
    new_config = render_upstream(services)
    if previous_config != new_config:
        upstream_file.write_text(new_config)
    if previous_config != new_config or force_reload:
        try:
            reload_gateway(project)
        except AutoscalerError:
            if previous_config != new_config:
                upstream_file.write_text(previous_config)
            raise
        if previous_config != new_config:
            logger.info("Pool Nginx atualizado: %s", ", ".join(services))


def update_upstream(project: str, logger: logging.Logger) -> list[str]:
    active = healthy_services(project)
    set_upstream(project, active, logger)
    return active


def prepare(project: str, logger: logging.Logger) -> None:
    compose(
        project,
        "--profile",
        "ollama-scale",
        "create",
        *HELPERS,
    )
    primary = container_id(project, PRIMARY)
    if not primary or not wait_until_healthy(primary):
        raise AutoscalerError("O Ollama primary não ficou saudável; helpers não serão ativados.")
    active = healthy_services(project)
    set_upstream(project, active, logger, force_reload=True)
    logger.info("Helpers criados em standby; nenhum helper foi iniciado.")


def cpu_capacity(details: dict[str, Any]) -> float:
    config = details.get("HostConfig", {})
    nano_cpus = config.get("NanoCpus") or 0
    if nano_cpus:
        return float(nano_cpus) / 1_000_000_000
    quota = config.get("CpuQuota") or 0
    period = config.get("CpuPeriod") or 0
    if quota > 0 and period > 0:
        return float(quota) / period
    cpuset = config.get("CpusetCpus") or ""
    if cpuset:
        count = 0
        for part in cpuset.split(","):
            bounds = part.split("-", maxsplit=1)
            count += int(bounds[-1]) - int(bounds[0]) + 1
        return float(count)
    return float(os.cpu_count() or 1)


def parse_percent(value: str) -> float:
    return float(value.strip().rstrip("%"))


def metrics(project: str, service: str) -> tuple[float, float] | None:
    container = container_id(project, service)
    if not container:
        return None
    details = inspect_container(container)
    if not details or details.get("State", {}).get("Status") != "running":
        return None
    result = run(
        ["docker", "stats", "--no-stream", "--format", "{{.CPUPerc}};{{.MemPerc}}", container],
        cwd=ROOT,
        check=False,
    )
    if result.returncode:
        return None
    match = re.fullmatch(r"\s*([\d.]+%)\s*;\s*([\d.]+%)\s*", result.stdout)
    if not match:
        return None
    cpu = parse_percent(match.group(1)) / cpu_capacity(details)
    memory = parse_percent(match.group(2))
    return cpu, memory


def service_state(project: str, service: str) -> str:
    container = container_id(project, service)
    if not container:
        return "not-created"
    details = inspect_container(container)
    if not details:
        return "unknown"
    state = details.get("State", {})
    health = state.get("Health", {}).get("Status", "no-healthcheck")
    return f"{state.get('Status', 'unknown')} ({health})"


def start_helper(project: str, service: str, logger: logging.Logger) -> bool:
    container = container_id(project, service)
    if not container:
        logger.error("%s ainda não foi criado; execute a preparação do autoscaler.", service)
        return False
    run(["docker", "start", container], cwd=ROOT)
    logger.info("Subindo %s em CPU-only.", service)
    if not wait_until_healthy(container):
        run(["docker", "stop", "--time", "30", container], cwd=ROOT, check=False)
        logger.error("%s não ficou saudável; removido do pool.", service)
        return False
    update_upstream(project, logger)
    return True


def stop_helper(
    project: str,
    service: str,
    logger: logging.Logger,
    drain_seconds: int,
) -> None:
    container = container_id(project, service)
    if not container:
        return
    active = healthy_services(project)
    active = [item for item in active if item != service]
    if not active:
        logger.warning("Recusa scale-in: manter pelo menos um Ollama saudável no pool.")
        return
    set_upstream(project, active, logger)
    logger.info("Removido %s do pool; aguardando %ss para drenar requisições.", service, drain_seconds)
    time.sleep(drain_seconds)
    run(["docker", "stop", "--time", "120", container], cwd=ROOT)
    logger.info("%s parado; container e volume de modelos foram preservados.", service)


def read_env(project: str) -> dict[str, str]:
    env_path = PROJECTS[project]["directory"] / ".env"
    values: dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text().splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", maxsplit=1)
        values[key.strip()] = value.strip().strip("\"'")
    return values


def print_status(project: str, logger: logging.Logger) -> None:
    del logger
    for service in (PRIMARY, *HELPERS):
        sample = metrics(project, service)
        if sample:
            print(
                f"{service}: {service_state(project, service)}; "
                f"CPU {sample[0]:.1f}% do limite; RAM {sample[1]:.1f}%"
            )
        else:
            print(f"{service}: {service_state(project, service)}")
    print(f"Pool Nginx: {', '.join(healthy_services(project)) or 'sem instâncias saudáveis'}")


def monitor(project: str, logger: logging.Logger, interval: int, cooldown: int) -> None:
    env = read_env(project)
    scale_out_cpu = float(env.get("OLLAMA_SCALE_OUT_CPU_PERCENT", "80"))
    scale_out_memory = float(env.get("OLLAMA_SCALE_OUT_MEMORY_PERCENT", "80"))
    scale_in_cpu = float(env.get("OLLAMA_SCALE_IN_CPU_PERCENT", "40"))
    scale_in_memory = float(env.get("OLLAMA_SCALE_IN_MEMORY_PERCENT", "40"))
    drain_seconds = max(60, int(env.get("OLLAMA_DRAIN_SECONDS", "60")))
    last_action = 0.0
    low_cycles = 0
    logger.info("Monitor iniciado: ciclo=%ss, cooldown=%ss.", interval, cooldown)

    while True:
        try:
            active = update_upstream(project, logger)
            primary_sample = metrics(project, PRIMARY)
            now = time.monotonic()
            if primary_sample and (
                primary_sample[0] >= scale_out_cpu
                or primary_sample[1] >= scale_out_memory
            ):
                stopped = [
                    service
                    for service in HELPERS
                    if service_state(project, service).startswith(("exited", "created"))
                ]
                if stopped and now - last_action >= cooldown:
                    if start_helper(project, stopped[0], logger):
                        last_action = time.monotonic()
                        low_cycles = 0
                elif not stopped:
                    logger.info("Primary saturado; limite de dois helpers já foi atingido.")

            active = healthy_services(project)
            samples = [metrics(project, service) for service in active]
            if samples and all(
                sample is not None
                and sample[0] < scale_in_cpu
                and sample[1] < scale_in_memory
                for sample in samples
            ):
                low_cycles += 1
            else:
                low_cycles = 0

            running_helpers = [service for service in HELPERS if service in active]
            if (
                running_helpers
                and low_cycles >= LOW_CYCLES_REQUIRED
                and now - last_action >= cooldown
            ):
                stop_helper(project, running_helpers[-1], logger, drain_seconds)
                last_action = time.monotonic()
                low_cycles = 0
        except AutoscalerError as exc:
            logger.error("%s", exc)
        time.sleep(interval)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", choices=tuple(PROJECTS), required=True)
    parser.add_argument("--prepare", action="store_true", help="create helpers and reconcile Nginx")
    parser.add_argument("--run", action="store_true", help="run the autoscaling monitor")
    parser.add_argument("--status", action="store_true", help="show Ollama services and pool")
    parser.add_argument("--interval", type=int, default=20)
    parser.add_argument("--cooldown", type=int, default=75)
    args = parser.parse_args()

    logger = configure_logging(args.project)
    try:
        if args.prepare or args.run:
            prepare(args.project, logger)
        if args.status:
            print_status(args.project, logger)
        if args.run:
            monitor(args.project, logger, max(15, args.interval), max(60, args.cooldown))
        if not (args.prepare or args.run or args.status):
            parser.error("informe --prepare, --run ou --status")
    except (AutoscalerError, OSError, ValueError) as exc:
        logger.error("%s", exc)
        return 1
    except KeyboardInterrupt:
        logger.info("Monitor interrompido pelo operador.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
