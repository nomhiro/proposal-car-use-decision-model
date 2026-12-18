/** 鍵を、一致するまでの時間で中身が分からないように比べる（両方をハッシュにしてから全バイトを比べる） */
export async function sameKey(given: string, key: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, key].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const x = new Uint8Array(a!), y = new Uint8Array(b!);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}
