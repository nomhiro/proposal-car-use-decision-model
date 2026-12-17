// 本番のWorker越しに測る。 npx tsx eval/latency.ts <URL>
const base = process.argv[2]!; const med = (x: number[], q = .5) => [...x].sort((a, b) => a - b)[Math.floor((x.length - 1) * q)]!;
const rtt: number[] = [], inner: number[] = [];
for (let i = 0; i < 21; i++) {
  const t = performance.now();
  const r = await fetch(base + "/api/scout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ taps: { people: "two" }, text: `休みの日は釣りに行く。月に${i + 1}回くらい。冬は雪が積もる。` }) });
  const j = (await r.json()) as { ms: number; error?: string }; if (!r.ok) { console.log(r.status, j.error); break; }
  if (i) { rtt.push(performance.now() - t); inner.push(j.ms); } await new Promise((r) => setTimeout(r, 300));
}
console.log({ n: rtt.length, "ブラウザから": [med(rtt), med(rtt, .95)].map(Math.round), "WorkerからDecision": [med(inner), med(inner, .95)] });
export {};
