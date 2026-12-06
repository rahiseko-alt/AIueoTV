---
name: f
description: セッション終了の儀式。この作業環境を破棄しても一切問題ない状態まで、保存・送信・引き継ぎメモの記録と本番ブランチへの反映を完了させ、確認項目とともに終了可否を報告する。利用者が「f」「F」「/f」「終了」「おわり」「終わり」と送ったときに必ず使う。
---

# f — セッション終了の儀式

利用者が「もうこの作業環境を閉じて大丈夫か」を判断できるよう、確認と片付けを代行し、**根拠つきで終了可否を宣言する**。

宣言は嘘であってはならない。1項目でも満たせないなら「終了して問題ありません」と言わない。
**確認コマンドが失敗したことを「問題なし」と読み替えない。** 確認できなかったものは「確認できませんでした」と書き、終了を認めない。

## デフォルトブランチ（本番ブランチ）の判定

リポジトリごとに `main` または `master` が異なるため、以下の手順で判定する：

```sh
default_branch=$(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')
if [ -z "$default_branch" ]; then
  if git ls-remote --heads origin main | grep -q refs/heads/main; then
    default_branch=main
  else
    default_branch=master
  fi
fi
```

## 確認する5項目

上から順に片づける。**満たしていなければ、まず自分で満たしにいく。報告だけして終わらない。**

### 1. 手元の未保存の変更がゼロ

`git status --porcelain` の出力が空であること。
空でなければ、内容を確認したうえでコミットする。

### 2. 未送信の記録がゼロ

「現在の枝が、同じ名前で送信先（`origin`）に存在し、手元と一致している」ことを確認する（`@{u}` には頼らない）。

```sh
b=$(git rev-parse --abbrev-ref HEAD)
git fetch origin "$b" 2>/dev/null
git rev-parse --verify --quiet "refs/remotes/origin/$b" >/dev/null \
  && git log "origin/$b..HEAD" --oneline
```

- 送信先に同名の枝が無い、または未送信コミットがあるなら `git push -u origin "$b"` で送る。

### 3. 引き継ぎメモに今回の内容が記載済み

`docs/agents/handover.md` の一番上が、今回のセッションの内容になっていること。
なっていなければ、`.claude/rules/handover.md` の手順どおりに1件追記する：

1. ヘッダの `---` の直下に `## YYYY-MM-DD 一言` で見出しを作り、`### 決めたこと`・`### 次にやること`・`### 未解決の問題` の3項目を書く（詳細はファイルパス／PR番号で指すポインタ主義とし、WhatよりWhy・試してダメだったこと・未確認事項・`次回使うスキル` 1行を明記する）。
2. `.claude/hooks/handover-trim.sh` があれば `sh .claude/hooks/handover-trim.sh` を実行し、`node scripts/check-handover.mjs` で機械チェックを通す。
3. 変更をコミットして `git push -u origin "$b"` で送信する。

### 4. 引き継ぎメモが本番ブランチに入っている

次の会話は本番ブランチ（`$default_branch`）の `docs/agents/handover.md` を読む。作業ブランチだけにメモがあっても次の会話に届かないため、**メモだけを本番ブランチに反映する**（メモ単独のマージ確認は不要）。

```sh
git fetch origin "$default_branch"
files="docs/agents/handover.md"
[ -f docs/agents/handover-archive.md ] && files="$files docs/agents/handover-archive.md"
git diff --quiet "origin/$default_branch" HEAD -- $files && echo "反映済み"
```

「反映済み」と出なければ、作業ブランチの他の変更を混ぜずにメモだけを本番ブランチへ反映する：

```sh
b=$(git rev-parse --abbrev-ref HEAD)
hb="handover-$(date +%Y%m%d-%H%M)"
git checkout -b "$hb" "origin/$default_branch"
git checkout "$b" -- $files
git commit -m "引き継ぎメモを更新"
git push -u origin "$hb"
```

続けて `gh pr create --base "$default_branch" --head "$hb" --title "引き継ぎメモを更新" --body "セッション終了に伴う引き継ぎメモの反映"` で PR を作成し、`gh pr merge --squash --delete-branch`（または `--merge --delete-branch`）で本番ブランチに取り込んでから、元の枝へ戻る（`git checkout "$b"`）。
権限・ポリシー等で本番ブランチへの取り込みができなかった場合は「終了できません」とし、理由と PR の URL（利用者がマージする手順）を明記する。

### 5. 提出中の変更（PR）の状態を明示

開いている PR があるかを `gh pr list --state open --json number,title,mergeable,headRefName` で調べる。
**コマンドが失敗したことを「提出物は無い」と読み替えない。** 確認できなければその旨を報告し、終了を認めない。

あれば、番号・題名・既存のものと衝突していないか（`mergeable`）を報告に載せる。

## 提出中の変更が残っている場合

終了は妨げない。ただし**明示したうえで、いま反映するかを一度だけ尋ねる**。

> 提出中の変更が1件あります（#12「〇〇の追加」／衝突なし）。
> 先にマージしますか？不要であればこのまま終了できます。

「する」と答えられたらマージし、確認結果に反映する。
「不要」またはそのまま終了を求められた場合は、残っている旨を報告に明記して終了を認める。**勝手にマージしない。**

## 満たせないとき

まず自分で解決を試みる（送信の再実行、衝突の解消など）。
それでも残る場合は **「終了できません」と明言**し、次を出す：

- 何が満たせていないか（項目名）
- なぜか（1〜2行、平易な日本語で）
- どうすれば解決するか（利用者の操作が要るならその手順）

「たぶん大丈夫」と言わない。

## 報告の形

全項目を満たしたときだけ、次の形で報告する：

> **セッションを終了して問題ありません。** この作業環境を破棄しても、失われるものはありません。
>
> 確認した項目:
> - 手元の未保存の変更: なし
> - 未送信の記録: なし
> - 引き継ぎメモ: 今回の内容を記録済み・本番ブランチに反映済み
> - 提出中の変更: なし（または「#12 が提出中のまま残っています」）
>
> 次回は「s」と打てば、続きから再開できます。

## 作業が何も無かった場合

雑談や質問だけで終わったセッションでは、引き継ぎメモを書かない（中身の無い記録で重要な記録が押し出されるのを防ぐため）。
この場合も 1〜2 と 5 は確認する。

> 記録すべき変更はありません。セッションを終了して問題ありません。
