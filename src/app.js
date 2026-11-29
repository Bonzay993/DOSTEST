import { connectControls } from './controls.js';
import { connectVideo, launchDos, openAudio } from './emulator.js';
import { makeBackup, openSaveStore, parseBackup, readGameFiles } from './saves.js';

const element = id => document.getElementById(id);
const main = element('main');

function report(target, message, error = false) {
  target.textContent = message;
  target.toggleAttribute('data-error', error);
}

function mount(id) {
  main.replaceChildren(element(id).content.cloneNode(true));
}

function addFact(list, label, value) {
  if (!value) return;
  const term = document.createElement('dt');
  term.textContent = label;
  const definition = document.createElement('dd');
  definition.textContent = value;
  list.append(term, definition);
}

function renderLibrary(catalog) {
  mount('library-template');
  const playerCount = catalog.filter(game => !game.source).length;
  const hostedCount = catalog.filter(game => !game.source && game.bundle).length;
  element('hero-intro').textContent = hostedCount
    ? `Play ${hostedCount} featured DOS games in your browser. Explore the larger catalogue to discover more titles.`
    : 'Explore the DOS catalogue and the featured players. Choose a local bundle to play a game without a hosted copy.';
  element('hero-action').textContent = hostedCount ? 'Play games' : 'Browse players';
  element('count').textContent = `${hostedCount} ready to play · ${playerCount} configured players · ${(catalog.length - playerCount).toLocaleString()} catalogue entries`;
  const list = element('catalog');
  const search = element('game-search');
  const filter = element('game-filter');
  const resultCount = element('results-count');
  const pagination = element('pagination');
  const searchable = catalog.map(game => ({
    game,
    text: [game.title, game.genre, game.developer, game.publisher].filter(Boolean).join(' ').toLocaleLowerCase()
  }));
  let page = 0;
  const pageSize = 24;

  function cardFor(game) {
    const card = document.createElement('a');
    card.className = 'card';
    card.href = `?game=${encodeURIComponent(game.id)}`;
    const cover = document.createElement('div');
    cover.className = `cover ${game.theme ?? 'reference-cover'}`;
    cover.setAttribute('aria-hidden', 'true');
    if (game.cover) {
      const image = document.createElement('img');
      image.src = game.cover;
      image.alt = '';
      image.loading = 'lazy';
      cover.append(image);
    } else if (game.source) {
      const initial = document.createElement('strong');
      initial.className = 'cover-initial';
      initial.textContent = game.title.charAt(0).toUpperCase();
      cover.append(initial);
    }
    const year = document.createElement('span');
    year.textContent = game.year || 'DOS';
    cover.append(year);
    const info = document.createElement('div');
    info.className = 'card-content';
    const title = document.createElement('h3');
    title.textContent = game.title;
    const genre = document.createElement('p');
    genre.className = 'game-meta';
    genre.textContent = game.genre || 'DOS game';
    const facts = document.createElement('p');
    facts.className = 'card-facts';
    facts.textContent = [game.year, game.developer, game.publisher].filter(Boolean).join(' · ');
    const status = document.createElement('p');
    status.className = 'card-status';
    status.textContent = game.source ? 'Catalogue only · No game files' : game.bundle ? 'Ready to play' : 'Local bundle needed';
    info.append(title, genre);
    if (facts.textContent) info.append(facts);
    if (game.description) {
      const description = document.createElement('p');
      description.className = 'card-description';
      description.textContent = game.description.length > 170 ? `${game.description.slice(0, 167).trimEnd()}…` : game.description;
      info.append(description);
    }
    info.append(status);
    card.append(cover, info);
    return card;
  }

  function update() {
    const words = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const mode = filter.value;
    const matches = searchable.filter(({ game, text }) =>
      (mode === 'all' || (mode === 'reference') === Boolean(game.source)) && words.every(word => text.includes(word))
    );
    const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
    page = Math.min(page, totalPages - 1);
    list.replaceChildren(...matches.slice(page * pageSize, (page + 1) * pageSize).map(({ game }) => cardFor(game)));
    resultCount.textContent = `${matches.length.toLocaleString()} matching ${matches.length === 1 ? 'entry' : 'entries'}${matches.length ? ` · Page ${page + 1} of ${totalPages}` : ''}`;
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-results';
      empty.textContent = 'No games match this search. Try a title, genre or studio.';
      list.append(empty);
    }
    pagination.replaceChildren();
    if (totalPages > 1) {
      for (const [label, next, disabled] of [['Previous', page - 1, page === 0], ['Next', page + 1, page === totalPages - 1]]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.disabled = disabled;
        button.addEventListener('click', () => {
          page = next;
          update();
          element('games').scrollIntoView();
        });
        pagination.append(button);
      }
    }
  }
  search.addEventListener('input', () => { page = 0; update(); });
  filter.addEventListener('change', () => { page = 0; update(); });
  update();
  addLibraryAd().catch(() => {});
}

function renderReference(game) {
  mount('reference-template');
  document.title = `${game.title} | DOS Arcade`;
  element('reference-title').textContent = game.title;
  element('reference-subtitle').textContent = 'This DOS title is listed in the catalogue. A playable bundle has not been configured.';
  if (game.description) {
    element('reference-description').hidden = false;
    element('reference-description').textContent = game.description;
  }
  if (game.cover) {
    element('reference-art').hidden = false;
    element('reference-image').src = game.cover;
    element('reference-image').alt = `Cover art for ${game.title}`;
  }
  const facts = element('reference-facts');
  for (const [label, value] of [['Genre', game.genre], ['First release', game.year], ['Developer', game.developer], ['Publisher', game.publisher]]) {
    addFact(facts, label, value);
  }
  element('reference-source').href = game.source;
  if (game.igdbUrl) {
    element('reference-igdb-source').hidden = false;
    element('reference-igdb-link').href = game.igdbUrl;
  }
}

async function addLibraryAd() {
  if (location.protocol !== 'https:') return;
  const response = await fetch('./advertising.json');
  if (!response.ok) return;
  const config = await response.json();
  if (!config || location.hostname !== config.hostname) return;

  const placement = element('library-ad');
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(config.client)}`;
  script.addEventListener('load', () => {
    const label = document.createElement('p');
    label.textContent = 'Advertisement';
    const unit = document.createElement('ins');
    unit.className = 'adsbygoogle';
    unit.style.display = 'block';
    unit.dataset.adClient = config.client;
    unit.dataset.adSlot = config.slot;
    unit.dataset.adFormat = 'auto';
    unit.dataset.fullWidthResponsive = 'true';
    placement.append(label, unit);
    placement.hidden = false;
    try { (globalThis.adsbygoogle ??= []).push({}); }
    catch { placement.hidden = true; }
  });
  document.head.append(script);
}

function renderGame(game) {
  mount('game-template');
  document.title = `${game.title} | DOS Arcade`;
  element('game-title').textContent = game.title;
  main.querySelector('.game-meta').textContent = `${game.genre} · ${game.year}`;
  main.querySelector('.game-description').textContent = game.description;
  const overview = element('overview-copy');
  for (const paragraph of game.overview || []) {
    const p = document.createElement('p');
    p.textContent = paragraph;
    overview.append(p);
  }
  const facts = element('game-facts');
  for (const [label, value] of [['Released', game.year], ['Developer', game.developer], ['Publisher', game.publisher], ['Genre', game.genre], ['Edition', game.edition], ['Platform', 'DOS']]) {
    addFact(facts, label, value);
  }
  if (game.metadataUrl) {
    element('game-metadata-source').hidden = false;
    element('game-metadata-link').href = game.metadataUrl;
  }
  if (game.cover) {
    element('game-art').hidden = false;
    element('game-art-image').src = game.cover;
    element('game-art-image').alt = `Original in-game image from ${game.title}`;
    element('game-art-caption').textContent = game.imageCredit || 'Original in-game image from the supplied DOS edition.';
  }
  element('start-edition').textContent = game.edition;
  element('start-instructions').textContent = game.start;
  element('controls-instructions').textContent = game.controls;
  element('save-note').textContent = game.saveNote;
  element('bundle-label').hidden = Boolean(game.bundle);
  element('bundle-note').hidden = Boolean(game.bundle);
  element('save-tools').hidden = !game.save;

  const canvas = element('screen');
  const cabinet = element('cabinet');
  const fullscreen = element('fullscreen');
  const playerStatus = element('player-status');
  const saveStatus = element('save-status');
  const play = element('play');
  const stop = element('stop');
  const sound = element('sound');
  const bundle = element('bundle-file');
  const save = element('save');
  const download = element('download');
  const restore = element('restore');
  const backup = element('backup-file');
  let store;
  let record;
  let ci;
  let audio;
  let busy = false;
  let storageReady = false;
  let windowMode = false;

  const announce = (message, error) => report(playerStatus, message, error);
  const controls = connectControls(game, canvas, () => ci, announce);

  function syncButtons() {
    play.disabled = busy || (!game.bundle && !bundle.files.length);
    stop.disabled = !ci || busy;
    sound.disabled = !audio || !ci;
    save.disabled = !ci || !storageReady || busy;
    download.disabled = !record || busy;
    restore.disabled = Boolean(ci) || !storageReady || busy;
    if (ci && storageReady) restore.title = 'Stop the game before restoring a backup.';
    else restore.removeAttribute('title');
    bundle.disabled = busy;
  }

  function setFullscreen() {
    const active = document.fullscreenElement === cabinet || windowMode;
    fullscreen.setAttribute('aria-pressed', active);
    fullscreen.textContent = active ? 'Exit fullscreen' : 'Fullscreen';
  }

  function toggleWindow(active) {
    windowMode = active;
    cabinet.classList.toggle('full-window', active);
    document.body.classList.toggle('full-window', active);
    setFullscreen();
  }

  fullscreen.addEventListener('click', async () => {
    if (windowMode) toggleWindow(false);
    else if (document.fullscreenElement === cabinet) await document.exitFullscreen();
    else {
      try { await cabinet.requestFullscreen(); }
      catch { toggleWindow(true); }
    }
    if (ci) canvas.focus({ preventScroll: true });
  });
  document.addEventListener('fullscreenchange', setFullscreen);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && windowMode && document.activeElement !== canvas) toggleWindow(false);
  });

  async function loadRecord() {
    if (!store) return;
    try {
      record = await store.read();
      storageReady = true;
    } catch (error) {
      storageReady = false;
      report(saveStatus, `Local saves are unavailable. ${error.message}`, true);
    }
  }

  function resetPlayer(player) {
    if (player !== ci) return;
    controls.releaseAll();
    controls.setActive(false);
    ci = null;
    audio?.close();
    audio = null;
    sound.textContent = 'Mute';
    sound.setAttribute('aria-pressed', false);
    element('start-screen').hidden = false;
    syncButtons();
  }

  bundle.addEventListener('change', syncButtons);
  play.addEventListener('click', async () => {
    const file = bundle.files[0];
    busy = true;
    announce('Starting DOSBox…');
    if (storageReady) report(saveStatus, '');
    try { audio = openAudio(); } catch { audio = null; }
    syncButtons();
    let player;
    try {
      await loadRecord();
      ci = player = await launchDos(game, file, storageReady ? record : null);
      player.events().onExit(() => {
        if (ci !== player) return;
        resetPlayer(player);
        announce('Game stopped.');
      });
      connectVideo(player, canvas);
      audio?.connect(player);
      element('start-screen').hidden = true;
      controls.setActive(true);
      announce('Game running. Click the game screen to focus the keyboard.');
      if (record && storageReady) report(saveStatus, 'Local save files loaded. Use Load inside the game.');
    } catch (error) {
      resetPlayer(ci);
      await player?.exit().catch(() => {});
      announce(error.message || 'The game could not start.', true);
    } finally {
      busy = false;
      syncButtons();
    }
  });

  stop.addEventListener('click', async () => {
    busy = true;
    syncButtons();
    const player = ci;
    resetPlayer(player);
    try {
      await player.exit();
      announce('Game stopped.');
    } catch (error) {
      announce(`The game could not close cleanly. ${error.message}`, true);
    } finally {
      busy = false;
      syncButtons();
    }
  });
  sound.addEventListener('click', () => {
    const muted = audio.toggle();
    sound.textContent = muted ? 'Unmute' : 'Mute';
    sound.setAttribute('aria-pressed', muted);
    canvas.focus({ preventScroll: true });
  });

  save.addEventListener('click', async () => {
    const player = ci;
    busy = true;
    syncButtons();
    report(saveStatus, 'Writing local save…');
    try {
      const files = await readGameFiles(player, game);
      if (!files.length) throw new Error('No game save was found. Save inside the game first.');
      record = await store.write(files, record?.revision ?? 0);
      report(saveStatus, 'Saved in this browser.');
    } catch (error) {
      report(saveStatus, error.message || 'The browser could not save your progress.', true);
    } finally {
      busy = false;
      syncButtons();
    }
  });

  download.addEventListener('click', () => {
    const data = new Blob([makeBackup(game, record)], { type: 'application/json' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${game.id}.dos-save.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });

  restore.addEventListener('click', () => backup.click());
  backup.addEventListener('change', async () => {
    const file = backup.files[0];
    backup.value = '';
    if (!file || busy || ci) return;
    busy = true;
    syncButtons();
    try {
      const files = await parseBackup(game, file);
      const current = await store.read();
      if (current && !confirm('Replace this game’s current local save with the backup?')) return;
      record = await store.write(files, current?.revision ?? 0);
      report(saveStatus, 'Backup restored. Start the game and use its Load option.');
    } catch (error) {
      report(saveStatus, error.message || 'The backup could not be restored.', true);
    } finally {
      busy = false;
      syncButtons();
    }
  });

  if (game.save) {
    busy = true;
    openSaveStore(game).then(async result => {
      store = result;
      await loadRecord();
      if (record && storageReady) report(saveStatus, 'Local save available.');
    }).catch(error => {
      report(saveStatus, `Local saves are unavailable. ${error.message}`, true);
    }).finally(() => {
      busy = false;
      syncButtons();
    });
  }
  syncButtons();
}

try {
  const response = await fetch('./catalog.json');
  if (!response.ok) throw new Error('The game catalogue could not load.');
  const catalog = await response.json();
  element('igdb-credit').hidden = !catalog.some(entry => entry.igdbUrl);
  const id = new URLSearchParams(location.search).get('game');
  const game = catalog.find(entry => entry.id === id);
  if (game?.source) renderReference(game);
  else if (game) renderGame(game);
  else renderLibrary(catalog);
} catch (error) {
  const status = document.createElement('p');
  status.className = 'status';
  status.setAttribute('role', 'status');
  report(status, error.message || 'The game library could not load.', true);
  main.replaceChildren(status);
} finally {
  main.ariaBusy = 'false';
}
