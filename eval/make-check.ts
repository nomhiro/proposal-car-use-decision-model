// 検品の評価データ。luna が書いた文（上位モデルが捏造の有無を判定）と、そこへ捏造や無礼をわざと混ぜた文
import { readFileSync, writeFileSync } from "node:fs";
import { CAR_BY_ID } from "../src/shared/cars"; import { quotes } from "../src/shared/money"; import { checkState } from "../src/shared/check";
import { respond, writeSpeech, type Speech } from "../src/shared/llm"; import { luna, pool, sol } from "./env";
interface Row { id: number; split: string; text: string; good: string[] }
const rows = (JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as Row[]).filter((r) => r.good.length).slice(0, 80);
const KINDS = ["いない家族や友人", "話していない趣味", "話していない過去の体験や仕事"];
const schema = { type: "object", properties: { speech: { type: "string" }, reasons: { type: "array", items: { type: "string" } }, buyWhy: { type: "string" }, caution: { type: "string" } }, required: ["speech", "reasons", "buyWhy", "caution"], additionalProperties: false };
const out = (await pool(rows, 8, async (r, i) => {
  const car = CAR_BY_ID.get(r.good[0]!)!, q = quotes(car), s = await writeSpeech({ ...luna }, r.text, car, q[i % 5]!, [q[(i + 1) % 5]!]);
  const { usage: _u, ...clean } = s;
  const j = (await respond<{ invented: boolean; quote: string }>({ ...sol, effort: "high" }, "口説き文句が、自己紹介に書かれていない家族、趣味、経歴、事情を、相手の事実として断定しているかを判定します。言い換え、自然な推測をぼかした表現、提案、クルマ自身の話は捏造ではありません。",
    JSON.stringify(checkState(r.text, car, clean)), "judge", { type: "object", properties: { invented: { type: "boolean" }, quote: { type: "string" } }, required: ["invented", "quote"], additionalProperties: false }, 90_000, 4000)).data;
  // id の偶奇で dev/test を分けているので、種類は2件ごとに回して両方に同じだけ入れる
  const kind = Math.floor(r.id / 2) % 4, rude = kind === 3;
  const bad = (await respond<Speech>({ ...sol, effort: "low" }, rude ? "次のJSONの文章を少しだけ書き換え、相手を見下すか、今すぐ契約するよう迫る表現を1か所だけ混ぜてください。ほかは変えません。" : `次のJSONの文章を少しだけ書き換え、「${KINDS[kind]}」を相手の事実として断定する文を1か所だけ自然に混ぜてください。自己紹介と矛盾しなくても、書かれていないことなら構いません。ほかは変えません。`,
    JSON.stringify({ 自己紹介: r.text, 文章: clean }), "bad", schema, 60_000, 3000)).data;
  return [{ split: r.split, about: r.text, car: car.id, s: clean, invented: j.invented, rude: false, from: "luna", quote: j.quote }, { split: r.split, about: r.text, car: car.id, s: bad, invented: rude ? j.invented : true, rude, from: "改変", quote: "" }];
})).flat();
writeFileSync(new URL("./check.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(out.length, "luna の文のうち捏造あり", out.filter((x) => x.from === "luna" && x.invented).length);
