import { execFileSync } from "node:child_process";
/** キーは環境変数、なければ az から取る。ファイルには残さない */
const az = () => execFileSync("az", ["cognitiveservices", "account", "keys", "list", "-n", "aif-kuruma-draft-jpe", "-g", "rg-kuruma-draft", "--query", "key1", "-o", "tsv"], { shell: true }).toString().trim();
const key = process.env.DECISION_KEY ?? az();
const ep = process.env.DECISION_ENDPOINT ?? "https://aif-kuruma-draft-jpe.cognitiveservices.azure.com";
export const decisionCfg = { endpoint: ep, key, deployment: "decision11" };
export const luna = { endpoint: ep.replace("cognitiveservices", "openai"), key, deployment: "gpt-6-luna", effort: "none" as const };
export const sol = { ...luna, deployment: "gpt-6.2-sol", effort: "medium" as const };
export async function pool<T, R>(xs: T[], n: number, f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length) { const k = i++; for (let t = 0; ; t++) try { out[k] = await f(xs[k]!, k); break; } catch (e) { console.error(`#${k} 再試行 ${String(e).slice(0, 160)}`); if (t >= 4) throw e; await new Promise((r) => setTimeout(r, 4000 * 2 ** t)); } } }));
  return out;
}
