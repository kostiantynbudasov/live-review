/**
 * Shared pieces of the message catalogue (SPEC §8.3): the protocol version, bounded primitives,
 * the anchor and the slice descriptor. Arrays and strings are bounded everywhere so a hostile
 * frame cannot make the other side allocate without limit (SPEC §8.1).
 */
import { z } from 'zod/mini';

/** Integer major version. Changing or removing a field bumps it; adding optional fields does not. */
export const PROTOCOL = 1;

export const id = z.string().check(z.minLength(1), z.maxLength(200));
export const label = z.string().check(z.maxLength(120));
export const ratio = z.number().check(z.gte(0), z.lte(1));
export const color = z.string().check(z.regex(/^#[0-9a-f]{6}$/i));

export const anchorSchema = z.union([
  z.object({ kind: z.literal('slice'), sliceId: id, xRatio: ratio, yRatio: ratio }),
  z.object({ kind: z.literal('page'), xRatio: ratio, yRatio: ratio }),
]);
export type Anchor = z.infer<typeof anchorSchema>;
export type SliceAnchor = Extract<Anchor, { kind: 'slice' }>;

export const modeSchema = z.literal(['browse', 'comment']);
export type Mode = z.infer<typeof modeSchema>;
