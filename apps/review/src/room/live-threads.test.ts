import {
  bodyFromText,
  mergeThreads,
  parseOrder,
  parseSnapshot,
  saveErrorFor,
  textFromBody,
  threadsFromLiveblocks,
} from './live-threads';

const meta = {
  pageKey: '/',
  anchorKind: 'slice',
  sliceId: 'hero$1',
  sliceType: 'hero',
  xRatio: 0.5,
  yRatio: 0.1,
  pageXRatio: 0.5,
  pageYRatio: 0.05,
  viewportWidth: 1440,
};

describe('[spec 11.3] Liveblocks threads → the sidebar model', () => {
  it('numbers threads oldest first across the room and reads author, text and metadata', () => {
    const list = threadsFromLiveblocks([
      {
        id: 'b',
        createdAt: '2026-12-11T10:01:00Z',
        resolved: true,
        metadata: meta,
        comments: [{ userId: 'boris', body: bodyFromText('second') }],
      },
      {
        id: 'a',
        createdAt: '2026-12-11T10:00:00Z',
        resolved: false,
        metadata: meta,
        comments: [{ userId: 'anna', body: bodyFromText('first') }],
      },
    ]);
    expect(list.map((t) => [t.number, t.id, t.author, t.body, t.resolved])).toEqual([
      [1, 'a', 'anna', 'first', false],
      [2, 'b', 'boris', 'second', true],
    ]);
    expect(list[0]?.metadata).toEqual(meta);
  });
  it('a thread without comments or from an unknown client still maps, as a guest with empty text', () => {
    const [t] = threadsFromLiveblocks([
      { id: 'x', createdAt: new Date(0), resolved: false, metadata: meta, comments: [] },
    ]);
    expect(t).toMatchObject({ author: 'guest', body: '' });
  });
  it('round-trips plain text through the comment body', () => {
    expect(textFromBody(bodyFromText('Swap the stat for a quote'))).toBe(
      'Swap the stat for a quote',
    );
    expect(textFromBody(undefined)).toBe('');
  });
});

describe('[spec 11.6] the server snapshot fills in the threads the SDK list lacks', () => {
  it('keeps every SDK thread and adds snapshot threads the SDK does not know yet', () => {
    const a = {
      id: 'a',
      createdAt: '2026-12-11T10:00:00Z',
      resolved: true,
      metadata: meta,
      comments: [],
    };
    const aOld = { ...a, resolved: false };
    const b = {
      id: 'b',
      createdAt: '2026-12-11T10:01:00Z',
      resolved: false,
      metadata: meta,
      comments: [],
    };
    expect(mergeThreads([a], [aOld, b]).map((t) => [t.id, t.resolved])).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(mergeThreads([], [b])).toEqual([b]);
  });
});

describe('[spec 11.3] data from other clients is validated, not trusted', () => {
  it('drops a malformed snapshot thread and keeps the well-formed ones', () => {
    const good = {
      id: 'a',
      createdAt: '2026-12-11T10:00:00Z',
      resolved: false,
      metadata: meta,
      comments: [{ userId: 'anna', body: bodyFromText('x') }],
    };
    expect(parseSnapshot({ data: [good, { id: 'b' }, 'junk'] }).map((t) => t.id)).toEqual(['a']);
    expect(parseSnapshot({ data: 'nope' })).toEqual([]);
    expect(parseSnapshot(null)).toEqual([]);
  });
  it('accepts only a list of ids as a simulated order', () => {
    expect(parseOrder(['hero$1', 'mixed$2'])).toEqual(['hero$1', 'mixed$2']);
    expect(parseOrder('hero$1')).toBeNull();
    expect(parseOrder([1, 2])).toBeNull();
    expect(parseOrder(undefined)).toBeNull();
  });
});

describe('[spec 12.1] a failed thread creation', () => {
  it('maps CREATE_THREAD_ERROR to the quota text and ignores other errors', () => {
    expect(saveErrorFor({ context: { type: 'CREATE_THREAD_ERROR' } })).toBe(
      'The demo’s monthly comment quota is used up; presence still works',
    );
    expect(saveErrorFor({ context: { type: 'ROOM_CONNECTION_ERROR' } })).toBeNull();
  });
});
