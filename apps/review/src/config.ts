/** Origins and defaults that make the one-value setup possible (SPEC §5.3, §14.2). */
export const SITE_ORIGIN: string = import.meta.env.VITE_SITE_ORIGIN ?? 'http://localhost:3000';
export const SUPPORTED_PROTOCOLS = [1];
export const HANDSHAKE_TIMEOUT_MS = 6000;

export { GUEST, USERS, isUserId, userInfo, type UserId } from './users';
