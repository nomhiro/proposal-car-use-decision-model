import { DurableObject } from "cloudflare:workers";
import { CARS } from "../shared/cars";
import { lock, MAX_SEATS, publicView, ROOM_TTL, type Locked, type RoomView, type Seat } from "../shared/room";
import type { Speech } from "../shared/llm";
import type { Buy } from "../shared/money";

/** 1部屋に1つ。持つのは名前、選んだ答え（slots）、相性の一覧、結果だけ。書いた文章は持たない。7日で全部消す */
interface Stored { status: "open" | "done"; host: string; seats: (Seat & { token: string; slots: Record<string, string> })[]; result: Locked | null }
export interface Pitch { buy: Buy; speech: Speech; by: "llm" | "template" }
const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const randomId = (n: number) => { const a = "abcdefghijkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((x) => a[x % a.length]).join(""); };
export const newToken = () => randomId(32);

export class Room extends DurableObject<Env> {
  private async load() { return (await this.ctx.storage.get<Stored>("room")) ?? null; }
  private async save(r: Stored) { await this.ctx.storage.put("room", r); }
  private async who(r: Stored, token: string | null) { if (!token) return null; const h = await hash(token); return r.seats.find((s) => s.token === h) ?? null; }

  /** 新しい部屋を作り、作った人を最初の参加者にする。同じ名前の部屋がすでにあれば false */
  async create(seat: Seat, slots: Record<string, string>, token: string): Promise<boolean> {
    if (await this.load()) return false;
    await this.save({ status: "open", host: seat.id, seats: [{ ...seat, slots, token: await hash(token) }], result: null });
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL);
    return true;
  }
  /** 答えを出す。token が参加者のものなら答えを差し替える */
  async answer(seat: Seat, slots: Record<string, string>, token: string): Promise<{ ok: true; me: string } | { ok: false; error: string }> {
    const r = await this.load();
    if (!r) return { ok: false, error: "部屋が見つかりません。期限が切れたかもしれません。" };
    if (r.status !== "open") return { ok: false, error: "この部屋の会議はもう終わりました。" };
    const mine = await this.who(r, token);
    if (mine) { Object.assign(mine, { ...seat, id: mine.id, slots }); await this.save(r); return { ok: true, me: mine.id }; }
    if (r.seats.length >= MAX_SEATS) return { ok: false, error: `この部屋は${MAX_SEATS}人で満員です。` };
    if (r.seats.some((s) => s.name === seat.name)) return { ok: false, error: "同じ名前の人がいます。少し変えてください。" };
    r.seats.push({ ...seat, slots, token: await hash(token) });
    await this.save(r);
    return { ok: true, me: seat.id };
  }
  async view(token: string | null): Promise<RoomView | null> {
    const r = await this.load();
    return r ? publicView(r, (await this.who(r, token))?.id ?? null) : null;
  }
  /** 主催者が締め切る。答えた人だけで会議を開き、結果を保存する */
  async start(token: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const r = await this.load();
    if (!r) return { ok: false, error: "部屋が見つかりません。" };
    if ((await this.who(r, token))?.id !== r.host) return { ok: false, error: "会議を開けるのは、部屋を作った人だけです。" };
    if (r.status === "done") return { ok: true };
    if (r.seats.length < 2) return { ok: false, error: "2人以上が答えると、会議を開けます。" };
    r.result = lock(r.seats, crypto.getRandomValues(new Uint32Array(1))[0]!, CARS);
    r.status = "done";
    await this.save(r);
    return { ok: true };
  }
  /** 口説き文句を書くための、本人の交渉権と答え。本人の token でしか取れない */
  async mine(token: string): Promise<{ car: string | null; slots: Record<string, string>; pitch: Pitch | null } | null> {
    const r = await this.load(), s = r && (await this.who(r, token));
    if (!r || !s || !r.result) return null;
    return { car: r.result.picks.find((p) => p.member === s.id)?.car ?? null, slots: s.slots, pitch: (await this.ctx.storage.get<Pitch>(`pitch:${s.id}`)) ?? null };
  }
  async keepPitch(token: string, p: Pitch) { const r = await this.load(), s = r && (await this.who(r, token)); if (s) await this.ctx.storage.put(`pitch:${s.id}`, p); }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
export const roomId = () => randomId(10);
