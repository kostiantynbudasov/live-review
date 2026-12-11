import { isRoomId, newRoomId } from './room-id';

describe('[spec 11.1] room ids', () => {
  it('generates ids that match the server-side regex and differ between calls', () => {
    const a = newRoomId();
    const b = newRoomId();
    expect(isRoomId(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(a).toHaveLength('lr-demo:'.length + 16);
  });
  it('rejects anything else', () => {
    expect(isRoomId('lr-demo:SHOUTING1234567')).toBe(false);
    expect(isRoomId('lr-demo:abc')).toBe(false);
    expect(isRoomId(null)).toBe(false);
    expect(isRoomId('lr-demo:' + 'a'.repeat(16))).toBe(true);
  });
});
