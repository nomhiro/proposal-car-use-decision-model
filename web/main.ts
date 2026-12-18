import { CARS, CAR_BY_ID, NO_DRAFT, type Car } from "../src/shared/cars";
import { SLOTS, SLOT_BY_ID } from "../src/shared/slots";
import { CHIPS, chipText, randomChips } from "../src/shared/chips";
import { ORDER } from "../src/shared/ask";
import { ASSUMPTIONS, BUY_LABEL, type Buy, type Quote } from "../src/shared/money";
import { look } from "../src/shared/look";
import { card, plate, plateNumber } from "../src/shared/plate";
import { silhouette } from "../src/shared/silhouette";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* PCでは左の列を画面に留める。列が画面より長いときは、下の端が見える位置で留める */
const talk = document.querySelector<HTMLElement>(".talk")!; new ResizeObserver(() => talk.style.setProperty("--h", `${talk.offsetHeight}px`)).observe(talk);

const taps: Record<string, string> = {};
const skipped = new Set<string>(), on = new Set<string>();
let read: Record<string, string> = {}, editing: string | null = null;
let sent = "", seq = 0, flight: AbortController | null = null, timer = 0;
const about = $<HTMLTextAreaElement>("about"), words = $<HTMLDetailsElement>("words"), board = $("board"), go = $<HTMLButtonElement>("go"), meter = $("meter"), stage = $<HTMLDialogElement>("stage"), stageIn = $("stage-in");

/** グループ版の部屋に答えを出すとき（/?room=部屋の番号） */
const joinRoom = /^[a-z2-9]{10}$/.test(new URLSearchParams(location.search).get("room") ?? "") ? new URLSearchParams(location.search).get("room")! : null;

/** 押した札と、自分の言葉を合わせた自己紹介 */
const told = () => [chipText(on), about.value.trim()].filter(Boolean).join("\n");
const silent = () => !told() && !Object.keys(taps).length;

/* ---- 盤面 ---- */
const items = new Map<string, HTMLLIElement>();
for (const car of CARS) {
  const li = document.createElement("li");
  li.innerHTML = card(car, null);
  li.title = `${car.maker} ${car.name}：${car.trait}`;
  items.set(car.id, li); board.append(li);
}
interface Row { id: string; fit: number; out: string | null }
/** 並び替えて、1位のidを返す */
function paint(rows: Row[]) {
  const was = new Map([...items].map(([id, li]) => [id, li.getBoundingClientRect()]));
  const sorted = [...rows].sort((a, b) => Number(!!a.out) - Number(!!b.out) || b.fit - a.fit);
  for (const r of sorted) {
    const li = items.get(r.id)!, car = CAR_BY_ID.get(r.id)!;
    if (r.out) li.innerHTML = card(car, r.fit, r.out);
    else if (li.querySelector(".out")) li.innerHTML = card(car, r.fit);
    else li.querySelector(".plate-num")!.textContent = plateNumber(r.fit);
    board.append(li);
  }
  const top = sorted.filter((r) => !r.out).slice(0, 4); lead(top); toHall(top.map((r) => r.id), !top.length && rows.length > 0);
  if (calm) return top[0]?.id;
  for (const [id, li] of items) {
    const a = was.get(id)!, b = li.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    if (dx || dy) li.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 450, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
  return top[0]?.id;
}
/* スマホでは盤面が画面の外にあるので、上位4台だけを下のバーに出す */
function lead(top: Row[]) {
  const el = $("lead"), old = new Map([...el.children].map((li) => [(li as HTMLElement).dataset.id, li.getBoundingClientRect().left]));
  el.innerHTML = top.map((r) => `<li data-id="${r.id}">${card(CAR_BY_ID.get(r.id)!, r.fit)}</li>`).join("");
  el.classList.toggle("on", top.length > 0);
  if (calm) return;
  for (const li of el.children) {
    const was = old.get((li as HTMLElement).dataset.id), now = li.getBoundingClientRect().left;
    li.animate([{ transform: was === undefined ? "translateY(120%)" : `translateX(${was - now}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
}
function reset() {
  lead([]); toHall([]);
  for (const car of CARS) { const li = items.get(car.id)!; li.innerHTML = card(car, null); board.append(li); }
  meter.textContent = "話を聞くと、40台が並び替わります";
}

/* ---- 質問 ---- */
const TOPIC = new Map(CHIPS.map((g) => [g.id, g]));
/** 答えの一覧に出す、質問の短い名前。聞く順番に入っていない3つは、自分の言葉から読み取れたときだけ出る */
const NAME: Record<string, string> = { past: "昔のクルマ", home: "家族", budget: "予算", words: "自分の言葉", people: "最大人数", use: "多い出番", parking: "駐車場", house: "家の事情", must: "ゆずれない", off: "休みの日", cash: "支払い", road: "走る道", skill: "運転", span: "乗る期間" };
/** 自由に書く欄に出す例。いまの質問に合わせて替える */
const EXAMPLE: Record<string, string> = { past: "昔はシビックに乗ってたけど、結婚して手放した", home: "来年、子どもが生まれる。実家の母もたまに乗せたい", budget: "貯金は残したい。月3万円を超えると家計がきつい", people: "ふだんは1人。お盆だけ親戚と6人で乗る", use: "平日は駅までの送り迎え、週末は少年野球", parking: "マンションの機械式で、背の高い車は入らない", house: "家の前の道が狭くて、すれ違えない", must: "腰が悪いので、座面が低い車はつらい", off: "月に1回、スキー板を積んで長野まで行く", cash: "車検のたびに大きな出費があるのがいや" };
const ROWS = ["words", ...[...ORDER].reverse(), ...SLOTS.map((s) => s.id).filter((id) => !ORDER.includes(id))];
const picked = (topic: string) => TOPIC.get(topic)!.chips.filter((c) => on.has(c.id));
const done = (id: string) => skipped.has(id) || (TOPIC.has(id) ? false : !!(taps[id] ?? read[id]));
const rest = () => ORDER.filter((id) => !done(id));
const before = (id: string | null) => ORDER.slice(0, id ? Math.max(0, ORDER.indexOf(id)) : ORDER.length).filter(done).at(-1);
/** いま出している質問。null は全部終わったあと */
let now: string | null = null, rolled = false;
/** 予算を月々で答えるか、総額で答えるか。答えや読み取りが総額なら、総額の札を出す */
let unit: "m" | "t" = "m", unitPicked = false;
const unitOf = (v?: string) => (v?.startsWith("t") ? "t" : v?.startsWith("b") ? "m" : null);
const UNIT_HINT = { m: "ローンやリースの毎月の支払いです。", t: "ローンなら利息も入れた、支払いの合計です。" };
/** 1つだけ選ぶ質問で、採点と並び替えが終わるのを待っている間だけ入る */
let waiting = 0;

function answerOf(id: string): { text: string; note?: string } | null {
  if (id === "words") { const t = about.value.trim(); return t && !words.open ? { text: esc(t) } : null; }
  if (TOPIC.has(id)) { const c = picked(id); return c.length ? { text: c.map((x) => x.label).join("、") } : skipped.has(id) ? { text: rolled || about.value.trim() ? "選んでいません" : "とくにない" } : null; }
  const v = taps[id] ?? read[id];
  if (v) return { text: (id === "budget" && v !== "free" ? (v.startsWith("t") ? "総額" : "月") : "") + SLOT_BY_ID.get(id)!.options.find((o) => o.id === v)!.label, ...(taps[id] ? {} : { note: "話から推測" }) };
  return skipped.has(id) ? { text: "答えていません" } : null;
}
/** 答えの一覧。新しい答えほど上に置き、直したい答えが質問のすぐ下に来るようにする */
const rowHtml = new Map<string, string>();
function renderAnswers() {
  const rows = ROWS.flatMap((id) => { const a = answerOf(id); return a && (id !== now || editing === id) ? [{ id, ...a }] : []; });
  $("told").hidden = !rows.length;
  const list = $("answers"), old = new Map([...list.children].map((li) => [(li as HTMLElement).dataset.row!, li as HTMLElement]));
  for (const [id, li] of old) if (!rows.some((r) => r.id === id)) { li.remove(); rowHtml.delete(id); }
  rows.forEach((r, i) => {
    const html = `<button type="button" data-edit="${r.id}"${editing === r.id ? ' aria-current="true"' : ""}><span class="q">${NAME[r.id]}</span><span class="a">${r.text}${r.note ? `<small>${r.note}</small>` : ""}</span><span class="fix">${editing === r.id ? "変更中" : "変更"}</span></button>`;
    let li = old.get(r.id); const fresh = rowHtml.get(r.id) !== html;
    if (!li) { li = document.createElement("li"); li.dataset.row = r.id; }
    if (fresh) { const text = li.querySelector(".a")?.textContent; li.innerHTML = html; rowHtml.set(r.id, html); if (!calm && text !== li.querySelector(".a")!.textContent) li.animate([{ background: "#fff3c4" }, { background: "transparent" }], { duration: 1400 }); }
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
  });
}
/** 質問は入れ替えずに、押した印とボタンの文だけを合わせる */
function refresh() {
  const n = rest().length, quiet = silent();
  $("left").textContent = n ? `あと${n}問` : "";
  $("road").style.setProperty("--p", String(1 - n / ORDER.length)); $("bubble").style.setProperty("--p", String(1 - n / ORDER.length));
  go.disabled = quiet; go.textContent = quiet ? "1つ答えると始められます" : joinRoom ? "部屋に答えを出す" : "ドラフトを始める";
  for (const b of $("ask").querySelectorAll<HTMLElement>("[data-chip]")) b.setAttribute("aria-pressed", String(on.has(b.dataset.chip!)));
  for (const b of $("ask").querySelectorAll<HTMLElement>("[data-opt]")) b.setAttribute("aria-pressed", String((taps[now!] ?? read[now!]) === b.dataset.opt));
  const next = $("ask").querySelector<HTMLElement>(".next");
  if (next && now && TOPIC.has(now)) { const some = picked(now).length > 0 || !!about.value.trim(); next.textContent = editing ? "変更を終える" : some ? "次へ" : "とくにない"; next.classList.toggle("main", some || !!editing); }
  const guess = !!now && !editing && !taps[now] && !!read[now]; // 出している間に、話から読み取れた
  if (next && now && !TOPIC.has(now) && !editing) { next.textContent = guess ? "このまま次へ" : "飛ばす"; next.classList.toggle("main", guess); }
  const hint = document.getElementById("hint"), slot = now && !TOPIC.has(now);
  if (hint) hint.textContent = waiting ? "40台が採点しています…" : !slot ? "いくつでも選べます" : editing ? "選び直すと、元の質問に戻ります" : guess ? "話から推測しました。違えば選び直せます" : "1つ選ぶと、次へ進みます";
  const dice = document.getElementById("dice"); if (dice) dice.hidden = !(quiet || rolled) || !!editing;
  $("count").textContent = `あと${about.maxLength - about.value.length}字。書くのを止めると、40台が採点します`;
  renderAnswers();
}
/** 予算の答え方の切り替え。選ぶと札が入れ替わる */
function unitHtml() {
  unit = unitOf(taps.budget) ?? (unitPicked ? null : unitOf(read.budget)) ?? unit;
  const b = (u: "m" | "t", t: string) => `<button type="button" data-unit="${u}" aria-pressed="${unit === u}">${t}</button>`;
  return `<div class="unit" role="group" aria-label="答え方">${b("m", "月々で")}${b("t", "総額で")}</div><p class="unit-note">${UNIT_HINT[unit]}</p>`;
}
/** 次の質問に入れ替える */
function ask() {
  clearTimeout(waiting); waiting = 0;
  const box = $("ask"), held = box.contains(document.activeElement) || document.activeElement === document.body || $("told").contains(document.activeElement);
  now = editing ?? rest()[0] ?? null; box.dataset.q = now ?? "end";
  const topic = TOPIC.get(now ?? ""), s = SLOT_BY_ID.get(now ?? ""), prev = before(now);
  const back = prev && !(editing && !ORDER.includes(editing)) ? `<button type="button" class="back" data-back="${prev}">1つ前に戻る</button>` : "";
  const head = (t: string, hint = true) => `<h3 id="q" tabindex="-1">${t}</h3>${hint ? `<p id="hint" class="hint"></p>` : ""}`;
  const dice = `<button type="button" id="dice" class="dice" data-dice>${rolled ? "おまかせを引き直す" : "おまかせで答える"}</button>`;
  if (topic) box.innerHTML = `${head(topic.title)}<div class="chips" role="group" aria-labelledby="q" aria-describedby="hint">${topic.chips.map((c) => `<button type="button" data-chip="${c.id}">${c.label}</button>`).join("")}</div><div class="nav">${back}<button type="button" class="next" data-next></button></div>${dice}`;
  else if (s) box.innerHTML = `${head(`${s.ask}？`)}${s.id === "budget" ? unitHtml() : ""}<div class="opts ${s.id}${s.id === "budget" && unit === "t" ? " total" : ""}" role="group" aria-labelledby="q" aria-describedby="hint">${s.options.filter((o) => s.id !== "budget" || o.id === "free" || unitOf(o.id) === unit).map((o) => `<button type="button" data-opt="${o.id}">${o.label}</button>`).join("")}</div><div class="nav">${back}<button type="button" class="next" data-next>${editing ? "変えずに戻る" : "飛ばす"}</button></div>${editing && taps[s.id] ? `<button type="button" class="dice" data-clear>この答えを消す</button>` : ""}${dice}`;
  else if (silent()) box.innerHTML = `${head("まだ何も伝わっていません", false)}<p>1つ答えるだけで始められます。</p><div class="nav"><button type="button" class="next main" data-restart>最初から答える</button></div>`;
  else box.innerHTML = `${head("もう十分に伝わりました", false)}<p>「ドラフトを始める」を押してください。言い足りないことは、自分の言葉で書けます。</p><div class="nav">${back}</div>`;
  if (!words.contains(document.activeElement)) words.open = false;
  about.placeholder = `例：${EXAMPLE[now ?? "must"] ?? EXAMPLE.must}`;
  document.body.classList.toggle("going", started);
  refresh();
  // 入れ替えで押したボタンが消えるので、次の質問文へ移す。ほかの場所を使っている人の邪魔はしない
  if (started && held) document.getElementById("q")!.focus({ preventScroll: true });
  if (started && held && box.getBoundingClientRect().top < 0) toAsk();
}
const toAsk = () => $("road").scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
/** 1つ選んだあと。採点が届き、並び替えが見えてから次へ進む。採点が遅くても1.5秒で進む */
function settle() { if (!waiting) return; clearTimeout(waiting); waiting = window.setTimeout(advance, calm ? 250 : 550); }
function advance() { editing = null; ask(); }
let started = false;
function edit(id: string) {
  if (id === "words") { return write(); }
  started = true; editing = id; ask(); document.getElementById("q")!.focus({ preventScroll: true });
  const r = $("ask").getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * .6) toAsk();
}
$("ask").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button"); if (!b) return;
  started = true; const d = b.dataset;
  if ("dice" in d) return roll();
  if ("restart" in d) { skipped.clear(); return ask(); }
  if (d.back) return edit(d.back);
  if (d.unit) { unit = d.unit as "m" | "t"; unitPicked = true; if (unitOf(taps.budget) && unitOf(taps.budget) !== unit) { delete taps.budget; scout(0); } ask(); refresh(); return ($("ask").querySelector(`[data-unit="${unit}"]`) as HTMLElement | null)?.focus(); }
  if (d.chip) { if (!on.delete(d.chip)) on.add(d.chip); refresh(); return scout(350); } // 続けて押す間は待ち、まとめて1回で採点する
  if (d.opt) {
    taps[now!] = d.opt; skipped.delete(now!);
    clearTimeout(waiting); waiting = window.setTimeout(advance, 1500); refresh(); return scout(0);
  }
  if ("clear" in d) { delete taps[now!]; skipped.add(now!); }
  else if (!editing || TOPIC.has(now!)) skipped.add(now!); // 札の話題は、「次へ」を押したら済んだことにする
  advance(); scout(0);
});
$("answers").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-edit]"); if (b) edit(b.dataset.edit!); });
function roll() {
  on.clear(); for (const id of randomChips()) on.add(id);
  for (const g of CHIPS) skipped.add(g.id);
  rolled = true; editing = null; ask(); scout(0);
}
/** 書く欄を開く。スマホではキーボードが下半分を覆うので、欄を画面の上のほうへ寄せる */
function write() {
  words.open = true; refresh(); about.focus({ preventScroll: true }); about.setSelectionRange(about.value.length, about.value.length);
  const b = words.getBoundingClientRect(); if (b.top < 0 || b.bottom > innerHeight * (innerWidth < 960 ? .5 : 1)) words.scrollIntoView({ block: innerWidth < 960 ? "start" : "nearest", behavior: calm ? "auto" : "smooth" });
}
words.addEventListener("toggle", () => { if (words.open && document.activeElement !== about) write(); else refresh(); });
$("wrote").addEventListener("click", () => { words.open = false; refresh(); scout(0); document.getElementById("q")!.focus({ preventScroll: true }); if ($("bubble").getBoundingClientRect().top < 0) toAsk(); });
about.addEventListener("input", (e) => { refresh(); if (!(e as InputEvent).isComposing) scout(700); });
about.addEventListener("compositionend", () => scout(700));

/* ---- 質問してくるクルマ（いまの1位） ---- */
let asker = "";
function askBy(id: string) { if (id === asker) return; asker = id; $("asker").innerHTML = silhouette(CAR_BY_ID.get(id)!, true); if (!calm) $("asker").firstElementChild!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); }

/* ---- 採点（入力のたび） ---- */
const body = () => JSON.stringify({ taps, text: told() });
const post = (path: string, signal?: AbortSignal) => fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: body(), signal });
function scout(delay: number) {
  clearTimeout(timer);
  const mine = ++seq;
  timer = window.setTimeout(async () => {
    flight?.abort();
    if (silent()) { read = {}; sent = ""; reset(); refresh(); return settle(); }
    if (body() === sent) return settle(); // 同じ内容をもう一度採点しない
    flight = new AbortController();
    try {
      const asked = body(), r = await post("/api/scout", flight.signal), j = await r.json();
      if (mine !== seq) return; // 新しい採点が走っている。次へ進むのは、そちらが終わってから
      if (!r.ok) { meter.textContent = j.error; return settle(); }
      sent = asked;
      read = Object.fromEntries(Object.entries(j.slots as Record<string, string>).filter(([k]) => !taps[k] && !(skipped.has(k) && !told())));
      const top = paint(j.cars);
      meter.textContent = top ? `1位は${CAR_BY_ID.get(top)!.name}。${CARS.length}台が${(j.ms / 1000).toFixed(2)}秒で採点しました` : "いまの条件に合うクルマがいません。答えを変えると戻ってきます";
      if (top) askBy(top);
      refresh(); settle();
    } catch (e) { if ((e as Error).name === "AbortError") return; meter.textContent = "通信が切れました。答えを続けると、もう一度採点します"; settle(); }
  }, delay);
}

/* ---- 指名の発表 ---- */
interface Stage { by: "decision" | "code" | "llm"; what: string; ms: number; tokens?: number }
interface Result { type: "result"; none?: boolean; byBudget?: boolean; blocked?: boolean; offtopic?: boolean; by?: string[]; fixes?: { slot: string; count: number }[]; car: Row; others: Row[]; split: boolean; eased?: boolean; buy: Buy; buys: (Quote & { p: number })[]; stages: Stage[]; ms: number }
interface Speech { type: "speech"; speech: string; reasons: string[]; buyWhy: string; caution: string; by: string; stages: Stage[]; ms: number }
const yen = (q: Quote) => (q.buy === "cash" ? `一括 ${Math.round(q.total / 10_000)}万円` : q.buy === "share" ? `月 約${(q.monthly / 10_000).toFixed(0)}万円` : `月 ${(q.monthly / 10_000).toFixed(1)}万円<small>合計 ${Math.round(q.total / 10_000)}万円</small>`);
const BY = { decision: "Decision-1.1", code: "プログラム", llm: "LLM" };

go.addEventListener("click", async () => {
  if (joinRoom) return nameForm(joinRoom);
  stageIn.innerHTML = `<div class="call"><div class="sign" id="call">第1巡選択希望オーナー<b>あなた</b></div><div class="lamps" role="status" aria-label="会議中"><i></i><i></i><i></i></div></div>`;
  stage.showModal(); stage.scrollTop = 0; document.body.style.overflow = "hidden"; hallRound();
  const opened = Date.now(); let result: Result | null = null;
  try {
    const r = await post("/api/draft");
    if (!r.ok || !r.body) return oops((await r.json()).error);
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = "";
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      buf += value; const lines = buf.split("\n"); buf = lines.pop()!;
      for (const line of lines.filter(Boolean)) {
        const m = JSON.parse(line) as Result | Speech | { type: "error"; message: string };
        if (m.type === "error") return oops(m.message);
        if (m.type === "result") { result = m; await wait(calm ? 0 : Math.max(0, (d3s() ? 2600 : 1900) - (Date.now() - opened))); m.offtopic ? showOfftopic() : m.blocked ? showBlocked(m) : m.none ? showNone(m) : showResult(m); hallVerdict(m); }
        else if (result) showSpeech(result, m);
      }
    }
    if (!result) oops("結果を受け取れませんでした。もう一度お試しください。");
  } catch { oops("通信が切れました。電波のよい場所でもう一度お試しください。"); }
});
const close = () => { stage.close(); };
stage.addEventListener("close", () => { document.body.style.overflow = ""; stage.classList.remove("d3s"); hall?.grab(null); hall?.apply(hallState(), true); if (!editing && !words.contains(document.activeElement)) go.focus(); });
stageIn.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("[data-room]")) return nameForm("new"); const b = (e.target as HTMLElement).closest<HTMLElement>("[data-close]"); if (!b) return; editing = null; close(); if (b.dataset.close) edit(b.dataset.close); });
function oops(message: string) { stageIn.innerHTML = `<div class="call"><p id="call" tabindex="-1">${esc(message)}</p><button class="btn" data-close>もどる</button></div>`; $("call").focus({ preventScroll: true }); }

const stagesHtml = (s: Stage[], ms: number) => `<details class="stages"><summary>この指名の裏側（発表まで${(ms / 1000).toFixed(1)}秒）</summary><table>${s.map((x) =>
  `<tr><td>${BY[x.by]}</td><td>${x.what}</td><td>${x.by === "code" ? "一瞬" : `${(x.ms / 1000).toFixed(2)}秒`}</td><td>${x.tokens ? `${x.tokens.toLocaleString()}トークン` : ""}</td></tr>`).join("")}</table></details>`;

function showResult(r: Result) {
  const car = CAR_BY_ID.get(r.car.id)!;
  stageIn.innerHTML = `${gap()}<article class="res">
<p class="sub">${r.split ? "票が割れて決選投票。" : ""}第1巡、交渉権を獲得したのは</p>
<h2 id="call" tabindex="-1">${car.maker} ${car.name}</h2><p class="what">${look(car).kind}</p>
<div class="drive">${silhouette(car)}</div><div class="bigplate">${plate(car, r.car.fit)}</div>
${r.eased ? `<p class="eased">条件を全部満たすクルマはいませんでした。${car.seats}人乗りなので、いちばん人数が多い日は乗りきれません。その日だけレンタカーを借りる前提で選んでいます。</p>` : ""}
<div id="speech" class="speech wait" aria-live="polite">${car.name}が、言葉を選んでいます…</div>
<div id="why"></div>
<h3>買い方は「${BUY_LABEL[r.buy]}」</h3><p id="buywhy"></p>
<table class="buy">${r.buys.map((q) => `<tr class="${q.buy === r.buy ? "hit" : ""}"><td>${BUY_LABEL[q.buy]}<small>${q.note}</small></td><td>${yen(q)}</td></tr>`).join("")}</table>
<p class="small">最安グレードで計算した目安です。保険、駐車場、燃料は含みません。</p>
${r.others.length ? `<h3>ほかに手を挙げたクルマ</h3><ol class="next3">${r.others.map((o) => `<li>${card(CAR_BY_ID.get(o.id)!, o.fit)}</li>`).join("")}</ol>` : ""}
<div class="share" id="share"></div><div id="back"></div></article>`;
  share(car, r.buy, null); $("back").innerHTML = stagesHtml(r.stages, r.ms); stage.scrollTop = 0; $("call").focus({ preventScroll: true });
}
function showSpeech(r: Result, s: Speech) {
  const car = CAR_BY_ID.get(r.car.id)!;
  $("speech").classList.remove("wait"); $("speech").textContent = s.speech;
  $("why").innerHTML = `<h3>指名した理由</h3><ul>${s.reasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><h3>正直に言うと</h3><p>${esc(s.caution)}</p>`;
  $("buywhy").textContent = s.buyWhy; $("back").innerHTML = stagesHtml(s.stages, r.ms);
  share(car, r.buy, s.by === "llm" ? s.speech : null);
}
const RELAX: Record<string, string> = { parking: "駐車場を、高さ制限のない場所に変える", people: "乗る人数を見直す（大人数の日だけレンタカーにする）", budget: "予算を上げる" };
const COND: Record<string, string> = { parking: "駐車場の高さ", people: "乗る人数", budget: "予算" };
function showOfftopic() {
  stageIn.innerHTML = `${gap()}<article class="res"><p class="sub">協議の結果</p><h2 id="call" tabindex="-1">どのクルマも、首をかしげています</h2>
<p style="margin-top:1rem">あなたの話が聞こえませんでした。家族のこと、休みの日のこと、昔乗っていたクルマのことを教えてください。一言でも指名できます。</p>
<div class="share"><button class="btn" data-close="words">自己紹介を書き直す</button></div></article>`;
  $("call").focus({ preventScroll: true });
}
function showBlocked(r: Result) {
  stageIn.innerHTML = `${gap()}<article class="res"><p class="sub">協議の結果</p><h2 id="call" tabindex="-1">条件に合うクルマが、1台もいませんでした</h2>
<p style="margin-top:1rem">指名したかったクルマはいます。ただ、${(r.by ?? []).map((k) => COND[k]).join("と")}を全部満たすクルマがありません。</p>
${r.fixes?.length ? `<h3>どれか1つをゆるめると</h3><ul>${r.fixes.map((f) => `<li>${RELAX[f.slot]}と、${f.count}台が候補に戻ります</li>`).join("")}</ul>` : `<p>条件を2つ以上ゆるめると、候補が戻ってきます。</p>`}
<div class="share">${(r.fixes?.length ? r.fixes.map((f) => f.slot) : r.by ?? []).map((k) => `<button class="btn" data-close="${k}">${COND[k]}の答えを変える</button>`).join("")}<button class="btn" data-close>もどる</button></div></article>`;
  $("call").focus({ preventScroll: true });
}
function showNone(r: Result) {
  stageIn.innerHTML = `${gap()}<article class="res"><p class="sub">協議の結果</p><h2 id="call" tabindex="-1">全車、指名を見送りました</h2>
<div class="speech" style="margin-top:1.2rem">${r.byBudget ? "月1万円に収まるクルマが、40台の中にいませんでした。無理に買わず、必要な日だけ借りるのをおすすめします。月の予算を上げられるなら、答えを直してもう一度どうぞ。" : "いまのあなたは、クルマを持たないほうが身軽に暮らせそうです。必要な日だけ借りるのが、いちばん似合います。浮いたお金で、好きなことをしてください。"}</div>
<h3>買い方は「買わずにカーシェアで」</h3><p>月2回、6時間ずつなら月1万円ほどが目安です。暮らしが変わったら、また会議を開いてください。</p>
${r.byBudget ? `<div class="share"><button class="btn" data-close="budget">予算の答えを変える</button></div>` : ""}
<div class="share" id="share"></div><div id="back"></div></article>`;
  share(null, "share", null); $("back").innerHTML = stagesHtml(r.stages, r.ms); $("call").focus({ preventScroll: true });
}
function share(car: Car | null, buy: Buy, speech: string | null) {
  const url = `${location.origin}/r/${car ? `${car.id}-${buy}` : NO_DRAFT}`, keep = ($("share").querySelector("input") as HTMLInputElement | null)?.checked ?? false;
  const text = (on: boolean) => car ? `${car.maker} ${car.name}から1位指名されました。買い方は「${BUY_LABEL[buy]}」。${on && speech ? `\n「${[...speech].slice(0, 60).join("")}${[...speech].length > 60 ? "…" : ""}」` : ""}\n#クルマドラフト会議` : "40台のクルマ全員に指名を見送られました。\n#クルマドラフト会議";
  const link = (on: boolean) => `https://x.com/intent/post?text=${encodeURIComponent(text(on))}&url=${encodeURIComponent(url)}`;
  $("share").innerHTML = `${speech ? `<label><input type="checkbox" ${keep ? "checked" : ""}>口説き文句も載せる（話した内容が入ることがあります）</label>` : ""}<a class="btn x" target="_blank" rel="noopener" href="${link(keep)}">Xで報告する</a><button class="btn" type="button" data-room>友だちと指名会議を開く</button><button class="btn" data-close>答えを変えて、もう一度</button>`;
  $("share").querySelector("input")?.addEventListener("change", (e) => { $("share").querySelector("a")!.href = link((e.target as HTMLInputElement).checked); });
}

/* ---- グループ版 ---- */
/** 部屋の端末側の控え。token と、口説き文句を書くときに送る自分の答え */
const roomSaved = (room: string) => { try { return JSON.parse(localStorage.getItem(`kd:room:${room}`) ?? "null") as { token: string; me: string | null; name?: string; taps?: Record<string, string>; text?: string } | null; } catch { return null; } };
/** 部屋に答えを出す（room）、答えを持って部屋を作る（"new"）、名前だけで部屋を作る（"empty"）。
 *  部屋にすでに名前がある人（作った人、答え直す人）には、名前を聞かずにそのまま出す */
function nameForm(room: string | "new" | "empty") {
  const join = room !== "new" && room !== "empty", saved = join ? roomSaved(room) : null, withAnswers = room !== "empty";
  if (!stage.open) { stage.showModal(); document.body.style.overflow = "hidden"; }
  stage.classList.remove("d3s"); hall?.grab(null); stage.scrollTop = 0;
  const send = async (nick: string, fail: (m: string) => void) => {
    try {
      const r = await fetch(join ? `/api/rooms/${room}/answer` : "/api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: nick, token: saved?.token, ...(withAnswers ? { taps, text: told() } : {}) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (nick) localStorage.setItem("kd:name", nick);
      localStorage.setItem(`kd:room:${j.room}`, JSON.stringify({ token: j.token, me: j.me, name: j.name, ...(withAnswers ? { taps, text: told() } : {}) }));
      location.href = `/g/${j.room}`;
    } catch (x) { fail((x as Error).message || "通信が切れました。もう一度どうぞ。"); }
  };
  if (saved?.name) {
    stageIn.innerHTML = `<div class="call"><div class="sign" id="call" tabindex="-1">${esc(saved.name)}さんの答えを<b>部屋に出しています</b></div><div class="lamps" role="status" aria-label="採点中"><i></i><i></i><i></i></div></div>`;
    $("call").focus({ preventScroll: true });
    return send("", (m) => { stageIn.innerHTML = `<div class="call"><p id="call" tabindex="-1">${esc(m)}</p><button class="btn" data-close>もどる</button></div>`; $("call").focus({ preventScroll: true }); });
  }
  const last = localStorage.getItem("kd:name") ?? "", label = join ? "部屋に答えを出す" : "部屋を作る";
  stageIn.innerHTML = `<form class="res naming" id="naming"><p class="sub">${join ? "部屋に答えを出します" : "友だちと指名会議を開きます"}</p><h2 id="call" tabindex="-1">部屋で使う名前</h2>
<label for="nick">ほかの参加者に見えます。本名でなくてかまいません（8文字まで）</label><input id="nick" maxlength="8" autocomplete="nickname" required value="${esc(last)}">
<p class="small">${room === "empty" ? "部屋を作ったら、友だちにリンクを送ってから、自分も答えてください。" : room === "new" ? "いまの答えで、あなたが最初の席に座ります。" : ""}部屋には名前、選んだ答え、40台との相性、結果、あなたへの口説き文句を保存し、7日で消します。書いた文章はこの端末にだけ残します。</p>
<p id="nick-err" class="small" role="alert"></p><div class="share"><button class="btn x" type="submit">${label}</button><button class="btn" type="button" data-close>もどる</button></div></form>`;
  $("nick").focus();
  $("naming").addEventListener("submit", (e) => {
    e.preventDefault();
    const nick = $<HTMLInputElement>("nick").value.trim(), btn = stageIn.querySelector<HTMLButtonElement>("[type=submit]")!;
    if (!nick) return;
    btn.disabled = true; btn.textContent = withAnswers ? "40台が採点しています…" : "部屋を作っています…";
    send(nick, (m) => { $("nick-err").textContent = m; btn.disabled = false; btn.textContent = label; });
  });
}
if (joinRoom) $("host").hidden = true;
$("host").addEventListener("click", () => nameForm("empty"));
if (joinRoom) {
  const old = roomSaved(joinRoom);
  fetch(`/api/rooms/${joinRoom}`, { headers: old ? { "x-room-token": old.token } : {} }).then(async (r) => {
    $("friend").hidden = false;
    if (!r.ok) { $("friend").textContent = "部屋が見つかりません。作ってから7日たつと消えます。1人で会議を開くこともできます。"; return; }
    const v = await r.json();
    if (v.status === "done") { location.replace(`/g/${joinRoom}`); return; }
    $("friend").textContent = v.isHost && !v.me ? "あなたの部屋です。答え終わったら「部屋に答えを出す」を押してください。" : `${v.host}さんの部屋の指名会議に${v.me ? "答え直して" : "参加して"}います。答え終わったら「部屋に答えを出す」を押してください。`;
  }).catch(() => {});
  document.querySelector(".privacy")!.textContent = "選んだ内容と書いた内容は、Microsoft Azure上のAIに送って判定に使います。部屋には名前、選んだ答え、相性、結果、口説き文句を保存し、7日で消します。書いた文章はこの端末にだけ残します。";
}

/* ---- 3Dの会場（背景）。選んだ人にだけ three.js を読み込む。道路の帯が会場をのぞく窓になり、いまの1位が回転台に載る ---- */
type StageMod = typeof import("./stage3d");
const gl = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
const view3d = $<HTMLButtonElement>("view3d"), road = $("road");
const idle = [...CARS].sort(() => Math.random() - 0.5).slice(0, 4).map((c) => c.id);
let hall: import("./stage3d").Stage | null = null, hallLoading = false, ranked: string[] = [], allOut = false;
function hallState(): import("./stage3d").StageState {
  const name = (id: string) => CAR_BY_ID.get(id)!.name;
  if (allOut) return { parked: {}, waiting: {}, pool: [], passed: [], cue: { kind: "lineup", title: "いまの条件に合うクルマがいません", big: "全車、見送り", sub: "答えを変えると戻ってきます", note: "", lines: [], hero: null, pic: null, who: [] } };
  const top = ranked.length ? ranked : idle, [hero, ...rest] = top;
  const cue = ranked.length
    ? { kind: "lineup" as const, title: "いまの相性 1位", big: name(hero!), sub: rest.map((id, k) => `${k + 2}位 ${name(id)}`).join("　"), note: "", lines: [], hero: hero!, pic: hero!, who: [] }
    : { kind: "lineup" as const, title: "40台が、あなたの話を待っています", big: "クルマドラフト会議", sub: "答えるたびに、相性のいい1台が回転台に上がります", note: "", lines: [], hero: hero!, pic: null, who: [] };
  return { parked: {}, waiting: {}, pool: rest, passed: [], cue };
}
/** 1人版の指名会議も、3Dのときは会場で見せる。結果の画面は透かし、上の空き（#gap3s）を会場の窓にする */
const d3s = () => stage.classList.contains("d3s");
const gap = () => (d3s() ? `<div class="gap3s" id="gap3s" aria-hidden="true"></div>` : ""); // 指でなぞると、会場を見回せる
const lineupPool = () => [...new Set([...ranked, ...idle])].slice(0, 6);
function hallRound() {
  if (!hall) return;
  stage.classList.add("d3s");
  hall.apply({ parked: {}, waiting: {}, pool: lineupPool(), passed: [], cue: { kind: "round", title: "第1巡選択希望オーナー", big: "あなた", sub: "40台が協議しています", note: "", lines: [], hero: null, pic: null, who: [] } }, true);
}
function hallVerdict(m: Result) {
  if (!hall || !d3s()) return;
  const car = !m.offtopic && !m.blocked && !m.none ? CAR_BY_ID.get(m.car.id) : undefined;
  const cue: import("./stage3d").StageCue = car
    ? { kind: "won", title: `${m.split ? "決選投票の末、" : ""}第1巡 交渉権獲得`, big: car.name, sub: `${car.maker}　買い方は「${BUY_LABEL[m.buy]}」`, note: "", lines: [], hero: car.id, pic: car.id, who: [] }
    : { kind: "lineup", title: "協議の結果", big: m.offtopic ? "全車、首をかしげています" : m.blocked ? "条件に合うクルマなし" : "全車、指名見送り", sub: "", note: "", lines: [], hero: null, pic: null, who: [] };
  hall.grab(document.getElementById("gap3s"));
  hall.apply({ parked: {}, waiting: {}, pool: car ? m.others.map((o) => o.id).filter((id) => id !== car.id) : lineupPool(), passed: [], cue }, true);
}
function toHall(top: string[], none = false) { ranked = top; allOut = none; hall?.apply(hallState(), true); }
function label() { view3d.textContent = hallLoading ? "読み込み中…" : hall ? "ふつうの画面にもどす" : "3Dの会場で答える"; }
async function hallOn() {
  if (hall || hallLoading) return;
  hallLoading = true; label();
  // 読み込みを待たずに会場の枠に切り替える。あとから画面の並びがずれないように
  const host = document.createElement("div"); host.id = "hall3d"; document.body.prepend(host); document.body.classList.add("d3h");
  try {
    const url = "/stage3d.js", mod = (await import(url)) as StageMod;
    if (!want3d() || !host.isConnected) return; // 読み込み中に戻された
    hall = mod.createStage(host, [], calm, { window: () => (stage.open && document.getElementById("gap3s")) || road, maxFps: 30 });
    hall.apply(hallState(), false); hall.suspend(stage.open);
  } catch { localStorage.setItem("kd:hall", "2d"); hallOff(); } finally { hallLoading = false; label(); }
}
/** はじめから3Dで見せる。「ふつうの画面にもどす」を押した人と、通信量を減らす設定の人だけ2Dにする */
const want3d = () => { const v = localStorage.getItem("kd:hall"); return v === "3d" || (v !== "2d" && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData); };
function hallOff() { hall?.dispose(); hall = null; document.getElementById("hall3d")?.remove(); document.body.classList.remove("d3h"); label(); }
if (gl) {
  view3d.hidden = false; label();
  view3d.addEventListener("click", () => { const on = !hall && !hallLoading; localStorage.setItem("kd:hall", on ? "3d" : "2d"); if (on) void hallOn(); else hallOff(); });
  if (want3d()) void hallOn();
  // 結果の画面で会場を隠しているあいだ（部屋を作るときなど）は、会場を描かない
  new MutationObserver(() => hall?.suspend(stage.open && !d3s())).observe(stage, { attributes: true, attributeFilter: ["open", "class"] });
}

/* ---- はじめの表示 ---- */
$("assume").innerHTML = ASSUMPTIONS.map((a) => `<li>${a}</li>`).join("");
const from = document.body.dataset.shared, friendCar = from ? CAR_BY_ID.get(from) : undefined;
if (from) { $("friend").hidden = false; $("friend").textContent = friendCar ? `この人は、${friendCar.maker} ${friendCar.name}から1位指名されました。あなたは？` : "この人は、40台全員に指名を見送られました。あなたは？"; }
fetch("/api/top").then((r) => r.json()).then((t: { total: number; cars: { id: string; n: number }[] }) => {
  const top = t.cars.filter((c) => CAR_BY_ID.has(c.id)).slice(0, 3);
  if (t.total >= 30 && top.length) $("toplist").textContent = `これまでに${t.total.toLocaleString()}回の会議を開きました。指名が多いのは、${top.map((c) => CAR_BY_ID.get(c.id)!.name).join("、")}です。`;
}).catch(() => {});
askBy(CARS[Math.floor(Math.random() * CARS.length)]!.id); ask();
