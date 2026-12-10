/** Messages the overlay sends to the review app (SPEC §8.4). */
import { z } from 'zod/mini';
import { anchorSchema, id } from './common';

const href = z.url().check(z.maxLength(2048));

export const sliceStatusSchema = z.literal(['visible', 'hidden', 'unlocatable']);
export const positioningSchema = z.literal(['flow', 'sticky', 'fixed']);
export const sliceInfoSchema = z.object({
  sliceId: id,
  sliceType: id,
  variation: z.optional(z.string().check(z.maxLength(200))),
  index: z.number().check(z.gte(0)),
  status: sliceStatusSchema,
  positioning: positioningSchema,
  via: z.literal(['attribute', 'markers']),
  /** How many times the same instance id is rendered on the page (SPEC §10.6). Absent means 1. */
  duplicates: z.optional(z.number().check(z.gte(1))),
});
export type SliceInfo = z.infer<typeof sliceInfoSchema>;
export type SliceStatus = z.infer<typeof sliceStatusSchema>;
export type Positioning = z.infer<typeof positioningSchema>;

import { parseMessage, type OnInvalid, type Parsed } from './parse';

export const readySchema = z.object({
  type: z.literal('lr:ready'),
  protocol: z.number().check(z.gte(1)),
  build: z.string().check(z.maxLength(64)),
  href,
});
export const slicesSchema = z.object({
  type: z.literal('lr:slices'),
  href,
  settled: z.boolean(),
  slices: z.array(sliceInfoSchema).check(z.maxLength(200)),
});
export const locationSchema = z.object({
  type: z.literal('lr:location'),
  href,
  title: z.string().check(z.maxLength(300)),
});
export const pointerSchema = z.object({
  type: z.literal('lr:pointer'),
  anchor: z.nullable(anchorSchema),
});
export const selectSliceSchema = z.object({
  type: z.literal('lr:select-slice'),
  sliceId: z.nullable(id),
});
export const placePinSchema = z.object({
  type: z.literal('lr:place-pin'),
  anchor: anchorSchema,
  sliceType: z.optional(id),
  /** The iframe's layout width when the pin was placed, for the "placed at 1440 px" note (SPEC §10.6). */
  viewportWidth: z.optional(z.number().check(z.gte(1))),
});
export const pinClickedSchema = z.object({ type: z.literal('lr:pin-clicked'), threadId: id });
export const shortcutSchema = z.object({
  type: z.literal('lr:shortcut'),
  key: z.literal(['c', 'Escape']),
});
/** Debug HUD numbers; sent only when the ack asked for them (SPEC §9.8, §8.4). */
export const debugStatsSchema = z.object({
  type: z.literal('lr:debug-stats'),
  msPerFrame: z.number().check(z.gte(0)),
  frames: z.number().check(z.gte(0)),
  invalid: z.number().check(z.gte(0)),
});

/** Reply to `lr:ping`; only an acked overlay answers. */
export const pongSchema = z.object({ type: z.literal('lr:pong') });

export const fromOverlaySchemas = {
  'lr:pong': pongSchema,
  'lr:ready': readySchema,
  'lr:slices': slicesSchema,
  'lr:location': locationSchema,
  'lr:pointer': pointerSchema,
  'lr:select-slice': selectSliceSchema,
  'lr:place-pin': placePinSchema,
  'lr:pin-clicked': pinClickedSchema,
  'lr:shortcut': shortcutSchema,
  'lr:debug-stats': debugStatsSchema,
} as const;
export type FromOverlay = Parsed<typeof fromOverlaySchemas>;

/** The review app's single validation point for messages from the overlay. */
export function parseFromOverlay(data: unknown, onInvalid?: OnInvalid): FromOverlay | undefined {
  return parseMessage(fromOverlaySchemas, data, onInvalid);
}
