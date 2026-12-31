const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/core.js');
const { parseEmbedded, readPlaylist, readOwnPlaylists, checkPlan, applyPlan, undoRun } = globalThis.YtSorter;

const row = (listId, id, extra) => ({ playlistVideoRenderer: { videoId: id, setVideoId: `${listId}:${id}`, title: { runs: [{ text: `Title ${id}` }] }, ...extra } });
const option = (id, name) => ({ playlistAddToOptionRenderer: { playlistId: id, title: { simpleText: name } } });

// A tiny fake YouTube with two videos per page.
function fakeYouTube({ lists, names = {}, failAdd = () => false, failRemove = () => false, dropAdd = () => false, unplayable = [] }) {
  const slice = (id, from) => {
    const items = lists[id].slice(from, from + 2).map((v) => row(id, v, { isPlayable: !unplayable.includes(v) }));
    if (from + 2 < lists[id].length) items.push({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { id, from: from + 2 } } } });
    return items;
  };
  const calls = [];
  return {
    lists, names, calls,
    wait: async () => {},
    page: async (id) => ({
      list: { playlistVideoListRenderer: { contents: slice(id, 0) } },
      suggested: [{ playlistVideoRenderer: { videoId: 'suggested' } }],
    }),
    more: async ({ id, from }) => ({ items: slice(id, from) }),
    saveMenu: async () => ({ items: [option('WL', 'Watch later'), ...Object.entries(names).map(([id, n]) => option(id, n))] }),
    create: async (name) => { const id = `PLnew${name}`; lists[id] = []; names[id] = name; calls.push(`create ${name}`); return id; },
    edit: async (listId, a) => {
      if (a.action === 'ACTION_ADD_VIDEO') {
        if (failAdd(a.addedVideoId)) throw new Error('add failed');
        calls.push(`add ${a.addedVideoId}`);
        if (!dropAdd(a.addedVideoId)) lists[listId].push(a.addedVideoId);
      } else {
        const id = a.setVideoId.split(':')[1];
        if (failRemove(id)) throw new Error('remove failed');
        calls.push(`remove ${id}`);
        lists[listId] = lists[listId].filter((v) => v !== id);
      }
    },
  };
}
const planFor = (ids, playlist = { name: 'AI', id: null }) => ({ playlists: [playlist], videos: ids.map((id) => ({ id, playlist: playlist.name })) });
// Keeps the history the way the panel does: one entry per video.
const run = async (yt, plan) => {
  const log = [];
  const history = {};
  await applyPlan(yt, plan, { log: (e) => log.push(e), record: (e) => { history[e.id] = { ...history[e.id], ...e }; } });
  return { log, history };
};
const undo = async (yt, history) => { const done = []; await undoRun(yt, Object.values(history), { undone: (id) => done.push(id) }); return done; };

test('reads page data even when a description contains "});"', () => {
  const html = '<script>var ytInitialPlayerResponse = {"d":"f(() => {});"};var x=1;</script>';
  assert.deepEqual(parseEmbedded(html, 'ytInitialPlayerResponse'), { d: 'f(() => {});' });
  assert.throws(() => parseEmbedded('<html>', 'ytInitialData'), /layout may have changed/);
});

test('reads every page and ignores suggested videos', async () => {
  const videos = await readPlaylist(fakeYouTube({ lists: { WL: ['a', 'b', 'c', 'd', 'e'] } }), 'WL');
  assert.deepEqual(videos.map((v) => v.id), ['a', 'b', 'c', 'd', 'e']);
});

test('lists your playlists without Watch Later', async () => {
  const yt = fakeYouTube({ lists: {}, names: { PL1: 'AI' } });
  assert.deepEqual(await readOwnPlaylists(yt, 'a'), [{ id: 'PL1', name: 'AI' }]);
});

test('rejects bad sorting files', () => {
  assert.throws(() => checkPlan({}, []), /nothing to move/);
  assert.throws(() => checkPlan(planFor(['a', 'a']), []), /repeated video/);
  assert.throws(() => checkPlan({ playlists: [], videos: [{ id: 'a', playlist: 'X' }] }, []), /unlisted playlist/);
  assert.throws(() => checkPlan(planFor(['a'], { name: 'AI', id: 'PLother' }), []), /not one of your playlists/);
  assert.throws(() => checkPlan(planFor(['a']), [{ id: 'PL1', name: 'AI' }, { id: 'PL2', name: 'AI' }]), /2 playlists/);
});

test('moves videos and creates the playlist', async () => {
  const yt = fakeYouTube({ lists: { WL: ['a', 'b', 'c', 'z'] } });
  const { log } = await run(yt, planFor(['a', 'b', 'c']));
  assert.deepEqual(yt.lists, { WL: ['z'], PLnewAI: ['a', 'b', 'c'] });
  assert.deepEqual(log.map((e) => e.result), ['moved', 'moved', 'moved']);
});

test('never removes a video that is not confirmed in its playlist', async () => {
  const yt = fakeYouTube({ lists: { WL: ['a', 'b', 'c'] }, failAdd: (id) => id === 'a', dropAdd: (id) => id === 'b' });
  const { log } = await run(yt, planFor(['a', 'b', 'c']));
  assert.deepEqual(yt.lists.WL, ['a', 'b']);
  assert.deepEqual(log.map((e) => e.result), ['kept', 'kept', 'moved']);
});

test('leaves unavailable videos alone', async () => {
  const yt = fakeYouTube({ lists: { WL: ['a', 'b', 'c'] }, unplayable: ['a'] });
  await run(yt, planFor(['a', 'b', 'c']));
  assert.deepEqual(yt.lists.WL, ['a']);
});

test('stops after repeated errors, and a second run finishes without duplicates', async () => {
  let broken = true;
  const yt = fakeYouTube({ lists: { WL: ['a', 'b', 'c', 'd'] }, failRemove: (id) => broken && id !== 'a' });
  await assert.rejects(run(yt, planFor(['a', 'b', 'c', 'd'])), /Stopped after 3 errors/);
  broken = false;
  await run(yt, planFor(['a', 'b', 'c', 'd']));
  assert.deepEqual(yt.lists, { WL: [], PLnewAI: ['a', 'b', 'c', 'd'] });
  assert.equal(yt.calls.filter((c) => c === 'create AI').length, 1);
});

test('reads how much of a video was watched', async () => {
  const overlay = { thumbnailOverlays: [{ thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: 93 } }] };
  const page = async () => ({ playlistVideoListRenderer: { contents: [row('WL', 'a', overlay), row('WL', 'b')] } });
  assert.deepEqual((await readPlaylist({ page }, 'WL')).map((v) => v.watched), [93, 0]);
});

test('removes only the videos marked for removal, without a playlist', async () => {
  const yt = fakeYouTube({ lists: { WL: ['a', 'b', 'c'] } });
  const { log } = await run(yt, { playlists: [], videos: [{ id: 'b', remove: true }] });
  assert.deepEqual(yt.lists, { WL: ['a', 'c'] });
  assert.deepEqual(log.map((e) => e.result), ['removed']);
});

test('undo puts moved and removed videos back, and leaves older playlist videos alone', async () => {
  const yt = fakeYouTube({ lists: { WL: ['a', 'b', 'c'], PL1: ['old', 'b'] }, names: { PL1: 'AI' } });
  const { history } = await run(yt, { playlists: [{ name: 'AI', id: 'PL1' }], videos: [{ id: 'a', playlist: 'AI' }, { id: 'b', playlist: 'AI' }, { id: 'c', remove: true }] });
  assert.deepEqual(yt.lists, { WL: [], PL1: ['old', 'b', 'a'] });
  assert.deepEqual((await undo(yt, history)).sort(), ['a', 'b', 'c']);
  assert.deepEqual(yt.lists.WL.sort(), ['a', 'b', 'c']);
  assert.deepEqual(yt.lists.PL1, ['old', 'b']);
});

test('undo keeps the playlist copy when a video does not make it back', async () => {
  let broken = false;
  let dropped = false;
  const yt = fakeYouTube({ lists: { WL: ['a', 'b'] }, failAdd: (id) => broken && id === 'a', dropAdd: (id) => dropped && id === 'b' });
  const { history } = await run(yt, planFor(['a', 'b']));
  broken = true;
  dropped = true;
  assert.deepEqual(await undo(yt, history), ['b']);
  assert.deepEqual(yt.lists, { WL: [], PLnewAI: ['a', 'b'] });
});

test('undo cleans up a run that stopped between adding and removing', async () => {
  const yt = fakeYouTube({ lists: { WL: ['a'] }, failRemove: () => true });
  const { history } = await run(yt, planFor(['a']));
  assert.deepEqual(yt.lists, { WL: ['a'], PLnewAI: ['a'] });
  const fixed = fakeYouTube({ lists: yt.lists });
  await undo(fixed, history);
  assert.deepEqual(fixed.lists, { WL: ['a'], PLnewAI: [] });
});
