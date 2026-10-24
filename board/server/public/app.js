const Terminal = globalThis.Terminal;
const FitAddon = globalThis.FitAddon.FitAddon;

const viewport = document.getElementById('viewport');
const world = document.getElementById('world');
const hint = document.getElementById('hint');
const tabsEl = document.getElementById('tabs');
const chip = document.getElementById('chip');
const menuBtn = document.getElementById('ws-menu-btn');
const menuEl = document.getElementById('ws-menu');
const addBtn = document.getElementById('ws-add');
const addForm = document.getElementById('ws-add-form');
const addInput = document.getElementById('ws-add-input');
const closeBtn = document.getElementById('ws-close');
const closeConfirm = document.getElementById('ws-close-confirm');
const sessionsChip = document.getElementById('sessions-chip');
const fitAllBtn = document.getElementById('fit-all');
const arrangeBtn = document.getElementById('arrange');

const picker = document.getElementById('picker');
const pickerFilter = document.getElementById('picker-filter');
const pickerList = document.getElementById('picker-list');
const pickerPath = document.getElementById('picker-path');
const pickerAgent = document.getElementById('picker-agent');

const sidebarEl = document.getElementById('sidebar');
const sbToggle = document.getElementById('sb-toggle');
const sbRail = document.getElementById('sb-rail');
const sbSessions = document.getElementById('sb-sessions');
const sbSessionsCount = document.getElementById('sb-sessions-count');
const sbConsoles = document.getElementById('sb-consoles');
const sbConsolesCount = document.getElementById('sb-consoles-count');
const sbNewConsole = document.getElementById('sb-new-console');
const sbNewWeb = document.getElementById('sb-new-web');
const minimap = document.getElementById('minimap');
const threadsEl = document.getElementById('threads');
const threadsBtn = document.getElementById('threads-toggle');
const kanbanEl = document.getElementById('kanban');
const viewBtns = document.querySelectorAll('#view-switch .vs-btn');

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2;
const TOKEN = globalThis.__BOARD_TOKEN__ ?? '';
const NO_BEACON = 'esta sesión no tiene beacon: reiníciala para controlarla desde aquí';
const SESSION_GONE = 'esta sesión ya no está en marcha';
// Rows per older page fetched when a transcript is scrolled to its top.
const PAGE_ROWS = 200;
// Distance from the top of a transcript (px) at which the older page loads.
const OLDER_EDGE = 80;
const GRID = 16;
// Smallest a tile can be dragged down to with its grip.
const MIN_TILE_W = 360;
const MIN_TILE_H = 240;
// The prompt box grows with its text up to this share of the tile height.
const PROMPT_MAX_SHARE = 0.4;
// Same limits as the server applies to a console's live title.
const CONSOLE_TITLE_MAX = 80;
const GENERIC_TITLES = new Set(['claude code', 'claude']);

/* ------------------------------------------------------ icons, motion */

// Markup for one icon of the sprite in index.html.
function icon(name) {
  return `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

// Same query as the CSS motion block: with reduced motion nothing animates.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Length of the close animation (.tile-leave, --dur-fast); the stand-in goes
// even if animationend never fires.
const TILE_LEAVE_MS = 150;
// "Ordenar" glide, and the pulse period of a working status dot (CSS dot-pulse).
const FLIP_MS = 300;
const PULSE_MS = 2000;

// A tile's first appearance: scales up and fades in once (.tile-enter).
function animateIn(el) {
  if (reducedMotion.matches) return;
  el.classList.add('tile-enter');
  const done = (e) => {
    if (e.target !== el) return;
    el.classList.remove('tile-enter');
    el.removeEventListener('animationend', done);
  };
  el.addEventListener('animationend', done);
}

// Takes a tile's element out of the DOM. With `animate`, an inert copy takes
// its place and fades out, while the live element still goes away at once,
// so everything that checks isConnected sees exactly what it did before.
function removeTileEl(el, animate) {
  if (!animate || reducedMotion.matches || !el.isConnected) {
    el.remove();
    return;
  }
  const ghost = el.cloneNode(true);
  // a cloned iframe would load its page again
  for (const frame of ghost.querySelectorAll('iframe')) frame.remove();
  // cloneNode carries attributes only: copy what is typed and scrolled
  const fields = el.querySelectorAll('input, textarea');
  ghost.querySelectorAll('input, textarea').forEach((f, i) => (f.value = fields[i]?.value ?? ''));
  const scrolls = [...el.querySelectorAll('.s-log')].map((n) => n.scrollTop);
  ghost.classList.remove('tile-enter');
  ghost.classList.add('tile-leave');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  el.replaceWith(ghost);
  ghost.querySelectorAll('.s-log').forEach((n, i) => (n.scrollTop = scrolls[i] ?? 0));
  const drop = () => ghost.remove();
  ghost.addEventListener('animationend', (e) => e.target === ghost && drop());
  setTimeout(drop, TILE_LEAVE_MS + 100);
}

// Every working dot pulses on one shared clock, so a dot rebuilt by a
// re-render picks the pulse up mid-beat instead of restarting it.
function syncPulse(dot) {
  dot.style.animationDelay = `${-(performance.now() % PULSE_MS)}ms`;
}

let board = { version: 1, activeWorkspaceId: null, workspaces: [] };
let aliveIds = new Set();
let renderedWorkspaceId = null;
let cam = { x: 0, y: 0, zoom: 1 };
let zTop = 1;

/** console id -> { kind, el, term, fit, entry } */
const tiles = new Map();
/** session key -> { kind, el, entry, log, input, offset, pending, busy, … } */
const sessionTiles = new Map();
/** web tile id -> { kind: 'web', el, entry, frame, input, url, history, … } */
const webTiles = new Map();
/** session key -> the session as the server last reported it */
let liveSessions = new Map();

const theme = {
  background: '#0b0d10',
  foreground: '#d8dee9',
  cursor: '#5aa9e6',
  selectionBackground: '#2b3a4a',
  black: '#0b0d10',
  red: '#e06c75',
  green: '#4ec98a',
  yellow: '#e5c07b',
  blue: '#5aa9e6',
  magenta: '#c678dd',
  cyan: '#56b6c2',
  white: '#d8dee9',
};

/* ------------------------------------------------------------- fetch */

function api(url, opts = {}) {
  return fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), 'x-board-token': TOKEN } });
}

/* ------------------------------------------------------------ socket */

let ws = null;
let retry = 1000;

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.addEventListener('open', () => {
    retry = 1000;
    chip.classList.add('hidden');
    send({ t: 'hello', token: TOKEN });
    // The server replays its ring buffer on attach, so wipe local scrollback first.
    for (const [id, tile] of tiles) {
      tile.term.reset();
      send({ t: 'attach', id, cols: tile.term.cols, rows: tile.term.rows });
    }
  });
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    onMessage(msg);
  });
  ws.addEventListener('close', () => {
    chip.classList.remove('hidden');
    setTimeout(connect, retry);
    retry = Math.min(retry * 2, 10000);
  });
  ws.addEventListener('error', () => ws.close());
}

function send(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function onMessage(msg) {
  if (msg.t === 'state') {
    board = msg.state;
    aliveIds = new Set(msg.alive ?? []);
    render();
    return;
  }
  if (msg.t === 'sessions') {
    const list = msg.sessions ?? [];
    const prev = liveSessions;
    liveSessions = new Map(list.map((s) => [sessionKey(s), s]));
    markFinished(prev);
    sessionsChip.textContent = `${list.length} sesiones`;
    for (const tile of sessionTiles.values()) paintSession(tile);
    renderSidebar();
    scheduleThreads();
    return;
  }
  if (msg.t === 'data') {
    tiles.get(msg.id)?.term.write(msg.chunk);
    return;
  }
  if (msg.t === 'exit') {
    aliveIds.delete(msg.id);
    const tile = tiles.get(msg.id);
    if (tile) {
      paintConsoleAlive(tile);
      tile.term.write(`\r\n\x1b[90m[exited ${msg.code}]\x1b[0m\r\n`);
    }
    renderSidebar();
    return;
  }
  // A relaunched console starts over in its own tile; the chunk is whatever
  // the new pty buffered so far (a re-attached tmux pane's history).
  if (msg.t === 'reset') {
    aliveIds.add(msg.id);
    const tile = tiles.get(msg.id);
    if (!tile) return;
    tile.term.reset();
    if (msg.chunk) tile.term.write(msg.chunk);
    paintConsoleAlive(tile);
    refit(tile);
    renderSidebar();
  }
}

/* ------------------------------------------------------------ camera */

function activeWorkspace() {
  return board.workspaces.find((w) => w.id === board.activeWorkspaceId) ?? null;
}

function applyCamera() {
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.zoom})`;
  scheduleMinimap();
}

let cameraTimer = null;
function saveCamera() {
  applyCamera();
  clearTimeout(cameraTimer);
  cameraTimer = setTimeout(() => {
    if (board.activeWorkspaceId) {
      send({ t: 'camera', workspaceId: board.activeWorkspaceId, x: cam.x, y: cam.y, zoom: cam.zoom });
    }
  }, 300);
}

// xterm measures character size with getBoundingClientRect, which the world's
// CSS scale would distort; measure and fit with the scale momentarily removed.
function unscaled(fn) {
  const saved = world.style.transform;
  world.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(1)`;
  try {
    return fn();
  } finally {
    world.style.transform = saved;
  }
}

function zoomAt(clientX, clientY, factor) {
  const rect = viewport.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const wx = (px - cam.x) / cam.zoom;
  const wy = (py - cam.y) / cam.zoom;
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom * factor));
  cam = { zoom, x: px - wx * zoom, y: py - wy * zoom };
  saveCamera();
}

function fitAll() {
  const workspace = activeWorkspace();
  fitEntries([...(workspace?.consoles ?? []), ...(workspace?.sessions ?? []), ...(workspace?.webs ?? [])]);
}

function fitSessions() {
  fitEntries(activeWorkspace()?.sessions ?? []);
}

function fitEntries(entries, maxZoom = MAX_ZOOM) {
  if (!entries.length) {
    cam = { x: 0, y: 0, zoom: 1 };
    saveCamera();
    return;
  }
  const minX = Math.min(...entries.map((c) => c.x));
  const minY = Math.min(...entries.map((c) => c.y));
  const maxX = Math.max(...entries.map((c) => c.x + c.w));
  const maxY = Math.max(...entries.map((c) => c.y + c.h));
  // The sidebar overlays the canvas, so fit into the part it leaves uncovered.
  const left = sidebarInset();
  const vw = viewport.clientWidth - left;
  const vh = viewport.clientHeight;
  const pad = 40;
  const zoom = Math.min(
    maxZoom,
    Math.max(MIN_ZOOM, Math.min((vw - pad * 2) / (maxX - minX), (vh - pad * 2) / (maxY - minY))),
  );
  cam = {
    zoom,
    x: left + (vw - (maxX - minX) * zoom) / 2 - minX * zoom,
    y: (vh - (maxY - minY) * zoom) / 2 - minY * zoom,
  };
  saveCamera();
}

// Centre one tile in the uncovered canvas without blowing small tiles up past 1:1.
// Picking a tile (sidebar or kanban card) always lands on the canvas.
function focusTile(tile) {
  if (view !== 'canvas') setView('canvas');
  fitEntries([tile.entry], 1);
  raise(tile);
  if (tile.kind === 'session') pollTranscript(tile);
}

function screenToWorld(clientX, clientY) {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - cam.x) / cam.zoom,
    y: (clientY - rect.top - cam.y) / cam.zoom,
  };
}

// Capture phase, so the canvas decides before xterm or a transcript sees the
// wheel: only the focused tile keeps its own scrollback (terminal or
// transcript); over any other tile the wheel pans and cmd/ctrl+wheel zooms.
viewport.addEventListener(
  'wheel',
  (e) => {
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY / 220));
      return;
    }
    if (e.target.closest('.tile.focused .tile-term, .tile.focused .s-log')) return;
    e.preventDefault();
    e.stopPropagation();
    cam.x -= e.deltaX;
    cam.y -= e.deltaY;
    saveCamera();
  },
  { passive: false, capture: true },
);

/* ------------------------------------------------------ pointer drags */

// Every drag (tile move and resize, minimap, canvas pan) runs through one
// controller. Pointer capture routes the gesture to the element it started on,
// but capture can be lost (focus loss, a release outside the window, the
// element re-rendered) and a lost pointerup used to leave the drag armed: the
// tile then followed the bare mouse whenever it passed over its header. So the
// move/up listeners live on window, and any sign that the button that started
// the drag is no longer down ends it as a drop.
/** e.button -> its bit in e.buttons */
const BUTTON_BITS = [1, 4, 2, 8, 16];
/** @type {{ el: Element, id: number, bit: number, move: (e: PointerEvent) => void, end: () => void } | null} */
let activeDrag = null;

// While anything is dragged, every iframe gets a shield so it cannot swallow
// the pointer (and its pointerup) halfway through.
function setDragging(on) {
  document.body.classList.toggle('dragging', on);
}

function startDrag(el, e, { move, end }) {
  endDrag();
  activeDrag = { el, id: e.pointerId, bit: BUTTON_BITS[e.button] ?? 1, move, end };
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // capture is a nicety: the window listeners below still see the gesture
  }
  setDragging(true);
}

/** Ends the active drag, if any, as a drop. Safe to call any number of times. */
function endDrag() {
  const drag = activeDrag;
  if (!drag) return;
  activeDrag = null;
  try {
    if (drag.el.hasPointerCapture(drag.id)) drag.el.releasePointerCapture(drag.id);
  } catch {
    // the element may be gone already
  }
  setDragging(false);
  drag.end();
}

function buttonReleased(e) {
  return !!activeDrag && (e.buttons & activeDrag.bit) === 0;
}

window.addEventListener(
  'pointermove',
  (e) => {
    if (!activeDrag) return;
    if (buttonReleased(e)) return endDrag();
    if (e.pointerId === activeDrag.id) activeDrag.move(e);
  },
  true,
);
// Mouse moves keep coming even when the pointer stream was cut short.
window.addEventListener('mousemove', (e) => buttonReleased(e) && endDrag(), true);
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, (e) => activeDrag?.id === e.pointerId && endDrag(), true);
}
window.addEventListener('lostpointercapture', (e) => buttonReleased(e) && endDrag(), true);
document.documentElement.addEventListener('mouseleave', (e) => buttonReleased(e) && endDrag());
window.addEventListener('blur', () => endDrag());
document.addEventListener('visibilitychange', () => document.hidden && endDrag());

let spaceDown = false;

function setSpaceDown(on) {
  spaceDown = on;
  // shields every iframe so a space-drag over a focused web tile still pans
  document.body.classList.toggle('space-pan', on);
}

// A right-drag pans as well. Only a right-drag that really moved swallows the
// context menu; a plain right-click keeps the native one.
const RIGHT_PAN_SLOP = 4;
// Right-drag pans that end with no menu having arrived are remembered this long, for
// platforms (Windows) that send the contextmenu right after the release.
const RIGHT_PAN_MENU_MS = 1000;
// Where the native menu matters: text fields and terminals (copy/paste).
const NATIVE_MENU = 'input, textarea, [contenteditable], .tile-term';
/** the latest right-button pan: { x0, y0, moved, text, until } */
let rightPan = null;

// Capture phase as well: a middle-drag, right-drag or space-drag pans even
// over a focused tile, without focusing it, starting a selection or a header
// drag. preventDefault on pointerdown also suppresses the mousedown xterm
// listens to.
viewport.addEventListener(
  'pointerdown',
  (e) => {
    const middle = e.button === 1;
    const right = e.button === 2;
    const spacePan = spaceDown && e.button === 0;
    if (!middle && !right && !spacePan) return;
    e.preventDefault();
    e.stopPropagation();
    let px = e.clientX;
    let py = e.clientY;
    const pan = right
      ? { x0: e.clientX, y0: e.clientY, moved: false, text: !!e.target.closest?.(NATIVE_MENU), until: 0 }
      : null;
    viewport.classList.add('panning');
    startDrag(viewport, e, {
      move(ev) {
        cam.x += ev.clientX - px;
        cam.y += ev.clientY - py;
        px = ev.clientX;
        py = ev.clientY;
        if (pan && Math.hypot(px - pan.x0, py - pan.y0) > RIGHT_PAN_SLOP) pan.moved = true;
        saveCamera();
      },
      end() {
        viewport.classList.remove('panning');
        if (pan) pan.until = Date.now() + RIGHT_PAN_MENU_MS;
      },
    });
    // after startDrag, whose endDrag() may still close out an older pan
    if (pan) rightPan = pan;
  },
  true,
);

// macOS and Linux open the menu on press, before any movement can tell a
// click from a drag: over text the native menu wins and the pan is dropped,
// anywhere else the pan wins. Windows opens it on release, after the fact.
window.addEventListener(
  'contextmenu',
  (e) => {
    const pan = rightPan;
    if (!pan) return;
    const pressing = !pan.until;
    if (pressing && !pan.moved && pan.text) {
      rightPan = null;
      endDrag();
      return;
    }
    if (!pressing) {
      rightPan = null;
      if (!pan.moved || Date.now() > pan.until) return;
    }
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);

/* -------------------------------------------------- xterm under zoom */

// xterm.js hit-tests a mouse event as (clientX - screenRect.left) / cellWidth:
// the rect is in screen pixels but the cell width in unscaled CSS pixels, so
// under the world's scale every click, selection, link and mouse report (tmux)
// lands off by the zoom factor. Before xterm sees an event, its client
// coordinates are rewritten into the unscaled space of the terminal it belongs
// to. xterm reads only clientX/clientY (pageY just for touch), and a capture
// listener on window runs ahead of its element and document listeners.
const XTERM_MOUSE = ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
/** screen element of the terminal a button press started in, until release */
let pressedScreen = null;

function unscaleMouse(e) {
  // cmd/ctrl+wheel (and pinch) zooms the canvas around the real pointer
  if (e.type === 'wheel' && (e.metaKey || e.ctrlKey)) return;
  const own = e.target instanceof Element ? e.target.closest('.xterm')?.querySelector('.xterm-screen') : null;
  if (e.type === 'mousedown') pressedScreen = own ?? null;
  else if (e.type === 'mousemove' && !e.buttons) pressedScreen = null;
  // A drag keeps measuring against the terminal it started in, even when the
  // pointer leaves it (selection and tmux drags listen on the document).
  const screen = pressedScreen ?? own;
  if (e.type === 'mouseup') pressedScreen = null;
  if (!screen) return;
  const rect = screen.getBoundingClientRect();
  const scale = screen.offsetWidth ? rect.width / screen.offsetWidth : cam.zoom;
  if (!scale || Math.abs(scale - 1) < 1e-3) return;
  const x = rect.left + (e.clientX - rect.left) / scale;
  const y = rect.top + (e.clientY - rect.top) / scale;
  Object.defineProperty(e, 'clientX', { value: x, configurable: true });
  Object.defineProperty(e, 'clientY', { value: y, configurable: true });
}

for (const type of XTERM_MOUSE) window.addEventListener(type, unscaleMouse, { capture: true, passive: true });

function typingTarget(el) {
  if (!el || typeof el.closest !== 'function') return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || !!el.closest('.tile-term');
}

window.addEventListener('keydown', (e) => {
  if (typingTarget(e.target)) return;
  if (e.code === 'Space') {
    if (!spaceDown) setSpaceDown(true);
    e.preventDefault();
    return;
  }
  if (e.key === '0') fitAll();
  if (e.key === 'Escape') {
    if (!picker.classList.contains('hidden')) hidePicker();
    else if (view === 'kanban') setView('canvas');
  }
  // `v` flips canvas <-> kanban; cmd/ctrl+v stays a paste
  if ((e.key === 'v' || e.key === 'V') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
    setView(view === 'kanban' ? 'canvas' : 'kanban');
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') setSpaceDown(false);
});

// A keyup that lands in another window would leave space-pan stuck on.
window.addEventListener('blur', () => setSpaceDown(false));

/* ------------------------------------------------------------- tiles */

function makeTile(entry) {
  const el = document.createElement('div');
  el.className = 'tile';
  el.innerHTML = `
    <div class="tile-head">
      <span class="dot"></span>
      <input class="tile-title" type="text" spellcheck="false" />
      <span class="tile-cwd"></span>
      <button class="tile-relaunch bar-btn hidden">${icon('rotate-ccw')}Relanzar</button>
      <button class="tile-lock" title="fijar tile" aria-label="fijar tile" aria-pressed="false">${icon('lock-open')}</button>
      <button class="tile-kill" title="kill" aria-label="kill">${icon('x')}</button>
    </div>
    <div class="tile-term"></div>
    <div class="grip"></div>`;
  world.appendChild(el);

  const term = new Terminal({
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 12,
    cursorBlink: true,
    scrollback: 5000,
    allowProposedApi: true,
    theme,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);

  const tile = { kind: 'console', el, term, fit, entry };
  tiles.set(entry.id, tile);
  placeTile(tile, entry);

  unscaled(() => {
    term.open(el.querySelector('.tile-term'));
    fit.fit();
  });

  term.onData((data) => send({ t: 'input', id: entry.id, data }));
  // The agent's terminal title (what VS Code shows on its tabs) paints right
  // away; the server parses the same bytes and persists it for every tab.
  term.onTitleChange((raw) => {
    const live = cleanTitle(raw);
    if (!live || live === tile.entry.liveTitle) return;
    tile.entry.liveTitle = live;
    paintConsoleTitle(tile);
    renderSidebar();
  });
  el.addEventListener('pointerdown', () => raise(tile), true);
  el.querySelector('.tile-term').addEventListener('pointerdown', () => term.focus());
  el.querySelector('.tile-kill').addEventListener('click', () => send({ t: 'kill', id: entry.id }));
  el.querySelector('.tile-relaunch').addEventListener('click', () => relaunchConsole(tile));

  const title = el.querySelector('.tile-title');
  title.addEventListener('change', () => send({ t: 'rename', id: entry.id, title: title.value }));
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') title.blur();
  });

  dragHeader(tile);
  dragGrip(tile);
  bindLock(tile);
  bindFileDrop(tile);

  send({ t: 'attach', id: entry.id, cols: term.cols, rows: term.rows });
  // in front, but not focused: the wheel keeps panning until it is clicked
  raise(tile, false);
  // after xterm has measured and fitted, so the animation never skews a fit
  animateIn(el);
  return tile;
}

function placeTile(tile, entry) {
  keepDragged(tile, entry);
  const resized = tile.entry.w !== entry.w || tile.entry.h !== entry.h;
  tile.entry = entry;
  paintLock(tile);
  tile.el.style.left = `${entry.x}px`;
  tile.el.style.top = `${entry.y}px`;
  tile.el.style.width = `${entry.w}px`;
  tile.el.style.height = `${entry.h}px`;
  paintConsoleTitle(tile);
  tile.el.querySelector('.tile-cwd').textContent = entry.cwd;
  paintConsoleAlive(tile);
  // A size that arrives from elsewhere (another tab) still has to reflow xterm.
  if (resized && tile.term.element) refit(tile);
}

// A dead console dims and offers a relaunch, which resumes its last known
// Claude session when the server has one.
function paintConsoleAlive(tile) {
  const alive = aliveIds.has(tile.entry.id);
  tile.el.querySelector('.dot').classList.toggle('alive', alive);
  tile.el.classList.toggle('dead', !alive);
  const relaunch = tile.el.querySelector('.tile-relaunch');
  relaunch.classList.toggle('hidden', alive);
  relaunch.title = relaunchHint(tile.entry);
}

function relaunchHint({ claudeSession, agent, args }) {
  // same rule as the server: a known session, else one its args resumed
  const sid =
    claudeSession || (agent === 'claude' && ['--resume', '-r'].includes(args?.[0]) ? args[1] ?? '' : '');
  return sid
    ? `sesión terminada: relanzar con claude --resume ${sid}`
    : 'sesión terminada: relanzar en la misma carpeta';
}

function relaunchConsole(tile) {
  send({ t: 'console.relaunch', id: tile.entry.id, cols: tile.term.cols, rows: tile.term.rows });
}

/* --------------------------------------------------------- file drop */

// Browsers never expose a dropped file's real path, so the bytes go to the
// server and the path of its copy is typed into the tile instead.
const UPLOAD_MAX = 50 * 1024 * 1024;

function hasFiles(e) {
  return [...(e.dataTransfer?.types ?? [])].includes('Files');
}

// Whether a dropped path would reach anything: a live console over an open
// socket, or a session prompt that can send.
function dropTarget(tile) {
  if (tile.kind === 'console') return aliveIds.has(tile.entry.id) && ws?.readyState === WebSocket.OPEN;
  return tile.kind === 'session' && !tile.input.disabled;
}

// Escaped the way Terminal does for a Finder drop, so a path with spaces
// still reads as one argument.
function shellPath(p) {
  return p.replace(/([\s\\'"()&;|<>$`!*?[\]{}#~])/g, '\\$1');
}

function showTileNote(tile, text) {
  let note = tile.el.querySelector('.tile-note');
  if (!note) {
    note = document.createElement('div');
    note.className = 'tile-note hidden';
    note.setAttribute('role', 'status');
    tile.el.appendChild(note);
  }
  note.textContent = text;
  note.classList.toggle('hidden', !text);
}

function bindFileDrop(tile) {
  const { el } = tile;
  el.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    el.classList.add('drop-hover');
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('drop-hover');
  });
  el.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('drop-hover');
    dropFiles(tile, [...e.dataTransfer.files]);
  });
}

async function dropFiles(tile, files) {
  if (!files.length) return;
  if (!dropTarget(tile)) {
    showToast('terminal muerta — relanza primero');
    return;
  }
  // the path is typed into this tile next, so it becomes the focused one
  raise(tile);
  const big = files.filter((f) => f.size > UPLOAD_MAX);
  if (big.length) showToast(`demasiado grande (máx. 50 MB): ${big.map((f) => f.name).join(', ')}`);
  const paths = [];
  showTileNote(tile, 'subiendo archivo…');
  // one request per file, in order, so the paths land as they were dropped
  for (const file of files.filter((f) => f.size <= UPLOAD_MAX)) {
    try {
      const res = await api('/api/upload', {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
        body: file,
      });
      const data = res.ok ? await res.json() : null;
      if (data?.path) paths.push(shellPath(data.path));
      else showToast(`no se pudo subir ${file.name}`);
    } catch {
      showToast(`no se pudo subir ${file.name}`);
    }
  }
  showTileNote(tile, '');
  if (!paths.length) return;
  // the tile may have died while the upload ran
  if (!dropTarget(tile)) {
    showToast('terminal muerta — relanza primero');
    return;
  }
  const text = `${paths.join(' ')} `;
  if (tile.kind === 'console') {
    send({ t: 'input', id: tile.entry.id, data: text });
    tile.term.focus();
    return;
  }
  const { input } = tile;
  input.value += input.value && !/\s$/.test(input.value) ? ` ${text}` : text;
  fitPrompt(tile);
  focusPrompt(tile);
}

// A file dropped beside a tile would otherwise make the browser open it in
// place of the board.
window.addEventListener('dragover', (e) => {
  if (hasFiles(e)) e.preventDefault();
});
window.addEventListener('drop', (e) => {
  if (hasFiles(e)) e.preventDefault();
});

// Cmd+V of an image (a screenshot) into a console or session prompt takes the
// same road as a drop: upload, then type the copy's path. Captured, because
// xterm's own paste handler stops propagation. Clipboards that also carry
// plain text (a spreadsheet range, a Finder file) keep pasting text as before.
function pastedImages(data) {
  if (!data || [...data.types].includes('text/plain')) return [];
  const stamp = Date.now();
  return [...data.items]
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item, i) => {
      const file = item.getAsFile();
      if (!file) return null;
      // browsers name every clipboard image "image.png"; only a real name survives
      if (file.name && !/^image\.\w+$/i.test(file.name)) return file;
      const ext = item.type.split('/')[1]?.replace(/\W.*$/, '') || 'png';
      return new File([file], `pegado-${stamp}${i ? `-${i}` : ''}.${ext}`, { type: file.type });
    })
    .filter(Boolean);
}

window.addEventListener(
  'paste',
  (e) => {
    const el = e.target instanceof Element ? e.target.closest('.tile') : null;
    const tile = el
      ? allTiles().find((t) => t.el === el)
      : e.target === document.body
        ? allTiles().find((t) => t.el.classList.contains('focused'))
        : null;
    if (tile?.kind !== 'console' && tile?.kind !== 'session') return;
    // a header field (the title being renamed) keeps its own paste
    const field = e.target instanceof Element && e.target.matches('input, textarea');
    if (field && !e.target.closest('.tile-term') && e.target !== tile.input) return;
    const files = pastedImages(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    e.stopPropagation();
    dropFiles(tile, files);
  },
  true,
);

// Mirrors the server's cleanTitle: one line, no leading status glyph (✳ or a
// spinner), no generic placeholder. '' means "no usable title".
function cleanTitle(raw) {
  if (typeof raw !== 'string') return '';
  const text = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}]+\s+/u, '');
  if (!text || GENERIC_TITLES.has(text.toLowerCase())) return '';
  const chars = [...text];
  return chars.length > CONSOLE_TITLE_MAX ? `${chars.slice(0, CONSOLE_TITLE_MAX - 1).join('')}…` : text;
}

// A name typed into the header wins; otherwise the live session title, and
// only without one the generic `agent · folder` name.
function consoleTitle(entry) {
  if (entry.named) return entry.title;
  return entry.liveTitle || entry.title;
}

function paintConsoleTitle(tile) {
  const title = tile.el.querySelector('.tile-title');
  const text = consoleTitle(tile.entry);
  title.title = text;
  if (document.activeElement !== title) title.value = text;
}

// Bring a tile to the front; with `focus` it also becomes the one focused
// tile, the only one whose content takes the wheel (and, for a web tile, the
// pointer) instead of the canvas.
function raise(tile, focus = true) {
  tile.el.style.zIndex = String(++zTop);
  if (focus) setFocused(tile);
  scheduleMinimap();
}

/** null unfocuses every tile */
function setFocused(tile) {
  for (const other of allTiles()) other.el.classList.toggle('focused', other === tile);
}

function allTiles() {
  return [...tiles.values(), ...sessionTiles.values(), ...webTiles.values()];
}

function refit(tile) {
  unscaled(() => tile.fit.fit());
  send({ t: 'resize', id: tile.entry.id, cols: tile.term.cols, rows: tile.term.rows });
}

function sendMove(tile) {
  const e = tile.entry;
  if (tile.kind === 'session') {
    send({ t: 'session.move', id: e.sessionId, x: e.x, y: e.y, w: e.w, h: e.h, locked: !!e.locked });
    return;
  }
  if (tile.kind === 'web') {
    send({ t: 'web.move', id: e.id, x: e.x, y: e.y, w: e.w, h: e.h, locked: !!e.locked });
    return;
  }
  send({ t: 'move', id: e.id, x: e.x, y: e.y, w: e.w, h: e.h, locked: !!e.locked });
}

/** tiles a drag in this tab is moving or resizing right now */
const draggedTiles = new Set();

// Another tab's moves arrive as a full state push; a tile this tab is
// dragging keeps its live geometry instead of jumping back under the pointer.
function keepDragged(tile, entry) {
  if (!draggedTiles.has(tile)) return;
  entry.x = tile.entry.x;
  entry.y = tile.entry.y;
  entry.w = tile.entry.w;
  entry.h = tile.entry.h;
}

// A locked tile is pinned: no header drag, no resize, left out of group
// drags and of "Ordenar". The flag rides along with the tile's move message.
function bindLock(tile) {
  tile.el.querySelector('.tile-lock').addEventListener('click', () => {
    tile.entry.locked = !tile.entry.locked;
    paintLock(tile);
    sendMove(tile);
  });
}

function paintLock(tile) {
  const locked = !!tile.entry.locked;
  const btn = tile.el.querySelector('.tile-lock');
  tile.el.classList.toggle('locked', locked);
  // only swapped on a real change: a re-render must not rebuild the icon
  if (btn.dataset.locked !== String(locked)) {
    btn.dataset.locked = String(locked);
    btn.innerHTML = icon(locked ? 'lock' : 'lock-open');
  }
  btn.title = locked ? 'tile fijado: clic para soltar' : 'fijar tile';
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', String(locked));
}

function setTilePos(tile, x, y) {
  tile.entry.x = x;
  tile.entry.y = y;
  tile.el.style.left = `${x}px`;
  tile.el.style.top = `${y}px`;
}

// The other unlocked tiles of a tile's root project (same grouping as the
// threads); web tiles have no project and never take part in a group.
function projectPeers(tile) {
  if (tile.kind === 'web') return [];
  const project = tileProject(tile);
  if (!project) return [];
  return [...tiles.values(), ...sessionTiles.values()].filter(
    (t) => t !== tile && !t.entry.locked && tileProject(t) === project,
  );
}

// A header drag carries the whole project along (same delta for every tile,
// so the cluster keeps its shape); holding Alt moves just the one tile.
// Alt is read on every move, so it can be pressed or let go mid-drag.
function dragHeader(tile) {
  const head = tile.el.querySelector('.tile-head');
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('input, button') || tile.entry.locked) return;
    const start = { px: e.clientX, py: e.clientY, x: tile.entry.x, y: tile.entry.y, moved: false };
    const peers = projectPeers(tile).map((t) => ({ tile: t, x: t.entry.x, y: t.entry.y }));
    let group = !e.altKey;
    let marked = false;
    const color = peers.length ? projectColor(tileProject(tile)) : '';
    const markPeers = (on) => {
      marked = on;
      for (const p of peers) {
        p.tile.el.classList.toggle('group-peer', on);
        if (on) p.tile.el.style.setProperty('--group', color);
      }
    };
    // Peers follow the dragged tile's offset, or sit at their start without a group.
    const placePeers = () => {
      const dx = group ? tile.entry.x - start.x : 0;
      const dy = group ? tile.entry.y - start.y : 0;
      for (const p of peers) if (p.tile.el.isConnected) setTilePos(p.tile, p.x + dx, p.y + dy);
    };
    const moving = [tile, ...peers.map((p) => p.tile)];
    e.preventDefault();
    // an "Ordenar" glide still running would offset the tiles from the pointer
    cancelFlips();
    startDrag(head, e, {
      move(ev) {
        if (!start.moved) for (const t of moving) draggedTiles.add(t);
        start.moved = true;
        group = !ev.altKey;
        if (marked !== group) markPeers(group);
        setTilePos(tile, start.x + (ev.clientX - start.px) / cam.zoom, start.y + (ev.clientY - start.py) / cam.zoom);
        placePeers();
        scheduleMinimap();
        scheduleThreads();
      },
      end() {
        for (const t of moving) draggedTiles.delete(t);
        markPeers(false);
        // Soft snap: free movement while dragging, grid-aligned once released.
        // Only the dragged tile snaps; peers keep the very same delta.
        if (start.moved && tile.el.isConnected) {
          setTilePos(tile, Math.round(tile.entry.x / GRID) * GRID, Math.round(tile.entry.y / GRID) * GRID);
          placePeers();
          scheduleMinimap();
          scheduleThreads();
        }
        // a tile closed mid-drag has nothing left to place
        if (tile.el.isConnected) sendMove(tile);
        if (!start.moved) return;
        for (const p of peers) {
          const t = p.tile;
          if (t.el.isConnected && (t.entry.x !== p.x || t.entry.y !== p.y)) sendMove(t);
        }
      },
    });
  });
}

function dragGrip(tile) {
  const grip = tile.el.querySelector('.grip');
  let frame = 0;
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || tile.entry.locked) return;
    const start = { px: e.clientX, py: e.clientY, w: tile.entry.w, h: tile.entry.h };
    e.preventDefault();
    cancelFlips();
    startDrag(grip, e, {
      move(ev) {
        tile.entry.w = Math.max(MIN_TILE_W, start.w + (ev.clientX - start.px) / cam.zoom);
        tile.entry.h = Math.max(MIN_TILE_H, start.h + (ev.clientY - start.py) / cam.zoom);
        tile.el.style.width = `${tile.entry.w}px`;
        tile.el.style.height = `${tile.entry.h}px`;
        scheduleMinimap();
        scheduleThreads();
        if (tile.kind === 'session') fitPrompt(tile);
        if (!tile.fit) return;
        if (!frame) frame = requestAnimationFrame(() => {
          frame = 0;
          unscaled(() => tile.fit.fit());
        });
      },
      end() {
        draggedTiles.delete(tile);
        cancelAnimationFrame(frame);
        frame = 0;
        if (!tile.el.isConnected) return;
        if (tile.fit) refit(tile);
        sendMove(tile);
      },
    });
    draggedTiles.add(tile);
  });
}

// `animate`: the tile was closed on its own (not swept away by a workspace
// switch), so it fades out where it stood.
function dropTile(id, animate = false) {
  const tile = tiles.get(id);
  if (!tile) return;
  // the stand-in is cloned before xterm takes its rows away
  removeTileEl(tile.el, animate);
  tile.term.dispose();
  tiles.delete(id);
}

/* ------------------------------------------------------------ render */

function render() {
  renderTabs();
  const workspace = activeWorkspace();
  if (!workspace) {
    for (const id of [...tiles.keys()]) dropTile(id);
    for (const id of [...sessionTiles.keys()]) dropSessionTile(id);
    for (const id of [...webTiles.keys()]) dropWebTile(id);
    renderSidebar();
    scheduleMinimap();
    scheduleThreads();
    return;
  }
  if (workspace.id !== renderedWorkspaceId) {
    for (const id of [...tiles.keys()]) dropTile(id);
    for (const id of [...sessionTiles.keys()]) dropSessionTile(id);
    for (const id of [...webTiles.keys()]) dropWebTile(id);
    renderedWorkspaceId = workspace.id;
    cam = { ...workspace.camera };
    applyCamera();
  }
  const ids = new Set(workspace.consoles.map((c) => c.id));
  for (const id of [...tiles.keys()]) if (!ids.has(id)) dropTile(id, true);
  for (const entry of workspace.consoles) {
    const tile = tiles.get(entry.id);
    if (tile) placeTile(tile, entry);
    else makeTile(entry);
  }
  const keys = new Set(workspace.sessions.map((s) => s.sessionId));
  for (const key of [...sessionTiles.keys()]) if (!keys.has(key)) dropSessionTile(key, true);
  for (const entry of workspace.sessions) {
    const tile = sessionTiles.get(entry.sessionId);
    if (tile) placeSessionTile(tile, entry);
    else makeSessionTile(entry);
  }
  const webs = workspace.webs ?? [];
  const webIds = new Set(webs.map((t) => t.id));
  for (const id of [...webTiles.keys()]) if (!webIds.has(id)) dropWebTile(id, true);
  for (const entry of webs) {
    const tile = webTiles.get(entry.id);
    if (tile) placeWebTile(tile, entry);
    else makeWebTile(entry);
  }
  hint.classList.toggle('hidden', workspace.consoles.length + workspace.sessions.length + webs.length > 0);
  flushPendingFocus();
  renderSidebar();
  scheduleMinimap();
  scheduleThreads();
}

function renderTabs() {
  tabsEl.textContent = '';
  for (const w of board.workspaces) {
    const btn = document.createElement('button');
    btn.className = 'tab' + (w.id === board.activeWorkspaceId ? ' active' : '');
    btn.textContent = w.name;
    btn.title = 'double-click to rename';
    btn.addEventListener('click', () => send({ t: 'workspace.active', id: w.id }));
    btn.addEventListener('dblclick', () => renameTab(btn, w));
    tabsEl.appendChild(btn);
  }
}

function renameTab(btn, workspace) {
  const input = document.createElement('input');
  input.type = 'text';
  input.value = workspace.name;
  input.style.width = '120px';
  btn.replaceWith(input);
  input.focus();
  input.select();
  const commit = () => {
    const name = input.value.trim();
    if (name && name !== workspace.name) send({ t: 'workspace.rename', id: workspace.id, name });
    else renderTabs();
  };
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') renderTabs();
  });
}

/* ------------------------------------------------------- top bar UI */

menuBtn.addEventListener('click', () => {
  menuEl.textContent = '';
  for (const w of board.workspaces) {
    const item = document.createElement('button');
    item.textContent = w.name;
    if (w.id === board.activeWorkspaceId) item.className = 'active';
    item.addEventListener('click', () => {
      send({ t: 'workspace.active', id: w.id });
      menuEl.classList.add('hidden');
    });
    menuEl.appendChild(item);
  }
  menuEl.classList.toggle('hidden');
});

document.addEventListener('pointerdown', (e) => {
  if (!menuEl.classList.contains('hidden') && !e.target.closest('.menu')) {
    menuEl.classList.add('hidden');
  }
  if (!picker.classList.contains('hidden') && !e.target.closest('#picker')) hidePicker();
});

addBtn.addEventListener('click', () => {
  addBtn.classList.add('hidden');
  addForm.classList.remove('hidden');
  addInput.value = '';
  addInput.focus();
});

addForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = addInput.value.trim();
  if (name) send({ t: 'workspace.new', name });
  closeAddForm();
});

addForm.querySelector('[data-cancel]').addEventListener('click', closeAddForm);

function closeAddForm() {
  addForm.classList.add('hidden');
  addBtn.classList.remove('hidden');
}

closeBtn.addEventListener('click', () => {
  closeBtn.classList.add('hidden');
  closeConfirm.classList.remove('hidden');
});

closeConfirm.querySelector('[data-confirm]').addEventListener('click', () => {
  if (board.activeWorkspaceId) send({ t: 'workspace.close', id: board.activeWorkspaceId });
  resetCloseConfirm();
});

closeConfirm.querySelector('[data-cancel]').addEventListener('click', resetCloseConfirm);

function resetCloseConfirm() {
  closeConfirm.classList.add('hidden');
  closeBtn.classList.remove('hidden');
}

/* ------------------------------------------------------ spawn picker */

const pickerCrumbs = document.getElementById('picker-crumbs');
const pickerOk = document.getElementById('picker-ok');

let pickerWorld = { x: 0, y: 0 };
// Directory currently browsed: { path, home, parent, sessions, dirs[] }.
let browse = null;
let browseSeq = 0;

viewport.addEventListener('dblclick', (e) => {
  if (e.target.closest('.tile')) return;
  pickerWorld = screenToWorld(e.clientX, e.clientY);
  showPicker(e.clientX, e.clientY);
});

async function showPicker(clientX, clientY) {
  picker.classList.remove('hidden');
  picker.style.left = `${Math.min(clientX, window.innerWidth - 360)}px`;
  picker.style.top = `${Math.min(clientY, window.innerHeight - 420)}px`;
  pickerPath.value = '';
  browse = null;
  pickerFilter.focus();
  await browseTo('');
}

// Load a directory listing; an empty path means the server default (~/Projects).
async function browseTo(dir) {
  const seq = ++browseSeq;
  let data = null;
  try {
    const res = await api(`/api/projects${dir ? `?path=${encodeURIComponent(dir)}` : ''}`);
    if (res.ok) data = await res.json();
  } catch {
    /* keep the current listing */
  }
  if (seq !== browseSeq || !data) return;
  browse = data;
  pickerFilter.value = '';
  pickerPath.value = data.path;
  renderProjects();
}

function chatLabel(n) {
  return `${n} ${n === 1 ? 'chat' : 'chats'}`;
}

function renderCrumbs() {
  pickerCrumbs.textContent = '';
  if (!browse) return;
  const { home, path: dir } = browse;
  const rel = dir === home ? '' : dir.slice(home.length + 1);
  const steps = [{ label: '~', path: home }];
  let acc = home;
  for (const part of rel ? rel.split('/') : []) {
    acc = `${acc}/${part}`;
    steps.push({ label: part, path: acc });
  }
  steps.forEach((step, i) => {
    if (i) pickerCrumbs.append(' / ');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'crumb';
    btn.textContent = step.label;
    btn.title = step.path;
    btn.disabled = i === steps.length - 1;
    btn.addEventListener('click', () => browseTo(step.path));
    pickerCrumbs.appendChild(btn);
  });
}

// Row click drills into the folder; the trailing button opens a console there
// in one click, which keeps the old fast path for top-level projects.
function renderProjects() {
  renderCrumbs();
  pickerList.textContent = '';
  if (!browse) return;
  pickerOk.textContent = browse.sessions ? `Abrir aquí · ${chatLabel(browse.sessions)}` : 'Abrir aquí';
  const needle = pickerFilter.value.toLowerCase();
  if (browse.parent && !needle) {
    const up = document.createElement('li');
    up.className = 'up';
    up.textContent = '..';
    up.title = browse.parent;
    up.addEventListener('click', () => browseTo(browse.parent));
    pickerList.appendChild(up);
  }
  const dirs = browse.dirs.filter((d) => d.name.toLowerCase().includes(needle));
  for (const d of dirs) {
    const li = document.createElement('li');
    li.dataset.path = d.path;
    li.title = d.path;
    const name = document.createElement('span');
    name.className = 'pk-name';
    name.textContent = d.name;
    li.appendChild(name);
    if (d.git) {
      const git = document.createElement('span');
      git.className = 'pk-git';
      git.textContent = 'git';
      li.appendChild(git);
    }
    if (d.sessions) {
      const badge = document.createElement('span');
      badge.className = 'pk-chats';
      badge.textContent = chatLabel(d.sessions);
      li.appendChild(badge);
    }
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'pk-open';
    open.innerHTML = icon('play');
    open.title = `abrir consola en ${d.path}`;
    open.setAttribute('aria-label', open.title);
    open.addEventListener('click', (e) => {
      e.stopPropagation();
      pickerPath.value = d.path;
      spawnFromPicker();
    });
    li.appendChild(open);
    li.addEventListener('click', () => browseTo(d.path));
    pickerList.appendChild(li);
  }
  if (!dirs.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = needle ? 'sin coincidencias' : 'sin subcarpetas';
    pickerList.appendChild(empty);
  }
}

pickerFilter.addEventListener('input', renderProjects);
pickerFilter.addEventListener('keydown', (e) => {
  if (e.key === 'Backspace' && !pickerFilter.value && browse?.parent) {
    e.preventDefault();
    browseTo(browse.parent);
    return;
  }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const first = pickerList.querySelector('li[data-path]');
  if (first) browseTo(first.dataset.path);
  else if (!pickerFilter.value) spawnFromPicker();
});
pickerPath.addEventListener('keydown', (e) => e.key === 'Enter' && spawnFromPicker());
pickerAgent.addEventListener('keydown', (e) => e.key === 'Enter' && spawnFromPicker());
pickerOk.addEventListener('click', spawnFromPicker);
document.getElementById('picker-web').addEventListener('click', () => {
  spawnWeb(pickerWorld);
  hidePicker();
});
document.getElementById('picker-cancel').addEventListener('click', hidePicker);

function spawnFromPicker() {
  const cwd = pickerPath.value.trim();
  const agent = pickerAgent.value.trim() || 'claude';
  if (!cwd || !board.activeWorkspaceId) return;
  send({
    t: 'spawn',
    workspaceId: board.activeWorkspaceId,
    cwd,
    agent,
    x: Math.round(pickerWorld.x),
    y: Math.round(pickerWorld.y),
  });
  hidePicker();
}

function hidePicker() {
  picker.classList.add('hidden');
}

picker.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hidePicker();
});

/* --------------------------------------------------- session tiles */

// The server sends each entry's tile key (`scan:<slug>:<pid>` for scan
// sessions); the fallback only covers an older server.
function sessionKey(session) {
  return session.key ?? (session.origin === 'beacon' ? session.sessionId : `scan:${session.cwd.replace(/[/.]/g, '-')}`);
}

function makeSessionTile(entry) {
  const el = document.createElement('div');
  el.className = 'tile session';
  el.innerHTML = `
    <div class="tile-head">
      <span class="dot"></span>
      <span class="s-title"></span>
      <span class="s-chip"></span>
      <span class="tile-cwd s-cwd"></span>
      <button class="s-resume bar-btn ghost hidden">Resume aquí</button>
      <button class="tile-lock" title="fijar tile" aria-label="fijar tile" aria-pressed="false">${icon('lock-open')}</button>
      <button class="tile-kill hidden" title="quitar" aria-label="quitar">${icon('x')}</button>
    </div>
    <div class="s-last"></div>
    <div class="s-log"><div class="s-marker hidden"></div></div>
    <form class="s-form">
      <textarea class="s-input" rows="1" spellcheck="false" autocomplete="off"></textarea>
    </form>
    <div class="grip"></div>`;
  world.appendChild(el);

  const tile = {
    kind: 'session',
    el,
    entry,
    log: el.querySelector('.s-log'),
    input: el.querySelector('.s-input'),
    marker: el.querySelector('.s-marker'),
    // byte cursors: `offset` where live polling resumes, `start` where the
    // next older page ends; `gen` drops replies that predate a reset
    offset: null,
    start: null,
    more: false,
    older: false,
    gen: 0,
    pending: [],
    busy: false,
    info: null,
    // the real transcript id, which a scan tile only learns from the server
    sessionId: entry.sessionId.startsWith('scan:') ? '' : entry.sessionId,
  };
  sessionTiles.set(entry.sessionId, tile);
  placeSessionTile(tile, entry);

  el.addEventListener('pointerdown', () => raise(tile), true);
  el.querySelector('.tile-kill').addEventListener('click', () =>
    send({ t: 'session.close', id: entry.sessionId }),
  );
  el.querySelector('.s-resume').addEventListener('click', () => resumeSession(tile));
  el.querySelector('.s-form').addEventListener('submit', (e) => {
    e.preventDefault();
    sendPrompt(tile);
  });
  // Enter sends, Shift+Enter (or an IME composition) keeps typing.
  tile.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    sendPrompt(tile);
  });
  tile.input.addEventListener('input', () => fitPrompt(tile));
  // Reaching the top pulls in the previous page; a wheel at scrollTop 0 fires
  // no scroll event, so it is watched too.
  tile.log.addEventListener('scroll', () => {
    if (tile.log.scrollTop < OLDER_EDGE) loadOlder(tile);
  });
  tile.log.addEventListener(
    'wheel',
    (e) => {
      if (e.deltaY < 0 && tile.log.scrollTop <= 0) loadOlder(tile);
    },
    { passive: true },
  );

  dragHeader(tile);
  dragGrip(tile);
  bindLock(tile);
  bindFileDrop(tile);
  raise(tile, false);
  fitPrompt(tile);
  if (onScreen(tile)) pollTranscript(tile);
  animateIn(el);
  return tile;
}

function placeSessionTile(tile, entry) {
  keepDragged(tile, entry);
  const resized = tile.entry.w !== entry.w || tile.entry.h !== entry.h;
  tile.entry = entry;
  paintLock(tile);
  tile.el.style.left = `${entry.x}px`;
  tile.el.style.top = `${entry.y}px`;
  tile.el.style.width = `${entry.w}px`;
  tile.el.style.height = `${entry.h}px`;
  paintSession(tile);
  if (resized) fitPrompt(tile);
}

// Grow the prompt box with its text until it reaches its share of the tile,
// then let it scroll; a transcript that was pinned to the bottom stays there.
function fitPrompt(tile) {
  const { input, log } = tile;
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 24;
  const max = Math.max(40, Math.floor(tile.el.clientHeight * PROMPT_MAX_SHARE));
  input.style.height = 'auto';
  const full = input.scrollHeight + input.offsetHeight - input.clientHeight;
  input.style.height = `${Math.min(full, max)}px`;
  input.style.overflowY = full > max ? 'auto' : 'hidden';
  if (atBottom) log.scrollTop = log.scrollHeight;
}

// preventScroll: the viewport is overflow:hidden, a focus scroll would shift
// the whole world out from under the camera.
function focusPrompt(tile) {
  if (!tile.input.disabled) tile.input.focus({ preventScroll: true });
}

function paintSession(tile) {
  const live = liveSessions.get(tile.entry.sessionId) ?? null;
  if (live) tile.info = live;
  const info = live ?? tile.info;
  const dot = tile.el.querySelector('.dot');
  const working = live?.status === 'working';
  if (working && !dot.classList.contains('working')) syncPulse(dot);
  dot.classList.toggle('working', working);
  dot.classList.toggle('idle', live?.status === 'idle');
  tile.el.classList.toggle('gone', !live);
  tile.el.querySelector('.s-title').textContent = info?.title ?? tile.entry.sessionId;
  tile.el.querySelector('.s-chip').textContent = info?.project ?? '';
  const cwd = tile.el.querySelector('.s-cwd');
  cwd.textContent = shortPath(info?.cwd);
  cwd.title = info?.cwd ?? '';
  tile.el.querySelector('.s-last').textContent = info?.lastMessage ?? '';
  tile.el.querySelector('.tile-kill').classList.toggle('hidden', !!live);
  tile.el
    .querySelector('.s-resume')
    .classList.toggle('hidden', !live || (live.origin !== 'scan' && live.status !== 'idle'));

  const beacon = live?.origin === 'beacon';
  tile.input.disabled = !beacon;
  tile.input.title = beacon ? '' : live ? NO_BEACON : SESSION_GONE;
  tile.input.placeholder = beacon ? 'escribe y Enter' : live ? 'sin beacon' : 'sesión terminada';
}

function dropSessionTile(key, animate = false) {
  const tile = sessionTiles.get(key);
  if (!tile) return;
  removeTileEl(tile.el, animate);
  sessionTiles.delete(key);
}

function resumeSession(tile) {
  const live = liveSessions.get(tile.entry.sessionId) ?? tile.info;
  const cwd = live?.cwd;
  if (!cwd || !board.activeWorkspaceId) return;
  send({
    t: 'spawn',
    workspaceId: board.activeWorkspaceId,
    cwd,
    agent: 'claude',
    args: tile.sessionId ? ['--resume', tile.sessionId] : ['--resume'],
    x: Math.round(tile.entry.x + tile.entry.w + 24),
    y: Math.round(tile.entry.y),
  });
}

function sendPrompt(tile) {
  const text = tile.input.value.trim();
  if (!text || tile.input.disabled) return;
  tile.input.value = '';
  fitPrompt(tile);
  const row = addRow(tile, { role: 'user', text });
  row.classList.add('pending');
  tile.pending.push({ text, el: row });
  tile.log.scrollTop = tile.log.scrollHeight;
  api(`/api/sessions/${encodeURIComponent(tile.entry.sessionId)}/send`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  })
    .then((res) => {
      if (!res.ok) row.classList.add('failed');
    })
    .catch(() => row.classList.add('failed'));
}

function rowEl(row) {
  const el = document.createElement('div');
  el.className = `s-row ${row.role === 'user' ? 'user' : 'assistant'}`;
  el.textContent = row.text;
  if (row.ts) el.title = row.ts;
  return el;
}

function addRow(tile, row) {
  const el = rowEl(row);
  tile.log.appendChild(el);
  return el;
}

// Older rows go in above the current ones without moving what is on screen.
function prependRows(tile, rows) {
  if (!rows.length) return;
  const { log } = tile;
  const height = log.scrollHeight;
  const top = log.scrollTop;
  const frag = document.createDocumentFragment();
  for (const row of rows) frag.appendChild(rowEl(row));
  tile.marker.after(frag);
  log.scrollTop = top + (log.scrollHeight - height);
}

function paintMarker(tile) {
  const { marker } = tile;
  const loaded = tile.start !== null && tile.log.childElementCount > 1;
  if (tile.older) marker.textContent = 'cargando historial…';
  else if (loaded && !tile.more) marker.textContent = 'inicio de la sesión';
  marker.classList.toggle('hidden', !tile.older && !(loaded && !tile.more));
}

// Forget everything read so far, keeping prompts that are still in flight.
function resetTranscript(tile) {
  tile.gen += 1;
  tile.offset = null;
  tile.start = null;
  tile.more = false;
  tile.log.replaceChildren(tile.marker, ...tile.pending.map((p) => p.el));
  paintMarker(tile);
}

function transcriptUrl(tile) {
  return `/api/sessions/${encodeURIComponent(tile.entry.sessionId)}/transcript`;
}

// A prompt stays dim until the same text shows up in the real transcript.
function clearPending(tile, row) {
  if (row.role !== 'user' || !tile.pending.length) return;
  const at = tile.pending.findIndex((p) => row.text.includes(p.text));
  if (at < 0) return;
  tile.pending[at].el.remove();
  tile.pending.splice(at, 1);
}

function appendRows(tile, rows) {
  if (!rows.length) return;
  const atBottom = tile.log.scrollHeight - tile.log.scrollTop - tile.log.clientHeight < 24;
  for (const row of rows) {
    clearPending(tile, row);
    addRow(tile, row);
  }
  if (atBottom) tile.log.scrollTop = tile.log.scrollHeight;
}

function onScreen(tile) {
  const r = tile.el.getBoundingClientRect();
  return r.right > 0 && r.left < window.innerWidth && r.bottom > 38 && r.top < window.innerHeight;
}

async function pollTranscript(tile) {
  if (tile.busy) return;
  tile.busy = true;
  const gen = tile.gen;
  let restart = false;
  try {
    const after = tile.offset === null ? '' : `?after=${tile.offset}`;
    const res = await api(`${transcriptUrl(tile)}${after}`);
    if (!res.ok || gen !== tile.gen) return;
    const data = await res.json();
    if (gen !== tile.gen) return;
    const sessionId = typeof data.sessionId === 'string' ? data.sessionId : '';
    // A scan tile can be re-paired with another transcript, whose byte
    // cursors mean nothing next to the old ones: start over.
    if (sessionId && tile.sessionId && sessionId !== tile.sessionId && tile.offset !== null) {
      resetTranscript(tile);
      tile.sessionId = sessionId;
      restart = true;
      return;
    }
    if (sessionId) tile.sessionId = sessionId;
    // `start` only comes with a full load: the first one, or the server
    // starting over because the file shrank under our offset.
    if (typeof data.start === 'number') {
      if (tile.offset !== null) resetTranscript(tile);
      tile.start = data.start;
      tile.more = !!data.more;
    }
    if (typeof data.offset === 'number' && data.offset > 0) tile.offset = data.offset;
    appendRows(tile, Array.isArray(data.rows) ? data.rows : []);
    paintMarker(tile);
    // nothing to scroll yet means no way to reach the top: fetch more now
    if (tile.more && tile.log.scrollHeight <= tile.log.clientHeight) loadOlder(tile);
  } catch {
    /* the file may be missing or rotating; try again on the next tick */
  } finally {
    tile.busy = false;
  }
  if (restart) pollTranscript(tile);
}

async function loadOlder(tile) {
  if (tile.older || !tile.more || tile.start === null) return;
  tile.older = true;
  paintMarker(tile);
  const gen = tile.gen;
  let again = false;
  try {
    const res = await api(`${transcriptUrl(tile)}?before=${tile.start}&limit=${PAGE_ROWS}`);
    if (!res.ok || gen !== tile.gen) return;
    const data = await res.json();
    if (gen !== tile.gen) return;
    if (data.sessionId && tile.sessionId && data.sessionId !== tile.sessionId) return;
    // a cursor that did not move back would loop forever
    if (typeof data.start !== 'number' || data.start >= tile.start) {
      tile.more = false;
      return;
    }
    tile.start = data.start;
    tile.more = !!data.more;
    prependRows(tile, Array.isArray(data.rows) ? data.rows : []);
    // still at the top (short or empty page): keep going
    again = tile.more && (tile.log.scrollTop < OLDER_EDGE || tile.log.scrollHeight <= tile.log.clientHeight);
  } catch {
    /* try again on the next scroll */
  } finally {
    tile.older = false;
    paintMarker(tile);
  }
  if (again) loadOlder(tile);
}

setInterval(() => {
  if (document.hidden) return;
  for (const tile of sessionTiles.values()) if (onScreen(tile)) pollTranscript(tile);
}, 1500);

// Both act on the canvas, so from the kanban they bring it back first.
sessionsChip.addEventListener('click', () => {
  setView('canvas');
  fitSessions();
});
// Same as the `0` key, for anyone who does not know the hotkey.
fitAllBtn.addEventListener('click', () => {
  setView('canvas');
  fitAll();
});

/* -------------------------------------------------------- web tiles */

// Same size the server gives a new web tile; only used to centre one.
const WEB_W = 960;
const WEB_H = 640;
const WEB_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups allow-presentation';
const WEB_ALLOW = 'autoplay; encrypted-media; fullscreen';
// The browser fires `load` even for a page refused by X-Frame-Options, so the
// server's header check is what spots those; this only covers a page that hangs.
const WEB_LOAD_TIMEOUT = 15000;
const WEB_BLOCKED = 'este sitio no permite embeberse';
const WEB_SLOW = 'el sitio no terminó de cargar; puede que no permita embeberse';
const WEB_VIDEO_BLOCKED = 'el dueño del video no permite embeberlo';
const WEB_REWRITTEN = 'reescrito a versión embebible';
const WEB_MIX_RADIO = 'mix de YouTube → modo radio: sigue con videos relacionados';
const WEB_RADIO_NONE = 'radio: sin siguiente video';
const WEB_RADIO_ON = 'modo radio: al terminar sigue con un video relacionado (clic para apagar)';
const WEB_RADIO_OFF = 'modo radio apagado: el video se detiene al terminar (clic para encender)';
const WEB_TOAST_MS = 3000;
// Radio mode: ids a tile remembers as played (never suggested again), and how
// many unplayable videos in a row it skips before giving up.
const RADIO_HISTORY = 50;
const RADIO_SKIPS = 5;
// The embedded player's postMessage channel (the protocol the iframe_api
// script speaks): 'listening' is repeated until the player answers.
const YT_PLAYER_ORIGIN = 'https://www.youtube.com';
const YT_LISTEN_MS = 250;
const YT_LISTEN_TRIES = 40;
const YT_ENDED = 0;
const YT_PLAYING = 1;
/** set by the + Web buttons: the next empty web tile to render takes the focus */
let focusNewWeb = false;

function spawnWeb(at) {
  if (!board.activeWorkspaceId) return;
  focusNewWeb = true;
  send({ t: 'web.new', workspaceId: board.activeWorkspaceId, url: '', x: Math.round(at.x), y: Math.round(at.y) });
}

// Every origin the board answers on (the server only listens on loopback).
const BOARD_ORIGINS = new Set(
  ['localhost', '127.0.0.1', '[::1]'].map((host) => `http://${host}${location.port ? `:${location.port}` : ''}`),
);

// What the URL bar accepts: http(s) as typed; no scheme means https:// (http://
// for localhost). null for any other scheme or something that is no URL.
function normalizeUrl(raw) {
  let value = raw.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(value);
    value = `${local ? 'http' : 'https'}://${value}`;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // the board itself in a same-origin frame with scripts could read its token;
    // its IP origin redirects to localhost, so that one counts as the board too
    if (url.origin === location.origin || BOARD_ORIGINS.has(url.origin)) return null;
    return url.href;
  } catch {
    return null;
  }
}

const YT_ID = /^[\w-]{6,}$/;
const YT_LIST = /^[\w-]+$/;

// YouTube's own pages refuse to be framed, but the same video or playlist plays
// from /embed/. Returns the embeddable URL for a watch, youtu.be or playlist
// link (YouTube Music included), or null when there is nothing to rewrite
// (an /embed/ URL already, or a page with no video or playlist, like the
// music.youtube.com home, which keeps the regular fallback).
function youtubeEmbed(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const list = url.searchParams.get('list');
  // Mixes are dropped (start_radio along with them, as it is never carried
  // over); a real playlist rides along and the player advances through it.
  const mix = youtubeMixList(list);
  const listOk = !!list && !mix && YT_LIST.test(list);
  const video = (id) =>
    YT_ID.test(id) ? `https://www.youtube.com/embed/${id}${listOk ? `?list=${list}` : ''}` : null;
  if (host === 'youtu.be') return video(url.pathname.split('/')[1] ?? '');
  if (host !== 'youtube.com' && host !== 'music.youtube.com') return null;
  if (url.pathname === '/watch') return video(url.searchParams.get('v') ?? '');
  if (url.pathname === '/playlist' && listOk) return `https://www.youtube.com/embed/videoseries?list=${list}`;
  // an embed URL saved with a mix list (by an earlier rewrite) loses the list
  const embed = /^\/embed\/([\w-]+)$/.exec(url.pathname);
  if (embed && embed[1] !== 'videoseries' && mix) return video(embed[1]);
  return null;
}

// Mixes and radios (RD…, UL…, OL… except OLAK albums) are generated per user
// and break the embedded player even for an embeddable video.
function youtubeMixList(list) {
  return !!list && (/^(RD|UL)/.test(list) || (list.startsWith('OL') && !list.startsWith('OLAK')));
}

// The URL a tile actually loads: YouTube links become their embeddable form.
function webTarget(url) {
  return (url && youtubeEmbed(url)) || url;
}

// True when rewriting href to target dropped a YouTube mix: only that one
// video plays, and radio mode stands in for the queue.
function droppedMix(href, target) {
  if (!href || target === href) return false;
  try {
    return youtubeMixList(new URL(href).searchParams.get('list'));
  } catch {
    return false;
  }
}

function makeWebTile(entry) {
  const el = document.createElement('div');
  el.className = 'tile web';
  el.innerHTML = `
    <div class="tile-head">
      <span class="dot"></span>
      <button class="w-btn w-back" title="atrás" aria-label="atrás">${icon('arrow-left')}</button>
      <button class="w-btn w-reload" title="recargar" aria-label="recargar">${icon('rotate-cw')}</button>
      <form class="w-form">
        <input class="w-url" type="text" spellcheck="false" autocomplete="off" placeholder="escribe una URL y Enter" />
      </form>
      <span class="w-grab" title="arrastrar"></span>
      <button class="w-btn w-radio hidden" aria-pressed="true">radio ∞</button>
      <button class="w-btn w-open" title="abrir en pestaña" aria-label="abrir en pestaña">${icon('external')}</button>
      <button class="tile-lock" title="fijar tile" aria-label="fijar tile" aria-pressed="false">${icon('lock-open')}</button>
      <button class="tile-kill" title="cerrar" aria-label="cerrar">${icon('x')}</button>
    </div>
    <div class="w-body">
      <iframe class="w-frame"></iframe>
      <div class="w-shield" title="clic para usar la página"></div>
      <div class="w-radio-note hidden">${WEB_RADIO_NONE}</div>
      <div class="w-note w-empty">escribe una URL arriba para abrir una página</div>
      <div class="w-note w-blocked hidden">
        <span class="w-msg"></span>
        <button class="bar-btn w-tab">abrir en pestaña</button>
      </div>
      <div class="w-toast hidden"></div>
    </div>
    <div class="grip"></div>`;
  world.appendChild(el);

  const frame = el.querySelector('.w-frame');
  frame.setAttribute('sandbox', WEB_SANDBOX);
  frame.setAttribute('allow', WEB_ALLOW);

  const tile = {
    kind: 'web',
    el,
    entry,
    frame,
    input: el.querySelector('.w-url'),
    // URL the iframe was last pointed at, and the ones before it (a framed
    // page's own history is out of reach once it is cross-origin)
    url: null,
    history: [],
    loadTimer: 0,
    checkSeq: 0,
    note: null,
    toastTimer: 0,
    // the embedded YouTube player's message channel, reset on every load
    player: { ready: false, state: null, listenTimer: 0 },
    // radio mode for a single video: on unless turned off; played holds the
    // ids already heard, most recent last
    radio: { on: true, played: [], busy: false, skips: 0 },
  };
  webTiles.set(entry.id, tile);
  placeWebTile(tile, entry);

  el.addEventListener('pointerdown', () => raise(tile), true);
  el.querySelector('.tile-kill').addEventListener('click', () => send({ t: 'web.close', id: entry.id }));
  el.querySelector('.w-back').addEventListener('click', () => webBack(tile));
  el.querySelector('.w-reload').addEventListener('click', () => {
    if (tile.url) loadWeb(tile, tile.url);
  });
  for (const btn of el.querySelectorAll('.w-open, .w-tab')) btn.addEventListener('click', () => openInTab(tile));
  el.querySelector('.w-radio').addEventListener('click', () => toggleRadio(tile));
  el.querySelector('.w-form').addEventListener('submit', (e) => {
    e.preventDefault();
    navigateWeb(tile, tile.input.value);
  });
  tile.input.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    tile.input.value = tile.url ?? '';
    tile.input.classList.remove('bad');
    tile.input.blur();
  });
  tile.input.addEventListener('input', () => tile.input.classList.remove('bad'));
  frame.addEventListener('load', () => {
    clearTimeout(tile.loadTimer);
    // a slow page that got there after all
    if (tile.note === 'slow') hideWebNote(tile);
    if (youtubePlayer(tile.url)) listenToPlayer(tile);
  });

  dragHeader(tile);
  dragGrip(tile);
  bindLock(tile);
  // a tile just asked for by + Web is the one being used: focus it
  const fresh = focusNewWeb && !entry.url;
  raise(tile, fresh);
  if (fresh) {
    focusNewWeb = false;
    tile.input.focus();
  }
  animateIn(el);
  return tile;
}

function placeWebTile(tile, entry) {
  keepDragged(tile, entry);
  tile.entry = entry;
  paintLock(tile);
  tile.el.style.left = `${entry.x}px`;
  tile.el.style.top = `${entry.y}px`;
  tile.el.style.width = `${entry.w}px`;
  tile.el.style.height = `${entry.h}px`;
  // A YouTube link saved before the rewrite existed (or by an older tab)
  // loads its embeddable form, and the server is told so it sticks.
  const target = webTarget(entry.url);
  if (target !== entry.url) {
    entry.url = target;
    send({ t: 'web.url', id: entry.id, url: target });
  }
  // only a URL that changed elsewhere (another tab) reloads the frame
  if (entry.url !== tile.url) loadWeb(tile, entry.url);
}

function loadWeb(tile, url) {
  tile.url = url;
  if (document.activeElement !== tile.input) tile.input.value = url;
  tile.el.querySelector('.w-empty').classList.toggle('hidden', !!url);
  tile.el.querySelector('.w-back').disabled = !tile.history.length;
  tile.el.querySelector('.w-reload').disabled = !url;
  tile.el.querySelector('.w-open').disabled = !url;
  hideWebNote(tile);
  clearTimeout(tile.loadTimer);
  resetPlayer(tile);
  tile.checkSeq += 1;
  const video = singleVideoId(url);
  if (video) rememberPlayed(tile, video);
  paintRadio(tile);
  if (!url) {
    tile.frame.removeAttribute('src');
    return;
  }
  tile.frame.src = youtubePlayer(url) ? playerSrc(url) : url;
  tile.loadTimer = setTimeout(() => showWebNote(tile, 'slow'), WEB_LOAD_TIMEOUT);
  checkFrame(tile, url);
}

function navigateWeb(tile, raw) {
  const typed = normalizeUrl(raw);
  if (!typed) {
    tile.input.classList.add('bad');
    return;
  }
  const url = webTarget(typed);
  tile.input.blur();
  if (tile.url && tile.url !== url) tile.history.push(tile.url);
  tile.entry.url = url;
  loadWeb(tile, url);
  if (url !== typed) showWebToast(tile, droppedMix(typed, url) ? WEB_MIX_RADIO : WEB_REWRITTEN);
  send({ t: 'web.url', id: tile.entry.id, url });
}

// A short-lived note over the page, e.g. after a URL was rewritten.
function showWebToast(tile, text) {
  const toast = tile.el.querySelector('.w-toast');
  toast.textContent = text;
  toast.classList.remove('hidden');
  clearTimeout(tile.toastTimer);
  tile.toastTimer = setTimeout(() => toast.classList.add('hidden'), WEB_TOAST_MS);
}

// Back through the URLs this tile was pointed at. The joint session history
// (window.history) is never touched: it could take the board page itself back.
function webBack(tile) {
  const url = tile.history.pop();
  if (!url) return;
  tile.entry.url = url;
  loadWeb(tile, url);
  send({ t: 'web.url', id: tile.entry.id, url });
}

function openInTab(tile) {
  if (tile.url) window.open(youtubePage(tile.url), '_blank', 'noopener');
}

// A rewritten YouTube embed opens as the regular page in a tab, where a video
// with embedding turned off still plays; any other URL as it is.
function youtubePage(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  if (url.hostname !== 'www.youtube.com') return href;
  const list = url.searchParams.get('list');
  const m = /^\/embed\/([\w-]+)$/.exec(url.pathname);
  if (!m) return href;
  if (m[1] === 'videoseries') return list ? `https://www.youtube.com/playlist?list=${list}` : href;
  return `https://www.youtube.com/watch?v=${m[1]}${list ? `&list=${list}` : ''}`;
}

// Ask the server for the page's framing headers; a refusal swaps the browser's
// error page for the fallback note.
async function checkFrame(tile, url) {
  const seq = tile.checkSeq;
  let data = null;
  try {
    const res = await api(`/api/frame-check?url=${encodeURIComponent(url)}`);
    if (res.ok) data = await res.json();
  } catch {
    /* unknown: the load timeout still covers a page that never loads */
  }
  if (seq !== tile.checkSeq || data?.embeddable !== false) return;
  clearTimeout(tile.loadTimer);
  tile.frame.src = 'about:blank';
  // 'video': a YouTube video whose owner turned embedding off
  showWebNote(tile, data.reason === 'video' ? 'video' : 'blocked');
}

function showWebNote(tile, kind) {
  tile.note = kind;
  const note = tile.el.querySelector('.w-blocked');
  note.querySelector('.w-msg').textContent =
    kind === 'video' ? WEB_VIDEO_BLOCKED : kind === 'blocked' ? WEB_BLOCKED : WEB_SLOW;
  note.classList.remove('hidden');
}

function hideWebNote(tile) {
  tile.note = null;
  tile.el.querySelector('.w-blocked').classList.add('hidden');
}

/* ------------------------------------------------- YouTube radio mode */

// True for a www.youtube.com/embed/ URL (single video or playlist): those load
// with the player's message channel switched on.
function youtubePlayer(href) {
  try {
    const url = new URL(href);
    return url.origin === YT_PLAYER_ORIGIN && /^\/embed\/[\w-]+$/.test(url.pathname);
  } catch {
    return false;
  }
}

// The video id of an embed that plays one video with no playlist behind it,
// the case radio mode takes over; null for anything else.
function singleVideoId(href) {
  if (!youtubePlayer(href)) return null;
  const url = new URL(href);
  const id = url.pathname.slice('/embed/'.length);
  return id !== 'videoseries' && !url.searchParams.has('list') ? id : null;
}

// What the iframe actually loads for an embed: the tile's URL plus the
// parameters that make the player talk to this page (origin is where it
// posts its events). The URL bar and the saved state keep the plain URL.
function playerSrc(href) {
  const url = new URL(href);
  url.searchParams.set('enablejsapi', '1');
  url.searchParams.set('origin', location.origin);
  return url.href;
}

function postToPlayer(tile, message) {
  tile.frame.contentWindow?.postMessage(
    JSON.stringify({ ...message, id: tile.entry.id, channel: 'widget' }),
    YT_PLAYER_ORIGIN,
  );
}

function resetPlayer(tile) {
  clearInterval(tile.player.listenTimer);
  tile.player = { ready: false, state: null, listenTimer: 0 };
}

// After the frame loads, keep saying 'listening' until the player answers;
// from then on it posts its state changes here.
function listenToPlayer(tile) {
  resetPlayer(tile);
  let tries = 0;
  const hello = () => {
    if (tile.player.ready || ++tries > YT_LISTEN_TRIES) {
      clearInterval(tile.player.listenTimer);
      return;
    }
    postToPlayer(tile, { event: 'listening' });
  };
  hello();
  tile.player.listenTimer = setInterval(hello, YT_LISTEN_MS);
}

window.addEventListener('message', (e) => {
  if (e.origin !== YT_PLAYER_ORIGIN) return;
  let tile = null;
  for (const t of webTiles.values()) if (t.frame.contentWindow === e.source) tile = t;
  if (!tile) return;
  let data;
  try {
    data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
  } catch {
    return;
  }
  if (data && typeof data === 'object') playerMessage(tile, data);
});

function playerMessage(tile, data) {
  if (!tile.player.ready) {
    tile.player.ready = true;
    clearInterval(tile.player.listenTimer);
    // infoDelivery carries playerState as well, but only these two are
    // promised as events
    for (const name of ['onStateChange', 'onError']) {
      postToPlayer(tile, { event: 'command', func: 'addEventListener', args: [name] });
    }
  }
  if (data.event === 'onError') {
    // unplayable (removed, embedding off): radio skips it, a few in a row at most
    if (!singleVideoId(tile.url) || !tile.radio.on) return;
    if (++tile.radio.skips <= RADIO_SKIPS) radioNext(tile);
    else showRadioNote(tile);
    return;
  }
  const state =
    data.event === 'onStateChange' ? data.info : data.event === 'infoDelivery' ? data.info?.playerState : undefined;
  if (typeof state !== 'number' || state === tile.player.state) return;
  tile.player.state = state;
  if (state === YT_PLAYING) tile.radio.skips = 0;
  if (state === YT_ENDED) radioNext(tile);
}

function rememberPlayed(tile, id) {
  const played = tile.radio.played.filter((p) => p !== id);
  played.push(id);
  tile.radio.played = played.slice(-RADIO_HISTORY);
}

// The "radio ∞" switch shows only while a single video plays.
function paintRadio(tile) {
  const btn = tile.el.querySelector('.w-radio');
  btn.classList.toggle('hidden', !singleVideoId(tile.url));
  btn.setAttribute('aria-pressed', String(tile.radio.on));
  btn.title = tile.radio.on ? WEB_RADIO_ON : WEB_RADIO_OFF;
  btn.setAttribute('aria-label', btn.title);
  tile.el.querySelector('.w-radio-note').classList.add('hidden');
}

function toggleRadio(tile) {
  tile.radio.on = !tile.radio.on;
  tile.radio.skips = 0;
  paintRadio(tile);
  // turned on over a video that already finished: go on right away
  if (tile.radio.on && tile.player.state === YT_ENDED) radioNext(tile);
}

function showRadioNote(tile) {
  tile.el.querySelector('.w-radio-note').classList.remove('hidden');
}

// The video ended (or could not play): ask the server for a related one not
// played yet and switch the player to it. The hop is saved like any URL
// change, so a reload resumes on the current song.
async function radioNext(tile) {
  const current = singleVideoId(tile.url);
  if (!current || !tile.radio.on || tile.radio.busy || !tile.player.ready) return;
  tile.radio.busy = true;
  const from = tile.url;
  let next = null;
  try {
    const exclude = tile.radio.played.join(',');
    const res = await api(`/api/yt/next?v=${encodeURIComponent(current)}&exclude=${encodeURIComponent(exclude)}`);
    if (res.ok) next = (await res.json()).id ?? null;
  } catch {
    /* no answer: radio stops on this video */
  }
  tile.radio.busy = false;
  // the tile went elsewhere, or radio was turned off, while waiting
  if (tile.url !== from || !tile.radio.on) return;
  if (!next) {
    showRadioNote(tile);
    return;
  }
  const url = `https://www.youtube.com/embed/${next}`;
  tile.history.push(tile.url);
  tile.entry.url = url;
  tile.url = url;
  if (document.activeElement !== tile.input) tile.input.value = url;
  tile.el.querySelector('.w-back').disabled = false;
  rememberPlayed(tile, next);
  paintRadio(tile);
  // The player that just ended is still there (radio only runs off its
  // events): loading the next video into it keeps playing with no page load
  // and no autoplay prompt. The frame's src stays behind; reload uses tile.url.
  postToPlayer(tile, { event: 'command', func: 'loadVideoById', args: [next] });
  send({ t: 'web.url', id: tile.entry.id, url });
}

function dropWebTile(id, animate = false) {
  const tile = webTiles.get(id);
  if (!tile) return;
  clearTimeout(tile.loadTimer);
  clearTimeout(tile.toastTimer);
  clearInterval(tile.player.listenTimer);
  tile.checkSeq += 1;
  removeTileEl(tile.el, animate);
  webTiles.delete(id);
}

// A click on empty canvas hands the pointer back to the canvas: no tile stays
// focused, so the wheel over any of them pans and zooms (web tiles get their
// shield again). Keyboard focus leaves the tile too, which frees Space for
// space-drag panning.
viewport.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || spaceDown) return;
  if (e.target !== viewport && e.target !== world) return;
  setFocused(null);
  if (document.activeElement?.closest?.('.tile')) document.activeElement.blur();
  scheduleMinimap();
});

/* ----------------------------------------------------------- sidebar */

const SIDEBAR_KEY = 'board.sidebar';
const GROUPS_KEY = 'board.sidebar.groups';
const CONSOLE_GROUPS_KEY = 'board.sidebar.consoleGroups';
const FLASH_MS = 3000;
// A trash button stays armed this long; a second click inside it kills.
const CONFIRM_MS = 3000;
const NO_PROJECT = 'sin proyecto';
const STATUS_TEXT = { working: 'trabajando', idle: 'en espera' };

/** project names whose session group is folded in the sidebar */
const foldedGroups = new Set(readStored(GROUPS_KEY));
/** project names whose console group is folded in the sidebar */
const foldedConsoleGroups = new Set(readStored(CONSOLE_GROUPS_KEY));
/** console id -> time its armed trash button disarms */
const killArmed = new Map();
/** session key -> time its working -> idle highlight ends */
const flashes = new Map();
/** a session picked in the sidebar whose tile has not rendered yet */
let pendingFocus = null;

function readStored(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function storedFlag(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode or quota: the preference just won't stick */
  }
}

// Width of canvas the sidebar covers; it overlays the viewport from its left
// edge. Collapsed, the panel keeps its width but slides left until only its
// rail is on screen, so the rail's width is what it covers.
function sidebarInset() {
  return sidebarEl.classList.contains('collapsed') ? sbRail.offsetWidth : sidebarEl.offsetWidth;
}

function setSidebar(collapsed) {
  sidebarEl.classList.toggle('collapsed', collapsed);
  sbToggle.innerHTML = icon(collapsed ? 'panel-open' : 'panel-close');
  sbToggle.title = collapsed ? 'Mostrar panel' : 'Ocultar panel';
  sbToggle.setAttribute('aria-label', sbToggle.title);
  store(SIDEBAR_KEY, collapsed ? 'collapsed' : 'open');
  scheduleMinimap();
}

// Paints the working -> idle highlight on a freshly rendered row, already as
// far into its fade as the highlight has run (see .done in style.css).
function paintFlash(el, until, now) {
  el.classList.add('done');
  el.style.setProperty('--flash-ms', `${FLASH_MS}ms`);
  el.style.setProperty('--flash-delay', `${until - FLASH_MS - now}ms`);
}

// Sidebar and kanban rows are rebuilt on every refresh; their hover
// transitions sit out the first moment so a resting pointer does not fade the
// hover back in each time (.ui-settling in style.css).
const SETTLE_MS = 120;
let settleTimer = 0;
function settleRows() {
  document.body.classList.add('ui-settling');
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => document.body.classList.remove('ui-settling'), SETTLE_MS);
}

function toggleGroup(project, folded = foldedGroups, key = GROUPS_KEY) {
  if (folded.has(project)) folded.delete(project);
  else folded.add(project);
  store(key, JSON.stringify([...folded]));
  renderSidebar();
}

function groupHead(project, count, folded, onToggle) {
  const head = document.createElement('button');
  head.className = 'sb-group-head' + (folded ? ' folded' : '');
  head.innerHTML = `<span class="sb-caret">${icon('chevron-right')}</span><span class="sb-proj-dot"></span><span class="sb-group-name"></span><span class="sb-count"></span>`;
  head.setAttribute('aria-expanded', String(!folded));
  head.querySelector('.sb-group-name').textContent = project;
  // same colour as the project's thread on the canvas
  const dot = head.querySelector('.sb-proj-dot');
  if (project === NO_PROJECT) dot.remove();
  else dot.style.setProperty('--proj', projectColor(project));
  head.querySelector('.sb-count').textContent = String(count);
  head.addEventListener('click', onToggle);
  return head;
}

// Same grouping as the server's projectOf: the top-level folder under
// ~/Projects, otherwise the leaf folder.
function projectOfCwd(cwd) {
  const m = /^\/Users\/[^/]+\/Projects\/([^/]+)/.exec(cwd ?? '');
  return m ? m[1] : baseName(cwd);
}

// First click arms the button, a second one within CONFIRM_MS kills.
function armKill(id) {
  if (killArmed.get(id) > Date.now()) {
    killArmed.delete(id);
    send({ t: 'console.close', id });
    return;
  }
  killArmed.set(id, Date.now() + CONFIRM_MS);
  setTimeout(renderSidebar, CONFIRM_MS + 50);
  renderSidebar();
}

function consoleRow(tile, now) {
  const { id, cwd } = tile.entry;
  const item = document.createElement('div');
  item.className = 'sb-item';
  const name = consoleTitle(tile.entry) || baseName(cwd);
  const btn = sidebarRow('console', name, shortPath(cwd), aliveIds.has(id) ? 'alive' : '');
  btn.title = cwd ?? '';
  btn.addEventListener('click', () => focusTile(tile));
  const armed = killArmed.get(id) > now;
  const trash = document.createElement('button');
  trash.type = 'button';
  trash.className = 'sb-trash' + (armed ? ' armed' : '');
  if (armed) trash.textContent = '¿matar?';
  else trash.innerHTML = icon('trash');
  trash.title = armed ? 'clic otra vez para matar la consola' : 'matar consola';
  trash.setAttribute('aria-label', trash.title);
  trash.addEventListener('click', (e) => {
    e.stopPropagation();
    armKill(id);
  });
  item.append(btn, trash);
  return item;
}

function markFinished(prev) {
  const until = Date.now() + FLASH_MS;
  let any = false;
  for (const [key, s] of liveSessions) {
    if (prev.get(key)?.status !== 'working' || s.status !== 'idle') continue;
    flashes.set(key, until);
    any = true;
  }
  if (any) setTimeout(renderSidebar, FLASH_MS + 50);
}

// The server gives every live session a tile on its own, possibly in another
// workspace; switch there if needed and focus the tile once it renders.
// With `prompt`, the tile's prompt box also takes the keyboard.
function openSession(key, prompt = false) {
  const here = sessionTiles.get(key);
  if (here) {
    focusTile(here);
    if (prompt) focusPrompt(here);
    return;
  }
  pendingFocus = { key, at: Date.now(), prompt };
  const owner = board.workspaces.find((w) => w.sessions.some((s) => s.sessionId === key));
  if (owner && owner.id !== board.activeWorkspaceId) send({ t: 'workspace.active', id: owner.id });
}

function flushPendingFocus() {
  if (!pendingFocus) return;
  const tile = sessionTiles.get(pendingFocus.key);
  if (tile) {
    const { prompt } = pendingFocus;
    pendingFocus = null;
    focusTile(tile);
    if (prompt) focusPrompt(tile);
  } else if (Date.now() - pendingFocus.at > 15000) {
    pendingFocus = null;
  }
}

function sidebarRow(kind, name, sub, dotClass) {
  const btn = document.createElement('button');
  btn.className = `sb-row ${kind}`;
  btn.innerHTML = `
    <span class="dot"></span>
    <span class="sb-text"><span class="sb-name"></span><span class="sb-sub"></span></span>`;
  const dot = btn.querySelector('.dot');
  if (dotClass) dot.classList.add(dotClass);
  if (dotClass === 'working') syncPulse(dot);
  btn.querySelector('.sb-name').textContent = name;
  btn.querySelector('.sb-sub').textContent = sub;
  return btn;
}

function emptyRow(text) {
  const li = document.createElement('li');
  li.className = 'sb-empty';
  li.textContent = text;
  return li;
}

function baseName(path) {
  return (path ?? '').split('/').filter(Boolean).pop() ?? '';
}

// Full cwd with the home folder folded to ~.
function shortPath(path) {
  return (path ?? '').replace(/^\/Users\/[^/]+(?=\/|$)/, '~');
}

function sessionRow(key, s, now) {
  const dot = s.origin === 'scan' ? '' : s.status === 'working' || s.status === 'idle' ? s.status : '';
  const status = s.origin === 'scan' ? 'scan' : (STATUS_TEXT[s.status] ?? '—');
  // groups go by root project, so the cwd tells web from backend apart
  const sub = s.cwd ? `${status} · ${shortPath(s.cwd)}` : status;
  const btn = sidebarRow('session', s.title || s.project || baseName(s.cwd), sub, dot);
  btn.title = s.cwd ?? '';
  if (flashes.get(key) > now) paintFlash(btn, flashes.get(key), now);
  if (!sessionTiles.has(key)) btn.classList.add('away');
  btn.addEventListener('click', () => openSession(key));
  return btn;
}

function renderSidebar() {
  const now = Date.now();
  for (const [key, until] of flashes) if (until <= now) flashes.delete(key);

  sbSessionsCount.textContent = liveSessions.size ? String(liveSessions.size) : '';
  sbSessions.textContent = '';
  if (!liveSessions.size) sbSessions.appendChild(emptyRow('sin sesiones'));
  const groups = new Map();
  for (const [key, s] of liveSessions) {
    const project = s.project || NO_PROJECT;
    if (!groups.has(project)) groups.set(project, []);
    groups.get(project).push([key, s]);
  }
  for (const [project, members] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const folded = foldedGroups.has(project);
    const li = document.createElement('li');
    li.className = 'sb-group';
    const head = groupHead(project, members.length, folded, () => toggleGroup(project));
    // a folded group still shows that one of its sessions just finished
    const flash = Math.max(0, ...members.map(([key]) => flashes.get(key) ?? 0));
    if (flash > now) paintFlash(head, flash, now);
    li.appendChild(head);
    if (!folded) for (const [key, s] of members) li.appendChild(sessionRow(key, s, now));
    sbSessions.appendChild(li);
  }

  for (const [id, until] of killArmed) if (until <= now || !tiles.has(id)) killArmed.delete(id);
  sbConsolesCount.textContent = tiles.size ? String(tiles.size) : '';
  sbConsoles.textContent = '';
  if (!tiles.size) sbConsoles.appendChild(emptyRow('sin consolas'));
  const consoleGroups = new Map();
  for (const tile of tiles.values()) {
    const project = projectOfCwd(tile.entry.cwd) || NO_PROJECT;
    if (!consoleGroups.has(project)) consoleGroups.set(project, []);
    consoleGroups.get(project).push(tile);
  }
  for (const [project, members] of [...consoleGroups].sort(([a], [b]) => a.localeCompare(b))) {
    const folded = foldedConsoleGroups.has(project);
    const li = document.createElement('li');
    li.className = 'sb-group';
    li.appendChild(
      groupHead(project, members.length, folded, () =>
        toggleGroup(project, foldedConsoleGroups, CONSOLE_GROUPS_KEY),
      ),
    );
    if (!folded) for (const tile of members) li.appendChild(consoleRow(tile, now));
    sbConsoles.appendChild(li);
  }
  settleRows();
  // the kanban shows the same data, so it follows every sidebar refresh
  renderKanban();
}

sbToggle.addEventListener('click', () => setSidebar(!sidebarEl.classList.contains('collapsed')));

// Screen point at the middle of the canvas the sidebar leaves uncovered.
function canvasCentre() {
  const rect = viewport.getBoundingClientRect();
  const left = sidebarInset();
  return { cx: rect.left + left + (rect.width - left) / 2, cy: rect.top + rect.height / 2 };
}

// Same picker as a canvas double-click, aimed at the middle of the uncovered canvas.
function newConsoleHere() {
  const { cx, cy } = canvasCentre();
  pickerWorld = screenToWorld(cx, cy);
  showPicker(cx - 150, cy - 180);
}

// A blank web tile centred in the uncovered canvas, URL bar focused.
function newWebHere() {
  const { cx, cy } = canvasCentre();
  const at = screenToWorld(cx, cy);
  spawnWeb({ x: at.x - WEB_W / 2, y: at.y - WEB_H / 2 });
}

// The collapsed rail offers the same two actions as icons.
sbNewConsole.addEventListener('click', newConsoleHere);
document.getElementById('sb-rail-console').addEventListener('click', newConsoleHere);
sbNewWeb.addEventListener('click', newWebHere);
document.getElementById('sb-rail-web').addEventListener('click', newWebHere);

/* ----------------------------------------------------------- minimap */

const MAP_W = 180;
const MAP_H = 120;
const MAP_PAD = 6;
let mapFrame = 0;
/** world -> minimap transform of the last frame, reused to map clicks back */
let mapView = null;
let mapDrag = false;

function scheduleMinimap() {
  if (!mapFrame) mapFrame = requestAnimationFrame(drawMinimap);
}

function visibleWorldRect() {
  const left = sidebarInset();
  return {
    x: (left - cam.x) / cam.zoom,
    y: -cam.y / cam.zoom,
    w: (viewport.clientWidth - left) / cam.zoom,
    h: viewport.clientHeight / cam.zoom,
  };
}

function drawMinimap() {
  mapFrame = 0;
  const all = allTiles();
  minimap.classList.toggle('hidden', !all.length);
  if (!all.length) {
    mapView = null;
    return;
  }
  const view = visibleWorldRect();
  // Bounds cover the visible area too, so the viewport frame never falls off
  // the map; they stay frozen while dragging so the map doesn't slide under the pointer.
  if (!mapDrag || !mapView) {
    const boxes = [...all.map((t) => t.entry), view];
    const minX = Math.min(...boxes.map((b) => b.x));
    const minY = Math.min(...boxes.map((b) => b.y));
    const maxX = Math.max(...boxes.map((b) => b.x + b.w));
    const maxY = Math.max(...boxes.map((b) => b.y + b.h));
    const scale = Math.min((MAP_W - MAP_PAD * 2) / (maxX - minX), (MAP_H - MAP_PAD * 2) / (maxY - minY));
    mapView = {
      scale,
      ox: (MAP_W - (maxX - minX) * scale) / 2 - minX * scale,
      oy: (MAP_H - (maxY - minY) * scale) / 2 - minY * scale,
    };
  }
  const { scale, ox, oy } = mapView;
  const dpr = window.devicePixelRatio || 1;
  if (minimap.width !== MAP_W * dpr) {
    minimap.width = MAP_W * dpr;
    minimap.height = MAP_H * dpr;
  }
  const ctx = minimap.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, MAP_W, MAP_H);
  for (const tile of all) {
    const e = tile.entry;
    const focused = tile.el.classList.contains('focused');
    if (tile.kind === 'session') ctx.fillStyle = focused ? '#a97bf0' : '#4a3b6b';
    else if (tile.kind === 'web') ctx.fillStyle = focused ? '#4ec98a' : '#2f5a45';
    else ctx.fillStyle = focused ? '#5aa9e6' : '#34465a';
    ctx.fillRect(ox + e.x * scale, oy + e.y * scale, Math.max(1, e.w * scale), Math.max(1, e.h * scale));
  }
  ctx.strokeStyle = '#d8dee9';
  ctx.lineWidth = 1;
  ctx.strokeRect(
    Math.round(ox + view.x * scale) + 0.5,
    Math.round(oy + view.y * scale) + 0.5,
    Math.max(2, Math.round(view.w * scale) - 1),
    Math.max(2, Math.round(view.h * scale) - 1),
  );
}

// Centre the uncovered canvas on the world point under the pointer, keeping the zoom.
function minimapJump(e) {
  if (!mapView) return;
  const r = minimap.getBoundingClientRect();
  const wx = (e.clientX - r.left - minimap.clientLeft - mapView.ox) / mapView.scale;
  const wy = (e.clientY - r.top - minimap.clientTop - mapView.oy) / mapView.scale;
  const left = sidebarInset();
  cam.x = left + (viewport.clientWidth - left) / 2 - wx * cam.zoom;
  cam.y = viewport.clientHeight / 2 - wy * cam.zoom;
  saveCamera();
}

minimap.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  mapDrag = true;
  startDrag(minimap, e, {
    move: minimapJump,
    end() {
      mapDrag = false;
      scheduleMinimap();
    },
  });
  minimapJump(e);
});

/* ---------------------------------------------------- project threads */

// Tiles of the same root project (consoles and session tiles; web tiles have
// no project) are tied together by a glowing thread, node-graph style. The
// SVG lives inside #world in world coordinates, so the camera transform
// carries it for free; only tile geometry changes need a redraw.

const THREADS_KEY = 'board.threads';
const SVG_NS = 'http://www.w3.org/2000/svg';
// Minimum horizontal/vertical pull of a bezier handle, in world px.
const THREAD_PULL = 48;
const HUE_FROM = 95;
const HUE_SPAN = 220;
let threadsOn = storedFlag(THREADS_KEY) !== 'off';
let threadsFrame = 0;
/** edge key -> { g, paths: [glow, core, flow], dots: [a, b] } */
const threadEdges = new Map();
/** project name -> colour, memoised */
const projectColors = new Map();

// Stable neon colour per project: a string hash picks a hue in the green ->
// cyan -> violet -> magenta band (no reds or ambers, which mean danger and
// warnings here), with fixed saturation and lightness.
function projectColor(project) {
  let color = projectColors.get(project);
  if (color) return color;
  let h = 2166136261;
  for (let i = 0; i < project.length; i++) {
    h ^= project.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  color = `hsl(${HUE_FROM + ((h >>> 0) % HUE_SPAN)} 85% 66%)`;
  projectColors.set(project, color);
  return color;
}

function tileProject(tile) {
  if (tile.kind === 'console') return projectOfCwd(tile.entry.cwd);
  if (tile.kind === 'session') {
    const info = liveSessions.get(tile.entry.sessionId) ?? tile.info;
    return info?.project || tile.entry.project || projectOfCwd(info?.cwd);
  }
  return '';
}

function tileThreadKey(tile) {
  return tile.kind === 'session' ? `s:${tile.entry.sessionId}` : `c:${tile.entry.id}`;
}

function scheduleThreads() {
  if (!threadsFrame) threadsFrame = requestAnimationFrame(drawThreads);
}

// Minimum spanning tree over tile centres (Prim, O(n²)): a project's tiles
// end up chained to their nearest neighbours instead of a noisy full mesh.
function spanningPairs(nodes) {
  const centre = (t) => ({ x: t.entry.x + t.entry.w / 2, y: t.entry.y + t.entry.h / 2 });
  const pts = nodes.map(centre);
  const inTree = new Array(nodes.length).fill(false);
  const best = new Array(nodes.length).fill(Infinity);
  const from = new Array(nodes.length).fill(-1);
  const pairs = [];
  best[0] = 0;
  for (let step = 0; step < nodes.length; step++) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!inTree[i] && (u < 0 || best[i] < best[u])) u = i;
    inTree[u] = true;
    if (from[u] >= 0) pairs.push([nodes[from[u]], nodes[u]]);
    for (let v = 0; v < nodes.length; v++) {
      if (inTree[v]) continue;
      const d = Math.hypot(pts[u].x - pts[v].x, pts[u].y - pts[v].y);
      if (d < best[v]) {
        best[v] = d;
        from[v] = u;
      }
    }
  }
  return pairs;
}

// A smooth cubic between the facing edge midpoints of two tiles: side to
// side when they are further apart horizontally, otherwise bottom to top.
function threadGeometry(a, b) {
  const A = a.entry;
  const B = b.entry;
  const gapX = Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w));
  const gapY = Math.max(B.y - (A.y + A.h), A.y - (B.y + B.h));
  if (gapX >= gapY) {
    const [L, R] = A.x + A.w / 2 <= B.x + B.w / 2 ? [A, B] : [B, A];
    const p1 = { x: L.x + L.w, y: L.y + L.h / 2 };
    const p2 = { x: R.x, y: R.y + R.h / 2 };
    const pull = Math.max(THREAD_PULL, Math.abs(p2.x - p1.x) / 2);
    return {
      p1,
      p2,
      d: `M${p1.x},${p1.y} C${p1.x + pull},${p1.y} ${p2.x - pull},${p2.y} ${p2.x},${p2.y}`,
    };
  }
  const [T, D] = A.y + A.h / 2 <= B.y + B.h / 2 ? [A, B] : [B, A];
  const p1 = { x: T.x + T.w / 2, y: T.y + T.h };
  const p2 = { x: D.x + D.w / 2, y: D.y };
  const pull = Math.max(THREAD_PULL, Math.abs(p2.y - p1.y) / 2);
  return {
    p1,
    p2,
    d: `M${p1.x},${p1.y} C${p1.x},${p1.y + pull} ${p2.x},${p2.y - pull} ${p2.x},${p2.y}`,
  };
}

function svgEl(name, attrs) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// Elements are kept per edge and only their geometry is rewritten, so the
// dash drift keeps running smoothly while a tile is dragged.
function threadEdge(key) {
  let edge = threadEdges.get(key);
  if (edge) return edge;
  const g = svgEl('g', { class: 'thread' });
  const paths = ['thread-glow', 'thread-core', 'thread-flow'].map((cls) => svgEl('path', { class: cls }));
  const dots = [0, 1].map(() => svgEl('circle', { class: 'thread-port', r: '3.5' }));
  g.append(...paths, ...dots);
  threadsEl.appendChild(g);
  edge = { g, paths, dots, color: '' };
  threadEdges.set(key, edge);
  return edge;
}

function drawThreads() {
  threadsFrame = 0;
  threadsEl.classList.toggle('hidden', !threadsOn);
  const live = new Set();
  if (threadsOn) {
    const groups = new Map();
    for (const tile of [...tiles.values(), ...sessionTiles.values()]) {
      const project = tileProject(tile);
      if (!project) continue;
      if (!groups.has(project)) groups.set(project, []);
      groups.get(project).push(tile);
    }
    for (const [project, members] of groups) {
      if (members.length < 2) continue;
      const color = projectColor(project);
      for (const [a, b] of spanningPairs(members)) {
        const key = [tileThreadKey(a), tileThreadKey(b)].sort().join('|');
        live.add(key);
        const edge = threadEdge(key);
        const { p1, p2, d } = threadGeometry(a, b);
        if (edge.color !== color) {
          edge.color = color;
          edge.g.dataset.project = project;
          for (const path of edge.paths) path.setAttribute('stroke', color);
          for (const dot of edge.dots) dot.setAttribute('fill', color);
        }
        for (const path of edge.paths) path.setAttribute('d', d);
        edge.dots[0].setAttribute('cx', p1.x);
        edge.dots[0].setAttribute('cy', p1.y);
        edge.dots[1].setAttribute('cx', p2.x);
        edge.dots[1].setAttribute('cy', p2.y);
      }
    }
  }
  for (const [key, edge] of threadEdges) {
    if (live.has(key)) continue;
    edge.g.remove();
    threadEdges.delete(key);
  }
}

function setThreads(on) {
  threadsOn = on;
  threadsBtn.classList.toggle('active', on);
  threadsBtn.setAttribute('aria-pressed', String(on));
  threadsBtn.title = on ? 'hilos de proyecto: ocultar' : 'hilos de proyecto: mostrar';
  store(THREADS_KEY, on ? 'on' : 'off');
  scheduleThreads();
}

threadsBtn.addEventListener('click', () => setThreads(!threadsOn));

/* ----------------------------------------------------------- arrange */

// "Ordenar" packs every tile of the workspace into compact project blocks:
// each root project becomes a tight row-major grid of its tiles (sizes kept),
// the blocks flow left to right and wrap into rows, and the web tiles close
// the layout as a block of their own. Same gaps as the server's clustering.
// Locked tiles are left alone and the rest packs clear of them.
const TILE_GAP = 24;
const CLUSTER_GAP = 96;
const TOAST_MS = 2500;
const toastEl = document.getElementById('toast');
let toastTimer = 0;

function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), TOAST_MS);
}

// Shelf packing in reading order: roughly square (ceil(sqrt(n)) per row),
// each row as tall as its tallest tile. Offsets are relative to the block.
function packBlock(members) {
  const sorted = [...members].sort((a, b) => a.entry.y - b.entry.y || a.entry.x - b.entry.x);
  const cols = Math.ceil(Math.sqrt(sorted.length));
  const spots = [];
  let y = 0;
  let w = 0;
  for (let i = 0; i < sorted.length; i += cols) {
    const row = sorted.slice(i, i + cols);
    let x = 0;
    for (const tile of row) {
      spots.push({ tile, dx: x, dy: y });
      x += tile.entry.w + TILE_GAP;
    }
    w = Math.max(w, x - TILE_GAP);
    y += Math.max(...row.map((t) => t.entry.h)) + TILE_GAP;
  }
  return { spots, w, h: y - TILE_GAP };
}

/** world position for every tile of the active workspace: [{ tile, x, y }] */
function arrangeLayout() {
  const groups = new Map();
  const loose = [];
  for (const tile of [...tiles.values(), ...sessionTiles.values()]) {
    if (tile.entry.locked) continue;
    const project = tileProject(tile);
    if (!project) {
      loose.push(tile);
      continue;
    }
    if (!groups.has(project)) groups.set(project, []);
    groups.get(project).push(tile);
  }
  // projects in sidebar order, then tiles with no project, web tiles last
  const sets = [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([, members]) => members);
  if (loose.length) sets.push(loose);
  const webs = [...webTiles.values()].filter((t) => !t.entry.locked);
  if (webs.length) sets.push(webs);
  if (!sets.length) return [];

  const free = sets.flat();
  const originX = Math.round(Math.min(...free.map((t) => t.entry.x)) / GRID) * GRID;
  const originY = Math.round(Math.min(...free.map((t) => t.entry.y)) / GRID) * GRID;
  const blocks = sets.map(packBlock);
  // Wrap width aimed at the shape of the uncovered canvas, never narrower
  // than the widest block.
  const area = blocks.reduce((sum, b) => sum + (b.w + CLUSTER_GAP) * (b.h + CLUSTER_GAP), 0);
  const aspect = Math.max(0.5, (viewport.clientWidth - sidebarInset()) / Math.max(1, viewport.clientHeight));
  const wrap = Math.max(...blocks.map((b) => b.w), Math.sqrt(area * aspect));

  const placed = [];
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const block of blocks) {
    if (x > 0 && x + block.w > wrap) {
      x = 0;
      y += rowH + CLUSTER_GAP;
      rowH = 0;
    }
    for (const { tile, dx, dy } of block.spots) placed.push({ tile, x: originX + x + dx, y: originY + y + dy });
    x += block.w + CLUSTER_GAP;
    rowH = Math.max(rowH, block.h);
  }
  avoidLocked(placed);
  return placed;
}

// Locked tiles stay where they are. When the packed layout would run into
// one, the whole layout slides clear of every locked tile, to whichever side
// (right, below, left, above) is the shortest move.
function avoidLocked(placed) {
  const locked = allTiles().filter((t) => t.entry.locked).map((t) => t.entry);
  const hits = (e) =>
    placed.some(
      ({ tile, x, y }) =>
        x < e.x + e.w + CLUSTER_GAP &&
        x + tile.entry.w + CLUSTER_GAP > e.x &&
        y < e.y + e.h + CLUSTER_GAP &&
        y + tile.entry.h + CLUSTER_GAP > e.y,
    );
  if (!locked.some(hits)) return;
  const box = (rects) => ({
    minX: Math.min(...rects.map((r) => r.x)),
    minY: Math.min(...rects.map((r) => r.y)),
    maxX: Math.max(...rects.map((r) => r.x + r.w)),
    maxY: Math.max(...rects.map((r) => r.y + r.h)),
  });
  const L = box(placed.map(({ tile, x, y }) => ({ x, y, w: tile.entry.w, h: tile.entry.h })));
  const K = box(locked);
  // rounded away from the locked tiles, so the grid never eats the gap
  const out = (d) => (d > 0 ? Math.ceil(d / GRID) : Math.floor(d / GRID)) * GRID;
  const moves = [
    { dx: out(K.maxX + CLUSTER_GAP - L.minX), dy: 0 },
    { dx: 0, dy: out(K.maxY + CLUSTER_GAP - L.minY) },
    { dx: out(K.minX - CLUSTER_GAP - L.maxX), dy: 0 },
    { dx: 0, dy: out(K.minY - CLUSTER_GAP - L.maxY) },
  ];
  const { dx, dy } = moves.reduce((a, b) => (Math.abs(b.dx) + Math.abs(b.dy) < Math.abs(a.dx) + Math.abs(a.dy) ? b : a));
  for (const spot of placed) {
    spot.x += dx;
    spot.y += dy;
  }
}

// "Ordenar" also evens out the terminals: every unlocked console and session
// tile takes the median size of the set, snapped to the grid, so the packed
// blocks come out as a uniform grid. Web tiles keep their own size.
function uniformTerminalSize() {
  const terms = [...tiles.values(), ...sessionTiles.values()].filter((t) => !t.entry.locked);
  if (terms.length < 2) return new Set();
  const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const snap = (v, min) => Math.max(min, Math.round(v / GRID) * GRID);
  const w = snap(median(terms.map((t) => t.entry.w)), MIN_TILE_W);
  const h = snap(median(terms.map((t) => t.entry.h)), MIN_TILE_H);
  const resized = new Set();
  for (const tile of terms) {
    if (tile.entry.w === w && tile.entry.h === h) continue;
    tile.entry.w = w;
    tile.entry.h = h;
    tile.el.style.width = `${w}px`;
    tile.el.style.height = `${h}px`;
    if (tile.kind === 'session') fitPrompt(tile);
    if (tile.fit) refit(tile);
    resized.add(tile);
  }
  return resized;
}

function arrangeBoard() {
  setView('canvas');
  endDrag();
  const resized = uniformTerminalSize();
  const placed = arrangeLayout();
  if (!placed.length) {
    if (resized.size) for (const tile of resized) sendMove(tile);
    showToast('nada que ordenar');
    return;
  }
  const moved = [];
  for (const { tile, x, y } of placed) {
    if (tile.entry.x === x && tile.entry.y === y && !resized.has(tile)) continue;
    resized.delete(tile);
    moved.push({ tile, dx: tile.entry.x - x, dy: tile.entry.y - y });
    setTilePos(tile, x, y);
    sendMove(tile);
  }
  for (const tile of resized) sendMove(tile);
  flipTiles(moved);
  scheduleThreads();
  fitAll();
  showToast('tablero ordenado');
}

/** the "Ordenar" glide in flight: its animations, and a run counter for stale endings */
let flips = [];
let flipRun = 0;

// Stops the glide: every tile shows at its real position right away.
function cancelFlips() {
  flipRun += 1;
  for (const anim of flips) anim.cancel();
  flips = [];
  threadsEl.classList.remove('settling');
}

// FLIP: each tile already sits at its new position (style and entry, which is
// what was sent); a transform starts it drawn at the old one and eases it
// home, then goes away. Threads fade out meanwhile and come back drawn at the
// final layout.
function flipTiles(moved) {
  cancelFlips();
  if (!moved.length || reducedMotion.matches) return;
  const run = flipRun;
  threadsEl.classList.add('settling');
  flips = moved.map(({ tile, dx, dy }) =>
    tile.el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
      duration: FLIP_MS,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    }),
  );
  Promise.allSettled(flips.map((anim) => anim.finished)).then(() => {
    if (run !== flipRun) return;
    flips = [];
    threadsEl.classList.remove('settling');
    scheduleThreads();
    scheduleMinimap();
  });
}

arrangeBtn.addEventListener('click', arrangeBoard);

/* ------------------------------------------------------------ kanban */

// An alternative view over the same live data: sessions and consoles sorted
// into columns by state. The canvas stays mounted underneath (visibility
// hidden, so xterm keeps its layout and every terminal keeps running); a card
// click goes back to it and centres that tile.

const VIEW_KEY = 'board.view';
let view = storedFlag(VIEW_KEY) === 'kanban' ? 'kanban' : 'canvas';
// Card entrance stagger: per card down a column, capped so long columns finish fast.
const KB_STAGGER_MS = 25;
const KB_STAGGER_STEPS = 8;
/** card key -> column it was last rendered in; emptied whenever the kanban opens */
let kanbanSeen = new Map();

function setView(next) {
  view = next === 'kanban' ? 'kanban' : 'canvas';
  const kanban = view === 'kanban';
  document.body.classList.toggle('view-kanban', kanban);
  kanbanEl.classList.toggle('hidden', !kanban);
  for (const btn of viewBtns) {
    const on = btn.dataset.view === view;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  }
  store(VIEW_KEY, view);
  if (kanban) {
    // keys must not keep landing in a terminal nobody can see
    if (document.activeElement?.closest?.('#viewport')) document.activeElement.blur();
    setSpaceDown(false);
    // every card counts as new: the whole board cascades in
    kanbanSeen = new Map();
    renderKanban();
  } else {
    scheduleMinimap();
  }
}

for (const btn of viewBtns) btn.addEventListener('click', () => setView(btn.dataset.view));

function turnsLabel(n) {
  return `${n} ${n === 1 ? 'turno' : 'turnos'}`;
}

// An icon plus an optional label; without one the title doubles as its name.
function cardButton(iconName, label, title, cls, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `bar-btn kb-btn ${cls}`;
  btn.innerHTML = icon(iconName);
  if (label) btn.append(label);
  else {
    btn.classList.add('icon-only');
    btn.setAttribute('aria-label', title);
  }
  btn.title = title;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return btn;
}

function kanbanCard({ dot, title, project, cwd, meta, last, onOpen }) {
  const card = document.createElement('div');
  card.className = 'kb-card';
  card.tabIndex = 0;
  card.innerHTML = `
    <div class="kb-row"><span class="dot"></span><span class="kb-title"></span><span class="kb-actions"></span></div>
    <div class="kb-row kb-sub"><span class="kb-chip"></span><span class="kb-cwd"></span><span class="kb-meta"></span></div>
    <div class="kb-last"></div>`;
  if (dot) card.querySelector('.dot').classList.add(dot);
  if (dot === 'working') syncPulse(card.querySelector('.dot'));
  card.querySelector('.kb-title').textContent = title;
  card.title = title;
  const chipEl = card.querySelector('.kb-chip');
  chipEl.textContent = project;
  // same colour as the project's thread on the canvas
  if (project === NO_PROJECT) chipEl.classList.add('none');
  else card.style.setProperty('--proj', projectColor(project));
  const cwdEl = card.querySelector('.kb-cwd');
  cwdEl.textContent = shortPath(cwd);
  cwdEl.title = cwd ?? '';
  card.querySelector('.kb-meta').textContent = meta ?? '';
  const lastEl = card.querySelector('.kb-last');
  if (last) lastEl.textContent = last;
  else lastEl.remove();
  card.addEventListener('click', onOpen);
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target !== card) return;
    e.preventDefault();
    onOpen();
  });
  return card;
}

function sessionCard(key, s, now) {
  const project = s.project || projectOfCwd(s.cwd) || NO_PROJECT;
  const title = s.title || s.project || baseName(s.cwd) || key;
  const scan = s.origin === 'scan';
  const el = kanbanCard({
    dot: !scan && (s.status === 'working' || s.status === 'idle') ? s.status : '',
    title,
    project,
    cwd: s.cwd,
    meta: [scan ? 'scan' : '', s.turns ? turnsLabel(s.turns) : ''].filter(Boolean).join(' · '),
    last: s.lastMessage,
    onOpen: () => openSession(key),
  });
  if (flashes.get(key) > now) paintFlash(el, flashes.get(key), now);
  if (s.origin === 'beacon') {
    el.querySelector('.kb-actions').appendChild(
      cardButton('pencil', '', 'escribir: abrir en el canvas con el prompt listo', 'kb-write', () => openSession(key, true)),
    );
  }
  return { key: `s:${key}`, project, title, el };
}

function consoleCard(tile) {
  const { id, cwd, agent } = tile.entry;
  const alive = aliveIds.has(id);
  const project = projectOfCwd(cwd) || NO_PROJECT;
  const title = consoleTitle(tile.entry) || baseName(cwd);
  const el = kanbanCard({
    dot: alive ? 'alive' : '',
    title,
    project,
    cwd,
    meta: alive ? agent ?? '' : 'consola',
    onOpen: () => focusTile(tile),
  });
  if (!alive) {
    el.classList.add('dead');
    el.querySelector('.kb-actions').appendChild(
      cardButton('rotate-ccw', 'Relanzar', relaunchHint(tile.entry), 'kb-relaunch', () => relaunchConsole(tile)),
    );
  }
  return { key: `c:${id}`, project, title, el };
}

// A session tile on the canvas whose process is gone.
function goneCard(tile) {
  const info = tile.info;
  const project = tileProject(tile) || NO_PROJECT;
  const title = info?.title || tile.entry.sessionId;
  const el = kanbanCard({
    dot: '',
    title,
    project,
    cwd: info?.cwd,
    meta: ['sesión', info?.turns ? turnsLabel(info.turns) : ''].filter(Boolean).join(' · '),
    last: info?.lastMessage,
    onOpen: () => focusTile(tile),
  });
  el.classList.add('gone');
  // same key as its live card, so finishing reads as a move between columns
  return { key: `s:${tile.entry.sessionId}`, project, title, el };
}

function kanbanGroupHead(project, count) {
  const head = document.createElement('div');
  head.className = 'kb-group';
  head.innerHTML = '<span class="sb-proj-dot"></span><span class="kb-group-name"></span><span class="kb-group-count"></span>';
  const dot = head.querySelector('.sb-proj-dot');
  if (project === NO_PROJECT) dot.remove();
  else dot.style.setProperty('--proj', projectColor(project));
  head.querySelector('.kb-group-name').textContent = project;
  head.querySelector('.kb-group-count').textContent = String(count);
  return head;
}

// Cards sorted by project (the project-less ones last), each project under a
// small header; the list keeps its scroll position across re-renders.
function fillColumn(name, items) {
  const col = kanbanEl.querySelector(`.kb-col[data-col="${name}"]`);
  col.querySelector('.kb-count').textContent = String(items.length);
  const list = col.querySelector('.kb-list');
  const scroll = list.scrollTop;
  list.textContent = '';
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'kb-empty';
    empty.textContent = '—';
    list.appendChild(empty);
    return;
  }
  const rank = (p) => (p === NO_PROJECT ? 1 : 0);
  items.sort(
    (a, b) => rank(a.project) - rank(b.project) || a.project.localeCompare(b.project) || a.title.localeCompare(b.title),
  );
  const counts = new Map();
  for (const item of items) counts.set(item.project, (counts.get(item.project) ?? 0) + 1);
  let current = null;
  for (const item of items) {
    if (item.project !== current) {
      current = item.project;
      list.appendChild(kanbanGroupHead(current, counts.get(current)));
    }
    list.appendChild(item.el);
  }
  list.scrollTop = scroll;
}

// Live sessions come from every workspace (like the sidebar); consoles and
// finished session tiles from the active one, the only ones mounted.
function renderKanban() {
  if (view !== 'kanban') return;
  settleRows();
  const now = Date.now();
  const cols = { working: [], idle: [], alive: [], done: [] };
  for (const [key, s] of liveSessions) {
    // scan sessions report no status; they wait with the idle ones
    cols[s.status === 'working' ? 'working' : 'idle'].push(sessionCard(key, s, now));
  }
  for (const tile of tiles.values()) cols[aliveIds.has(tile.entry.id) ? 'alive' : 'done'].push(consoleCard(tile));
  for (const [key, tile] of sessionTiles) if (!liveSessions.has(key)) cols.done.push(goneCard(tile));
  // Cards are rebuilt on every refresh; only one that is new to its column
  // (just opened, just arrived, or moved over from another) fades in,
  // staggered down the column in display order (fillColumn sorts in place).
  const seen = new Map();
  for (const [name, items] of Object.entries(cols)) {
    fillColumn(name, items);
    let n = 0;
    for (const item of items) {
      seen.set(item.key, name);
      if (kanbanSeen.get(item.key) === name) continue;
      item.el.classList.add('kb-enter');
      item.el.style.setProperty('--stagger', `${Math.min(n++, KB_STAGGER_STEPS) * KB_STAGGER_MS}ms`);
    }
  }
  kanbanSeen = seen;
}

/* --------------------------------------------------------- lifecycle */

window.addEventListener('resize', () => {
  for (const tile of tiles.values()) refit(tile);
  scheduleMinimap();
});

setSidebar(storedFlag(SIDEBAR_KEY) === 'collapsed');
// the stored state lands without a slide; later toggles animate
requestAnimationFrame(() => requestAnimationFrame(() => sidebarEl.classList.add('sb-anim')));
setThreads(threadsOn);
setView(view);
renderSidebar();
applyCamera();
connect();
