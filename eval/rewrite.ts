// 口説き文句の書き直しの頻度と、指名1回に使うトークンを本番で測る。 npx tsx eval/rewrite.ts <URL> [人数]
import { readFileSync } from "node:fs";
const rows = (JSON.parse(readFileSync(new URL("./dataset.json", import.meta.url), "utf8")) as { split: string; text: string }[]).filter((r) => r.split === "test").slice(0, Number(process.argv[3] ?? 30));
type S = { by: string; what: string; ms: number; tokens?: number }; const all: { by: string; re: boolean; ms: number; first: number; dec: number; split: boolean }[] = []; let other = 0;
for (const r of rows) {
  const t = Date.now(), x = await (await fetch(process.argv[2]! + "/api/draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ taps: {}, text: r.text }) })).text();
  const ms = x.trim().split("\n").map((l) => JSON.parse(l)), res = ms.find((m) => m.type === "result"), sp = ms.find((m) => m.type === "speech");
  if (!sp) { other++; console.log("口説き文句なし", x.slice(0, 160)); continue; }
  const st = sp.stages as S[]; all.push({ by: sp.by, re: st.some((s) => s.what.includes("書き直し")), ms: sp.ms, first: res.ms, split: res.split, dec: st.filter((s) => s.by === "decision").reduce((n, s) => n + (s.tokens ?? 0), 0) });
  await new Promise((f) => setTimeout(f, Math.max(0, 3500 - (Date.now() - t))));
}
const med = (a: number[]) => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null, one = all.filter((x) => !x.re), two = all.filter((x) => x.re);
console.log({ 人数: all.length, 口説き文句なし: other, 書き直し: two.length, 書き直して通った: two.filter((x) => x.by === "llm").length, 定型文: all.filter((x) => x.by !== "llm").length, 決選投票: all.filter((x) => x.split).length, 発表の中央値: med(all.map((x) => x.first)), 発表の最大: Math.max(...all.map((x) => x.first)), 全文_1回: med(one.map((x) => x.ms)), 全文_書き直し: med(two.map((x) => x.ms)), Decisionトークン_1回: med(one.map((x) => x.dec)), Decisionトークン_書き直し: med(two.map((x) => x.dec)), Decisionトークン平均: Math.round(all.reduce((n, x) => n + x.dec, 0) / all.length) });
export {};
