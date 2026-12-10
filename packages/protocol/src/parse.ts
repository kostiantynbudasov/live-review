/**
 * One validation point per direction (SPEC §8.1, AGENTS.md rule 2). Unknown `type`s are ignored
 * silently (forward compatibility); a known type that fails validation is dropped and reported,
 * never answered, so a hostile frame gets no oracle.
 *
 * Messages are picked by their `type` from a map of object schemas rather than through
 * `z.discriminatedUnion`: the result is the same, and the overlay bundle is smaller.
 */

/** Called when a message of a known type fails validation (dev warns once, prod counts). */
export type OnInvalid = (type: string, issue: string) => void;

interface Issue {
  path: PropertyKey[];
  message: string;
}
export interface MessageSchema<T> {
  safeParse(
    data: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: Issue[] } };
}
export type SchemaMap = Record<string, MessageSchema<unknown>>;
export type Parsed<M extends SchemaMap> = M[keyof M] extends MessageSchema<infer T> ? T : never;

function typeOf(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const t = (data as { type?: unknown }).type;
  return typeof t === 'string' && t.startsWith('lr:') ? t : null;
}

export function parseMessage<M extends SchemaMap>(
  schemas: M,
  data: unknown,
  onInvalid?: OnInvalid,
): Parsed<M> | undefined {
  const type = typeOf(data);
  const schema =
    type === null ? undefined : Object.hasOwn(schemas, type) ? schemas[type] : undefined;
  if (!schema) return undefined;
  const result = schema.safeParse(data);
  if (result.success) return result.data as Parsed<M>;
  const first = result.error.issues[0];
  onInvalid?.(type as string, first ? `${first.path.join('.')}: ${first.message}` : 'invalid');
  return undefined;
}
