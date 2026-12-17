// 回答者に渡す「画面に出る質問」だけの用紙を書き出す。AIに渡す文や判定の中身は入れない。 npx tsx eval/persona/form.ts <出力先>
import { writeFileSync } from "node:fs"; import { CHIPS } from "../../src/shared/chips"; import { SLOTS } from "../../src/shared/slots"; import { ORDER } from "../../src/shared/ask";
writeFileSync(process.argv[2]!, JSON.stringify(ORDER.map((id) => { const g = CHIPS.find((x) => x.id === id), s = SLOTS.find((x) => x.id === id)!;
  return g ? { id, question: g.title, answer: "いくつでも選べる。なければ「とくにない」", options: g.chips.map((c) => ({ id: c.id, label: c.label })) } : { id, question: s.ask + "？", answer: "1つだけ選ぶ。または飛ばす", options: s.options.map((o) => ({ id: o.id, label: o.label })) }; }), null, 1));
console.log(ORDER.length);
