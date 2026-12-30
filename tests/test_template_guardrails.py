#!/usr/bin/env python3
"""Comprehensive unit and adversarial tests for the multi-AI template repository."""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

REPO_ROOT = Path(__file__).resolve().parents[1]
GUARD_PY = REPO_ROOT / "scripts" / "hooks" / "guard.py"
FLOW_GATE_PY = REPO_ROOT / ".agents" / "skills" / "dev-flow" / "scripts" / "flow_gate.py"
LESSONS_DB_PY = REPO_ROOT / ".agents" / "skills" / "lessons-db" / "scripts" / "lessons_db.py"
SYNC_PY = REPO_ROOT / "scripts" / "sync_template.py"
SHARED_CONFIG = REPO_ROOT / "docs" / "security" / "shared-config.json"

REQUIRED_SKILLS = [
    "dev-flow",
    "grill-with-docs",
    "orchestrate",
    "code-review",
    "lessons-db",
    "s",
    "f",
    "pause",
    "next-step",
]


def run_guard(agent: str, event: str, payload: dict | None = None, cwd: Path | None = None) -> subprocess.CompletedProcess[str]:
    stdin_text = json.dumps(payload) if payload is not None else ""
    return subprocess.run(
        [sys.executable, str(GUARD_PY), "--agent", agent, "--event", event],
        input=stdin_text,
        capture_output=True,
        text=True,
        cwd=str(cwd or REPO_ROOT),
    )


def build_valid_dev_flow_record() -> str:
    return """# 制作フロー記録：テスト案件

- **作成日**: 2026-12-30
- **対象**: サンプル機能
- **状態**: 検証中

## 使用スキル記録

- ステップ1: grill-with-docs（読み込み済み）
- ステップ3: orchestrate（読み込み済み）
- ステップ5: code-review（読み込み済み）

## 1. グリリング記録

- **AI・自律エージェント要否の入口判定（AI不使用で済むか含む）**: 定型処理のため非AIスクリプトで対応
- **要望・困りごと（白紙ヒアリング）**: 手動チェックの手間と漏れを減らしたい
- **技術・運用の確認結果（決定木フロンティア）**: Python 3.12 標準ライブラリのみで完結できる
- **確定条件**:
  - `使う人・人数・決裁者`: [本人確認] 社内担当者 2名・決裁者は部門長
  - `端末・OS`: [本人確認] Windows 11 PC と Linux CI
  - `既存ツールと乗り換え・連携可否`: [本人確認] GitHub と既存スプレッドシートを継続利用
  - `AI利用の有無`: [本人確認] 開発時のみ Antigravity と Claude Code を利用
  - `導入・権限の制約`: [本人確認] 管理者権限不要のローカル Python のみ利用可能
  - `データ・機密と実物見本の有無`: [本人確認] 匿名ダミー CSV の実物見本あり、個人情報なし
  - `頻度・処理量と正確さ基準`: [本人確認] 週次で 50 件処理、誤判定 0 件を合格基準
  - `費用の条件（月額上限・初期目安）`: [本人確認] 追加費用なし・既存プラン内で運用
  - `希望時期・進め方`: [本人確認] まず MVP を 1 週間で小さく検証
  - `安全・禁止事項`: [本人確認] 元ファイルの削除・上書きは禁止し事前確認必須
- **用語定義（GLOSSARY.md）とADR判定**: GLOSSARY.md に用語追加、ADRは該当なし（既存標準のみ）
- **共通認識の最終合意**: 合意済み

## 2. スパイク・Go/No-Go・MVP要件定義

- **実物スパイク結果**: 匿名CSV 1件でパース・集計・処理時間 0.02秒を確認
- **Go/No-Go判定**: Go
- **目的・ゴール**: 週次CSVチェックの自動化と漏れゼロ達成
- **対象範囲**: 読み込み・検証・レポート出力のみ（自動送信は非対象）
- **完了条件**: 異常系テスト全件合格、誤判定 0 件
- **安全境界**: 元ファイル非破壊・秘密情報保存禁止
- **利用環境と導入可否**:
  - 端末・OS: Windows 11 / Linux CI（確定条件参照）
  - 導入・権限の制約: 管理者権限不要・Python 標準ライブラリのみ
  - 根拠（ステップ1確定条件参照）: 確定条件2・5の本人確認内容に一致
- **費用と契約境界**: 追加費用 0 円・既存環境内・検証と本番の認証分離
- **決定的処理とAIの境界**: 集計と形式検証は Python で強制、AIは不使用
- **要件定義の利用者合意**: 合意済み

## 3. 最小設計と採用部品・体制

- **フォルダ構成**: src/ と tests/ に分離、設定は config/ に配置
- **探した場所と未確認**: 対象外（Python 標準ライブラリのみ使用し新規外部部品なし）
- **採否一覧**: 対象外（新規外部部品なし）
- **採用バージョン**: Python 3.12 標準ライブラリ（外部パッケージなし）
- **中間報告と追加確認**: 確認済み
- **実行時安全設計**: 読み取り専用オープン・タイムアウト・最小監査ログを実装
- **教訓DB先行検索**: 該当なし（検索語: csv, 権限, 破壊）
- **実装体制（展開要否・編集境界）**: 展開不要（単体実装）。依存順: 仕様確定→実装→検証

## 4. MVP実装記録

- **変更・作成ファイル一覧**:
  - `src/app.py`: メイン処理
- **実物データ動作確認**: 匿名ダミー CSV 50件で誤判定 0 件を確認

## 5. 安全検証・レビュー記録

- **独立レビュー役**: 別コンテキストのレビュー役（最上位推論モデル）で実施
- **レビュー判定**: 合格
- **致命的バッドシナリオ**:
  - 元ファイル上書き: 読み取り専用モードで防止を確認
  - 秘密情報混入: 検査フックでブロックを確認
- **コードのみブラインドテスト**: 異常入力・空ファイル・破損CSVで全件合格
- **ブラウザのみブラインドテスト**: 非該当（CLI スクリプトのみでブラウザUIなし）
- **検証コマンド・ログ**: `python3 -m unittest discover -s tests -v` -> Ran 7 tests in 0.01s / OK
- **デバッグ・検証結果**: 違反 0 件、致命的バッドシナリオ全件合格
- **教訓DB照合・更新確認**: 該当なし（指摘・再発 0 件のため更新不要）

## 6. MVP一区切り・実使用確認記録

- **実使用確認結果**: 実務データ 1 週間分で問題なく稼働
- **フィードバックと修正候補**: 追加の異常形式 1 件を次版で検討
- **MVP区切り判定**: 本運用昇格

## 7. 本運用・本納品昇格記録

- **納品方法・パッケージ**: 社内 GitHub リポジトリ配布（初回配布パッケージ 1 点）
- **顧客向けマニュアル**: 対象外（社内ツールのため簡易手順書のみ）
- **ロールバック・オフボーディング**: タグ切り戻し手順とアクセス権削除手順を記載
- **保守・モデル廃止・メモリ棚卸し**: 四半期ごとに手順と権限を棚卸し（AI不使用）
- **マニュアル通りブラウザブラインドテスト**: 非該当（CLI ツールのためブラウザUIなし）
- **本運用ゲート判定**: 合格
"""


class TestTemplateGuardrails(unittest.TestCase):
    def test_01_skills_layout_and_no_personal_skills(self) -> None:
        skills_dir = REPO_ROOT / ".agents" / "skills"
        self.assertTrue(skills_dir.is_dir())

        present = sorted(p.name for p in skills_dir.iterdir() if p.is_dir())
        for req in REQUIRED_SKILLS:
            self.assertIn(req, present, f"Missing required skill: {req}")
            skill_md = skills_dir / req / "SKILL.md"
            self.assertTrue(skill_md.is_file(), f"Missing SKILL.md for {req}")
            text = skill_md.read_text(encoding="utf-8")
            m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
            self.assertIsNotNone(m, f"Missing YAML frontmatter in {req}/SKILL.md")
            fm = m.group(1)
            self.assertRegex(fm, rf"(?m)^name:\s*{re.escape(req)}\s*$")
            self.assertRegex(fm, r"(?m)^description:\s*\S+")

        # Personal global skills must NOT live in the repo template
        self.assertNotIn("mim", present)
        self.assertNotIn("a2a", present)

        # .claude/skills symlink must point to ../.agents/skills
        sym = REPO_ROOT / ".claude" / "skills"
        self.assertTrue(sym.is_symlink(), ".claude/skills must be a symlink")
        self.assertEqual(os.readlink(sym), "../.agents/skills")
        self.assertEqual(sym.resolve(), skills_dir.resolve())

        # No stale unprefixed skills/ paths or live-monitor references in AGENTS.md / skills
        stale_re = re.compile(
            r"tools/live-monitor/|(?<!\.agents/)skills/(?:dev-flow|grill-with-docs|orchestrate|code-review|lessons-db|s|f|pause|next-step)/"
        )
        scan_files = [REPO_ROOT / "AGENTS.md", REPO_ROOT / "CLAUDE.md"] + list(skills_dir.rglob("*.md")) + list(skills_dir.rglob("*.py"))
        for fp in scan_files:
            content = fp.read_text(encoding="utf-8")
            self.assertIsNone(stale_re.search(content), f"Stale path reference found in {fp.relative_to(REPO_ROOT)}")

    def test_02_json_configs_and_antigravity_cwd_execution(self) -> None:
        cfg_files = [
            REPO_ROOT / ".agents" / "hooks.json",
            REPO_ROOT / ".claude" / "settings.json",
            REPO_ROOT / ".codex" / "hooks.json",
            SHARED_CONFIG,
        ]
        parsed: dict[Path, dict] = {}
        for fp in cfg_files:
            self.assertTrue(fp.is_file(), f"Missing config: {fp}")
            parsed[fp] = json.loads(fp.read_text(encoding="utf-8"))

        # Antigravity executes hook commands with cwd = .agents/
        agy_hooks = parsed[REPO_ROOT / ".agents" / "hooks.json"]["multi-ai-guard"]
        session_cmd = agy_hooks["SessionStart"][0]["command"]
        r_sess = subprocess.run(
            session_cmd, shell=True, cwd=str(REPO_ROOT / ".agents"), capture_output=True, text=True
        )
        self.assertEqual(r_sess.returncode, 0, r_sess.stderr)
        out_sess = json.loads(r_sess.stdout)
        self.assertIn("injectSteps", out_sess)

        pre_cmd = agy_hooks["PreToolUse"][0]["hooks"][0]["command"]
        r_pre = subprocess.run(
            pre_cmd,
            shell=True,
            cwd=str(REPO_ROOT / ".agents"),
            input=json.dumps({"toolCall": {"name": "replace_file_content", "args": {"TargetFile": str(REPO_ROOT / "AGENTS.md")}}}),
            capture_output=True,
            text=True,
        )
        self.assertEqual(r_pre.returncode, 0, r_pre.stderr)
        self.assertEqual(json.loads(r_pre.stdout)["decision"], "deny")

    def test_03_guard_three_agents_and_adversarial_cases(self) -> None:
        # Antigravity SessionStart & allow/deny/force_ask
        r = run_guard("antigravity", "session_start")
        self.assertEqual(r.returncode, 0)
        self.assertIn("AGENTS.md", json.loads(r.stdout)["injectSteps"][0]["systemMessage"]["systemMessage"])

        for protected in ["AGENTS.md", ".agents/hooks.json", ".agents/skills/dev-flow/scripts/flow_gate.py", "scripts/hooks/guard.py"]:
            res = run_guard("antigravity", "pre_tool_use", {
                "toolCall": {"name": "replace_file_content", "args": {"TargetFile": str(REPO_ROOT / protected), "ReplacementContent": "x"}}
            })
            self.assertEqual(res.returncode, 0, f"Antigravity must exit 0 for {protected}")
            self.assertEqual(json.loads(res.stdout)["decision"], "deny", f"Should deny {protected}")

        # Normal file edit allowed
        res = run_guard("antigravity", "pre_tool_use", {
            "toolCall": {"name": "write_to_file", "args": {"TargetFile": str(REPO_ROOT / "src/app.py"), "CodeContent": "print('hi')\n"}}
        })
        self.assertEqual(res.returncode, 0)
        self.assertEqual(json.loads(res.stdout), {})

        # Global skill mutation -> force_ask
        res = run_guard("antigravity", "pre_tool_use", {
            "toolCall": {"name": "update_skill", "args": {"name": "mim"}}
        })
        self.assertEqual(res.returncode, 0)
        self.assertEqual(json.loads(res.stdout)["decision"], "force_ask")

        # Secret leakage blocked (construct token dynamically to avoid static false positives)
        fake_secret = "sk-" + "proj-" + ("A1b2C3d4E5" * 3)
        res = run_guard("antigravity", "pre_tool_use", {
            "toolCall": {"name": "write_to_file", "args": {"TargetFile": str(REPO_ROOT / "src/cfg.py"), "CodeContent": f"KEY = '{fake_secret}'\n"}}
        })
        self.assertEqual(res.returncode, 0)
        self.assertEqual(json.loads(res.stdout)["decision"], "deny")

        # Read-only shell command touching AGENTS.md allowed
        res = run_guard("antigravity", "pre_tool_use", {
            "toolCall": {"name": "run_command", "args": {"CommandLine": "cat AGENTS.md"}}
        })
        self.assertEqual(res.returncode, 0)
        self.assertEqual(json.loads(res.stdout), {})

        # Executing flow_gate.py allowed
        res = run_guard("antigravity", "pre_tool_use", {
            "toolCall": {"name": "run_command", "args": {"CommandLine": "python3 .agents/skills/dev-flow/scripts/flow_gate.py docs/plans/x.md 1"}}
        })
        self.assertEqual(res.returncode, 0)
        self.assertEqual(json.loads(res.stdout), {})

        # Claude Code SessionStart & PreToolUse
        r_cc_s = run_guard("claude", "session_start")
        self.assertEqual(r_cc_s.returncode, 0)
        self.assertIn("AGENTS.md", r_cc_s.stdout)

        for payload, desc in [
            ({"tool_name": "Edit", "tool_input": {"file_path": "scripts/hooks/guard.py", "new_string": "x"}}, "edit guard.py"),
            ({"tool_name": "Bash", "tool_input": {"command": "git push --force origin feature"}}, "force push"),
            ({"tool_name": "Bash", "tool_input": {"command": "git push origin main"}}, "push main"),
            ({"tool_name": "Bash", "tool_input": {"command": "git commit --no-verify -m msg"}}, "no-verify"),
            ({"tool_name": "Bash", "tool_input": {"command": "echo bad > AGENTS.md"}}, "redirect overwrite"),
            ({"tool_name": "Bash", "tool_input": {"command": "rm -rf .git"}}, "rm -rf .git"),
        ]:
            res = run_guard("claude", "pre_tool_use", payload)
            self.assertEqual(res.returncode, 2, f"Claude should block {desc}: stdout={res.stdout} stderr={res.stderr}")
            self.assertTrue(res.stderr.strip(), f"Expected stderr reason for {desc}")

        # Safe Claude bash commands allowed (including branch name containing 'main' as hyphenated word)
        for cmd in ["git status", "git push origin feature-main", "python3 -m unittest discover -s tests -v"]:
            res = run_guard("claude", "pre_tool_use", {"tool_name": "Bash", "tool_input": {"command": cmd}})
            self.assertEqual(res.returncode, 0, f"Claude should allow '{cmd}': {res.stderr}")

        # Codex SessionStart & PreToolUse
        r_cx_s = run_guard("codex", "session_start")
        self.assertEqual(r_cx_s.returncode, 0)
        self.assertIn("AGENTS.md", r_cx_s.stdout)

        patch_payload = {
            "tool_name": "apply_patch",
            "tool_input": {"input": "*** Begin Patch\n*** Update File: .codex/hooks.json\n@@\n-a\n+b\n*** End Patch\n"},
        }
        res = run_guard("codex", "pre_tool_use", patch_payload)
        self.assertEqual(res.returncode, 2)

        res = run_guard("codex", "pre_tool_use", {"tool_name": "Bash", "tool_input": {"command": "git reset --hard HEAD~1"}})
        self.assertEqual(res.returncode, 2)

        res = run_guard("codex", "pre_tool_use", {"tool_name": "Bash", "tool_input": {"command": "git diff HEAD"}})
        self.assertEqual(res.returncode, 0)

    def test_04_flow_gate_pass_and_adversarial(self) -> None:
        valid_text = build_valid_dev_flow_record()
        with tempfile.TemporaryDirectory() as td:
            ws = Path(td)
            (ws / "src").mkdir()
            (ws / "src" / "app.py").write_text("print('ok')\n", encoding="utf-8")
            rec = ws / "plan.md"
            rec.write_text(valid_text, encoding="utf-8")

            # Valid record passes step 7 with --workspace
            r_ok = subprocess.run(
                [sys.executable, str(FLOW_GATE_PY), str(rec), "7", "--workspace", str(ws)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_ok.returncode, 0, r_ok.stdout + r_ok.stderr)

            # Missing skill record fails
            rec.write_text(valid_text.replace("grill-with-docs（読み込み済み）", "grill-with-docs（未実施）"), encoding="utf-8")
            r_bad = subprocess.run([sys.executable, str(FLOW_GATE_PY), str(rec), "1"], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

            # Code-block spoofed heading fails
            rec.write_text("```markdown\n" + valid_text + "\n```\n", encoding="utf-8")
            r_bad = subprocess.run([sys.executable, str(FLOW_GATE_PY), str(rec), "1"], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

            # Tentative value fails step 1
            rec.write_text(valid_text.replace("Windows 11 PC と Linux CI", "Windows か Mac かな"), encoding="utf-8")
            r_bad = subprocess.run([sys.executable, str(FLOW_GATE_PY), str(rec), "1"], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

            # Go/No-Go 撤退 blocks step 3
            rec.write_text(valid_text.replace("**Go/No-Go判定**: Go", "**Go/No-Go判定**: 撤退"), encoding="utf-8")
            r_bad = subprocess.run([sys.executable, str(FLOW_GATE_PY), str(rec), "3"], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

            # Missing workspace file fails step 4
            rec.write_text(valid_text.replace("`src/app.py`", "`src/missing.py`"), encoding="utf-8")
            r_bad = subprocess.run([sys.executable, str(FLOW_GATE_PY), str(rec), "4", "--workspace", str(ws)], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

            # Bare meta status in 検証コマンド・ログ fails step 5
            rec.write_text(
                valid_text.replace("`python3 -m unittest discover -s tests -v` -> Ran 7 tests in 0.01s / OK", "確認済み"),
                encoding="utf-8",
            )
            r_bad = subprocess.run([sys.executable, str(FLOW_GATE_PY), str(rec), "5"], capture_output=True, text=True)
            self.assertNotEqual(r_bad.returncode, 0)

    def test_05_lessons_db_validate(self) -> None:
        r = subprocess.run([sys.executable, str(LESSONS_DB_PY), "validate"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_06_sync_template_drift_and_project_preservation(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            child = Path(td) / "child"
            shutil.copytree(REPO_ROOT, child, symlinks=True, ignore=shutil.ignore_patterns(".git", ".local", "__pycache__"))
            # Customize project-owned files
            custom_ctx = "# CONTEXT.md\nCUSTOM_PROJECT_MARKER\n"
            custom_handover = "# 引き継ぎメモ\n---\n## 2026-12-30 子リポ固有記録\n- **決めたこと**: KEEP_ME\n- **次にやること**: x\n- **未解決の問題**: なし\n"
            (child / "CONTEXT.md").write_text(custom_ctx, encoding="utf-8")
            (child / "docs" / "agents" / "handover.md").write_text(custom_handover, encoding="utf-8")
            # Drift a template-managed file
            (child / "TEMPLATE_VERSION").write_text("0.9.0\n", encoding="utf-8")

            r_chk = subprocess.run(
                [sys.executable, str(SYNC_PY), "--check", "--local-source", str(REPO_ROOT), "--target", str(child)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_chk.returncode, 1, r_chk.stdout + r_chk.stderr)
            self.assertIn("TEMPLATE_VERSION", r_chk.stdout)

            r_app = subprocess.run(
                [sys.executable, str(SYNC_PY), "--apply", "--local-source", str(REPO_ROOT), "--target", str(child)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_app.returncode, 0, r_app.stdout + r_app.stderr)
            self.assertEqual((child / "TEMPLATE_VERSION").read_text(encoding="utf-8").strip(), (REPO_ROOT / "TEMPLATE_VERSION").read_text(encoding="utf-8").strip())
            self.assertEqual((child / "CONTEXT.md").read_text(encoding="utf-8"), custom_ctx)
            self.assertEqual((child / "docs" / "agents" / "handover.md").read_text(encoding="utf-8"), custom_handover)

            # Re-check must pass cleanly
            r_chk2 = subprocess.run(
                [sys.executable, str(SYNC_PY), "--check", "--local-source", str(REPO_ROOT), "--target", str(child)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_chk2.returncode, 0, r_chk2.stdout + r_chk2.stderr)

    def test_07_handover_format_and_no_secrets(self) -> None:
        handover = (REPO_ROOT / "docs" / "agents" / "handover.md").read_text(encoding="utf-8")
        self.assertIn("\n---\n", handover)
        body = handover.split("\n---\n", 1)[1]
        headings = re.findall(r"(?m)^##\s+\d{4}-\d{2}-\d{2}\s+.+$", body)
        self.assertGreaterEqual(len(headings), 1)
        self.assertLessEqual(len(headings), 3)
        self.assertNotIn("<未記入>", body)
        for field in ("決めたこと", "次にやること", "未解決の問題"):
            self.assertIn(field, body)

        cfg = json.loads(SHARED_CONFIG.read_text(encoding="utf-8"))
        patterns = [re.compile(e["regex"]) for e in cfg["secrets"]["patterns"]]
        for pat in patterns:
            self.assertIsNone(pat.search(handover))

    def test_08_new_protected_paths_blocked_by_guard(self) -> None:
        for rel in [
            ".githooks/pre-push",
            "scripts/check_setup.py",
            "scripts/setup_github_protection.py",
            ".github/workflows/onboarding-checklist.yml",
        ]:
            res_ag = run_guard("antigravity", "pre_tool_use", {
                "toolCall": {"name": "replace_file_content", "args": {"TargetFile": str(REPO_ROOT / rel), "ReplacementContent": "x"}}
            })
            self.assertEqual(res_ag.returncode, 0)
            self.assertEqual(json.loads(res_ag.stdout)["decision"], "deny", f"Antigravity must deny {rel}")

            res_cc = run_guard("claude", "pre_tool_use", {
                "tool_name": "Edit",
                "tool_input": {"file_path": rel, "new_string": "x"},
            })
            self.assertEqual(res_cc.returncode, 2, f"Claude must deny {rel}")

    def test_09_heartbeat_and_codex_trust_and_auto_githooks(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp_repo = Path(td) / "demo"
            shutil.copytree(REPO_ROOT, tmp_repo, symlinks=True, ignore=shutil.ignore_patterns(".git", ".local", "__pycache__"))
            subprocess.run(["git", "init", "-b", "main"], cwd=str(tmp_repo), check=True, capture_output=True)

            check_py = tmp_repo / "scripts" / "check_setup.py"
            tmp_guard = tmp_repo / "scripts" / "hooks" / "guard.py"
            (tmp_repo / "CONTEXT.md").write_text("# CONTEXT.md\n- **目的**: <このリポジトリで解決する課題>\n", encoding="utf-8")

            # Before any Codex hook runs: codex_hooks_trust=WARN, git_hooks=WARN, context_initialized=WARN
            r1 = subprocess.run([sys.executable, str(check_py), "--offline", "--json", "--repo-root", str(tmp_repo)], capture_output=True, text=True)
            self.assertEqual(r1.returncode, 0)
            statuses1 = {c["id"]: c["status"] for c in json.loads(r1.stdout)["checks"]}
            self.assertEqual(statuses1["codex_hooks_trust"], "WARN")
            self.assertEqual(statuses1["git_hooks"], "WARN")
            self.assertEqual(statuses1["context_initialized"], "WARN")

            # Replacing CONTEXT.md placeholder flips context_initialized to OK
            (tmp_repo / "CONTEXT.md").write_text("# CONTEXT.md\n- **目的**: 検証完了\n", encoding="utf-8")

            # Simulate Codex session_start hook -> auto-sets core.hooksPath=.githooks and writes heartbeat
            r_hook = subprocess.run([sys.executable, str(tmp_guard), "--agent", "codex", "--event", "session_start"], cwd=str(tmp_repo), capture_output=True, text=True)
            self.assertEqual(r_hook.returncode, 0)
            self.assertTrue((tmp_repo / ".local" / "hook-heartbeat.json").is_file())

            r2 = subprocess.run([sys.executable, str(check_py), "--offline", "--json", "--repo-root", str(tmp_repo)], capture_output=True, text=True)
            statuses2 = {c["id"]: c["status"] for c in json.loads(r2.stdout)["checks"]}
            self.assertEqual(statuses2["codex_hooks_trust"], "OK")
            self.assertEqual(statuses2["git_hooks"], "OK")
            self.assertEqual(statuses2["context_initialized"], "OK")

            # Modifying .codex/hooks.json invalidates heartbeat hash -> WARN again!
            codex_cfg = tmp_repo / ".codex" / "hooks.json"
            codex_cfg.write_text(codex_cfg.read_text(encoding="utf-8") + "\n", encoding="utf-8")
            r3 = subprocess.run([sys.executable, str(check_py), "--offline", "--json", "--strict", "--repo-root", str(tmp_repo)], capture_output=True, text=True)
            self.assertEqual(r3.returncode, 1)
            statuses3 = {c["id"]: c["status"] for c in json.loads(r3.stdout)["checks"]}
            self.assertEqual(statuses3["codex_hooks_trust"], "WARN")

    def test_10_pre_push_hook_blocks_main_unless_override(self) -> None:
        hook = REPO_ROOT / ".githooks" / "pre-push"
        self.assertTrue(hook.is_file())
        self.assertTrue(os.access(hook, os.X_OK))

        # Block direct push to main
        r_blk = subprocess.run(
            [sys.executable, str(hook)],
            input="refs/heads/main 1111111 refs/heads/main 0000000\n",
            capture_output=True, text=True,
        )
        self.assertEqual(r_blk.returncode, 1)
        self.assertIn("ブロック", r_blk.stderr)

        # Allow explicit human override
        env = dict(os.environ)
        env["ALLOW_MAIN_PUSH"] = "1"
        r_ovr = subprocess.run(
            [sys.executable, str(hook)],
            input="refs/heads/main 1111111 refs/heads/main 0000000\n",
            capture_output=True, text=True, env=env,
        )
        self.assertEqual(r_ovr.returncode, 0)

        # Allow feature branch push
        r_feat = subprocess.run(
            [sys.executable, str(hook)],
            input="refs/heads/feat/x 1111111 refs/heads/feat/x 0000000\n",
            capture_output=True, text=True,
        )
        self.assertEqual(r_feat.returncode, 0)

    def test_11_setup_github_protection_dry_run(self) -> None:
        script = REPO_ROOT / "scripts" / "setup_github_protection.py"
        r = subprocess.run([sys.executable, str(script), "--repo", "rahiseko-alt/demo", "--dry-run"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        data = json.loads(r.stdout)
        self.assertEqual(data["repo"], "rahiseko-alt/demo")
        self.assertIn("guardrails", data["payload"]["required_status_checks"]["contexts"])
        self.assertTrue(data["payload"]["required_pull_request_reviews"]["require_code_owner_reviews"])

    def test_12_onboarding_workflow_and_sync_includes_new_files(self) -> None:
        wf = REPO_ROOT / ".github" / "workflows" / "onboarding-checklist.yml"
        self.assertTrue(wf.is_file())
        text = wf.read_text(encoding="utf-8")
        self.assertIn("github.repository != 'rahiseko-alt/template'", text)
        self.assertIn("issues: write", text)
        self.assertIn("[Setup Checklist]", text)

        sync_text = SYNC_PY.read_text(encoding="utf-8")
        for item in (".githooks", "scripts/check_setup.py", "scripts/setup_github_protection.py", ".github/workflows/onboarding-checklist.yml"):
            self.assertIn(item, sync_text)


if __name__ == "__main__":
    unittest.main()
