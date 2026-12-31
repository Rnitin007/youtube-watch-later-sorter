(() => {
  const { parseEmbedded, readPlaylist, readOwnPlaylists, applyPlan, undoRun } = globalThis.YtSorter;
  const { classify, names } = globalThis.YtSorterCategories;
  const WATCHED = 90; // percent
  const LEAVE = '';
  const REMOVE = 'action:remove';
  let stopping = false;

  const wait = async (ms) => {
    await new Promise((done) => setTimeout(done, ms));
    if (stopping) throw new Error('Stopped. Anything not finished stays where it was.');
  };

  // Goes through YouTube's own request handler, which adds the sign-in, so this code never touches cookies.
  async function send(apiUrl, body) {
    const app = document.querySelector('ytd-app');
    const returnValue = [];
    app.dispatchEvent(new CustomEvent('yt-action', {
      bubbles: true,
      composed: true,
      detail: {
        actionName: 'yt-service-request',
        args: [app, { commandMetadata: { webCommandMetadata: { sendPost: true, apiUrl } }, ...body }],
        optionalAction: false,
        returnValue,
      },
    }));
    if (!returnValue[0]) throw new Error("YouTube's request handler did not answer. Refresh the page and try again.");
    const timeout = new Promise((_, fail) => setTimeout(() => fail(new Error('YouTube took too long to answer')), 30000));
    const { data } = await Promise.race([returnValue[0].ajaxPromise ?? returnValue[0], timeout]);
    if (!data || data.error) throw new Error(data?.error?.message ?? 'Empty answer from YouTube');
    return data;
  }

  const api = {
    wait,
    async page(id) {
      const res = await fetch(`/playlist?list=${id}`);
      if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
      return parseEmbedded(await res.text(), 'ytInitialData');
    },
    more: (continuationCommand) => send('/youtubei/v1/browse', { continuationCommand }),
    saveMenu: (videoId) => send('/youtubei/v1/playlist/get_add_to_playlist', { addToPlaylistEndpoint: { videoId } }),
    async create(title) {
      const data = await send('/youtubei/v1/playlist/create', { createPlaylistServiceEndpoint: { title, privacyStatus: 'PRIVATE', videoIds: [] } });
      if (!data.playlistId) throw new Error(`Could not create "${title}"`);
      return data.playlistId;
    },
    async edit(playlistId, action) {
      const data = await send('/youtubei/v1/browse/edit_playlist', { playlistEditEndpoint: { playlistId, actions: [action] } });
      if (data.status !== 'STATUS_SUCCEEDED') throw new Error(`YouTube refused the change (${data.status})`);
    },
    // Public details only, so it is sent without the user's sign-in.
    async details(videoId) {
      const res = await fetch('/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: window.ytcfg.get('INNERTUBE_CLIENT_VERSION'), hl: 'en' } }, videoId }),
      });
      const data = await res.json();
      return {
        description: data.videoDetails.shortDescription.slice(0, 500),
        tags: (data.videoDetails.keywords ?? []).slice(0, 15),
        category: data.microformat?.playerMicroformatRenderer?.category,
      };
    },
  };

  // What each run changed, for Undo. Kept only in this browser, separately for each YouTube account.
  const historyKey = () => `watch-later-sorter:${window.ytcfg.get('DATASYNC_ID')}`;
  const loadHistory = () => JSON.parse(localStorage.getItem(historyKey()) ?? '[]');
  const saveHistory = (runs) => localStorage.setItem(historyKey(), JSON.stringify(runs.filter((run) => Object.keys(run).length).slice(-20)));

  // YouTube blocks innerHTML, so build elements directly.
  function make(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  const title = make('div', { className: 'wls-title' });
  const bar = make('div', { className: 'wls-bar', ariaHidden: 'true', hidden: true });
  const detail = make('div', { className: 'wls-detail' });
  const list = make('div', { className: 'wls-list' });
  const watchedBox = make('input', { type: 'checkbox' });
  const option = make('label', { className: 'wls-option' }, watchedBox, `Also remove videos I've watched ${WATCHED}% or more`);
  const sortButton = make('button', { textContent: 'Sort my videos', className: 'wls-main' });
  const moveButton = make('button', { className: 'wls-main' });
  const tryButton = make('button', { textContent: 'Try 5 first' });
  const resetButton = make('button', { textContent: 'Start over' });
  const undoButton = make('button');
  const stopButton = make('button', { textContent: 'Stop', className: 'wls-main wls-stop', hidden: true });
  const panel = make('details', { open: true, id: 'watch-later-sorter' },
    make('summary', { className: 'wls-name' }, make('span', { textContent: 'Watch Later Sorter' })),
    make('div', { className: 'wls-body' },
      make('div', { className: 'wls-head', role: 'status' }, title, bar, detail),
      list,
      make('div', { className: 'wls-foot' }, option,
        make('div', { className: 'wls-buttons' }, sortButton, moveButton, tryButton, resetButton, undoButton, stopButton))));

  const PLAIN = 'var(--quiet)';
  const COLOURS = ['#3d9bff', '#ff9838', '#22b893', '#b07cff', '#f069a5', '#84b83a', '#d9a514', '#32b5d6', '#e07a5a', '#7f8cff'];
  const warnOnClose = (e) => e.preventDefault();
  let rows = [];
  let targets = new Map();
  let colours = new Map();

  function say(heading, more = '') {
    title.textContent = heading;
    detail.textContent = more;
  }
  const welcome = () => say('Sort your Watch Later', 'See where every video would go before anything changes.');

  function colourOf(key) {
    if (key === LEAVE || key === REMOVE) return PLAIN;
    if (!colours.has(key)) colours.set(key, COLOURS[colours.size % COLOURS.length]);
    return colours.get(key);
  }

  // Each chapter is { videos, done, colour, name }. With `moving`, chapters fill up as their videos are done.
  function drawBar(chapters, { moving = false, dealt = false } = {}) {
    bar.hidden = false;
    bar.className = `wls-bar${moving ? ' wls-moving' : ''}${dealt ? ' wls-dealt' : ''}`;
    bar.replaceChildren(...chapters.map((c) => make('div', {
      className: 'wls-chapter',
      title: c.name,
      style: `--videos: ${c.videos}; --done: ${(c.done / c.videos) * 100}%; --chapter: ${c.colour}`,
    }, make('i'))));
  }
  const drawPlainBar = (done, videos) => drawBar([{ videos, done, colour: PLAIN, name: '' }], { moving: true });

  function drawChapters(chosen, options, done = new Map()) {
    const chapters = new Map();
    for (const { video, select } of chosen) {
      const key = select.value;
      const c = chapters.get(key) ?? { videos: 0, done: 0, colour: colourOf(key) };
      c.videos++;
      if (done.has(video.id)) c.done++;
      c.name = `${select.selectedOptions[0].text}: ${c.videos}`;
      chapters.set(key, c);
    }
    drawBar([...chapters.values()], options);
  }

  async function busy(job) {
    const controls = [watchedBox, sortButton, moveButton, tryButton, resetButton, undoButton, ...rows.map((r) => r.select)];
    for (const c of controls) c.disabled = true;
    stopping = false;
    stopButton.hidden = false;
    panel.classList.add('wls-busy');
    addEventListener('beforeunload', warnOnClose);
    try { await job(); } catch (e) { say(stopping ? 'Stopped' : 'That didn\'t work', e.message); }
    removeEventListener('beforeunload', warnOnClose);
    panel.classList.remove('wls-busy');
    if (!rows.length) bar.hidden = true; // nothing left to show
    stopButton.hidden = true;
    for (const c of controls) c.disabled = false;
    showUndo();
  }

  function showUndo() {
    const last = Object.keys(loadHistory().at(-1) ?? {}).length;
    undoButton.textContent = `Undo last run (${last})`;
    undoButton.hidden = !last;
  }

  async function readList() {
    if (!window.ytcfg.get('LOGGED_IN')) throw new Error('Sign in to YouTube, then refresh this page.');
    say('Reading Watch Later');
    const videos = await readPlaylist(api, 'WL');
    if (!videos.length) throw new Error('Watch Later has no videos to sort. Save some, then try again.');
    return { videos, playlists: await readOwnPlaylists(api, videos[0].id) };
  }

  async function addDetails(videos) {
    for (let i = 0; i < videos.length; i += 4) {
      say(`Looking at ${videos.length} videos`, videos[i].title);
      drawPlainBar(i, videos.length);
      // A video without details is still sorted by its title.
      await Promise.all(videos.slice(i, i + 4).map(async (v) => { try { Object.assign(v, await api.details(v.id)); } catch {} }));
      await wait(200);
    }
  }

  function makeRows(videos, own) {
    targets = new Map();
    colours = new Map();
    for (const p of own) if (!targets.has(p.name.toLowerCase())) targets.set(p.name.toLowerCase(), p);
    for (const name of names) if (!targets.has(name.toLowerCase())) targets.set(name.toLowerCase(), { name, id: null });

    return videos.filter((v) => v.playable).map((video) => {
      const { playlist, sure } = classify(video);
      const seen = watchedBox.checked && video.watched >= WATCHED;
      const key = playlist.toLowerCase();
      const select = make('select', {},
        ...[...targets].map(([k, t]) => new Option(t.id ? t.name : `${t.name} (new)`, k)),
        new Option('Leave in Watch Later', LEAVE),
        new Option('Remove from Watch Later', REMOVE));
      select.value = seen ? REMOVE : key;
      select.onchange = () => { paint(select); count(); drawChapters(rows); };
      const group = seen ? `Watched ${WATCHED}% or more` : sure ? targets.get(key).name : 'Please check these';
      return { video, select, group, first: seen || !sure };
    }).sort((a, b) => b.first - a.first || a.group.localeCompare(b.group));
  }

  const paint = (select) => select.style.setProperty('--chapter', colourOf(select.value));

  function drawRow({ video, select }) {
    paint(select);
    const thumb = make('div', { className: 'wls-thumb' }, make('img', { src: `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`, alt: '', loading: 'lazy' }));
    if (video.watched) thumb.append(make('i', { style: `width: ${video.watched}%` }));
    return make('label', { className: 'wls-video' }, thumb, make('span', { textContent: video.title, title: video.title }), select);
  }

  function drawList() {
    const groups = new Map();
    for (const row of rows) groups.set(row.group, [...(groups.get(row.group) ?? []), row]);
    list.replaceChildren(...[...groups].map(([name, group]) => make('details', {},
      make('summary', { style: `--chapter: ${group[0].first ? PLAIN : colourOf(name.toLowerCase())}` },
        make('span', { textContent: name }), make('b', { textContent: group.length })),
      ...group.map(drawRow))));
    count();
  }

  // Shows the buttons that fit what is on screen.
  function count() {
    const removing = rows.filter((r) => r.select.value === REMOVE).length;
    const moving = rows.filter((r) => r.select.value !== LEAVE).length - removing;
    moveButton.textContent = [moving && `Move ${moving}`, removing && `${moving ? 'remove' : 'Remove'} ${removing}`].filter(Boolean).join(' and ');
    moveButton.hidden = moving + removing === 0;
    tryButton.hidden = moving + removing <= 5;
    resetButton.hidden = rows.length === 0;
    sortButton.hidden = option.hidden = rows.length > 0;
  }

  function reset() {
    rows = [];
    drawList();
    bar.hidden = true;
  }

  sortButton.onclick = () => busy(async () => {
    const { videos, playlists } = await readList();
    await addDetails(videos);
    rows = makeRows(videos, playlists);
    drawList();
    drawChapters(rows, { dealt: true });
    say(`${rows.length} videos sorted`, 'Nothing has changed yet. Open a group to check it, and pick another playlist for any video that looks wrong.');
  });
  resetButton.onclick = () => { reset(); welcome(); };

  async function move(limit) {
    const chosen = rows.filter((r) => r.select.value !== LEAVE).slice(0, limit);
    const moving = chosen.filter((r) => r.select.value !== REMOVE);
    const plan = {
      playlists: [...new Set(moving.map((r) => r.select.value))].map((key) => targets.get(key)),
      videos: chosen.map((r) => (r.select.value === REMOVE ? { id: r.video.id, remove: true } : { id: r.video.id, playlist: targets.get(r.select.value).name })),
    };
    const done = new Map();
    const progress = (now) => {
      say(`${done.size} of ${chosen.length} done`, `Keep this tab open and in front.\n${now}`);
      drawChapters(chosen, { moving: true }, done);
    };
    const runs = loadHistory();
    const run = {};
    runs.push(run);
    saveHistory(runs); // fails here, before any change, if the browser blocks storage
    let problem = '';
    progress('Starting');
    try {
      await applyPlan(api, plan, {
        progress,
        record: (e) => { run[e.id] = { ...run[e.id], ...e }; saveHistory(runs); },
        log: (e) => { if (e.result !== 'kept') done.set(e.id, e.result); progress(e.title); },
      });
    } catch (e) {
      problem = `${e.message}\n`;
    }
    rows = rows.filter((r) => !done.has(r.video.id));
    drawList();
    if (rows.length) drawChapters(rows);
    const moved = [...done.values()].filter((result) => result === 'moved').length;
    const removed = done.size - moved;
    say([(moved || !removed) && `Moved ${moved}`, removed && `${moved ? 'removed' : 'Removed'} ${removed}`].filter(Boolean).join(', '),
      `${problem}${done.size < chosen.length ? `${chosen.length - done.size} not done. They are still in Watch Later.\n` : ''}Refresh the page to see Watch Later as it is now.`);
  }
  tryButton.onclick = () => busy(() => move(5));
  moveButton.onclick = () => busy(() => move(Infinity));
  stopButton.onclick = () => { stopping = true; say('Stopping'); };

  undoButton.onclick = () => busy(async () => {
    const runs = loadHistory();
    const run = runs.at(-1);
    const total = Object.keys(run).length;
    const back = () => total - Object.keys(run).length;
    reset(); // the list on screen is out of date once videos are put back
    await undoRun(api, Object.values(run), {
      progress: (now) => { say(`Undoing ${total}`, `Keep this tab open and in front.\n${now}`); drawPlainBar(back(), total); },
      undone: (id) => { delete run[id]; saveHistory(runs); },
    });
    say(`${back()} back in Watch Later`, `${back() < total ? `${total - back()} not done. Click Undo again to retry.\n` : ''}Refresh the page to see Watch Later as it is now.`);
  });

  reset();
  welcome();

  const show = () => {
    const onWatchLater = location.pathname === '/playlist' && new URLSearchParams(location.search).get('list') === 'WL';
    if (onWatchLater) {
      document.body.append(panel);
      showUndo();
    } else if (stopButton.hidden) panel.remove(); // keep it visible while a job is running
  };
  addEventListener('yt-navigate-finish', show);
  show();
})();
