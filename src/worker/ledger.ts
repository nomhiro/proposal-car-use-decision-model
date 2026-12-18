import { DurableObject } from "cloudflare:workers";
/** 1日の利用上限と、指名の結果の件数だけを数える。利用者の答えや書いた文章は一切持たない（数えるのは件数だけ） */
export class Ledger extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS n (day TEXT, k TEXT, v INTEGER NOT NULL, PRIMARY KEY (day, k))");
  }
  private day() { return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); }
  /** 使った分を足し、上限以内なら true */
  take(kind: string, cap: number): boolean {
    const row = this.ctx.storage.sql.exec<{ v: number }>(
      "INSERT INTO n VALUES (?, ?, 1) ON CONFLICT (day, k) DO UPDATE SET v = v + 1 RETURNING v", this.day(), `use:${kind}`).one();
    return row.v <= cap;
  }
  /** 結果の件数を、その日と累計に1つずつ足す（車、買い方、見送りなど。誰の結果かは持たない） */
  count(keys: string[]) {
    for (const k of keys) for (const day of [this.day(), "all"])
      this.ctx.storage.sql.exec("INSERT INTO n VALUES (?, ?, 1) ON CONFLICT (day, k) DO UPDATE SET v = v + 1", day, k);
  }
  /** 管理用。直近 days 日の件数と累計 */
  stats(days: number): { today: string; rows: { day: string; k: string; v: number }[] } {
    const from = new Date(Date.now() + 9 * 3600_000 - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const rows = this.ctx.storage.sql.exec<{ day: string; k: string; v: number }>("SELECT day, k, v FROM n WHERE day >= ? OR day = 'all'", from).toArray();
    return { today: this.day(), rows };
  }
  top(): { total: number; cars: { id: string; n: number }[] } {
    const rows = this.ctx.storage.sql.exec<{ k: string; v: number }>("SELECT k, v FROM n WHERE day = 'all' AND k LIKE 'car:%' ORDER BY v DESC").toArray();
    return { total: rows.reduce((t, r) => t + r.v, 0), cars: rows.slice(0, 5).map((r) => ({ id: r.k.slice(4), n: r.v })) };
  }
}
