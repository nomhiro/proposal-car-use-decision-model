// 管理用の記録ページ（/admin#鍵）。鍵は URL の # の後ろにだけ置き、サーバーへは Authorization ヘッダーで送る（# の後ろはアクセスログやリファラーに残らない）
import { CAR_BY_ID, NO_DRAFT } from "../src/shared/cars";
import { BUY_LABEL, BUYS } from "../src/shared/money";

interface Stats { today: string; rows: { day: string; k: string; v: number }[]; caps: { scout: number; draft: number; llm: number } }
const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n: number) => n.toLocaleString("ja-JP");
const carName = (id: string) => (id === NO_DRAFT ? "全車、指名見送り" : CAR_BY_ID.get(id) ? `${CAR_BY_ID.get(id)!.maker} ${CAR_BY_ID.get(id)!.name}` : id);
const md = (day: string) => `${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日`;

/** 直近30日の日付（古い順） */
function daysBack(today: string, n: number) {
  const t = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(t - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

function render(s: Stats) {
  const byDay = new Map<string, Map<string, number>>();
  for (const r of s.rows) { if (!byDay.has(r.day)) byDay.set(r.day, new Map()); byDay.get(r.day)!.set(r.k, r.v); }
  const at = (day: string, k: string) => byDay.get(day)?.get(k) ?? 0;
  const sumPrefix = (day: string, p: string) => [...(byDay.get(day) ?? new Map<string, number>())].reduce((t, [k, v]) => t + (k.startsWith(p) ? v : 0), 0);
  // 1人版の指名会議の回数。車の件数（全車見送りを含む）は公開時から、条件に合う車なし・話が分からないは今回から数えている
  const plays = (day: string) => sumPrefix(day, "car:") + at(day, "out:blocked") + at(day, "out:offtopic");
  const days = daysBack(s.today, 30), last7 = days.slice(-7);
  const sum = (ds: string[], f: (d: string) => number) => ds.reduce((t, d) => t + f(d), 0);

  const tiles = [
    { label: "今日の指名会議", value: plays(s.today), sub: "1人版で結果が出た回数" },
    { label: "直近7日の指名会議", value: sum(last7, plays), sub: `1日平均 ${num(Math.round(sum(last7, plays) / 7))}回` },
    { label: "これまでの指名会議", value: plays("all"), sub: "公開してからの合計" },
    { label: "直近7日に作られた部屋", value: sum(last7, (d) => at(d, "room:create")), sub: `部屋での回答 ${num(sum(last7, (d) => at(d, "room:answer")))}回` },
    { label: "今日のLLMの使用", value: at(s.today, "use:llm"), sub: `1日の上限 ${num(s.caps.llm)}回` },
  ];

  // 日ごとの棒グラフ（1系列なので凡例なし。棒に触れると数が出る。数の一覧は下の表）
  const W = 720, H = 200, padL = 36, padB = 24, padT = 8, vals = days.map(plays), max = Math.max(4, ...vals);
  const step = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / step) * step, ticks = [0, top / 2, top];
  const bw = (W - padL) / days.length, y = (v: number) => padT + (H - padT - padB) * (1 - v / top);
  const bars = days.map((d, i) => {
    const x = padL + i * bw, h = y(0) - y(vals[i]!), r = Math.min(4, h / 2);
    const path = h > 0 ? `<path class="bar" d="M${x + 1} ${y(0)} V${y(vals[i]!) + r} q0 -${r} ${r} -${r} H${x + bw - 1 - r} q${r} 0 ${r} ${r} V${y(0)} Z"/>` : "";
    return `<g class="col" data-tip="${md(d)}　${num(vals[i]!)}回"><rect x="${x}" y="${padT}" width="${bw}" height="${H - padT - padB}" fill="transparent"/>${path}${i % 5 === 4 || i === days.length - 1 ? `<text class="axis" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${md(d)}</text>` : ""}</g>`;
  }).join("");
  const grid = ticks.map((t) => `<line class="gridline" x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${padL - 6}" y="${y(t) + 4}" text-anchor="end">${num(t)}</text>`).join("");
  const chart = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="直近30日の、日ごとの指名会議の回数。数は下の表にあります">${grid}${bars}</svg><div id="tip" hidden></div>`;

  // 指名されたクルマ（累計と直近7日）。棒は1色で長さだけを比べる
  const carRows = (get: (k: string) => number, n: number) => {
    const ids = new Set(s.rows.filter((r) => r.k.startsWith("car:")).map((r) => r.k.slice(4)));
    const list = [...ids].map((id) => ({ id, v: get(`car:${id}`) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
    const total = [...ids].reduce((t, id) => t + get(`car:${id}`), 0), m = Math.max(1, ...list.map((x) => x.v));
    if (!list.length) return `<p class="note">まだありません。</p>`;
    return `<table><thead><tr><th>クルマ</th><th class="n">回数</th><th class="n">割合</th><th class="m"><span class="sr">棒</span></th></tr></thead><tbody>${list.map((x) =>
      `<tr><td>${esc(carName(x.id))}</td><td class="n">${num(x.v)}</td><td class="n">${Math.round((x.v / total) * 100)}%</td><td class="m"><span class="meter" style="width:${(x.v / m) * 100}%"></span></td></tr>`).join("")}</tbody></table>`;
  };
  const simple = (items: [string, number][]) => {
    const total = items.reduce((t, [, v]) => t + v, 0), m = Math.max(1, ...items.map(([, v]) => v));
    if (!total) return `<p class="note">まだありません。</p>`;
    return `<table><tbody>${items.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="n">${num(v)}</td><td class="n">${Math.round((v / total) * 100)}%</td><td class="m"><span class="meter" style="width:${(v / m) * 100}%"></span></td></tr>`).join("")}</tbody></table>`;
  };
  const outcome = simple([["1台が指名した", at("all", "out:car")], ["全車、指名見送り", at("all", "out:none")], ["条件に合うクルマなし", at("all", "out:blocked")], ["話が分からず指名できない", at("all", "out:offtopic")]]);
  const buys = simple(BUYS.map((b) => [BUY_LABEL[b], at("all", `buy:${b}`)] as [string, number]).sort((a, b) => b[1] - a[1]));
  const runoff = at("all", "split"), llm = at("all", "by:llm"), tmpl = at("all", "by:template");

  // 表は、記録のある最初の日から（公開前の0の日は並べない）
  const first = days.findIndex((d) => byDay.has(d)), daily = (first < 0 ? [s.today] : days.slice(first)).reverse().map((d) => `<tr><td>${md(d)}</td><td class="n">${num(plays(d))}</td><td class="n">${num(at(d, `car:${NO_DRAFT}`))}</td><td class="n">${num(at(d, "out:blocked"))}</td><td class="n">${num(at(d, "out:offtopic"))}</td><td class="n">${num(at(d, "room:create"))}</td><td class="n">${num(at(d, "room:answer"))}</td><td class="n">${num(at(d, "use:scout"))}</td><td class="n">${num(at(d, "use:draft"))}</td><td class="n">${num(at(d, "use:llm"))}</td></tr>`).join("");

  $("view").innerHTML = `
<section class="tiles">${tiles.map((t) => `<div class="card tile"><p class="label">${t.label}</p><p class="value">${num(t.value)}</p><p class="sub">${t.sub}</p></div>`).join("")}</section>
<section class="card"><h2>日ごとの指名会議の回数（直近30日）</h2><div id="chart">${chart}</div></section>
<div class="two">
  <section class="card"><h2>指名したクルマ（これまで）</h2>${carRows((k) => at("all", k), 15)}</section>
  <section class="card"><h2>指名したクルマ（直近7日）</h2>${carRows((k) => sum(last7, (d) => at(d, k)), 15)}</section>
</div>
<div class="two">
  <section class="card"><h2>結果の内訳</h2>${outcome}<p class="note" style="margin-top:.6rem">決選投票になった回 ${num(runoff)}回。口説き文句はLLMが ${num(llm)}回、ひな形が ${num(tmpl)}回。</p></section>
  <section class="card"><h2>選ばれた買い方</h2>${buys}</section>
</div>
<p class="note">「全車、指名見送り」と指名したクルマは公開した日から、それ以外（結果の内訳、買い方、部屋など）は記録ページを作った日から数えています。</p>
<section class="card"><h2>日ごとの数</h2><div class="scroll"><table><thead><tr><th>日付</th><th class="n">指名会議</th><th class="n">全車見送り</th><th class="n">条件に合う車なし</th><th class="n">話が分からない</th><th class="n">部屋を作成</th><th class="n">部屋で回答</th><th class="n">途中の採点</th><th class="n">指名の判定</th><th class="n">LLM</th></tr></thead><tbody>${daily}</tbody></table></div><p class="note" style="margin-top:.6rem">途中の採点・指名の判定・LLM は、Azure の AI を呼んだ回数です。1日の上限はそれぞれ ${num(s.caps.scout)}回・${num(s.caps.draft)}回・${num(s.caps.llm)}回。</p></section>`;

  // 棒に触れたら、その日の数を出す
  const box = $("chart"), tip = $("tip");
  const show = (e: PointerEvent) => {
    const g = (e.target as Element).closest("g.col"); if (!g) { tip.hidden = true; return; }
    const r = box.getBoundingClientRect(); tip.textContent = g.getAttribute("data-tip"); tip.hidden = false;
    tip.style.left = `${e.clientX - r.left}px`; tip.style.top = `${e.clientY - r.top}px`;
  };
  box.addEventListener("pointermove", show); box.addEventListener("pointerdown", show); // スマホは指で触れたとき
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") tip.hidden = true; }); // 指で触れたときは、離しても出したままにする
}

async function load() {
  const key = new URLSearchParams(location.hash.slice(1)).get("k") ?? location.hash.slice(1);
  if (!key) { $("msg").textContent = "鍵の付いたURL（/admin#k=…）で開いてください。"; return; }
  try {
    const r = await fetch("/api/admin", { headers: { authorization: `Bearer ${key}` }, cache: "no-store" });
    if (!r.ok) { $("msg").textContent = r.status === 429 ? "続けて開きすぎです。1分ほど待ってから開き直してください。" : "鍵が違います。URLを確かめてください。"; return; }
    render((await r.json()) as Stats);
    $("msg").hidden = true; $("view").hidden = false;
  } catch { $("msg").textContent = "読み込めませんでした。通信を確かめて、開き直してください。"; }
}
void load();
