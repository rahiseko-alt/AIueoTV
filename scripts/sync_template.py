#!/usr/bin/env python3
"""Sync template-managed files from rahiseko-alt/template into a child repository.

Usage:
    python3 scripts/sync_template.py --check [--source owner/repo | --local-source path]
    python3 scripts/sync_template.py --apply [--source owner/repo | --local-source path] [--include-agents]

Project-owned files (CONTEXT.md, GLOSSARY.md, README.md, docs/agents/, docs/plans/,
docs/adr/, docs/lessons/, and application code) are NEVER overwritten.
"""

from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

MANAGED_DIRS = [
    ".agents/skills",
    ".githooks",
]

MANAGED_FILES = [
    ".agents/hooks.json",
    ".claude/settings.json",
    ".codex/hooks.json",
    "scripts/hooks/guard.py",
    "scripts/sync_template.py",
    "scripts/check_setup.py",
    "scripts/setup_github_protection.py",
    "docs/security/shared-config.json",
    ".github/workflows/guardrails.yml",
    ".github/workflows/onboarding-checklist.yml",
    "TEMPLATE_VERSION",
]

MANAGED_SYMLINKS = [
    ".claude/skills",
]

OPTIONAL_AGENTS_FILES = [
    "AGENTS.md",
    "CLAUDE.md",
]


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_managed_entries(src_root: Path, include_agents: bool) -> list[tuple[str, str]]:
    """Return list of (rel_path, kind) where kind is 'file' or 'symlink'."""
    entries: list[tuple[str, str]] = []
    for d in MANAGED_DIRS:
        base = src_root / d
        if not base.is_dir():
            continue
        for fp in sorted(base.rglob("*")):
            if "__pycache__" in fp.parts or fp.suffix in (".pyc", ".pyo"):
                continue
            if fp.is_symlink():
                entries.append((fp.relative_to(src_root).as_posix(), "symlink"))
            elif fp.is_file():
                entries.append((fp.relative_to(src_root).as_posix(), "file"))
    files = list(MANAGED_FILES)
    if include_agents:
        files.extend(OPTIONAL_AGENTS_FILES)
    for rel in files:
        if (src_root / rel).is_file():
            entries.append((rel, "file"))
    for rel in MANAGED_SYMLINKS:
        if (src_root / rel).is_symlink():
            entries.append((rel, "symlink"))
    return entries


def compare_entry(src_root: Path, dst_root: Path, rel: str, kind: str) -> str | None:
    """Return drift reason string if different, or None if identical."""
    src = src_root / rel
    dst = dst_root / rel
    if kind == "symlink":
        if not dst.is_symlink():
            return "missing_or_not_symlink"
        if os.readlink(src) != os.readlink(dst):
            return "symlink_target_changed"
        return None
    if not dst.is_file() or dst.is_symlink():
        return "missing_or_type_mismatch"
    if file_sha256(src) != file_sha256(dst):
        return "content_differs"
    return None


def apply_entry(src_root: Path, dst_root: Path, rel: str, kind: str) -> None:
    src = src_root / rel
    dst = dst_root / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    if kind == "symlink":
        if dst.is_symlink() or dst.is_file():
            dst.unlink()
        elif dst.is_dir():
            shutil.rmtree(dst)
        dst.symlink_to(os.readlink(src))
        return
    if dst.is_symlink():
        dst.unlink()
    shutil.copy2(src, dst)


def find_repo_root() -> Path:
    cur = Path(__file__).resolve().parent
    for parent in (cur, *cur.parents):
        if (parent / ".git").exists():
            return parent
    return Path.cwd().resolve()


def main() -> None:
    ap = argparse.ArgumentParser(description="Check or apply updates from template repository")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Report template drift without modifying files")
    mode.add_argument("--apply", action="store_true", help="Update template-managed files safely")
    ap.add_argument("--source", default="rahiseko-alt/template", help="GitHub owner/repo source")
    ap.add_argument("--local-source", type=Path, default=None, help="Local directory source (offline/test)")
    ap.add_argument("--target", type=Path, default=None, help="Target repository directory (default: repo root)")
    ap.add_argument("--include-agents", action="store_true", help="Also sync AGENTS.md and CLAUDE.md")
    args = ap.parse_args()

    dst_root = (args.target or find_repo_root()).resolve()
    if not dst_root.is_dir():
        print(f"NG: 対象フォルダが存在しません: {dst_root}")
        sys.exit(1)

    tmp_ctx = None
    try:
        if args.local_source is not None:
            src_root = args.local_source.resolve()
            if not src_root.is_dir():
                print(f"NG: ソースフォルダが存在しません: {src_root}")
                sys.exit(1)
        else:
            tmp_ctx = tempfile.TemporaryDirectory(prefix="template-sync-")
            clone_dir = Path(tmp_ctx.name) / "src"
            r = subprocess.run(
                ["git", "clone", "--depth", "1", f"https://github.com/{args.source}.git", str(clone_dir)],
                capture_output=True,
                text=True,
            )
            if r.returncode != 0:
                print(f"NG: テンプレート取得に失敗しました（{args.source}）: {r.stderr.strip()}")
                sys.exit(1)
            src_root = clone_dir

        entries = collect_managed_entries(src_root, include_agents=args.include_agents)
        drifted: list[tuple[str, str, str]] = []
        for rel, kind in entries:
            reason = compare_entry(src_root, dst_root, rel, kind)
            if reason is not None:
                drifted.append((rel, kind, reason))

        src_ver = (src_root / "TEMPLATE_VERSION").read_text(encoding="utf-8").strip() if (src_root / "TEMPLATE_VERSION").is_file() else "unknown"
        dst_ver = (dst_root / "TEMPLATE_VERSION").read_text(encoding="utf-8").strip() if (dst_root / "TEMPLATE_VERSION").is_file() else "none"

        if not drifted:
            print(f"OK: テンプレート同期済み（版数: {dst_ver} / 比較元: {src_ver}）")
            sys.exit(0)

        if args.check:
            print(f"DRIFT: {len(drifted)} 件の差分があります（現在版: {dst_ver} / 最新版: {src_ver}）")
            for rel, _, reason in drifted:
                print(f"  - {rel} ({reason})")
            sys.exit(1)

        for rel, kind, _ in drifted:
            apply_entry(src_root, dst_root, rel, kind)
        print(f"UPDATED: {len(drifted)} 件を同期しました（{dst_ver} -> {src_ver}）。")
        for rel, _, reason in drifted:
            print(f"  - {rel} ({reason})")
        sys.exit(0)
    finally:
        if tmp_ctx is not None:
            tmp_ctx.cleanup()


if __name__ == "__main__":
    main()
