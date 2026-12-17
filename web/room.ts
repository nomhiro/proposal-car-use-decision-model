// グループ版。控室、指名会議の中継、結果一覧
import { CAR_BY_ID } from "../src/shared/cars";
import { look } from "../src/shared/look";
import { plate } from "../src/shared/plate";
import { silhouette } from "../src/shared/silhouette";
import { BUY_LABEL, type Buy } from "../src/shared/money";
import { MAX_SEATS, type DraftEvent, type PassReason, type RoomView } from "../src/shared/room";
import type { Speech } from "../src/shared/llm";

const app = document.getElementById("app")!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (id: string) => document.getElementById(id)!;
const id = location.pathname.split("/")[2] ?? "";
/** この端末だけに残す、自分の token と答え。答えは口説き文句を書くときにだけ送る */
interface Saved { token: string; me: string | null; taps?: Record<string, string>; text?: string }
const saved: Saved | null = (() => { try { return JSON.parse(localStorage.getItem(`kd:room:${id}`) ?? "null"); } catch { return null; } })();
/** 答えから付ける守備位置 */
const POS: Record<string, string> = { kids: "送迎担当", outdoor: "外遊び派", daily: "通勤派", drive: "走り屋", work: "働き者", rare: "月イチ派" };
const PASS: Record<Exclude<PassReason, "budget">, string> = {
  none: "いまの条件では、クルマを持たないほうがよさそうです。必要な日だけ借りるのがいちばん似合います。",
  blocked: "条件を全部満たすクルマがいませんでした。",
  offtopic: "話が聞き取れず、どのクルマも首をかしげています。",
};
const car = (c: string) => CAR_BY_ID.get(c)!;
const roundName = (n: number) => (n === 1 ? "第1回選択希望オーナー" : `${"外れ".repeat(n - 1)}1位`);
let view: RoomView;
const name = (m: string) => esc(view.seats.find((s) => s.id === m)?.name ?? "");
const pos = (m: string) => POS[view.seats.find((s) => s.id === m)?.use ?? ""] ?? "";

async function load(): Promise<RoomView | null> {
  const r = await fetch(`/api/rooms/${id}`, { headers: saved ? { "x-room-token": saved.token } : {} });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error((await r.json()).error);
  return r.json();
}
const post = async (action: string, body: object) => {
  const r = await fetch(`/api/rooms/${id}/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};

/* ---- 控室 ---- */
let poll = 0;
function lobby() {
  const n = view.seats.length, link = `${location.origin}/g/${id}`, invite = `${view.host}さんが、クルマドラフト会議の部屋を作りました。答えると、40台のクルマがあなたを指名します。`;
  app.innerHTML = `<div class="sign lobby-sign"><h1>${esc(view.host)}さんの部屋</h1><p>指名会議の控室です。${n ? `${n}人が答えました（${MAX_SEATS}人まで）` : `まだ誰も答えていません（${MAX_SEATS}人まで）`}</p></div>
${!n ? "" : `<ol class="lot-row seats" aria-label="答えた人">${view.seats.map((s) => `<li class="${s.id === view.me ? "me" : ""}">${s.id === view.me ? `<span class="you">あなた</span>` : ""}<span class="spot"></span><span class="who" style="--n:${Math.max(3, [...s.name].length)}">${esc(s.name)}</span><span class="pos">${POS[s.use] ?? ""}</span></li>`).join("")}</ol>`}
<section class="step"><h2>友だちを呼ぶ</h2><p>リンクを送ると、7日間この部屋に参加できます。</p>
<div class="share"><a class="btn line" href="https://line.me/R/share?text=${encodeURIComponent(`${invite}\n${link}`)}" target="_blank" rel="noopener">LINEで送る</a><button class="btn" type="button" id="copy">リンクをコピー</button></div><p id="copied" class="small" role="status"></p></section>
<section class="step">${view.me ? `<p>あなたは答えました。<a href="/?room=${id}">答えを直す</a></p>` : view.full ? `<p>この部屋は満員です。</p>` : `${view.isHost ? "<p>友だちにリンクを送ったら、自分も答えてください。</p>" : ""}<a class="btn main" href="/?room=${id}">自分も答える</a>`}</section>
<section class="step">${view.isHost ? `<h2>会議を開く</h2><p>${n < 2 ? "2人以上が答えると、会議を開けます。" : `締め切ると、答えた${n}人で会議を開きます。`}まだ答えていない人は入れません。</p><button class="go" type="button" id="start" ${n < 2 ? "disabled" : ""}>${n < 2 ? "2人以上が答えると開けます" : `締め切って、${n}人で会議を開く`}</button><p id="err" class="small" role="alert"></p>`
    : `<p>${esc(view.host)}さんが会議を開くと、ここで中継が始まります。このページを開いたまま待てます。</p>`}</section>`;
  $("copy").onclick = async () => { try { await navigator.clipboard.writeText(link); $("copied").textContent = "コピーしました"; } catch { $("copied").textContent = link; } };
  document.getElementById("start")?.addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true; b.textContent = "会議を開いています…";
    try { await post("start", { token: saved!.token }); await refresh(); } catch (x) { $("err").textContent = (x as Error).message; b.disabled = false; b.textContent = `締め切って、${n}人で会議を開く`; }
  });
  clearTimeout(poll); poll = window.setTimeout(refresh, 4000);
}
async function refresh() {
  try { const v = await load(); if (!v) return gone(); const was = view?.status; const same = JSON.stringify(v) === JSON.stringify(view); view = v; if (v.status === "open") { if (!same && document.activeElement?.id !== "copy") lobby(); else { clearTimeout(poll); poll = window.setTimeout(refresh, 4000); } } else if (was !== "done") opening(); }
  catch { clearTimeout(poll); poll = window.setTimeout(refresh, 8000); }
}
function gone() { app.innerHTML = `<div class="call"><p id="call">この部屋は見つかりません。作ってから7日たつと消えます。</p><a class="btn" href="/">1人で会議を開く</a></div>`; }

/* ---- 口説き文句。中継が始まったら裏で書いてもらう ---- */
let pitch: Promise<{ buy: Buy; speech: Speech; by: string } | null> = Promise.resolve(null);
const mine = () => view.result!.picks.find((p) => p.member === view.me);
function askPitch() { if (saved && mine()?.car) pitch = post("pitch", { token: saved.token, taps: saved.taps ?? {}, text: saved.text ?? "" }).catch(() => null); }

/* ---- 中継 ---- */
type Scene =
  | { kind: "intro" } | { kind: "round"; n: number; count: number }
  | { kind: "nominate"; round: number; car: string; member: string; stolen?: string }
  | { kind: "lottery"; member: string; cars: string[]; winner: string }
  | { kind: "signs"; round: number; list: { car: string; member: string; rivals: number }[] }
  | { kind: "pass"; member: string } | { kind: "speech" } | { kind: "together" };
let scenes: Scene[] = [];
function build() {
  const { events, picks, group } = view.result!, firstOf = new Map(picks.map((p) => [p.first, p.member])), done = new Set<string>();
  scenes = [{ kind: "intro" }];
  for (const e of events) {
    if (e.type !== "round") continue;
    const inRound = events.filter((x) => "round" in x && x.round === e.n);
    scenes.push({ kind: "round", n: e.n, count: inRound.filter((x) => x.type === "nominate").length });
    for (const x of inRound) if (x.type === "nominate") {
      const fan = firstOf.get(x.car); // 1位に置いた人がまだ決まっていないのに、別の人を指名した（片思い）
      scenes.push({ kind: "nominate", round: e.n, car: x.car, member: x.member, ...(fan && fan !== x.member && !done.has(fan) ? { stolen: fan } : {}) });
    }
    const solo = inRound.filter((x): x is Extract<DraftEvent, { type: "sign" }> => x.type === "sign" && x.rivals === 1);
    if (solo.length) scenes.push({ kind: "signs", round: e.n, list: solo });
    for (const x of inRound) if (x.type === "lottery") { scenes.push({ kind: "lottery", member: x.member, cars: x.cars, winner: x.winner }); scenes.push({ kind: "signs", round: e.n, list: [{ car: x.winner, member: x.member, rivals: x.cars.length }] }); }
    for (const x of inRound) if (x.type === "sign") done.add(x.member);
  }
  // 見送りの人は、指名が全部終わってから伝える
  for (const e of events) if (e.type === "pass") scenes.push({ kind: "pass", member: e.member });
  if (mine()?.car) scenes.push({ kind: "speech" });
  if (group) scenes.push({ kind: "together" });
}
/** 場面 upto まで進んだときの駐車場。2Dの駐車場と3Dの会場の両方がこれを描く */
function stateAt(upto: number) {
  const parked = new Map<string, string>(), waiting = new Map<string, string[]>(), passed = new Set<string>();
  let fresh: string[] = [], pool: string[] = [], group: string | null = null;
  for (let i = 0; i <= upto; i++) {
    const s = scenes[i]!; fresh = [];
    if (s.kind === "round") { waiting.clear(); pool = scenes.flatMap((x) => (x.kind === "nominate" && x.round === s.n ? [x.car] : [])); }
    if (s.kind === "nominate") { waiting.set(s.member, [...(waiting.get(s.member) ?? []), s.car]); pool = pool.filter((c) => c !== s.car); }
    if (s.kind === "signs") for (const x of s.list) { parked.set(x.member, x.car); waiting.delete(x.member); fresh.push(x.member); }
    if (s.kind === "pass") passed.add(s.member);
    if (s.kind === "together") group = view.result!.group;
  }
  return { parked, waiting, fresh, pool, passed, group };
}
function lotAt(upto: number) {
  const { parked, waiting, fresh } = stateAt(upto);
  return `<ol class="lot-row" aria-label="駐車場。1人1枠で、交渉権が決まったクルマが停まります">${view.seats.map((m) => {
    const p = parked.get(m.id), w = waiting.get(m.id) ?? [];
    const spot = p ? silhouette(car(p), true) : w.length ? `<span class="q">${w.map((c) => silhouette(car(c), true)).join("")}</span>` : "";
    const say = p ? `${car(p).name}に決定` : w.length ? `${w.map((c) => car(c).name).join("と")}が指名` : "未定";
    return `<li class="${m.id === view.me ? "me" : ""} ${fresh.includes(m.id) && !calm ? "park" : ""}">${m.id === view.me ? `<span class="you">あなた</span>` : ""}<span class="spot">${spot}</span><span class="who" style="--n:${Math.max(3, [...m.name].length)}">${esc(m.name)}</span><span class="pos">${POS[m.use] ?? ""}</span><span class="sr">${say}</span></li>`;
  }).join("")}</ol>`;
}
function callOf(s: Scene): string {
  const n = view.seats.length;
  switch (s.kind) {
    case "intro": return `<div class="sign">${esc(view.host)}さんの部屋・${n}人<b>指名会議</b>開会します</div>`;
    case "round": return `<div class="sign">${roundName(s.n)}<b>${s.count}台が指名</b></div>`;
    case "nominate": { const c = car(s.car); return `<div class="sign">${roundName(s.round)}</div><div class="lane ${calm ? "" : "go"}">${silhouette(c)}</div>
<p class="to">${esc(c.name)}<small>${look(c).kind}</small></p><p class="to">${name(s.member)}<small>${pos(s.member)}</small></p>
${s.stolen ? `<p class="crush">${name(s.stolen)}さんの1位でしたが、${name(s.member)}さんを指名</p>` : ""}`; }
    case "lottery": return `<div class="sign">${s.cars.length}台競合<b>${name(s.member)}</b></div>
<div class="envs" id="envs">${s.cars.map((c) => `<span class="env" data-car="${c}">${esc(car(c).name)}</span>`).join("")}</div><button class="go-btn" id="open" type="button">封筒を開ける</button>`;
    case "signs": {
      if (s.list.length === 1) { const x = s.list[0]!; return `<div class="sign">交渉権確定<b>${name(x.member)}</b></div><p class="to">${esc(car(x.car).name)}${x.rivals > 1 ? `<small>${x.rivals}台の競合から、抽選で</small>` : ""}</p>`; }
      return `<div class="sign">交渉権確定<b>単独指名${s.list.length}人</b></div><dl class="signed">${s.list.map((x) => `<dt>${name(x.member)}</dt><dd>${esc(car(x.car).name)}</dd>`).join("")}</dl>`;
    }
    case "pass": { const r = view.seats.find((x) => x.id === s.member)?.pass ?? "none"; return `<div class="sign">見送り<b>${name(s.member)}</b></div><p>${PASS[r]}</p>`; }
    case "speech": { const c = car(mine()!.car!); return `<div class="sign">指名あいさつ<b>${esc(c.name)}</b></div><div class="lane">${silhouette(c)}</div><div class="speech wait" id="speech">${esc(c.name)}が、言葉を選んでいます…</div>`; }
    case "together": { const c = car(view.result!.group!); return `<div class="sign">最後に、${n}人まとめて<b>${esc(c.name)}</b></div><div class="lane ${calm ? "" : "go"}">${silhouette(c)}</div><p>${n}人で出かける日は、このクルマを借りてください。全員の答えを合わせて、全員がそこそこ満足できる1台を選びました。</p>`; }
  }
}
/* ---- 3Dの会場で使う見出し。大型画面（canvas）には生の文字、字幕（HTML）にはエスケープして出す ---- */
type Cue = import("./stage3d").StageCue;
const raw = (m: string) => view.seats.find((s) => s.id === m)?.name ?? "";
function cueOf(s: Scene, opened = false): Cue {
  const n = view.seats.length, base = { sub: "", note: "", lines: [] as [string, string][], hero: null as string | null, pic: null as string | null, who: [] as string[] };
  switch (s.kind) {
    case "intro": return { ...base, kind: "intro", title: `${view.host}さんの部屋・${n}人`, big: "指名会議", sub: "開会します" };
    case "round": return { ...base, kind: "round", title: roundName(s.n), big: `${s.count}台が指名` };
    case "nominate": return { ...base, kind: "nominate", title: roundName(s.round), big: car(s.car).name, sub: `${raw(s.member)}さんを指名`, note: s.stolen ? `${raw(s.stolen)}さんの1位でしたが` : "", hero: s.car, pic: s.car, who: [s.member] };
    case "lottery": return opened
      ? { ...base, kind: "opened", title: "抽選結果", big: car(s.winner).name, sub: `${raw(s.member)}さんの交渉権を獲得`, pic: s.winner, who: [s.member] }
      : { ...base, kind: "lottery", title: `${s.cars.length}台競合`, big: raw(s.member), sub: s.cars.map((c) => car(c).name).join("・"), who: [s.member] };
    case "signs": {
      if (s.list.length === 1) { const x = s.list[0]!; return { ...base, kind: "signs", title: "交渉権確定", big: raw(x.member), sub: car(x.car).name, note: x.rivals > 1 ? `${x.rivals}台の競合から抽選で` : "", pic: x.car, who: [x.member] }; }
      return { ...base, kind: "signs", title: "交渉権確定", big: `単独指名${s.list.length}人`, lines: s.list.map((x) => [raw(x.member), car(x.car).name]), who: s.list.map((x) => x.member) };
    }
    case "pass": return { ...base, kind: "pass", title: "見送り", big: raw(s.member), who: [s.member] };
    case "speech": { const c = mine()!.car!; return { ...base, kind: "speech", title: "指名あいさつ", big: car(c).name, sub: `${raw(view.me!)}さんへ`, hero: c, pic: c, who: [view.me!] }; }
    case "together": { const g = view.result!.group!; return { ...base, kind: "together", title: `最後に、${n}人まとめて`, big: car(g).name, sub: `${n}人で出かける日に借りる1台`, hero: `group:${g}`, pic: g }; }
  }
}
/** 3Dのときの字幕。テレビ中継の下の帯のように、場面の見出しと、押すもの・読むものだけを出す */
function telopOf(s: Scene): string {
  const c = cueOf(s), head = `<div class="telop"><span>${esc(c.title)}</span><b>${esc(c.big)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</div>`;
  switch (s.kind) {
    case "nominate": return head + (s.stolen ? `<p class="crush">${name(s.stolen)}さんの1位でしたが、${name(s.member)}さんを指名</p>` : "");
    case "lottery": return head + `<div class="envs" id="envs">${s.cars.map((c) => `<span class="env" data-car="${c}">${esc(car(c).name)}</span>`).join("")}</div><button class="go-btn" id="open" type="button">封筒を開ける</button>`;
    case "signs": return s.list.length > 1 ? head + `<dl class="signed">${s.list.map((x) => `<dt>${name(x.member)}</dt><dd>${esc(car(x.car).name)}</dd>`).join("")}</dl>` : head + (s.list[0]!.rivals > 1 ? `<p class="t-note">${s.list[0]!.rivals}台の競合から、抽選で</p>` : "");
    case "pass": { const r = view.seats.find((x) => x.id === s.member)?.pass ?? "none"; return head + `<p class="t-note">${PASS[r]}</p>`; }
    case "speech": return head + `<div class="speech wait" id="speech">${esc(c.big)}が、言葉を選んでいます…</div>`;
    case "together": return head + `<p class="t-note">全員の答えを合わせて、全員がそこそこ満足できる1台を選びました。</p>`;
    default: return head;
  }
}
const lineOf = (s: Scene) => { const t = document.createElement("div"); t.innerHTML = callOf(s).replace(/<(b|small|p|div|dt|dd|span)[\s>]/g, " $&"); t.querySelectorAll("svg,button").forEach((x) => x.remove()); return t.textContent!.replace(/\s+/g, " ").trim(); };

/* ---- 3Dの会場。選んだ人にだけ three.js を読み込む ---- */
type StageMod = typeof import("./stage3d");
const gl = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
let mode: "2d" | "3d" = gl && localStorage.getItem("kd:view") === "3d" ? "3d" : "2d";
let stage: import("./stage3d").Stage | null = null, staged = -2, loading: Promise<import("./stage3d").Stage | null> | null = null;
function stageReady(): Promise<import("./stage3d").Stage | null> {
  if (stage) return Promise.resolve(stage);
  loading ??= (async () => {
    const url = "/stage3d.js", mod = (await import(url)) as StageMod;
    const host = document.createElement("div"); host.id = "stage3d"; document.body.prepend(host);
    stage = mod.createStage(host, view.seats.map((m) => ({ id: m.id, name: m.name, pos: POS[m.use] ?? "", me: m.id === view.me })), calm);
    return stage;
  })().catch(() => { mode = "2d"; return null; }).finally(() => { loading = null; });
  return loading;
}
function closeStage() { stage?.dispose(); stage = null; staged = -2; document.getElementById("stage3d")?.remove(); document.body.classList.remove("d3"); }
const toStage = (i: number, override?: (w: Map<string, string[]>) => void, opened = false) => {
  const st = stateAt(i); override?.(st.waiting);
  return { parked: Object.fromEntries(st.parked), waiting: Object.fromEntries(st.waiting), pool: st.pool, passed: [...st.passed], cue: cueOf(scenes[i]!, opened) };
};
/** 場面 i を3Dで見せる。続きの場面なら走らせ、飛んできたなら1つ前の配置を先に置く */
function stageTo(i: number) {
  stageReady().then((st) => {
    if (!st) return show(at);
    if (at !== i) return;
    if (staged !== i - 1) st.apply(toStage(Math.max(0, i - 1)), false);
    st.apply(toStage(i), true); st.pause(paused); staged = i;
  });
}

let at = 0, paused = false, timer = 0;
const STEP = { intro: 2200, round: 1800, nominate: 2600, lottery: 0, signs: 2600, pass: 3200, speech: 7000, together: 4200 };
function show(i: number) {
  clearTimeout(timer); at = i; const s = scenes[i]!;
  const d3 = mode === "3d"; document.body.classList.toggle("d3", d3);
  const flip = gl ? `<button type="button" class="flip" id="flip">${d3 ? "2Dで見る" : "3Dで見る"}</button>` : "";
  app.innerHTML = `<div class="hall"><div class="hall-top"><h1>クルマドラフト会議</h1>${flip}<p>${at + 1} / ${scenes.length}</p></div>
<section class="board-call"><p class="sr" aria-live="polite">${esc(lineOf(s))}</p><div class="shown">${d3 ? telopOf(s) : callOf(s)}</div></section>
${d3 ? `<div class="gap3d"></div>` : lotAt(i)}
<div class="ctrl"><button type="button" id="pause">${paused ? "再開する" : "一時停止"}</button><button type="button" id="next">次へ</button><button type="button" class="skip" id="skip">結果まで飛ばす</button></div></div>`;
  $("pause").onclick = () => { paused = !paused; stage?.pause(paused); show(at); };
  document.getElementById("flip")?.addEventListener("click", () => {
    mode = d3 ? "2d" : "3d"; localStorage.setItem("kd:view", mode);
    if (!d3) $("flip").textContent = "読み込み中…"; else closeStage();
    show(at); document.getElementById("flip")?.focus();
  });
  if (d3 && staged !== i) stageTo(i);
  $("next").onclick = next; $("skip").onclick = sheet;
  if (s.kind === "speech") { let gone = false; pitch.then((p) => { const el = document.getElementById("speech"); if (!el || gone) return; el.classList.remove("wait"); el.textContent = p?.speech.speech ?? "口説き文句を受け取れませんでした。結果一覧でもう一度読み込みます。"; if (!paused) timer = window.setTimeout(next, STEP.speech); }); $("next").addEventListener("click", () => { gone = true; }); return; }
  if (s.kind === "lottery") {
    $("next").hidden = true;
    $("open").onclick = () => {
      for (const e of document.querySelectorAll<HTMLElement>("#envs .env")) e.classList.add(e.dataset.car === s.winner ? "win" : "lose"); $("open").remove();
      stage?.apply(toStage(i, (w) => w.set(s.member, [s.winner]), true), true); // 外れた車は会場から出ていく
      timer = window.setTimeout(next, 1800);
    };
    return;
  }
  if (!paused) timer = window.setTimeout(next, STEP[s.kind] * (d3 && (s.kind === "nominate" || s.kind === "signs") ? 1.2 : 1)); // 3Dは車が走るぶん、少し長く見せる
}
const next = () => (at + 1 < scenes.length ? show(at + 1) : sheet());
function opening() { build(); askPitch(); clearTimeout(poll); if (localStorage.getItem(`kd:seen:${id}`)) sheet(); else { localStorage.setItem(`kd:seen:${id}`, "1"); show(0); } }

/* ---- 結果一覧 ---- */
function sheet() {
  clearTimeout(timer); closeStage();
  const r = view.result!, me = mine();
  const rows = view.seats.map((m) => {
    const p = r.picks.find((x) => x.member === m.id)!, c = p.car ? car(p.car) : null;
    const tags = !c ? `<span class="soft">見送り</span>` : `<span>${p.round === 1 ? "1位指名" : roundName(p.round)}</span>${p.rivals > 1 ? `<span class="hot">${p.rivals}台競合・抽選</span>` : `<span class="soft">単独指名</span>`}`;
    const notes = [p.crush ? `本命の${esc(car(p.first!).name)}は、${name(p.crush)}さんのところへ行きました` : "", p.missed ? `${esc(car(p.first!).name)}にも指名されましたが、抽選で外れました` : "", !c ? PASS[m.pass ?? "none"] : ""].filter(Boolean);
    return `<li class="${m.id === view.me ? "me" : ""}"><div class="car">${c ? silhouette(c, true) + plate(c, p.fit) : ""}</div>
<div><h2>${esc(m.name)}<small>${POS[m.use] ?? ""}</small></h2><p class="got">${c ? `${esc(c.maker)} ${esc(c.name)}` : "どのクルマも指名を見送り"}</p><div class="tags">${tags}</div></div>
${notes.length ? `<p class="note">${notes.join("。")}</p>` : ""}${c && m.id === view.me ? `<div class="say" id="say">${esc(c.name)}が、言葉を選んでいます…</div>` : ""}</li>`;
  }).join("");
  const g = r.group ? car(r.group) : null;
  const shareText = me?.car ? `クルマドラフト会議で、${car(me.car).maker} ${car(me.car).name}から${me.round === 1 ? "1位" : roundName(me.round)}指名されました。${me.rivals > 1 ? `${me.rivals}台競合の抽選でした。` : ""}\n#クルマドラフト会議` : "";
  app.innerHTML = `<article class="sheet"><p class="meta">${esc(view.host)}さんの部屋・${new Date(r.at).toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric" })}</p><h1 id="sheet-h" tabindex="-1">ドラフト結果</h1>
<ol class="picks">${rows}</ol>
${g ? `<section class="all"><div class="bay">${silhouette(g, true)}</div><div><h2>${view.seats.length}人で出かけるなら<b>${esc(g.name)}</b></h2><p>全員の答えを合わせて選んだ、レンタカーで借りる1台です。</p></div></section>` : ""}
<div class="share">${shareText ? `<a class="btn x" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(location.origin + "/")}">Xで報告する</a>` : ""}<button class="btn" type="button" id="again">中継をもう一度見る</button><a class="btn" href="/">1人で会議を開く</a></div>
<p class="small">Xには部屋のリンクを載せません。ほかの人の名前と結果は、この部屋の人にだけ見えます。部屋は作ってから7日で消えます。</p></article>`;
  $("again").onclick = () => { paused = false; show(0); };
  $("sheet-h").focus({ preventScroll: true }); scrollTo(0, 0);
  if (me?.car) pitch.then((p) => { const el = document.getElementById("say"); if (!el) return; el.innerHTML = p ? `${esc(p.speech.speech)}<small>買い方のおすすめは「${BUY_LABEL[p.buy]}」</small>` : "口説き文句を受け取れませんでした。ページを開き直すと、もう一度読み込みます。"; });
}

/* ---- はじめ ---- */
if (!/^[a-z2-9]{10}$/.test(id)) gone();
else load().then((v) => { if (!v) return gone(); view = v; v.status === "open" ? lobby() : opening(); }).catch((e) => { app.innerHTML = `<div class="call"><p>${esc((e as Error).message)}</p></div>`; });
