// 予算の選択肢だけを変えたので、その1問だけ聞き直すための用紙 npx tsx eval/persona/budget-q.ts <フォルダー>
import { readFileSync, writeFileSync } from "node:fs"; import { SLOT_BY_ID } from "../../src/shared/slots"; import type { Row } from "./run";
const rows = JSON.parse(readFileSync(new URL("./personas.json", import.meta.url), "utf8")) as Row[], s = SLOT_BY_ID.get("budget")!;
writeFileSync(`${process.argv[2]}/budget-q.json`, JSON.stringify({ question: s.ask + "？", options: s.options.map((o) => ({ id: o.id, label: o.label })), people: rows.map((r) => ({ id: r.id, age: r.persona.age, household: r.persona.household, job: r.persona.job, money: r.persona.money })) }, null, 1));
