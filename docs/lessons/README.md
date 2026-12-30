# docs/lessons — 教訓データベース正本

失敗・レビュー指摘・再発防止の知見を `L-NNN-<slug>.md`（1教訓1ファイル・3層構造）で匿名化管理します。

```bash
python3 .agents/skills/lessons-db/scripts/lessons_db.py validate
python3 .agents/skills/lessons-db/scripts/lessons_db.py search --query "<語>" --layer 1 --limit 5
```

ローカル検索DB（`.local/lessons.sqlite`）は `.gitignore` 除外で、検索時に正本から自動構築されます。
