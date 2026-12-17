import { createHash } from "node:crypto"; import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = new URL("../out/memo/", import.meta.url); mkdirSync(dir, { recursive: true });
/** 同じ問い合わせは2回しない。429 は待ってやり直す。実験の費用と、本番と共用の枠を節約するため */
export async function memo<T>(key: unknown, f: () => Promise<T>): Promise<T> {
  const p = new URL(createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 32) + ".json", dir);
  if (existsSync(p)) return JSON.parse(readFileSync(p, "utf8")) as T;
  for (let i = 0; ; i++) try { const v = await f(); writeFileSync(p, JSON.stringify(v)); return v; } catch (e) { if (i >= 9) throw e; await new Promise((r) => setTimeout(r, 3000 + Math.random() * 6000 * (i + 1))); }
}
