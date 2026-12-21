"""Self-host only. Caddy authenticates every request before connecting to this private socket."""
import fcntl
import json
import os
import re
import shutil
import time
import socketserver
import subprocess
import threading
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV = Path(".env")
SOCKET = Path(".control/manager.sock")
JOB = Path(".control/job.json")
LOCK = threading.Lock()
GROUPS = {
    "smtp": ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_SECURE", "SUPPORT_EMAIL"],
    "photos": ["PEXELS_KEY"], "youtube": ["YOUTUBE_API_KEY"], "vimeo": ["VIMEO_TOKEN"],
    "openai": ["OPENAI_API_KEY"], "openrouter": ["OPENROUTER_API_KEY"],
    "push": ["WEB_PUSH_PUBLIC_KEY", "WEB_PUSH_PRIVATE_KEY", "WEB_PUSH_SUBJECT"],
    "captcha": ["GOOGLE_RECAPTCHA_SECRET_KEY"]
}
ACTIONS = {"schedule", "backup", "upgrade", "rollback", "restore", "configure"}


def env():
    return dict(line.split("=", 1) for line in ENV.read_text().splitlines()
                if re.match(r"^[A-Z0-9_]+=", line))


def changes(body):
    group = body["group"]
    fields = GROUPS[group]
    values = body["values"]
    if not isinstance(values, dict) or (values and set(values) != set(fields)):
        raise ValueError
    for value in values.values():
        # Compose single-quoted literal, one physical line. Never source .env.
        if not isinstance(value, str) or not re.fullmatch(r"[ -~]{1,2048}", value) or "'" in value or "\\" in value:
            raise ValueError
    if group == "smtp" and values:
        if values["SMTP_SECURE"] not in ("true", "false") or not re.fullmatch(r"[\w.-]+", values["SMTP_HOST"]) or "@" not in values["SUPPORT_EMAIL"]:
            raise ValueError
    result = {k: "'" + values[k] + "'" if values else "" for k in fields}
    if group == "smtp":
        result["MAIL_SYSTEM"] = "SMTP" if values else ""
    if group in ("openai", "openrouter"):
        result["AI_PROVIDER"] = group if values else ("openai" if group == "openrouter" else "openrouter")
    return result


def run(args, **kwargs):
    return subprocess.run(args, stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                          stdout=kwargs.pop("stdout", subprocess.DEVNULL), check=True, **kwargs)


def replace_file(path, data):
    tmp = path.with_suffix(".pending")
    tmp.write_bytes(data)
    tmp.chmod(0o600)
    tmp.replace(path)


def configure(update):
    # Same advisory lock as deploy/b1. A failed restart must not strand the API.
    fd = os.open(".", os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        original = ENV.read_bytes()
        keep = [line for line in original.decode().splitlines() if line.split("=", 1)[0] not in update]
        keep.extend(k + "=" + v for k, v in update.items())
        restart = ["docker", "compose", "up", "-d", "--no-build", "--no-deps", "--wait", "--wait-timeout", "300", "api"]
        replace_file(ENV, ("\n".join(keep) + "\n").encode())
        try:
            run(restart)
        except Exception:
            replace_file(ENV, original)
            run(restart)
            raise
    finally:
        os.close(fd)


def backups():
    return sorted((str(p.parent.relative_to("backups")) for pattern in ("*/SHA256SUMS", "nightly/*/SHA256SUMS")
                   for p in Path("backups").glob(pattern)
                   if re.fullmatch(r"\d{8}-\d{6}-[A-Za-z0-9]{8}", p.parent.name)
                   and not p.parent.is_symlink() and p.is_file()), key=lambda s: s.split("/")[-1], reverse=True)


def status():
    cfg = env()
    enabled = [key for key, fields in GROUPS.items() if all(cfg.get(k) for k in fields)
               and (key != "smtp" or cfg.get("MAIL_SYSTEM") == "SMTP")]
    services = []
    if not LOCK.locked():
        result = run(["docker", "compose", "ps", "--services", "--status", "running"],
                     stdout=subprocess.PIPE, timeout=15, text=True)
        services = [s for s in result.stdout.splitlines() if re.fullmatch("[a-z0-9-]+", s)]
    schedule = Path(".backup-time")
    hour = schedule.read_text().strip() if schedule.is_file() else ""
    snapshots = backups()
    nightly = next((s for s in snapshots if s.startswith("nightly/")), None)
    last = (Path("backups") / nightly / "SHA256SUMS").stat().st_mtime if nightly else None
    overdue = bool(hour and time.time() - (last or schedule.stat().st_mtime) > 36 * 3600)
    return {"freeBytes": shutil.disk_usage(".").free, "lastNightly": last,
            "backupWarning": overdue or Path(".nightly-failed").exists(),
            "schedule": hour if re.fullmatch(r"\d\d:\d\d", hour) else "", "version": cfg.get("B1_VERSION"), "channel": cfg.get("B1_CHANNEL", "manual"),
            "services": services, "backups": snapshots, "enabled": enabled,
            "job": json.loads(JOB.read_text()) if JOB.exists() else None}


def record(action, state, operator):
    # Only allow-listed fields. Never log request bodies, headers or integration secrets.
    entry = {"action": action, "state": state, "operator": operator, "time": int(time.time())}
    with Path("maintenance.jsonl").open("a") as log:
        log.write(json.dumps(entry) + "\n")
    replace_file(JOB, json.dumps({"action": action, "state": state}).encode())


def worker(action, args, update, operator):
    state = "failed"
    try:
        if action == "configure":
            configure(update)
        else:
            run(["./deploy/b1", *args])
        state = "complete"
    except (OSError, subprocess.SubprocessError):
        pass
    finally:
        try:
            record(action, state, operator)
        finally:
            LOCK.release()


def submit(body, operator="local"):
    action = body["action"]
    if action not in ACTIONS or body.get("confirm") != action:
        raise ValueError
    args = [action]
    if action == "schedule":
        if not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", body["values"]["hour"]):
            raise ValueError
        args.append(body["values"]["hour"])
    if action == "rollback":
        latest = next((s for s in backups() if "/" not in s), None)
        if not latest or body["snapshot"] != latest:
            raise ValueError
        args = ["restore", "backups/" + latest]
    if action == "restore":
        if body["snapshot"] not in backups():
            raise ValueError
        args.append("backups/" + body["snapshot"])
    update = changes(body) if action == "configure" else None
    if not LOCK.acquire(False):
        return False
    try:
        record(action, "running", operator)
        threading.Thread(target=worker, args=(action, args, update, operator)).start()
    except Exception:
        LOCK.release()
        raise
    return True


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, code, data=None):
        result = json.dumps(data or {}).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        self.wfile.write(result)

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def do_POST(self):
        try:
            if not re.fullmatch(r"[\w-]{11}", self.headers.get("X-B1-Operator", "")):
                return self.reply(403)
            origin = self.headers.get("Origin", "")
            if origin not in (env().get("PUBLIC_URL"), "http://localhost", "http://127.0.0.1") or not origin:
                return self.reply(403)
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 16384 or self.headers.get("Content-Type") != "application/json":
                return self.reply(400)
            body = json.loads(self.rfile.read(n))
            if self.path == "/_b1/status":
                return self.reply(200, status())
            if self.path != "/_b1/run":
                return self.reply(404)
            if not origin.startswith("https://") and origin not in ("http://localhost", "http://127.0.0.1"):
                return self.reply(403)
            accepted = submit(body, self.headers["X-B1-Operator"])
            return self.reply(202 if accepted else 409)
        except (KeyError, TypeError, ValueError, AttributeError):
            return self.reply(400)
        except (OSError, subprocess.SubprocessError):
            return self.reply(503)


if __name__ == "__main__":
    os.chdir(ROOT)
    os.umask(0o077)
    SOCKET.parent.mkdir(exist_ok=True)
    SOCKET.unlink(missing_ok=True)
    if JOB.exists():
        previous = json.loads(JOB.read_text())
        if previous["state"] == "running":
            record(previous["action"], "interrupted", "system")
    with socketserver.UnixStreamServer(str(SOCKET), Handler) as server:
        server.timeout = 3
        started = Path(__file__).stat().st_mtime_ns
        while LOCK.locked() or Path(__file__).stat().st_mtime_ns == started:
            server.handle_request()
