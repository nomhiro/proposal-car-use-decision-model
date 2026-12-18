import { CARS, CAR_BY_ID, NO_DRAFT, type Car } from "../shared/cars";
import { MAX_TEXT, SLOT_BY_ID } from "../shared/slots";
import { blockers, buyOptions, buyQuestion, nextQuestion, rank, readSlots, relax, scoutQuestions, TH, toState, type Profile, type SlotValues } from "../shared/draft";
import { ASSUMPTIONS, BUY_LABEL, BUYS, quotes, type Buy, type Quote } from "../shared/money";
import { decide } from "../shared/decision";
import { writeSpeech, type Speech } from "../shared/llm";
import { choose, type Stage } from "../shared/flow";
import { cleanName, seatFrom } from "../shared/room";
import { newToken, roomId } from "./room";
import { badNumbers, checkQuestions, checkState, template } from "../shared/check";
import { sameKey } from "../shared/secret";
export { Ledger } from "./ledger";
export { Room } from "./room";

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const fail = (status: number, message: string) => json({ error: message }, status);
const log = (event: string, data: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data }));

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get("content-length") ?? 0) > 8_192) return null;
  const raw = await req.text();
  if (raw.length > 8_192) return null;
  try { const b: unknown = JSON.parse(raw); return b && typeof b === "object" ? (b as Record<string, unknown>) : null; } catch { return null; }
}
async function readProfile(req: Request): Promise<Profile | null> { const b = await readBody(req); return b && toProfile(b); }
function toProfile(b: Record<string, unknown>): Profile | null {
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
/** 件数を裏で数える。数え損ねても、利用者への返事は止めない */
const tally = (env: Env, ctx: ExecutionContext, ...keys: string[]) => ctx.waitUntil(ledger(env).count(keys).catch((e) => log("ledger_failed", { keys, error: String(e) })));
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

/** 買い方を予算で絞ってから Decision に選ばせる。1人版とグループ版で同じものを使う */
async function chooseBuy(env: Env, state: string, car: Car, slots: SlotValues, stages: Stage[]) {
  const options = buyOptions(car, slots);
  const b = await decide(decisionCfg(env, env.DRAFT_DEPLOYMENT), state, buyQuestion(car, options));
  stages.push({ by: "decision", what: `${options.length}通りの買い方から選択`, ms: b.ms, tokens: b.tokens });
  const probs = b.answers.buy?.probabilities ?? {};
  return { buy: options.find((o) => o.buy === b.answers.buy?.choice) ?? options[0]!, options, probs };
}
/** 口説き文句を LLM が書き、数字はコードで、意味は Decision で検品する。落ちたら1回だけ書き直し、それでもだめなら定型文 */
async function writePitch(env: Env, state: string, car: Car, buy: Quote, options: Quote[], llmOk: boolean, stages: Stage[]): Promise<{ speech: Speech; by: "llm" | "template" }> {
  let speech: Speech = template(car, buy), by: "llm" | "template" = "template";
  if (llmOk) try {
    const others = options.filter((o) => o !== buy);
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
  return { speech, by };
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
      await ledger(env).count(["out:blocked"]);
      log("draft", { blocked: fixes.map((f) => f.slot), ms: Date.now() - t0, colo });
      return;
    }
    if (kind === "none") {
      await send({ type: "result", none: true, byBudget, stages, ms: Date.now() - t0 });
      await ledger(env).count([`car:${NO_DRAFT}`, "out:none"]);
      log("draft", { none: true, ms: Date.now() - t0, colo });
      return;
    }
    if (kind === "offtopic") {
      await send({ type: "result", offtopic: true, stages, ms: Date.now() - t0 });
      await ledger(env).count(["out:offtopic"]);
      log("draft", { offtopic: true, ms: Date.now() - t0, colo });
      return;
    }

    const top = order[0]!, car = CAR_BY_ID.get(top.id)!;
    const { buy, options, probs } = await chooseBuy(env, state, car, slots, stages);
    await send({
      type: "result", car: top, others: order.slice(1, 4), slots, split, eased, stages, ms: Date.now() - t0,
      buy: buy.buy, buys: options.map((o) => ({ ...o, p: probs[o.buy] ?? 0 })).sort((x, y) => y.p - x.p),
    });
    const { speech, by } = await writePitch(env, state, car, buy, options, llmOk, stages);
    await send({ type: "speech", ...speech, by, stages, ms: Date.now() - t0 });
    await ledger(env).count([`car:${car.id}`, "out:car", `buy:${buy.buy}`, `by:${by}`, ...(split ? ["split"] : [])]);
    log("draft", { car: car.id, buy: buy.buy, split, by, safe, ms: Date.now() - t0, stages: stages.map((s) => [s.by, s.ms, s.tokens]), colo });
  };
  ctx.waitUntil(run().catch(async (e) => {
    log("draft_failed", { error: String(e) });
    await send({ type: "error", message: "クルマたちとの通信が切れました。もう一度「ドラフトを始める」を押してください。" }).catch(() => {});
  }).finally(() => w.close().catch(() => {})));
  return new Response(readable, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "content-encoding": "identity" } });
}

/* ---- グループ版の部屋 ---- */
const room = (env: Env, id: string) => env.ROOM.getByName(`room:${id}`);
const ROOM_ID = /^[a-z2-9]{10}$/;
/** 1人版と同じ判定で、指名会議の席を作る。決選投票（LLM）は使わない */
async function seatOf(p: Profile, name: string, env: Env) {
  const c = await choose(p, { decision: decisionCfg(env, env.DRAFT_DEPLOYMENT), runoff: { ...llmCfg(env), deployment: env.RUNOFF_DEPLOYMENT }, allowLlm: async () => false });
  return { seat: seatFrom(c, crypto.randomUUID().slice(0, 8), name), slots: c.slots };
}
async function rooms(req: Request, url: URL, env: Env, ctx: ExecutionContext): Promise<Response> {
  const parts = url.pathname.split("/").filter(Boolean); // api rooms [id] [action]
  const id = parts[2], action = parts[3] ?? "";
  const token = req.headers.get("x-room-token");
  if (req.method === "GET") {
    if (!id || !ROOM_ID.test(id) || action) return fail(404, "部屋が見つかりません。");
    const v = await room(env, id).view(token);
    return v ? json(v) : fail(404, "部屋が見つかりません。期限が切れたかもしれません。");
  }
  if (req.method !== "POST") return fail(405, "POST で呼んでください。");
  const b = await readBody(req);
  if (!b) return fail(400, "送った内容を読めませんでした。");
  if (id && !ROOM_ID.test(id)) return fail(404, "部屋が見つかりません。");
  // 部屋を作る。名前だけで作れる。答えが付いていれば、作った人の最初の答えとして判定する
  if (!id) {
    const name = cleanName(b.name), p = toProfile(b);
    if (!name) return fail(400, "名前を入れてください。");
    if (p && closed("draft", env, ctx)) return fail(503, CLOSED.draft);
    const first = p ? await seatOf(p, name, env) : null, hostId = crypto.randomUUID().slice(0, 8);
    log("room_create", { answered: !!p }); tally(env, ctx, "room:create");
    for (let i = 0; i < 3; i++) {
      const rid = roomId(), t = newToken();
      if (await room(env, rid).create(hostId, name, t, first)) return json({ room: rid, token: t, me: first ? hostId : null, name });
    }
    return fail(503, "部屋を作れませんでした。もう一度どうぞ。");
  }
  // 答えを出す。1人版と同じ Decision を1回呼ぶ
  if (action === "answer") {
    const t = typeof b.token === "string" && b.token ? b.token : null, p = toProfile(b);
    const name = cleanName(b.name) || (t ? "-" : ""); // 部屋を作った人や答え直す人は、部屋にある名前を使う
    if (!name) return fail(400, "名前を入れてください。");
    if (!p) return fail(400, "自己紹介か質問の答えを1つ以上入れてください。");
    if (closed("draft", env, ctx)) return fail(503, CLOSED.draft);
    if (!(await room(env, id).view(null))) return fail(404, "部屋が見つかりません。期限が切れたかもしれません。");
    const { seat, slots } = await seatOf(p, name, env), token = t ?? newToken();
    log("room_answer", { pass: seat.pass ?? null }); tally(env, ctx, "room:answer");
    const r = await room(env, id).answer(seat, slots, token);
    return r.ok ? json({ room: id, token, me: r.me, name: r.name }) : fail(409, r.error);
  }
  const t = typeof b.token === "string" ? b.token : "";
  if (!t) return fail(403, "この部屋の参加者ではありません。");
  if (action === "start") { const r = await room(env, id).start(t); return r.ok ? json({ ok: true }) : fail(409, r.error); }
  if (action === "pitch") {
    // 書いた文章は部屋に保存していないので、本人の端末から送ってもらう。クルマは部屋の結果から取り、送られたものは信じない
    const m = await room(env, id).mine(t);
    if (!m) return fail(404, "まだ結果がありません。");
    if (m.pitch) return json(m.pitch);
    const car = m.car ? CAR_BY_ID.get(m.car) : undefined;
    if (!car) return fail(404, "交渉権を得たクルマがありません。");
    const p = toProfile(b) ?? { taps: {}, text: "" }, state = toState(p), stages: Stage[] = [];
    const { buy, options } = await chooseBuy(env, state, car, m.slots, stages);
    const llmOk = await ledger(env).take("llm", Number(env.LLM_PER_DAY));
    const { speech, by } = await writePitch(env, state, car, buy, options, llmOk, stages);
    const pitch = { buy: buy.buy, speech, by };
    await room(env, id).keepPitch(t, pitch);
    log("room_pitch", { car: car.id, by, ms: stages.reduce((x, s) => x + s.ms, 0) });
    return json(pitch);
  }
  return fail(404, "見つかりません。");
}
/** 管理用の集計。鍵（ADMIN_KEY）を知っている人だけが読める。鍵が違えば、ないものとして返す */
async function admin(req: Request, env: Env) {
  const { success } = await env.DRAFT_LIMIT.limit({ key: `admin:${req.headers.get("cf-connecting-ip") ?? "local"}` });
  if (!success) return fail(429, "少し急ぎすぎです。1分ほど待ってからもう一度どうぞ。");
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""), key = env.ADMIN_KEY ?? "";
  if (key.length < 32 || !(await sameKey(given, key))) return fail(404, "見つかりません。");
  const caps = { scout: Number(env.SCOUT_PER_DAY), draft: Number(env.DRAFT_PER_DAY), llm: Number(env.LLM_PER_DAY) };
  return json({ ...(await ledger(env).stats(30)), caps }, 200, { "x-robots-tag": "noindex" });
}
/** 部屋のページ。招待のリンクに名前を出さない */
async function roomPage(url: URL, env: Env) {
  const id = url.pathname.split("/")[2] ?? "";
  if (!ROOM_ID.test(id)) return Response.redirect(new URL("/", url).href, 302);
  const page = await env.ASSETS.fetch(new URL("/room", url));
  return new Response(page.body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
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
      if (url.pathname === "/api/admin") return await admin(req, env);
      if (url.pathname.startsWith("/g/")) return await roomPage(url, env);
      if (url.pathname.startsWith("/api/rooms")) {
        if (req.method === "POST") {
          const origin = req.headers.get("origin");
          if (origin && origin !== url.origin) return fail(403, "このサイトの画面から使ってください。");
          const { success } = await env.DRAFT_LIMIT.limit({ key: req.headers.get("cf-connecting-ip") ?? "local" });
          if (!success) return fail(429, "少し急ぎすぎです。1分ほど待ってからもう一度どうぞ。");
        }
        return await rooms(req, url, env, ctx);
      }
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
