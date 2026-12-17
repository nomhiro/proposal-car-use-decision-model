import { CARS, CAR_BY_ID, NO_DRAFT } from "../shared/cars";
import { MAX_TEXT, SLOT_BY_ID } from "../shared/slots";
import { blockers, buyOptions, buyQuestion, nextQuestion, rank, readSlots, relax, scoutQuestions, TH, toState, type Profile } from "../shared/draft";
import { ASSUMPTIONS, BUY_LABEL, BUYS, quotes, type Buy } from "../shared/money";
import { decide } from "../shared/decision";
import { writeSpeech } from "../shared/llm";
import { choose } from "../shared/flow";
import { badNumbers, checkQuestions, checkState, template } from "../shared/check";
export { Ledger } from "./ledger";

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const fail = (status: number, message: string) => json({ error: message }, status);
const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data }));

async function readProfile(req: Request): Promise<Profile | null> {
  if (Number(req.headers.get("content-length") ?? 0) > 8_192) return null;
  const raw = await req.text();
  if (raw.length > 8_192) return null;
  let b: unknown;
  try { b = JSON.parse(raw); } catch { return null; }
  if (!b || typeof b !== "object") return null;
  const { taps, text } = b as { taps?: unknown; text?: unknown };
  const clean: Record<string, string> = {};
  if (taps && typeof taps === "object") for (const [k, v] of Object.entries(taps))
    if (SLOT_BY_ID.get(k)?.options.some((o) => o.id === v)) clean[k] = v as string;
  const t = typeof text === "string" ? text.slice(0, MAX_TEXT) : "";
  return Object.keys(clean).length || t.trim() ? { taps: clean, text: t } : null;
}
const decisionCfg = (env: Env, deployment: string) => ({ endpoint: env.DECISION_ENDPOINT, key: env.AZURE_KEY, deployment });
const llmCfg = (env: Env) => ({ endpoint: env.LLM_ENDPOINT, key: env.AZURE_KEY, deployment: env.LLM_DEPLOYMENT, effort: "none" as const });
const ledger = (env: Env) => env.LEDGER.get(env.LEDGER.idFromName("v2"));
// 上限に達したかどうかの控え。Ledger への問い合わせを毎回待たないため（個人の情報ではない）
const closedUntil = { scout: 0, draft: 0 };

const CLOSED = {
  scout: "混み合っているので、途中の採点は休んでいます。ドラフトは始められます",
  draft: "本日の会議は終了しました。日付が変わると再開します。",
};
/** Decision を呼ぶ前に1回分を数える。数えるのは裏で行い、上限に達したら次の呼び出しから止める */
function closed(kind: "scout" | "draft", env: Env, ctx: ExecutionContext) {
  if (Date.now() < closedUntil[kind]) return true;
  const cap = Number(kind === "scout" ? env.SCOUT_PER_DAY : env.DRAFT_PER_DAY);
  ctx.waitUntil(ledger(env).take(kind, cap).then((ok) => { if (ok) return;
    closedUntil[kind] = Date.now() + 10 * 60_000;
    log("closed", { kind, cap });
  }).catch((e) => log("ledger_failed", { kind, error: String(e) })));
  return false;
}

async function scout(req: Request, env: Env, ctx: ExecutionContext) {
  const p = await readProfile(req);
  if (!p) return fail(400, "自己紹介か質問の答えを1つ以上入れてください。");
  if (closed("scout", env, ctx)) return fail(503, CLOSED.scout);
  const d = await decide(decisionCfg(env, env.SCOUT_DEPLOYMENT), toState(p), scoutQuestions(p, CARS, { pick: false, gate: false }));
  const slots = readSlots(p, d.answers);
  log("scout", { ms: d.ms, tokens: d.tokens, text: p.text.length, colo: req.cf?.colo });
  return json({
    cars: rank(d.answers, slots).map(({ id, fit, out }) => ({ id, fit: Math.round(fit * 10_000) / 10_000, out })),
    slots, next: nextQuestion(slots), ms: d.ms, tokens: d.tokens,
  });
}

function draft(p: Profile, env: Env, ctx: ExecutionContext, colo: unknown): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const w = writable.getWriter(), enc = new TextEncoder();
  const send = (o: unknown) => w.write(enc.encode(JSON.stringify(o) + "\n"));
  const run = async () => {
    const t0 = Date.now(), state = toState(p);
    const { kind, byBudget, slots, order, split, eased, safe, llmOk, stages } = await choose(p, {
      decision: decisionCfg(env, env.DRAFT_DEPLOYMENT), runoff: { ...llmCfg(env), deployment: env.RUNOFF_DEPLOYMENT, effort: "low" },
      allowLlm: () => ledger(env).take("llm", Number(env.LLM_PER_DAY)), onRunoffError: (e) => log("runoff_failed", { error: String(e) }),
    });
    if (kind === "blocked") {
      const fixes = relax(slots);
      await send({ type: "result", blocked: true, by: blockers(slots), fixes, stages, ms: Date.now() - t0 });
      log("draft", { blocked: fixes.map((f) => f.slot), ms: Date.now() - t0, colo });
      return;
    }
    if (kind === "none") {
      await send({ type: "result", none: true, byBudget, stages, ms: Date.now() - t0 });
      await ledger(env).record(NO_DRAFT);
      log("draft", { none: true, ms: Date.now() - t0, colo });
      return;
    }
    if (kind === "offtopic") {
      await send({ type: "result", offtopic: true, stages, ms: Date.now() - t0 });
      log("draft", { offtopic: true, ms: Date.now() - t0, colo });
      return;
    }

    const top = order[0]!, car = CAR_BY_ID.get(top.id)!, options = buyOptions(car, slots);
    const b = await decide(decisionCfg(env, env.DRAFT_DEPLOYMENT), state, buyQuestion(car, options));
    stages.push({ by: "decision", what: `${options.length}通りの買い方から選択`, ms: b.ms, tokens: b.tokens });
    const probs = b.answers.buy?.probabilities ?? {};
    const buy = options.find((o) => o.buy === b.answers.buy?.choice) ?? options[0]!;
    await send({
      type: "result", car: top, others: order.slice(1, 4), slots, split, eased, stages, ms: Date.now() - t0,
      buy: buy.buy, buys: options.map((o) => ({ ...o, p: probs[o.buy] ?? 0 })).sort((x, y) => y.p - x.p),
    });

    let speech = template(car, buy), by: "llm" | "template" = "template";
    if (llmOk) try {
      const others = options.filter((o) => o !== buy);
      // 検品に落ちたら1回だけ書き直す。それでもだめなら定型文
      for (let i = 0; i < 2 && by === "template"; i++) {
        const s = await writeSpeech(llmCfg(env), state, car, buy, others);
        stages.push({ by: "llm", what: i ? "口説き文句の書き直し" : "口説き文句を書く", ms: s.usage.ms, tokens: s.usage.input + s.usage.output });
        const facts = [state, JSON.stringify(car), ...quotes(car).map((q) => `${q.monthly} ${q.total} ${q.total / 10_000} ${Math.round(q.total / 10_000)} ${Math.round(q.monthly / 1000) / 10} ${q.note}`)].join("\n");
        const wrong = badNumbers(s, facts);
        const c = await decide(decisionCfg(env, env.DRAFT_DEPLOYMENT), checkState(state, car, s), checkQuestions());
        stages.push({ by: "decision", what: "口説き文句の検品", ms: c.ms, tokens: c.tokens });
        const flagged = Object.entries(c.answers).filter(([k, a]) => (a.noul ?? 0) >= (k === "invented" ? TH.invented : TH.gate)).map(([k]) => k);
        if (!wrong.length && !flagged.length) { speech = { speech: s.speech, reasons: s.reasons, buyWhy: s.buyWhy, caution: s.caution }; by = "llm"; }
        else log("speech_rejected", { wrong: wrong.length, flagged });
      }
    } catch (e) { log("speech_failed", { error: String(e) }); }
    await send({ type: "speech", ...speech, by, stages, ms: Date.now() - t0 });
    await ledger(env).record(car.id);
    log("draft", { car: car.id, buy: buy.buy, split, by, safe, ms: Date.now() - t0, stages: stages.map((s) => [s.by, s.ms, s.tokens]), colo });
  };
  ctx.waitUntil(run().catch(async (e) => {
    log("draft_failed", { error: String(e) });
    await send({ type: "error", message: "クルマたちとの通信が切れました。もう一度「ドラフトを始める」を押してください。" }).catch(() => {});
  }).finally(() => w.close().catch(() => {})));
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "content-encoding": "identity" } });
}

/** 共有ページ。URL に載るのは車種と買い方だけ */
async function shared(url: URL, env: Env) {
  const m = /^\/r\/([a-z0-9]+)(?:-([a-z]+))?$/.exec(url.pathname);
  const car = m ? CAR_BY_ID.get(m[1]!) : undefined, buy = BUYS.find((b) => b === m?.[2]) as Buy | undefined;
  if (!m || (m[1] !== NO_DRAFT && (!car || !buy))) return Response.redirect(new URL("/", url).href, 302);
  const title = car ? `${car.maker} ${car.name}から1位指名されました` : "全車、指名を見送りました";
  const desc = car ? `買い方は「${BUY_LABEL[buy!]}」。あなたを指名するクルマは？` : "買わないのも正解です。あなたを指名するクルマはいる？";
  const img = `${url.origin}/og/${car ? `${car.id}-${buy}` : NO_DRAFT}.png`;
  const page = await env.ASSETS.fetch(new URL("/", url));
  const set = (v: string) => ({ element(e: Element) { e.setAttribute("content", v); } });
  return new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(`${title}｜クルマドラフト会議`); } })
    .on('meta[property="og:title"]', set(title)).on('meta[property="og:description"]', set(desc))
    .on('meta[property="og:image"]', set(img)).on('meta[property="og:url"]', set(url.origin + url.pathname))
    .on("body", { element(e) { e.setAttribute("data-shared", m[1]!); if (buy) e.setAttribute("data-shared-buy", buy); } })
    .transform(page);
}

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/r/")) return await shared(url, env);
      if (url.pathname === "/api/top") return json(await ledger(env).top(), 200, { "cache-control": "public, max-age=30" });
      if (url.pathname === "/api/assumptions") return json(ASSUMPTIONS);
      if (url.pathname !== "/api/scout" && url.pathname !== "/api/draft") return fail(404, "見つかりません。");
      if (req.method !== "POST") return fail(405, "POST で呼んでください。");
      const origin = req.headers.get("origin");
      if (origin && origin !== url.origin) return fail(403, "このサイトの画面から使ってください。");
      const ip = req.headers.get("cf-connecting-ip") ?? "local", live = url.pathname === "/api/scout";
      const { success } = await (live ? env.SCOUT_LIMIT : env.DRAFT_LIMIT).limit({ key: ip });
      if (!success) return fail(429, "少し急ぎすぎです。1分ほど待ってからもう一度どうぞ。");
      if (live) return await scout(req, env, ctx);
      const p = await readProfile(req);
      if (!p) return fail(400, "自己紹介か質問の答えを1つ以上入れてください。");
      return closed("draft", env, ctx) ? fail(503, CLOSED.draft) : draft(p, env, ctx, req.cf?.colo);
    } catch (e) {
      log("error", { path: url.pathname, error: String(e) });
      return fail(502, "クルマたちと連絡が取れません。少し待ってからもう一度どうぞ。");
    }
  },
} satisfies ExportedHandler<Env>;
