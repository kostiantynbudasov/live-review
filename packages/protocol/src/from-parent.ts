/** Messages the review app sends to the overlay (SPEC §8.5). */
import { z } from 'zod/mini';
import { anchorSchema, color, id, label, modeSchema, PROTOCOL } from './common';
import { parseMessage, type OnInvalid, type Parsed } from './parse';

export const ackSchema = z.object({
  type: z.literal('lr:ack'),
  protocol: z.literal(PROTOCOL),
  mode: modeSchema,
  uiScale: z.number().check(z.gt(0)),
  /** Ask the overlay for `lr:debug-stats` (the review URL had `?lr-debug=1`). */
  debug: z.optional(z.boolean()),
});
export const setModeSchema = z.object({ type: z.literal('lr:set-mode'), mode: modeSchema });
export const setUiScaleSchema = z.object({
  type: z.literal('lr:set-ui-scale'),
  uiScale: z.number().check(z.gt(0)),
});
export const pinSchema = z.object({
  threadId: id,
  anchor: anchorSchema,
  /** Accessible name, e.g. "Thread 1 by Anna". */
  label,
  /** What the pin shows, e.g. "A1" (author initial + thread number); ≤ 4 chars. */
  badge: z.optional(z.string().check(z.maxLength(4))),
  color,
  resolved: z.boolean(),
  selected: z.boolean(),
});
export type Pin = z.infer<typeof pinSchema>;
export const setPinsSchema = z.object({
  type: z.literal('lr:set-pins'),
  pins: z.array(pinSchema).check(z.maxLength(500)),
});
export const setDraftPinSchema = z.object({
  type: z.literal('lr:set-draft-pin'),
  draft: z.nullable(z.object({ anchor: anchorSchema, color })),
});
export const peerSchema = z.object({
  connectionId: z.number(),
  name: label,
  color,
  cursor: z.nullable(anchorSchema),
  selectedSliceId: z.nullable(id),
  /** True while the connection is reconnecting; the overlay fades the cursor and says "(stale)". */
  stale: z.optional(z.boolean()),
});
export type Peer = z.infer<typeof peerSchema>;
export const setPeersSchema = z.object({
  type: z.literal('lr:set-peers'),
  peers: z.array(peerSchema).check(z.maxLength(20)),
});
export const scrollToSchema = z.object({
  type: z.literal('lr:scroll-to'),
  target: z.union([
    z.object({ kind: z.literal('thread'), threadId: id }),
    z.object({ kind: z.literal('slice'), sliceId: id }),
  ]),
});
export const demoSetOrderSchema = z.object({
  type: z.literal('lr:demo-set-order'),
  sliceIds: z.nullable(z.array(id).check(z.maxLength(200))),
});
/** The review app's selection, so the overlay draws the 2 px outline for sidebar/HUD selections too. */
export const setSelectionSchema = z.object({
  type: z.literal('lr:set-selection'),
  sliceId: z.nullable(id),
  color,
});

/** Sent when the iframe fired `load` while already connected: is the acked overlay still this document's? */
export const pingSchema = z.object({ type: z.literal('lr:ping') });

export const fromParentSchemas = {
  'lr:ping': pingSchema,
  'lr:ack': ackSchema,
  'lr:set-mode': setModeSchema,
  'lr:set-ui-scale': setUiScaleSchema,
  'lr:set-pins': setPinsSchema,
  'lr:set-draft-pin': setDraftPinSchema,
  'lr:set-peers': setPeersSchema,
  'lr:scroll-to': scrollToSchema,
  'lr:demo-set-order': demoSetOrderSchema,
  'lr:set-selection': setSelectionSchema,
} as const;
export type FromParent = Parsed<typeof fromParentSchemas>;

/** The overlay's single validation point for messages from the review app. */
export function parseFromParent(data: unknown, onInvalid?: OnInvalid): FromParent | undefined {
  return parseMessage(fromParentSchemas, data, onInvalid);
}
