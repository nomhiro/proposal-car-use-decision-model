import { DurableObject } from "cloudflare:workers";
/** 1日の利用上限と、指名されたクルマの件数だけを数える。利用者が書いた文章は一切持たない */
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
  record(car: string) {
    for (const day of [this.day(), "all"])
      this.ctx.storage.sql.exec("INSERT INTO n VALUES (?, ?, 1) ON CONFLICT (day, k) DO UPDATE SET v = v + 1", day, `car:${car}`);
  }
  top(): { total: number; cars: { id: string; n: number }[] } {
    const rows = this.ctx.storage.sql.exec<{ k: string; v: number }>("SELECT k, v FROM n WHERE day = 'all' AND k LIKE 'car:%' ORDER BY v DESC").toArray();
    return { total: rows.reduce((t, r) => t + r.v, 0), cars: rows.slice(0, 5).map((r) => ({ id: r.k.slice(4), n: r.v })) };
  }
}
