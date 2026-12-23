#!/usr/bin/env python3
"""./dev: one front door for a coding agent working on Knowledge Services.

Not the service CLIs: ``knowledge``, ``knowledge-verify``, ``ks`` and ``jev`` stay the product
surfaces (features/README.md). ``./dev`` wraps what exists (the pnpm scripts, the .agent-docs
checker, the retrieval checks, docs/tools/trace.py) behind one grammar copied from Mission
Control's ``scripts/dev/dev_cli.py`` (SPEC-03 K2): every input is a flag, ``--help`` everywhere,
JSON on stdout where a result is data, typed exit codes, and an error names the fix. Standard
library only, so ``./dev status`` and ``./dev doctor`` work before ``pnpm install``.

  ./dev status [--offline]              checkout, pins and installed records. Skip loopback
                                        TCP probes with --offline. Neither mode queries a DB.
  ./dev replay [--mismatch]             retained operation replies and offline evidence checks
  ./dev doctor                          read-only readiness (JSON); each failure prints its fix
  ./dev check [--full]                  fast gate or add pnpm verify and local registry/replay checks
  ./dev trace show|build|check|github|sources   the provenance chain (docs/tools/trace.py)
  ./dev planes list|show P|check        the data-plane registry config/planes.toml (no network)
  ./dev storage map|inspect|layout|links --plane P   Supabase bucket roles and read-only diagnostics
  ./dev db status|schema|query --plane P   read-only database sessions (scripts/dev/planes.py,
                                        copied from Mission Control); --plane is always required

Fast gate (``./dev check``), in order: format (Biome on every file, LF or CRLF), lint (tools/quality/lint-ratchet.mjs), boundaries
(dependency-cruiser), docs (.agent-docs check), retrieval (the retrieval benchmark on the live
knowledge bundle), trace (a warn-only trace check). Not in the fast gate: typecheck, build and the
verification examples (minutes, not seconds); ``--full`` runs them. The automated test suite was
removed ahead of the rebuild.

Exit codes: 0 ok, 1 a check failed, 2 usage error, 3 the environment is not ready.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import time
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
TRACE = ROOT / "docs" / "tools" / "trace.py"
DOCS_CLI = ROOT / ".agent-docs" / "cli.mjs"
MAINTENANCE_CLI = ROOT / "tools" / "maintenance" / "cli.mjs"
ENTRYPOINTS = [
    "AGENTS.md",
    "features/README.md",
    "docs/ENVIRONMENT.md",
    "docs/CODE-MAP.md",
    "docs/VOCABULARY.md",
]
# Local services an agent might expect (name, port). Probed on 127.0.0.1 only, never a remote host.
SERVICES = [
    ("api or mcp (PORT, default 4100)", 4100),
    ("verification executor (knowledge-verify serve, VERIFY_PORT 4310)", 4310),
    ("jev (JEV_PORT 4318)", 4318),
    ("postgres 5432 (CI and the verify workflow)", 5432),
    ("postgres 55433 (sprint-v-pg17 disposable container)", 55433),
    ("supabase local db 54322", 54322),
    ("supabase local api 54321", 54321),
]
DB_VARIABLE = re.compile(r"^KS_(AIENG|BIOTECH)_DB_(URL|ADMIN_DSN|RUNTIME_DSN|COMPONENT_DSN)$")
LOOPBACK = re.compile(r"^(?:|localhost|.+\.localhost|::1|127(?:\.\d{1,3}){3})$")


def git(*args: str) -> str:
    done = subprocess.run(
        ["git", *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    return done.stdout.rstrip("\r\n") if done.returncode == 0 else ""


def emit(data: object) -> None:
    print(json.dumps(data, indent=2, ensure_ascii=False))


def fail(message: str, fix: str, code: int = 2) -> int:
    print(f"dev: {message}\n  fix: {fix}", file=sys.stderr)
    return code


def pnpm() -> list[str] | None:
    if shutil.which("corepack"):
        return [shutil.which("corepack") or "corepack", "pnpm"]
    if shutil.which("pnpm"):
        return [shutil.which("pnpm") or "pnpm"]
    return None


def node() -> str | None:
    return shutil.which("node")


def run(command: list[str], label: str | None = None) -> int:
    print(f"$ {' '.join(command)}" + (f"   # {label}" if label else ""), file=sys.stderr, flush=True)
    expanded: list[str] = []
    for part in command:  # expand test globs the way a POSIX shell would (Windows has none)
        if "*" in part and not part.startswith("-"):
            expanded += sorted(p.relative_to(ROOT).as_posix() for p in ROOT.glob(part)) or [part]
        else:
            expanded.append(part)
    return subprocess.run(expanded, cwd=ROOT, check=False).returncode


# ------------------------------------------------------------------------------------- status


def hooks_path() -> Path | None:
    configured = git("config", "--get", "core.hooksPath")
    if not configured:
        return None
    path = Path(configured)
    return path if path.is_absolute() else ROOT / path


CONTRACT = "@aiengineer/database-contract"


def installed_record(consumer: str, expected: str | None) -> dict[str, object]:
    """Inspect the workspace link and both version records, without importing any code."""
    folder = ROOT / consumer / "node_modules" / CONTRACT
    try:
        package = json.loads((folder / "package.json").read_text(encoding="utf-8"))
        record = json.loads((folder / "contract.version.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"status": "missing"}
    except (OSError, ValueError):
        return {"status": "unreadable"}
    if not isinstance(package, dict) or package.get("name") != CONTRACT or not isinstance(record, dict):
        return {"status": "invalid"}
    versions = {"package": package.get("version"), "contract": record.get("version")}
    if not all(isinstance(v, str) and re.fullmatch(r"\d+\.\d+\.\d+", v) for v in versions.values()):
        return {"status": "invalid"}
    match = all(v == expected for v in versions.values())
    return {**versions, "status": ("match" if match else "mismatch") if expected else "unverified"}


def contract_pin() -> dict[str, object]:
    tarballs = sorted(p.name for p in (ROOT / "vendor").glob("aiengineer-database-contract-*.tgz"))
    pins: dict[str, str] = {}
    for manifest in sorted(ROOT.glob("*/*/package.json")) + sorted(ROOT.glob("*/*/*/package.json")):
        if "node_modules" in manifest.parts:
            continue
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for group in ("dependencies", "devDependencies"):
            spec = (data.get(group) or {}).get(CONTRACT)
            if spec:
                pins[manifest.parent.relative_to(ROOT).as_posix()] = spec
    versions = sorted({m.group(1) for s in pins.values() if (m := re.search(r"-(\d+\.\d+\.\d+)\.tgz$", s))})
    version = versions[0] if len(versions) == 1 else None
    archive = ROOT / "vendor" / f"aiengineer-database-contract-{version}.tgz"
    release = database_release(version)
    consistent = bool(version and release["range"] == version and all(
        spec.startswith("file:") and (ROOT / name / spec[5:]).resolve() == archive.resolve()
        for name, spec in pins.items()
    ))
    installed = {name: installed_record(name, version if consistent else None) for name in sorted(pins)}
    return {
        "package": CONTRACT,
        "vendored": tarballs,
        "versions_pinned": versions,
        "consistent": consistent,
        "pinned_by": sorted(pins),
        "database_release": release,
        "installed": installed,
        "installed_matches_pin": consistent and all(v["status"] == "match" for v in installed.values()),
    }


RELEASE_CHECK_VARIABLE = "AIENG_DB_RELEASE_CHECK"


def database_release(pinned: str | None) -> dict[str, object]:
    """The AI Engineer database release every process checks at startup (VER-S1): the range is the
    `version` in the pinned tarball's contract.version.json, exactly what
    packages/persistence/src/database-release.ts reads from the installed package. No database is
    asked here; `./dev db query --plane P --sql "select api.database_release()"` reads a plane."""

    record: dict[str, object] = {}
    tarball = ROOT / "vendor" / f"aiengineer-database-contract-{pinned}.tgz" if pinned else None
    if tarball and tarball.is_file():
        try:
            with tarfile.open(tarball, "r:gz") as archive:
                member = archive.extractfile("package/contract.version.json")
                value = json.loads(member.read().decode("utf-8")) if member else {}
                record = value if isinstance(value, dict) else {}
        except (OSError, KeyError, tarfile.TarError, ValueError, EOFError):
            record = {}
    raw = os.environ.get(RELEASE_CHECK_VARIABLE)
    mode = "enforce" if raw is None else raw.strip().lower()
    return {
        "range": record.get("version"),
        "migration_head": record.get("migration_head"),
        "check_variable": RELEASE_CHECK_VARIABLE,
        "check": mode if mode in {"enforce", "warn", "off"} else "invalid",
        "source": "package/contract.version.json inside the pinned vendor archive",
        "observed": False,
        "read_a_plane": './dev db query --plane <plane> --sql "select api.database_release()"',
        "feature": "features/database-release-check.md",
    }


def answers(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.25):
            return True
    except OSError:
        return False


def status(offline: bool = False) -> int:
    upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
    ahead = behind = None
    if upstream:
        counts = git("rev-list", "--left-right", "--count", f"{upstream}...HEAD").split()
        if len(counts) == 2:
            behind, ahead = int(counts[0]), int(counts[1])
    porcelain = [line for line in git("status", "--porcelain").splitlines() if line]
    hooks = hooks_path()
    commit_msg = bool(hooks and (hooks / "commit-msg").is_file())
    snapshot = ROOT / ".sdlc" / "trace" / "github-snapshot.json"
    fetched = None
    if snapshot.is_file():
        try:
            fetched = json.loads(snapshot.read_text(encoding="utf-8")).get("fetched_at")
        except (OSError, json.JSONDecodeError):
            fetched = "unreadable"
    pin = contract_pin()
    hints = []
    if ahead:
        hints.append(f"{ahead} commit(s) not pushed to {upstream}")
    if not commit_msg:
        hints.append("the commit-msg hook is missing: `node tools/maintenance/cli.mjs install-hooks`")
    if not pin["consistent"]:
        hints.append("the database-contract pin is not one vendored version; see features/README.md")
    if not pin["installed_matches_pin"]:
        hints.append("Review contract.installed before qualification. Do not change shared dependencies or relax enforcement.")
    release = pin["database_release"]
    if isinstance(release, dict) and release.get("check") == "invalid":
        hints.append(f"Invalid {RELEASE_CHECK_VARIABLE}. AIENG startup refuses this setting.")
    elif isinstance(release, dict) and release.get("check") != "enforce":
        hints.append(
            f"{RELEASE_CHECK_VARIABLE} is {release.get('check')} in this shell: processes started here do not "
            "refuse a database of another release (features/database-release-check.md)"
        )
    if fetched is None:
        hints.append("no GitHub snapshot: `./dev trace github pull` (authenticate with gh)")
    emit(
        {
            "repo": "knowledge-services",
            "branch": git("branch", "--show-current"),
            "head": git("log", "-1", "--format=%h %s"),
            "upstream": upstream or None,
            "ahead": ahead,
            "behind": behind,
            "dirty": [line[3:] for line in porcelain if not line.startswith("??")],
            "untracked": [line[3:] for line in porcelain if line.startswith("??")],
            "contract": pin,
            "storage": "See ./dev storage map --plane aieng-storage or biotech-storage (offline)",
            "hooks": {
                "core.hooksPath": str(hooks) if hooks else None,
                "commit-msg": commit_msg,
                "pre-commit": bool(hooks and (hooks / "pre-commit").is_file()),
            },
            "local_services": None if offline else {name: answers(port) for name, port in SERVICES},
            "application": "KS_APPLICATION set (remote plane allowed)"
            if os.environ.get("KS_APPLICATION", "").strip()
            else "unset: loopback only (local by default)",
            "trace": {"snapshot_fetched_at": fetched},
            "entrypoints": ENTRYPOINTS,
            "hints": hints,
        }
    )
    return 0


# ------------------------------------------------------------------------------------- doctor


def version_of(command: list[str]) -> str:
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=20, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return (done.stdout or done.stderr).strip().splitlines()[0] if done.returncode == 0 else ""


def env_posture() -> dict[str, str]:
    """Names of the database variables set in this shell and whether each is loopback or remote.
    Never prints a value."""

    out: dict[str, str] = {}
    for name in sorted(os.environ):
        if not DB_VARIABLE.match(name) or not os.environ[name].strip():
            continue
        try:
            host = (urlsplit(os.environ[name].strip()).hostname or "").lower()
        except ValueError:
            out[name] = "unparseable"
            continue
        out[name] = "loopback" if LOOPBACK.match(host) else "remote"
    return out


def doctor() -> int:
    checks: list[dict[str, object]] = []

    def record(name: str, ok: bool, detail: str, fix: str, required: bool = True) -> None:
        checks.append(
            {"name": name, "ok": ok, "required": required, "detail": detail, "fix": None if ok else fix}
        )

    node_version = version_of(["node", "--version"]) if node() else ""
    major = int(node_version.lstrip("v").split(".")[0]) if node_version[1:2].isdigit() else 0
    record("node", major >= 24, node_version or "not on PATH", "install Node 24 (package.json engines)")
    record("git", bool(shutil.which("git")), shutil.which("git") or "not on PATH", "install Git")
    manager = pnpm()
    record(
        "pnpm",
        manager is not None,
        " ".join(manager) if manager else "neither corepack nor pnpm on PATH",
        "enable corepack (`corepack enable`); packageManager pins pnpm 10.34.5",
    )
    record(
        "python",
        sys.version_info >= (3, 12),
        sys.version.split()[0],
        "use Python 3.12 or newer (the trace tool and ./dev)",
    )
    modules = ROOT / "node_modules"
    record(
        "node_modules",
        modules.is_dir(),
        "present" if modules.is_dir() else "absent",
        "corepack pnpm install --frozen-lockfile",
    )
    dist = ROOT / "packages" / "host" / "dist"
    pin = contract_pin()
    record(
        "installed contract versions",
        bool(pin["installed_matches_pin"]),
        json.dumps(pin["installed"]),
        "Compare ./dev status --offline with a clean frozen build before qualification. Preserve shared installs.",
    )
    record(
        "built dist",
        dist.is_dir(),
        "packages/host/dist present" if dist.is_dir() else "absent",
        "corepack pnpm build (package exports point at dist; tests need ^build)",
    )
    hooks = hooks_path()
    for hook in ("pre-commit", "commit-msg"):
        present = bool(hooks and (hooks / hook).is_file())
        record(
            f"hook {hook}",
            present,
            str(hooks / hook) if hooks else "core.hooksPath unset",
            "node tools/maintenance/cli.mjs install-hooks",
        )
    env_file = ROOT / ".env"
    record(
        ".env",
        True,
        "present (owner-managed; values not read)" if env_file.is_file() else "absent (fine: local by default)",
        "",
        required=False,
    )
    posture = env_posture()
    application = os.environ.get("KS_APPLICATION", "").strip()
    remote = [name for name, kind in posture.items() if kind == "remote"]
    record(
        "database posture",
        not remote or bool(application),
        json.dumps({"KS_APPLICATION": application or None, "variables": posture}),
        f"{', '.join(remote)} point at a remote host and KS_APPLICATION is unset: processes will refuse "
        "them (KS_DB_REMOTE_REQUIRES_APPLICATION). Unset them or use loopback values; set "
        "KS_APPLICATION only for a process meant to reach that plane",
        required=False,
    )
    docker = shutil.which("docker")
    record(
        "docker",
        docker is not None,
        docker or "not on PATH",
        "install Docker Desktop; only the disposable PostgreSQL integration suites need it",
        required=False,
    )
    failed = [c for c in checks if not c["ok"] and c["required"]]
    emit({"ok": not failed, "checks": checks})
    return 3 if failed else 0


# ---------------------------------------------------------------------------- check and test


def format_step(manager: list[str]) -> int:
    """Check every file. On mixed checkouts, accept a file only if a full LF or CRLF pass accepts it."""
    command = [*manager, "exec", "biome", "format", "--reporter=json", "--max-diagnostics=none"]
    failures: set[str] | None = None
    for ending in ("lf", "crlf"):
        args = [*command, f"--line-ending={ending}", "."]
        print(f"$ {' '.join(args)}", file=sys.stderr, flush=True)
        done = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
        try:
            report = json.loads(done.stdout)
            diagnostics = report["diagnostics"]
            summary = report["summary"]
            if (
                summary["diagnosticsNotPrinted"] or summary["errors"] != len(diagnostics)
                or bool(done.returncode) != bool(diagnostics)
                or any(d["category"] != "format" or d["severity"] != "error" for d in diagnostics)
            ):
                raise ValueError("incomplete or unexpected diagnostics")
            paths = {d["location"]["path"] for d in diagnostics}
        except (KeyError, TypeError, ValueError) as exc:
            return fail(f"Biome format failed ({exc})", "inspect corepack pnpm format:check", 1)
        failures = paths if failures is None else failures & paths
        if not failures:
            return 0
    print("dev: needs formatting (corepack pnpm exec biome format --write <path>):", file=sys.stderr)
    for path in sorted(failures):
        print(f"  {path}", file=sys.stderr)
    return 1


def retrieval_step() -> int:
    code = 0
    done = subprocess.run(
        ["node", ".agent-docs/retrieval-benchmark.mjs", "--repo", "."],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if done.returncode != 0:
        print(done.stderr[-2000:], file=sys.stderr)
        return 1
    report = json.loads(done.stdout)
    summary = {}
    critical: list[str] = []
    for partition in ("screening", "heldout"):
        current = report["current"][partition]
        summary[partition] = {
            "recall_at_3": round(current["recallAt3"], 3),
            "mrr": round(current["mrr"], 3),
            "abstentions": f"{current['correctAbstentions']}/{current['negativeCount']}",
        }
        critical += current["criticalFailures"]
    print(
        f"dev: retrieval on the live knowledge bundle: {json.dumps(summary)}; "
        f"critical failures: {critical or 'none'}",
        file=sys.stderr,
    )
    return code or (1 if critical else 0)


def check(full: bool) -> int:
    manager = pnpm()
    if manager is None or not node():
        return fail("node or pnpm is not on PATH", "run `./dev doctor`", 3)
    if not (ROOT / "node_modules").is_dir():
        return fail("dependencies are not installed", "corepack pnpm install --frozen-lockfile", 3)
    results: dict[str, int] = {}
    started = time.monotonic()
    results["format"] = format_step(manager)
    results["lint"] = run([*manager, "lint"], "lint ratchet")
    results["boundaries"] = run([*manager, "boundaries"], "dependency-cruiser")
    results["docs"] = run(["node", str(DOCS_CLI.relative_to(ROOT)), "check", "--repo", "."], "docs")
    results["retrieval"] = retrieval_step()
    results["planes"] = run([sys.executable, "-X", "utf8", str(PLANES), "planes", "check"], "data-plane registry")
    results["diagnostics"] = run([sys.executable, "-B", "scripts/dev/test_offline.py"], "offline diagnostics")
    results["context"] = run([sys.executable, "-B", "scripts/dev/context_index.py"], "operation and environment index")
    results["trace"] = run([sys.executable, "-X", "utf8", str(TRACE), "check"], "provenance, warn-only")
    if full:
        full_checks(manager, results)
    print(json.dumps({
        "gate": "full" if full else "fast",
        "seconds": round(time.monotonic() - started, 1),
        "steps": {k: "passed" if v == 0 else "failed" for k, v in results.items()},
        **({} if full else {"not_run": ["typecheck", "build", "examples:verification"]}),
    }), flush=True)
    return 1 if any(results.values()) else 0


def replay(mismatch: bool = False) -> int:
    if not node() or not (ROOT / "node_modules/tsx/package.json").is_file():
        return fail("Node or tsx missing", "use a prepared checkout (./dev doctor)", 3)
    if not (ROOT / "packages/application/dist/index.js").is_file():
        return fail("application build missing", "use a built workspace (./dev doctor)", 3)
    baseline = ["node", "--import", "tsx", "scripts/replay-operation-baseline.mjs"]
    if mismatch:
        return run([*baseline, "--mismatch"], "intentional failure on line 1")
    return run(baseline, "retained replies") or run(
        ["node", "--import", "tsx", "--test", "scripts/test-placement-readback.mjs", "scripts/test-evidence.mjs"],
        "offline readback and evidence",
    )


def full_checks(manager: list[str], results: dict[str, int]) -> None:
    results["pnpm verify"] = run([*manager, "verify"], "pnpm verify (format, lint, typecheck, build, boundaries, examples)")
    upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}")
    results["trace range"] = run(
        [sys.executable, "-X", "utf8", str(TRACE), "check", "--range", f"{upstream}..HEAD" if upstream else "HEAD~1..HEAD"],
        "provenance of unpushed commits, warn-only",
    )
    results["registry"] = run(["node", "--import", "tsx", "scripts/check-operation-registry.mjs"], "registry")
    results["replay"] = replay()
    results["report contracts"] = run(["node", "--import", "tsx", "scripts/check-report-projection.mjs"], "report contracts")
    results["SDK jobs"] = run(["node", "--import", "tsx", "scripts/preview-sdk-jobs.mjs"], "SDK jobs")
    results["surface parity"] = run(["node", "--import", "tsx", "scripts/checkpoint-1.mjs"], "K1 surface parity")


def trace(args: list[str]) -> int:
    if not args:
        args = ["--help"]
    return subprocess.run([sys.executable, "-X", "utf8", str(TRACE), *args], cwd=ROOT, check=False).returncode


PLANES = ROOT / "scripts" / "dev" / "planes.py"


def planes(group: str, args: list[str]) -> int:
    """`planes` runs here (standard library); `db` needs psycopg, so it runs through
    `uv run --with psycopg[binary]` unless this interpreter has it. Credentials resolve inside
    planes.py, never here."""

    command = [sys.executable, "-X", "utf8", str(PLANES), group, *args]
    if group == "db" or (
        group == "storage" and args[0] in {"inspect", "layout", "links"}
        and "--sql-only" not in args and "--help" not in args
        and not any(arg.split("=")[0] == "--snapshot" for arg in args)
    ):
        try:
            import psycopg  # noqa: F401
        except ImportError:
            if not shutil.which("uv"):
                return fail("`./dev db` needs psycopg", "install uv (it supplies psycopg per run)", 3)
            command = [
                "uv", "run", "--no-project", "--quiet", "--with", "psycopg[binary]",
                "python", "-X", "utf8", str(PLANES), group, *args,
            ]  # fmt: skip
    return subprocess.run(command, cwd=ROOT, check=False).returncode


# --------------------------------------------------------------------------------------- main


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
    parser = argparse.ArgumentParser(
        prog="./dev", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = parser.add_subparsers(dest="command", metavar="COMMAND")
    p_status = sub.add_parser("status", help="orient in one call (JSON)", description="Example: ./dev status")
    p_status.add_argument("--offline", action="store_true", help="skip local TCP probes")
    p_replay = sub.add_parser("replay", help="offline operation and evidence regression checks")
    p_replay.add_argument("--mismatch", action="store_true", help="expect nonzero on deliberate line 1 drift")
    sub.add_parser(
        "doctor",
        help="read-only readiness (JSON); each failure names its fix",
        description="Example: ./dev doctor",
    )
    p_check = sub.add_parser(
        "check",
        help="the fast gate, or --full for verify and surface checks",
        description="Examples: ./dev check   ./dev check --full",
    )
    p_check.add_argument("--full", action="store_true", help="pnpm verify + trace range")
    sub.add_parser(
        "trace",
        help="the provenance chain: show ID | build | check | github pull | sources",
        description="Examples: ./dev trace show OVE-243   ./dev trace check   ./dev trace sources",
        add_help=False,
    )
    sub.add_parser("planes", help="the data-plane registry: list | show PLANE | check", add_help=False)
    sub.add_parser("storage", help="Supabase bucket map, inventory and reference checks", add_help=False)
    sub.add_parser("db", help="read-only database sessions: status | schema | query --plane P", add_help=False)
    argv = sys.argv[1:]
    if argv and argv[0] == "trace":
        return trace(argv[1:])
    if argv and argv[0] in {"planes", "storage", "db"}:
        return planes(argv[0], argv[1:] or ["--help"])
    args = parser.parse_args(argv)
    if args.command is None:
        parser.print_help()
        return 2
    if args.command == "status":
        return status(args.offline)
    if args.command == "replay":
        return replay(args.mismatch)
    if args.command == "doctor":
        return doctor()
    if args.command == "check":
        return check(args.full)
    return 2


if __name__ == "__main__":
    sys.exit(main())
