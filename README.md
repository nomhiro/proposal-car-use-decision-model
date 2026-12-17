# クルマドラフト会議

選ぶのは、クルマのほう。40台のクルマがあなたの話を聞いて指名し、買い方まで提案する診断サイトです。
https://kuruma-draft.nomhiro1204.workers.dev

## 役割分担

| 担当 | やること | 目安 |
| --- | --- | --- |
| Microsoft-Decision-1.1 | 40台の相性（noul）、1位選び（choice）、話からの条件の読み取り、買い方の選択、指名なしの判定、LLMの文章の検品 | 0.2〜0.3秒 |
| プログラム | 駐車場の高さ、定員、予算による退場。月額の計算。数字の検品 | 一瞬 |
| gpt-6.2-sol | 1位の確率が0.5未満のときだけ、上位5台の決選投票 | 約1.1秒 |
| gpt-6-luna | 口説き文句 | 約4〜5秒（発表のあとに届く） |

`/api/scout` は入力のたびに呼ばれ、Decisionだけを使います。`/api/draft` が指名の本番で、結果を先に、口説き文句をあとから返します（NDJSON）。

## 動かす

```bash
npm install
npx wrangler types
echo "AZURE_KEY=..." > .dev.vars   # rg-kuruma-draft / aif-kuruma-draft-jpe のキー
npm run dev
npm run check                      # 型検査とテスト
npx tsx scripts/og.ts              # 車や買い方の名前を変えたら共有画像を作り直す
npm run deploy
npx tsx scripts/flow.ts https://kuruma-draft.nomhiro1204.workers.dev   # 押すだけで最後まで遊べるか
```

## 評価

```bash
SOL_IN=2 SOL_OUT=10 npx tsx eval/run.ts test   # 構成ごとの精度、速度、費用
npx tsx eval/check-eval.ts test                # 口説き文句の検品
npx tsx eval/rescore.ts                        # run.ts の結果を、Claudeが付けた正解でも採点
npx tsx eval/nodraft.ts                        # 指名なしの判定
npx tsx eval/chips.ts                          # 札を押すだけの自己紹介で判定が働くか
npx tsx eval/persona/holdout.ts                 # ペルソナ評価の最終結果（初見の60人、測定済みの値を表示）
npx tsx eval/persona/ablate.ts --vote            # 変更を1つずつ外した比較（開発用120人）
npx tsx eval/persona/drop.ts                     # 質問を1つずつ無くした比較
npx tsx eval/attack.ts                         # AIへの命令の検出
npx tsx eval/order.ts                          # 選択肢の並び順の影響
npx tsx eval/rewrite.ts https://kuruma-draft.nomhiro1204.workers.dev   # 書き直しの頻度とトークン量
npx tsx eval/latency.ts https://kuruma-draft.nomhiro1204.workers.dev
```

結果のまとめは [docs/findings.md](docs/findings.md) にあります。

## FreeHand

[microsoft/FreeHand](https://github.com/microsoft/FreeHand) はネイティブのWindowsに未対応なので、コンテナで動かします。見えるのはこのフォルダだけです。Docker Desktopの起動と `az login` が必要です。

```powershell
./tools/freehand/freehand.ps1                 # 対話
./tools/freehand/freehand.ps1 -p "タスク"     # ヘッドレス
```

## 上限と費用

1日の上限は `wrangler.jsonc` の `SCOUT_PER_DAY`（入力中の採点）、`DRAFT_PER_DAY`（指名）、`LLM_PER_DAY`（LLMを使う指名）で決めます。採点と指名はDecisionのデプロイも分けてあり（`decision11` と `decision11-draft`）、採点が混んでも指名は止まりません。LLMの上限に達すると、口説き文句は定型文になります。利用者の文章は保存せず、ログにも残しません。
