// 評価データを作る。隠し設定（正解）をコードが決め、それを元に LLM に自分語りを書かせる。
// 「合うクルマ」の参照ラベルは、上位モデルに5台まで挙げさせる作業を3回やって、2回以上出た車。
import { writeFileSync } from "node:fs";
import { CARS, CAR_BY_ID } from "../src/shared/cars";
import { SLOTS, type Option } from "../src/shared/slots";
import { outReason, type SlotValues } from "../src/shared/draft";
import { respond } from "../src/shared/llm";
import { pool, sol } from "./env";

let seed = 20261216;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const one = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;
const FLAVOR = ["昔シビックに乗っていた", "犬を飼っている", "釣りが趣味", "親の通院に付き添う", "楽器を運ぶ", "転勤が多い", "DIYが好き", "子どもが独立した", "初めての車", "スノーボードに通う", "燃費を気にする", "見た目のかわいさ重視", "新しい技術が好き", "キャンプが趣味", "車酔いする家族がいる", "畑を手伝っている", "昔スポーツカーに憧れた", "自転車レースに出る"];
interface Row { id: number; split: "dev" | "test"; slots: SlotValues; flavor: string; text: string; good: string[]; votes: Record<string, number> }

const bases = Array.from({ length: 90 }, (_, id) => {
  const slots: SlotValues = {};
  for (const s of SLOTS) if (rnd() < 0.55) slots[s.id] = one<Option>(s.options).id;
  if (CARS.filter((c) => !outReason(c, slots)).length < 5) { delete slots.budget; if (slots.parking === "low") delete slots.people; }
  return { id, split: (id % 2 ? "test" : "dev") as Row["split"], slots, flavor: one(FLAVOR) };
});
const rows = await pool(bases, 8, async (b): Promise<Row> => {
  const facts = SLOTS.flatMap((s) => s.options.filter((o) => o.id === b.slots[s.id]).map((o) => `${s.ask} → ${o.means}`));
  const silent = SLOTS.filter((s) => !b.slots[s.id]).map((s) => s.ask);
  const w = await respond<{ text: string }>(sol, "日本に住む人になりきって、クルマ選びの自己紹介を書きます。SNSの投稿のような話し言葉で80〜180字。選択肢の言葉をそのまま使わず、生活の場面で遠回しに書きます。車種の希望は書きません。",
    `必ず伝わるように入れること:\n${[...facts, b.flavor].map((f) => `- ${f}`).join("\n")}\n触れてはいけない話題（推測できる手がかりも書かない）:\n${silent.map((f) => `- ${f}`).join("\n")}`,
    "persona", { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false }, 90_000, 4000);
  const cand = CARS.filter((c) => !outReason(c, b.slots)), votes: Record<string, number> = {};
  for (let k = 0; k < 3; k++) {
    const list = [...cand].sort(() => rnd() - 0.5);
    const r = await respond<{ ids: string[] }>({ ...sol, effort: "high" }, "あなたは日本のクルマ選びの専門家です。この人に本当に勧められるクルマを、合う順に最大5台選びます。無理に5台挙げなくて構いません。",
      `自己紹介:\n${w.data.text}\n\n候補:\n${list.map((c) => `- ${c.id}: ${c.name}（${c.seats}人乗り、全高${c.height}mm、新車${c.price}万円から）${c.trait}`).join("\n")}`,
      "labels", { type: "object", properties: { ids: { type: "array", items: { type: "string", enum: cand.map((c) => c.id) }, minItems: 1, maxItems: 5 } }, required: ["ids"], additionalProperties: false }, 120_000, 8000);
    for (const id of new Set(r.data.ids)) votes[id] = (votes[id] ?? 0) + 1;
  }
  const good = Object.entries(votes).filter(([, n]) => n >= 2).map(([id]) => id);
  console.error(b.id, w.data.text.slice(0, 40), good.map((g) => CAR_BY_ID.get(g)!.name).join("/"));
  return { ...b, text: w.data.text, good, votes };
});
writeFileSync(new URL("./dataset.json", import.meta.url), JSON.stringify(rows, null, 1));
