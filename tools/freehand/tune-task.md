このフォルダは「クルマドラフト会議」の判定部分です。判断専用モデル Microsoft-Decision-1.1 に渡す設問の文面を改善してください。このモデルは文章を書かず、noul（はいの確率）と choice（選択肢ごとの確率）だけを返し、文面で成績が大きく変わります。

測り方（キーは環境変数に入っています）:
- `tsx eval/run.ts dev --fast -v` … 「Decision+コード」の参照との一致、条件違反、話の読み取りの成績と、外した例
- `tsx eval/check-eval.ts dev -v` … LLM が書いた口説き文句の検品（捏造 invented、無礼 rude）の成績と、外した例

変えてよい場所:
- src/shared/draft.ts の WORDING と TH、rank() の混ぜ方の重み
- src/shared/slots.ts の各 read と means（label、say、ask、id は画面に出るので変えない）
- src/shared/check.ts の checkQuestions() と checkState()（設問を分割してもよい。ただし invented と rude という名前の答えは残す）

目標（優先順）: 1. invented の AUC を上げ、誤って弾いた割合10%以下で見つけた割合を最大にする 2. 「言っていないのに埋めた」と「聞き逃し」を減らす 3. 「Decision+コード」の一致を上げ、条件違反を減らす

守ること: データ（eval/*.json）と測り方は変えない。特定の例の文言を設問に書き写さない（見えないテストデータで確かめます）。設問は日本語のまま、短く保つ。45件しかないので、1〜2件の差は誤差とみなす。測るのは全体で25回まで。
終わったら TUNING.md に、試した案ごとの数字と、採用した理由、効かなかった案を表で書いてください。
