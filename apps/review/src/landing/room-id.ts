/** `lr-demo:` + 16 base32 chars from `crypto.getRandomValues`: 80 bits, the URL is the capability (SPEC §11.1). */
export const ROOM_ID = /^lr-demo:[a-z2-7]{16}$/;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';

export function newRoomId(
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  const bytes = random(16);
  let id = 'lr-demo:';
  for (const b of bytes) id += ALPHABET[b % 32];
  return id;
}

export function isRoomId(value: string | null | undefined): value is string {
  return typeof value === 'string' && ROOM_ID.test(value);
}
