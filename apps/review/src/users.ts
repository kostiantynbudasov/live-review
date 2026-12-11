/** The two fake users (SPEC §11.2). One table for the auth handler, `resolveUsers` and the UI. */
export const USERS = {
  anna: { id: 'anna', name: 'Anna', color: '#d9480f', avatar: 'A' },
  boris: { id: 'boris', name: 'Boris', color: '#1c7ed6', avatar: 'B' },
} as const;
export type UserId = keyof typeof USERS;

export function isUserId(value: string | null | undefined): value is UserId {
  return value === 'anna' || value === 'boris';
}

export const GUEST = { id: 'guest', name: 'Guest', color: '#6b7280', avatar: '?' } as const;

/** Name, colour and avatar for any user id a thread may carry. */
export function userInfo(id: string): { id: string; name: string; color: string; avatar: string } {
  return isUserId(id) ? USERS[id] : GUEST;
}
