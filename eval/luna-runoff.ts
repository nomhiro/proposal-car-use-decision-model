// 決選投票を luna に任せたときに、effort low で動くかを確かめる
import { runoff } from "../src/shared/llm";
import { toState } from "../src/shared/draft";
import { CAR_BY_ID } from "../src/shared/cars";
import { luna } from "./env";
const p = { taps: { people: "four", use: "kids" }, text: "小学生の息子の少年野球の送迎。親がひざを悪くして乗り降りがつらそう。" };
const cars = ["sienta", "freed", "roomy", "nbox", "spacia"].map((id) => CAR_BY_ID.get(id)!);
for (const effort of ["low", "none"] as const) { const t = Date.now(); const r = await runoff({ ...luna, effort }, toState(p), cars); console.log(effort, r.id, Date.now() - t, "ms"); }
