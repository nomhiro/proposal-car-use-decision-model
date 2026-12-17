// 構成ごとに、精度・条件違反・速度・費用を比べる。 npx tsx eval/run.ts [dev|test]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CARS, CAR_BY_ID } from "../src/shared/cars";
import { SLOTS } from "../src/shared/slots";
import { needsRunoff, pickProbs, outReason, rank, readSlots, scoutQuestions, toState, type SlotValues } from "../src/shared/draft";
import { decide } from "../src/shared/decision";
import { respond, runoff, type LlmConfig } from "../src/shared/llm";
import { decisionCfg, luna, pool, sol } from "./env";
interface Row { id: number; split: string; slots: SlotValues; text: string; good: string[] }
const split = process.argv[2] ?? "test", fast = process.argv.includes("--fast"); // --fast は Decision だけ測る
const rows = (JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as Row[]).filter((r) => r.split === split);
const PRICE = { decision: [0.042, 0], "gpt-6-luna": [0.1, 0.5], "gpt-6.2-sol": [Number(process.env.SOL_IN ?? NaN), Number(process.env.SOL_OUT ?? NaN)] } as const;
const usd = (m: keyof typeof PRICE, i: number, o = 0) => (i * PRICE[m][0] + o * PRICE[m][1]) / 1e6;
const med = (x: number[], q = 0.5) => [...x].sort((a, b) => a - b)[Math.floor((x.length - 1) * q)]!;
type Hit = { id: string; ms: number; usd: number; llm?: boolean };
const list = (cs = CARS) => cs.map((c) => `- ${c.id}: ${c.name}（${c.seats}人乗り、全高${c.height}mm、新車${c.price}万円から）${c.trait}`).join("\n");

async function llmAll(cfg: LlmConfig, text: string) {
  const slotProps = Object.fromEntries(SLOTS.map((s) => [s.id, { type: "string", enum: [...s.options.map((o) => o.id), "unknown"], description: `${s.read} ${s.options.map((o) => `${o.id}=${o.means}`).join(" / ")} / unknown=書かれていない` }]));
  const r = await respond<{ slots: SlotValues; id: string }>(cfg, "あなたはクルマ選びの相談員です。自己紹介から条件を読み取り、最も合うクルマを1台選びます。駐車場の高さ、定員、予算の条件を必ず守ってください。",
    `自己紹介:\n${text}\n\n候補:\n${list()}`, "pick",
    { type: "object", properties: { slots: { type: "object", properties: slotProps, required: Object.keys(slotProps), additionalProperties: false }, id: { type: "string", enum: CARS.map((c) => c.id) } }, required: ["slots", "id"], additionalProperties: false }, 90_000, 6000);
  const slots = Object.fromEntries(Object.entries(r.data.slots).filter(([, v]) => v !== "unknown"));
  return { id: r.data.id, slots, ms: r.usage.ms, usd: usd(cfg.deployment as "gpt-6-luna", r.usage.input, r.usage.output) };
}
await decide(decisionCfg, "接続", { a: { type: "noul", instructions: "はい？" } });
const res = await pool(rows, 3, async (row) => {
  const p = { taps: {}, text: row.text }, d = await decide(decisionCfg, toState(p), scoutQuestions(p), 15_000);
  const slots = readSlots(p, d.answers), ranked = rank(d.answers, slots), alive = ranked.filter((r) => !r.out), c = usd("decision", d.tokens);
  const probs = pickProbs(d.answers), raw = Object.entries(probs).sort((a, b) => b[1] - a[1])[0]!;
  const fitTop = [...ranked].sort((a, b) => b.fit - a.fit)[0]!;
  const out: Record<string, Hit> = {
    "Decision(noulのみ)": { id: fitTop.id, ms: d.ms, usd: c }, "Decision(choiceのみ)": { id: raw[0], ms: d.ms, usd: c },
    "Decision+コード": { id: alive[0]?.id ?? "", ms: d.ms, usd: c } };
  const split = needsRunoff(alive);
  if (!fast) for (const m of [luna, { ...sol, effort: "low" as const }]) {
    let h: Hit = { ...out["Decision+コード"]! };
    if (split) { const r = await runoff(m, row.text, alive.slice(0, 5).map((x) => CAR_BY_ID.get(x.id)!)); h = { id: r.id, ms: d.ms + r.usage.ms, usd: c + usd(m.deployment as "gpt-6-luna", r.usage.input, r.usage.output), llm: true }; }
    out[`Decision+コード+決選投票(${m.deployment})`] = h;
  }
  if (fast) return { row, out, slots: { "Decision": slots }, top: alive[0]?.pick ?? 0, conf: ranked.slice(0, 5) };
  const L = await llmAll(luna, row.text), S = await llmAll({ ...sol, effort: "low" }, row.text);
  out["gpt-6-lunaだけ"] = L; out["gpt-6.2-solだけ"] = S;
  return { row, out, slots: { "Decision": slots, "gpt-6-luna": L.slots, "gpt-6.2-sol": S.slots }, top: alive[0]?.pick ?? 0, conf: ranked.slice(0, 5) };
});
console.log(`n=${rows.length} (${split})`);
console.table(Object.keys(res[0]!.out).map((k) => {
  const h = res.map((r) => r.out[k]!);
  return { 構成: k, 参照と一致: (res.filter((r) => r.row.good.includes(r.out[k]!.id)).length / res.length * 100).toFixed(1) + "%",
    条件違反: res.filter((r) => { const c = CAR_BY_ID.get(r.out[k]!.id); return !c || outReason(c, r.row.slots); }).length,
    中央値ms: med(h.map((x) => x.ms)), p95ms: med(h.map((x) => x.ms), .95), "千回ドル": (h.reduce((t, x) => t + x.usd, 0) / h.length * 1000).toFixed(3), LLM使用: h.filter((x) => x.llm).length };
}));
console.table(Object.keys(res[0]!.slots).map((k) => {
  let ok = 0, miss = 0, wrong = 0, ghost = 0, said = 0, silent = 0;
  for (const r of res) for (const s of SLOTS) { const g = r.row.slots[s.id], v = (r.slots as unknown as Record<string, SlotValues>)[k]![s.id];
    if (g) { said++; v === g ? ok++ : v ? wrong++ : miss++; } else { silent++; if (v) ghost++; } }
  return { 読み取り: k, 正解: `${(ok / said * 100).toFixed(1)}%`, 聞き逃し: `${(miss / said * 100).toFixed(1)}%`, 取り違え: `${(wrong / said * 100).toFixed(1)}%`, 言っていないのに埋めた: `${(ghost / silent * 100).toFixed(1)}%` };
}));
for (const [a, b] of [[0, .5], [.5, .8], [.8, 1.01]] as const) { const g = res.filter((r) => r.top >= a && r.top < b); console.log(`1位の確率 ${a}〜${Math.min(b, 1)}: ${g.length}件 一致 ${(g.filter((r) => r.row.good.includes(r.out["Decision+コード"]!.id)).length / (g.length || 1) * 100).toFixed(0)}%`); }
if (process.argv.includes("-v")) for (const r of res) { const t = r.out["Decision+コード"]!.id; if (!r.row.good.includes(t)) console.log("不一致", t, "参照:", r.row.good.join(","), "|", r.row.text.replaceAll("\n", " ")); for (const s of SLOTS) { const g = r.row.slots[s.id], v = (r.slots as unknown as Record<string, SlotValues>).Decision![s.id]; if (g !== v) console.log("  読み取り", s.id, "正解:", g ?? "言及なし", "判定:", v ?? "なし", "|", r.row.text.replaceAll("\n", " ").slice(0, 200)); } }
mkdirSync(new URL("./out/", import.meta.url), { recursive: true });
writeFileSync(new URL(`./out/${split}.json`, import.meta.url), JSON.stringify(res, null, 1));
