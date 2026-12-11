import {
  avatarsFor,
  connectionView,
  failureForError,
  failureText,
  LOCAL_MODE_NOTE,
  peersFor,
  toastFor,
  visibleOthers,
  type OtherUser,
} from './presence';

const anna: OtherUser = {
  connectionId: 4,
  id: 'anna',
  info: { name: 'Anna', color: '#d9480f', avatar: 'A' },
  presence: {
    pageKey: '/',
    cursor: { kind: 'slice', sliceId: 'mixed_cards$1', xRatio: 0.4, yRatio: 0.6 },
    selectedSliceId: 'hero$1',
    viewport: 'desktop',
  },
};
const onAbout: OtherUser = {
  ...anna,
  connectionId: 5,
  presence: { ...anna.presence, pageKey: '/about' },
};

describe('[spec 4.3] peers for the overlay', () => {
  it('maps others on the same page to protocol peers and drops other pages', () => {
    expect(peersFor([anna, onAbout], '/', 'connected')).toEqual([
      {
        connectionId: 4,
        name: 'Anna',
        color: '#d9480f',
        cursor: anna.presence.cursor,
        selectedSliceId: 'hero$1',
      },
    ]);
  });
  it('marks every peer stale while this tab is reconnecting (SPEC §11.5)', () => {
    expect(peersFor([anna], '/', 'reconnecting')[0]?.stale).toBe(true);
    expect(peersFor([anna], '/', 'connected')[0]?.stale).toBeUndefined();
  });
  it('caps at 20 peers and names an unknown user Guest', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      ...anna,
      connectionId: i,
      info: undefined,
    }));
    const peers = peersFor(many, '/', 'connected');
    expect(peers).toHaveLength(20);
    expect(peers[0]?.name).toBe('Guest');
    expect(avatarsFor([anna]).map((a) => [a.connectionId, a.avatar])).toEqual([[4, 'A']]);
  });
  it('drops a peer whose presence fails the protocol schema instead of blanking the whole list', () => {
    const bad: OtherUser = {
      ...anna,
      connectionId: 9,
      presence: { ...anna.presence, cursor: { kind: 'page', xRatio: 5, yRatio: 0 } },
    };
    const longId: OtherUser = {
      ...anna,
      connectionId: 10,
      presence: { ...anna.presence, selectedSliceId: 'x'.repeat(500) },
    };
    expect(peersFor([bad, anna, longId], '/', 'connected').map((p) => p.connectionId)).toEqual([4]);
  });
});

describe('[spec 11.5] stale peers', () => {
  it('keeps the last connected peers while reconnecting and shows the live list once connected', () => {
    expect(visibleOthers('reconnecting', [], [anna])).toEqual([anna]);
    expect(visibleOthers('disconnected', [], [anna])).toEqual([anna]);
    expect(visibleOthers('connected', [onAbout], [anna])).toEqual([onAbout]);
  });
});

describe('[spec 11.5] connection texts', () => {
  it('shows the amber bar and disables Send while reconnecting, the red bar with Retry when disconnected', () => {
    expect(connectionView('reconnecting')).toMatchObject({
      bar: { tone: 'amber', retry: false },
      canSend: false,
    });
    expect(connectionView('reconnecting').bar?.text).toMatch(/^Reconnecting…/);
    expect(connectionView('disconnected')).toMatchObject({
      bar: { tone: 'red', retry: true },
      canSend: false,
    });
    expect(connectionView('connected')).toEqual({ bar: null, canSend: true, showPeers: true });
    expect(connectionView('connecting').showPeers).toBe(false);
  });
  it('toasts "Back online" when the connection is restored', () => {
    expect(toastFor('restored')).toBe('Back online');
    expect(toastFor('lost')).toMatch(/lost/i);
  });
});

describe('[spec 12.1] room failures', () => {
  it('maps the Liveblocks "11th connection" error to the room-full state and nothing else', () => {
    expect(failureForError({ context: { type: 'ROOM_CONNECTION_ERROR', code: 4005 } })).toBe(
      'full',
    );
    expect(failureForError({ context: { type: 'ROOM_CONNECTION_ERROR', code: 4001 } })).toBeNull();
    expect(failureForError({ context: { type: 'CREATE_THREAD_ERROR' } })).toBeNull();
  });
  it('names the expired, full and local states with the documented texts', () => {
    expect(failureText('expired')).toEqual({
      title: 'This demo room expired',
      action: 'Start a new room',
    });
    expect(failureText('full').title).toBe('This room is full (10 people). Start a new room.');
    expect(LOCAL_MODE_NOTE).toMatch(/^Local mode/);
    expect(failureText('unknown').action).toBe('Try again');
  });
});
