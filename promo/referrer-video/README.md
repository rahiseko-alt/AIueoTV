# AIueo TV 紹介者フロー 解説動画（Remotion v9）

AIueo TV の紹介仕組み（紹介者による QR・招待URL 提示 → 友達の登録・視聴開始 → 毎月の継続報酬反映）をまとめたプロモーション動画プロジェクトです。

## 完成動画ファイル

- [output/aiueo_tv_referrer_v9.mp4](./output/aiueo_tv_referrer_v9.mp4)
  - 仕様: `1280×720` / `30fps` / `27.40s`（`822` フレーム） / BGM あり（127 BPM、`startFrom=569`、サビ `34.07s` を Beat 6 に同期） / `H.264 Main (yuv420p)` + `AAC 192kbps`
- [output/aiueo_tv_referrer_v8.mp4](./output/aiueo_tv_referrer_v8.mp4)（無音版・アーカイブ）

## ディレクトリ構成

- `output/aiueo_tv_referrer_v9.mp4` — 完成済み動画（BGM 同期版）
- `src/` — Remotion ソースコード（`index.ts`, `Root.tsx`, `AiueoReferrerPromo.tsx`, `components/PhoneFrame.tsx`）
- `public/media/` — BGM 音源（`bgm_source.m4a`）、実写クリップ（`cut1, cut3, cut4, cut5, cut6.mp4`）、操作UI静止画（`static_b2_top.png` 〜 `static_b7_earnings.png`）

## 再レンダリング手順

```bash
cd promo/referrer-video
npm ci
npx remotion render src/index.ts AiueoReferrerPromo output/tmp_raw.mp4 --codec=h264 --crf=18
ffmpeg -y -i output/tmp_raw.mp4 -vf "scale=1280:720,format=yuv420p" -c:v libx264 -profile:v main -level 3.1 -pix_fmt yuv420p -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -crf 18 -c:a aac -b:a 192k -movflags +faststart output/aiueo_tv_referrer_v9.mp4
```
