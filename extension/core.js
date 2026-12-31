// Logic only: no page access, so it can be tested in Node. `api` does the talking to YouTube.
(() => {
  const PAUSE = 1500;
  const MAX_FAILS = 3;

  function find(node, key, out = []) {
    if (node && typeof node === 'object') {
      if (node[key]) out.push(node[key]);
      for (const child of Object.values(node)) find(child, key, out);
    }
    return out;
  }

  const text = (t) => t?.simpleText ?? t?.runs?.map((r) => r.text).join('') ?? '';

  function parseEmbedded(html, name) {
    const m = html.match(new RegExp(`${name} = (\\{.*?\\});(?:var |</script>)`, 's'));
    if (!m) throw new Error(`YouTube page has no ${name}; its layout may have changed`);
    return JSON.parse(m[1]);
  }

  // Suggested videos have no setVideoId, so requiring it keeps them out of the results.
  const videosIn = (data) => find(data, 'playlistVideoRenderer').filter((v) => v.setVideoId).map((v) => ({
    id: v.videoId,
    setVideoId: v.setVideoId,
    title: text(v.title),
    playable: v.isPlayable !== false,
    watched: find(v.thumbnailOverlays, 'thumbnailOverlayResumePlaybackRenderer')[0]?.percentDurationWatched ?? 0,
  }));

  const nextOf = (data) => find(find(data, 'continuationItemRenderer'), 'continuationCommand')[0];

  async function readPlaylist(api, id) {
    let part = find(await api.page(id), 'playlistVideoListRenderer');
    const videos = videosIn(part);
    for (let next = nextOf(part); next; next = nextOf(part)) {
      part = await api.more(next);
      const more = videosIn(part);
      if (!more.length) break;
      videos.push(...more);
    }
    return videos;
  }

  // Reads YouTube's "Save to playlist" menu, which lists only playlists you can add to, in any language.
  async function readOwnPlaylists(api, videoId) {
    return find(await api.saveMenu(videoId), 'playlistAddToOptionRenderer')
      .filter((p) => p.playlistId.startsWith('PL'))
      .map((p) => ({ id: p.playlistId, name: text(p.title) }));
  }

  // Returns the playlists with ids filled in (null = must be created). Throws on any problem.
  function checkPlan(plan, own) {
    if (!Array.isArray(plan?.playlists) || !Array.isArray(plan?.videos)) throw new Error('There is nothing to move');
    const errors = [];
    const names = new Set();
    const playlists = plan.playlists.map(({ name, id }) => {
      if (!name || names.has(name)) errors.push(`Missing or repeated playlist name: ${name}`);
      names.add(name);
      if (id) {
        if (!own.some((p) => p.id === id)) errors.push(`"${name}" is not one of your playlists`);
        return { name, id };
      }
      const same = own.filter((p) => p.name === name);
      if (same.length > 1) errors.push(`You have ${same.length} playlists called "${name}"`);
      return { name, id: same[0]?.id ?? null };
    });
    const seen = new Set();
    for (const v of plan.videos) {
      if (!v.id || seen.has(v.id)) errors.push(`Missing or repeated video: ${v.id}`);
      seen.add(v.id);
      if (!v.remove && !names.has(v.playlist)) errors.push(`${v.id} goes to an unlisted playlist: ${v.playlist}`);
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return playlists;
  }

  // Runs one change at a time, slowly, and gives up after several errors in a row.
  function makeAttempt(api) {
    let fails = 0;
    return async (action) => {
      await api.wait(PAUSE); // before acting, so stopping here never loses a finished change
      let error;
      try { await action(); fails = 0; } catch (e) { error = e.message; }
      if (error && ++fails >= MAX_FAILS) throw new Error(`Stopped after ${MAX_FAILS} errors in a row: ${error}`);
      return error;
    };
  }

  const add = (api, listId, id) => api.edit(listId, { action: 'ACTION_ADD_VIDEO', addedVideoId: id });
  const remove = (api, listId, setVideoId) => api.edit(listId, { action: 'ACTION_REMOVE_VIDEO', setVideoId });

  // Re-reads a playlist to see what is really in it. YouTube can lag, so it looks twice.
  async function confirm(api, listId, videos) {
    const read = async () => new Set((await readPlaylist(api, listId)).map((v) => v.id));
    const found = await read();
    if (videos.every((v) => found.has(v.id))) return found;
    await api.wait(5000);
    return read();
  }

  // Calls `record` after every change so it can be undone: { id, title, addedTo } for a playlist that got a copy.
  async function applyPlan(api, plan, { log = () => {}, progress = () => {}, record = () => {} } = {}) {
    const playlists = checkPlan(plan, await readOwnPlaylists(api, plan?.videos?.[0]?.id));
    const waiting = new Map((await readPlaylist(api, 'WL')).filter((v) => v.playable).map((v) => [v.id, v]));
    // Videos no longer in Watch Later were moved by an earlier run.
    const todo = plan.videos.filter((v) => waiting.has(v.id));
    const attempt = makeAttempt(api);

    for (const playlist of playlists) {
      const batch = todo.filter((v) => !v.remove && v.playlist === playlist.name).map((v) => waiting.get(v.id));
      if (!batch.length) continue;
      const id = playlist.id ?? await api.create(playlist.name);

      const already = new Set((await readPlaylist(api, id)).map((v) => v.id));
      const addErrors = new Map();
      for (const v of batch) {
        if (already.has(v.id)) continue;
        progress(`Adding to ${playlist.name}: ${v.title}`);
        const error = await attempt(() => add(api, id, v.id));
        if (error) addErrors.set(v.id, error);
        else record({ id: v.id, title: v.title, addedTo: id });
      }

      const confirmed = await confirm(api, id, batch);
      for (const v of batch) {
        if (!confirmed.has(v.id)) {
          log({ id: v.id, title: v.title, result: 'kept', error: addErrors.get(v.id) ?? 'not confirmed in playlist' });
          continue;
        }
        const error = await attempt(() => remove(api, 'WL', v.setVideoId));
        if (!error) record({ id: v.id, title: v.title });
        log({ id: v.id, title: v.title, result: error ? 'kept' : 'moved', error });
      }
    }

    for (const v of todo.filter((t) => t.remove).map((t) => waiting.get(t.id))) {
      const error = await attempt(() => remove(api, 'WL', v.setVideoId));
      if (!error) record({ id: v.id, title: v.title });
      log({ id: v.id, title: v.title, result: error ? 'kept' : 'removed', error });
    }
  }

  // Puts videos back in Watch Later, then removes the copies that were added to playlists.
  async function undoRun(api, entries, { undone = () => {}, progress = () => {} } = {}) {
    const attempt = makeAttempt(api);
    const present = new Set((await readPlaylist(api, 'WL')).map((v) => v.id));
    const failed = new Set();
    for (const e of entries) {
      if (present.has(e.id)) continue;
      progress(`Putting back: ${e.title}`);
      if (await attempt(() => add(api, 'WL', e.id))) failed.add(e.id);
    }

    const restored = entries.filter((e) => !failed.has(e.id));
    const confirmed = await confirm(api, 'WL', restored);
    for (const listId of new Set(restored.map((e) => e.addedTo))) {
      const copies = new Map(listId ? (await readPlaylist(api, listId)).map((v) => [v.id, v.setVideoId]) : []);
      for (const e of restored.filter((x) => x.addedTo === listId)) {
        // Without confirmation the playlist copy stays, so the video is never lost.
        if (confirmed.has(e.id) && copies.has(e.id)) {
          progress(`Taking out of its playlist: ${e.title}`);
          if (await attempt(() => remove(api, listId, copies.get(e.id)))) continue;
        }
        undone(e.id);
      }
    }
  }

  globalThis.YtSorter = { parseEmbedded, readPlaylist, readOwnPlaylists, checkPlan, applyPlan, undoRun };
})();
