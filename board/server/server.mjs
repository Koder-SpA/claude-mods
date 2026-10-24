import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const require = createRequire(import.meta.url);
const pty = require('node-pty');

const PORT = Number(process.env.PORT ?? 7777);
const HOST = '127.0.0.1';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const PROJECTS_DIR = path.join(os.homedir(), 'Projects');
const STATE_DIR = path.join(os.homedir(), '.claude-board');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const TOKEN_FILE = path.join(STATE_DIR, 'token');
const UPLOADS_DIR = path.join(STATE_DIR, 'uploads');
const UPLOAD_LIMIT = 50 * 1024 * 1024;
const CLAUDE_DIR = path.join(os.homedir(), '.claude', 'projects');
const CLAUDE_SESSIONS_DIR = path.join(os.homedir(), '.claude', 'sessions');
const RING_LIMIT = 256 * 1024;
const DEFAULT_W = 1000;
const DEFAULT_H = 580;
const AGENT_RE = /^[a-zA-Z0-9_.-]+$/;
const ARG_RE = /^[a-zA-Z0-9_.:/=@-]+$/;
// Board consoles run claude unattended, so every claude spawn gets this flag.
const SKIP_PERMS = '--dangerously-skip-permissions';
const SESSION_ID_RE = /^[a-zA-Z0-9_.-]+$/;
const SESSION_W = 580;
const SESSION_H = 680;
const WEB_W = 960;
const WEB_H = 640;
const WEB_URL_MAX = 2048;
// The embed check gives up after this long; the browser's load timeout covers the rest.
const FRAME_CHECK_TIMEOUT = 6_000;
// Some sites vary their framing headers by client, so ask the way a browser would.
const FRAME_CHECK_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const TILE_GAP = 24;
// Space between a new project's first tile and the tiles already on the board.
const CLUSTER_GAP = 96;
// Slots tried in each direction around a project's tiles.
const CLUSTER_STEPS = 12;
const BEACON_TTL = 30_000;
const SCAN_EVERY = 5_000;
const PAIR_TOLERANCE = 120_000;
const SCAN_TILE_GRACE = 60_000;
const TRANSCRIPT_TAIL = 8 * 1024 * 1024;
const TRANSCRIPT_ROWS = 100;
const TRANSCRIPT_PAGE_MAX = 1000;
const TRANSCRIPT_CHUNK = 1024 * 1024;
const TRANSCRIPT_SCAN = 32 * 1024 * 1024;
const TRANSCRIPT_TEXT = 8000;
const TITLE_EVERY = 5_000;
const TITLE_HEAD = 256 * 1024;
const TITLE_WINDOWS = [512 * 1024, 4 * 1024 * 1024, 16 * 1024 * 1024];
const TITLE_PROMPT = 80;
const INBOX_LIMIT = 20;
const PROMPT_MAX = 20000;
const CONSOLE_TITLE_MAX = 80;
// OSC 0/2 set the window title; terminated by BEL or ST (ESC \).
const OSC_TITLE_RE = /\x1b\][02];([^\x07\x1b]*)(?:\x07|\x1b\\)/g;
const OSC_TAIL_MAX = 1024;
// How long a console closed from the sidebar gets after SIGTERM before SIGKILL.
const KILL_GRACE = 3_000;
// Titles an agent sets before it knows what the session is about.
const GENERIC_TITLES = new Set(['claude code', 'claude']);
// Consoles run inside tmux on a socket of their own (so the user's own tmux is
// never touched), which lets them outlive a board restart.
const TMUX_SOCKET = process.env.CLAUDE_BOARD_TMUX_SOCKET || 'claude-board';
const TMUX_CONF = path.join(STATE_DIR, 'tmux.conf');
const TMUX_NAME_RE = /^[a-zA-Z0-9_-]+$/;
const TMUX_PANE_FORMAT = '#{pane_pid} #{pane_tty} #{window_width} #{window_height}';
const TMUX_HISTORY_LINES = 2000;
// No prefix key (Ctrl-B belongs to the agent), no status bar, the window follows
// the board's pty, and the pane title is forwarded as the terminal title so the
// OSC title parser keeps working. smcup@/rmcup@ keep tmux off the alternate
// screen, so lines scrolling off land in xterm.js's own scrollback. The
// hyperlinks feature passes OSC 8 links through, which tmux drops otherwise.
const TMUX_CONF_TEXT = `# Written by claude-board for its own tmux socket; edits are overwritten.
set -g prefix None
set -g status off
set -g escape-time 0
set -g history-limit 10000
set -g default-terminal "tmux-256color"
set -g focus-events on
set -g allow-passthrough on
set -g destroy-unattached off
set -g set-titles on
set -g set-titles-string "#{?#{==:#{pane_title},#{host}},,#{pane_title}}"
setw -g aggressive-resize on
set -s terminal-features[90] "xterm-256color:RGB:title:hyperlinks"
set -s terminal-overrides[90] "xterm-256color:smcup@:rmcup@"
`;

const VENDOR = {
  '/vendor/xterm.js': path.join(ROOT, 'node_modules/@xterm/xterm/lib/xterm.js'),
  '/vendor/xterm.css': path.join(ROOT, 'node_modules/@xterm/xterm/css/xterm.css'),
  '/vendor/addon-fit.js': path.join(ROOT, 'node_modules/@xterm/addon-fit/lib/addon-fit.js'),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

/* ---------------------------------------------------------------- state */

function emptyState() {
  const ws = {
    id: randomUUID(),
    name: 'Board 1',
    camera: { x: 0, y: 0, zoom: 1 },
    consoles: [],
    sessions: [],
    webs: [],
  };
  return { version: 1, activeWorkspaceId: ws.id, workspaces: [ws] };
}

function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.workspaces)) return emptyState();
  const workspaces = raw.workspaces
    .filter((w) => w && typeof w.id === 'string')
    .map((w) => ({
      id: w.id,
      name: typeof w.name === 'string' ? w.name : 'Board',
      camera: {
        x: num(w.camera?.x, 0),
        y: num(w.camera?.y, 0),
        zoom: clamp(num(w.camera?.zoom, 1), 0.3, 2),
      },
      consoles: (Array.isArray(w.consoles) ? w.consoles : [])
        .filter((c) => c && typeof c.id === 'string')
        .map((c) => ({
          id: c.id,
          title: typeof c.title === 'string' ? c.title : 'console',
          liveTitle: cleanTitle(c.liveTitle),
          named: c.named === true,
          cwd: typeof c.cwd === 'string' ? c.cwd : os.homedir(),
          agent: typeof c.agent === 'string' ? c.agent : 'claude',
          args: Array.isArray(c.args) ? c.args.filter((a) => typeof a === 'string').slice(0, 8) : [],
          // name of the tmux session the console runs in; '' for a direct pty
          tmux: typeof c.tmux === 'string' && TMUX_NAME_RE.test(c.tmux) ? c.tmux : '',
          // the Claude session the console last ran, resumed by a relaunch
          claudeSession: typeof c.claudeSession === 'string' && safeId(c.claudeSession) ? c.claudeSession : '',
          x: num(c.x, 0),
          y: num(c.y, 0),
          w: num(c.w, DEFAULT_W),
          h: num(c.h, DEFAULT_H),
          // a locked tile stays put: no drag, no group drag, no arrange
          locked: c.locked === true,
        })),
      sessions: (Array.isArray(w.sessions) ? w.sessions : [])
        .filter((s) => s && typeof s.sessionId === 'string')
        .map((s) => ({
          sessionId: s.sessionId,
          // root project the tile was placed for; groups new tiles next to it
          project: typeof s.project === 'string' ? s.project.slice(0, 120) : '',
          x: num(s.x, 0),
          y: num(s.y, 0),
          w: num(s.w, SESSION_W),
          h: num(s.h, SESSION_H),
          locked: s.locked === true,
        })),
      // browser tiles: a URL and a box, nothing to do with consoles or sessions
      webs: (Array.isArray(w.webs) ? w.webs : [])
        .filter((t) => t && typeof t.id === 'string')
        .map((t) => ({
          id: t.id,
          url: webUrl(t.url) ?? '',
          x: num(t.x, 0),
          y: num(t.y, 0),
          w: num(t.w, WEB_W),
          h: num(t.h, WEB_H),
          locked: t.locked === true,
        })),
    }));
  if (!workspaces.length) return emptyState();
  const active = workspaces.some((w) => w.id === raw.activeWorkspaceId)
    ? raw.activeWorkspaceId
    : workspaces[0].id;
  return { version: 1, activeWorkspaceId: active, workspaces };
}

// A web tile only ever loads an http(s) page; '' is a tile still waiting for
// its URL, null anything else.
function webUrl(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return '';
  if (value.length > WEB_URL_MAX) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function num(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// A terminal title as a one-line label: control chars dropped, the status
// glyph Claude Code puts in front (✳ idle, a braille spinner while working)
// stripped, generic placeholders ignored. '' means "no usable title".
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

let state;
try {
  state = sanitizeState(JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')));
} catch {
  state = emptyState();
}

let saveTimer = null;
let saving = false;
let saveAgain = false;

function saveState() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void writeState();
  }, 300);
}

async function writeState() {
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  try {
    await fsp.mkdir(STATE_DIR, { recursive: true });
    const tmp = path.join(STATE_DIR, `state.${process.pid}.tmp`);
    await fsp.writeFile(tmp, JSON.stringify(state, null, 2));
    await fsp.rename(tmp, STATE_FILE);
  } catch (err) {
    console.error('state write failed:', err.message);
  } finally {
    saving = false;
    if (saveAgain) {
      saveAgain = false;
      await writeState();
    }
  }
}

function writeStateSync() {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const tmp = path.join(STATE_DIR, `state.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, STATE_FILE);
  } catch (err) {
    console.error('state flush failed:', err.message);
  }
}

function findConsole(id) {
  for (const w of state.workspaces) {
    const c = w.consoles.find((x) => x.id === id);
    if (c) return { workspace: w, console: c };
  }
  return null;
}

function findWeb(id) {
  for (const w of state.workspaces) {
    const web = w.webs.find((x) => x.id === id);
    if (web) return { workspace: w, web };
  }
  return null;
}

function findSessionTile(sessionId) {
  for (const w of state.workspaces) {
    const s = w.sessions.find((x) => x.sessionId === sessionId);
    if (s) return { workspace: w, session: s };
  }
  return null;
}

// A session tile box at (x, y) keeps TILE_GAP clear of every placed tile.
function spotFree(placed, x, y) {
  return !placed.some(
    (t) =>
      x < t.x + t.w + TILE_GAP &&
      x + SESSION_W + TILE_GAP > t.x &&
      y < t.y + t.h + TILE_GAP &&
      y + SESSION_H + TILE_GAP > t.y,
  );
}

function boundsOf(tiles) {
  return {
    minX: Math.min(...tiles.map((t) => t.x)),
    minY: Math.min(...tiles.map((t) => t.y)),
    maxX: Math.max(...tiles.map((t) => t.x + t.w)),
    maxY: Math.max(...tiles.map((t) => t.y + t.h)),
  };
}

// The old placement: the first free slot of the column right of the consoles,
// stacking downwards before it starts another column.
function columnSpot(workspace, placed) {
  const anchors = workspace.consoles;
  const baseX = anchors.length ? Math.max(...anchors.map((c) => c.x + c.w)) + TILE_GAP : 0;
  const baseY = anchors.length ? Math.min(...anchors.map((c) => c.y)) : 0;
  for (let col = 0; col < 24; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      const x = baseX + col * (SESSION_W + TILE_GAP);
      const y = baseY + row * (SESSION_H + TILE_GAP);
      if (spotFree(placed, x, y)) return { x, y };
    }
  }
  return { x: baseX, y: baseY };
}

// Tiles cluster by root project: a new session tile goes into the free slot
// right of or below its project's tiles that keeps the cluster most compact
// (smallest longest side, then smallest area). A project with no tiles yet
// starts a cluster of its own right of everything, CLUSTER_GAP away.
function freeSpot(workspace, project, projectOfTile) {
  const placed = [...workspace.consoles, ...workspace.sessions];
  if (!placed.length) return { x: 0, y: 0 };
  const group = project ? placed.filter((t) => projectOfTile(t) === project) : [];
  if (!group.length) {
    const all = boundsOf(placed);
    const x = all.maxX + CLUSTER_GAP;
    for (let row = 0; row < 24; row += 1) {
      const y = all.minY + row * (SESSION_H + TILE_GAP);
      if (spotFree(placed, x, y)) return { x, y };
    }
    return columnSpot(workspace, placed);
  }
  const box = boundsOf(group);
  const stepX = SESSION_W + TILE_GAP;
  const stepY = SESSION_H + TILE_GAP;
  // slots line up with the group's own tiles, then step out from its box
  const xs = new Set(group.flatMap((t) => [t.x, t.x + t.w + TILE_GAP]));
  const ys = new Set(group.flatMap((t) => [t.y, t.y + t.h + TILE_GAP]));
  for (let i = 0; i < CLUSTER_STEPS; i += 1) {
    xs.add(box.minX + i * stepX);
    xs.add(box.maxX + TILE_GAP + i * stepX);
    ys.add(box.minY + i * stepY);
    ys.add(box.maxY + TILE_GAP + i * stepY);
  }
  let best = null;
  for (const x of xs) {
    for (const y of ys) {
      if (!spotFree(placed, x, y)) continue;
      const w = Math.max(box.maxX, x + SESSION_W) - box.minX;
      const h = Math.max(box.maxY, y + SESSION_H) - box.minY;
      const score = [Math.max(w, h), w * h, y, x];
      if (!best || lessThan(score, best.score)) best = { x, y, score };
    }
  }
  return best ? { x: best.x, y: best.y } : columnSpot(workspace, placed);
}

function lessThan(a, b) {
  for (let k = 0; k < a.length; k += 1) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
}

/** scan tile key -> time it was first missing from the merged list */
const scanTileMissing = new Map();

// A scan tile belongs to one claude process, so once that process has been
// gone for a while (or the key is from an older scheme) the tile is dropped.
function dropStaleScanTiles(present) {
  const now = Date.now();
  let dropped = false;
  for (const w of state.workspaces) {
    const keep = w.sessions.filter((s) => {
      if (!s.sessionId.startsWith('scan:') || present.has(s.sessionId)) {
        scanTileMissing.delete(s.sessionId);
        return true;
      }
      const since = scanTileMissing.get(s.sessionId) ?? now;
      scanTileMissing.set(s.sessionId, since);
      if (now - since <= SCAN_TILE_GRACE) return true;
      scanTileMissing.delete(s.sessionId);
      return false;
    });
    if (keep.length === w.sessions.length) continue;
    w.sessions = keep;
    dropped = true;
  }
  return dropped;
}

function ensureSessionTiles(list) {
  const workspace = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  if (!workspace) return;
  const projects = new Map(list.map((s) => [sessionKey(s), s.project || projectOf(s.cwd, '')]));
  const present = new Set(projects.keys());
  let changed = dropStaleScanTiles(present);
  // An existing tile only learns its project (a beacon may report its cwd
  // late); it is never moved.
  for (const w of state.workspaces) {
    for (const s of w.sessions) {
      const project = projects.get(s.sessionId);
      if (!project || s.project === project) continue;
      s.project = project;
      changed = true;
    }
  }
  const projectOfTile = (t) => (t.sessionId === undefined ? projectOf(t.cwd, '') : t.project);
  for (const key of present) {
    if (findSessionTile(key)) continue;
    const project = projects.get(key) ?? '';
    const spot = freeSpot(workspace, project, projectOfTile);
    workspace.sessions.push({ sessionId: key, project, ...spot, w: SESSION_W, h: SESSION_H });
    changed = true;
  }
  if (!changed) return;
  saveState();
  broadcastState();
}

/* ----------------------------------------------------------------- auth */

function ensureToken() {
  try {
    const raw = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (/^[0-9a-f]{32}$/.test(raw)) return raw;
  } catch {
    /* fall through and create one */
  }
  const token = randomBytes(16).toString('hex');
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(TOKEN_FILE, token, { mode: 0o600 });
    fs.chmodSync(TOKEN_FILE, 0o600);
  } catch (err) {
    console.error('token write failed:', err.message);
  }
  return token;
}

const TOKEN = ensureToken();
const ORIGINS = new Set([`http://${HOST}:${PORT}`, `http://localhost:${PORT}`]);
// Where the page is served; requests for it on the IP origin redirect here.
const BOARD_ORIGIN = `http://localhost:${PORT}`;

function originOk(req) {
  const origin = req.headers.origin;
  return !origin || ORIGINS.has(origin);
}

// Loopback names only: a DNS-rebinding page (evil.com resolving to 127.0.0.1)
// reaches the port, but its requests carry its own Host and are refused, so
// it can never read the page with the token injected.
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`]);

function hostOk(req) {
  return HOSTS.has((req.headers.host ?? '').toLowerCase());
}

/* ------------------------------------------------------------------ pty */

/** id -> { pty, chunks, bytes, alive, console } */
const sessions = new Map();
/** pty child pid -> time its console exited */
const exitedConsolePids = new Map();

function resolveAgent(agent) {
  if (typeof agent !== 'string' || !AGENT_RE.test(agent)) return null;
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, agent);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

function isDir(p) {
  try {
    return typeof p === 'string' && fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function cleanArgs(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((a) => typeof a === 'string' && a.length > 0 && a.length <= 200 && ARG_RE.test(a))
    .slice(0, 8);
}

function termSize(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

function ptyEnv() {
  const env = { ...process.env, TERM: 'xterm-256color' };
  // a board started from inside tmux must not look like a nested client
  delete env.TMUX;
  delete env.TMUX_PANE;
  return env;
}

/* ----------------------------------------------------------------- tmux */

// Looked up on every use, so a tmux removed at runtime falls back to plain ptys.
function tmuxBin() {
  return resolveAgent('tmux');
}

function tmuxArgs(args) {
  return ['-u', '-L', TMUX_SOCKET, '-f', TMUX_CONF, ...args];
}

function writeTmuxConf() {
  try {
    if (fs.readFileSync(TMUX_CONF, 'utf8') === TMUX_CONF_TEXT) return;
  } catch {
    /* missing; write it */
  }
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(TMUX_CONF, TMUX_CONF_TEXT);
  } catch (err) {
    console.error('tmux config write failed:', err.message);
  }
}

// Short tmux commands that have to finish before a console can be wired up.
// stdout on success, null on any failure.
function tmuxSync(bin, args) {
  const out = spawnSync(bin, tmuxArgs(args), {
    encoding: 'utf8',
    timeout: 4000,
    env: ptyEnv(),
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return out.error || out.status !== 0 ? null : out.stdout;
}

// `pid tty cols rows` of a session's pane: the agent's own pid and tty (what
// the process scan sees) and the window size to attach at.
function parsePane(out) {
  const m = /^(\d+) (\/dev\/\S+) (\d+) (\d+)/.exec(out ?? '');
  if (!m) return null;
  return { pid: Number(m[1]), tty: m[2].replace(/^\/dev\//, ''), cols: Number(m[3]), rows: Number(m[4]) };
}

// The agent runs through env so tmux always gets an argv (never `sh -c`), and
// exec keeps the agent on the pane's own pid.
function tmuxCreate(bin, name, entry, agentBin, cols, rows) {
  writeTmuxConf();
  const out = tmuxSync(bin, [
    'new-session', '-d', '-s', name, '-c', entry.cwd, '-x', String(cols), '-y', String(rows),
    '-P', '-F', TMUX_PANE_FORMAT, '/usr/bin/env', agentBin, ...(entry.args ?? []),
  ]);
  return parsePane(out);
}

function tmuxPane(bin, name) {
  return parsePane(tmuxSync(bin, ['display-message', '-p', '-t', `=${name}:`, TMUX_PANE_FORMAT]));
}

// The pane's history plus its visible screen, so a re-attached console shows
// what scrolled by before the restart. The visible part is then repainted by
// tmux itself; no trailing newline, or the top screen line would repeat.
function tmuxHistory(bin, name) {
  const out = tmuxSync(bin, ['capture-pane', '-p', '-e', '-S', `-${TMUX_HISTORY_LINES}`, '-t', `=${name}:`]);
  if (!out) return '';
  let text = out.replace(/\n+$/, '').replace(/\n/g, '\r\n');
  if (text.length > RING_LIMIT / 2) {
    text = text.slice(-RING_LIMIT / 2);
    text = text.slice(text.indexOf('\r\n') + 2);
  }
  return `${text}\x1b[0m`;
}

function tmuxAttach(bin, name, cols, rows) {
  return pty.spawn(bin, tmuxArgs(['attach-session', '-t', `=${name}`]), {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: os.homedir(),
    env: ptyEnv(),
  });
}

function killTmuxSession(name) {
  const bin = tmuxBin();
  if (bin) void run(bin, tmuxArgs(['kill-session', '-t', `=${name}`]));
}

// Consoles whose tmux session outlived the previous board process get their
// pty back; the rest stay dead tiles as before.
function reattachConsoles() {
  const bin = tmuxBin();
  if (!bin) return;
  writeTmuxConf();
  const out = tmuxSync(bin, ['list-sessions', '-F', '#{session_name}']);
  if (out === null) return; // no tmux server, so no sessions survived
  // the server may predate the current config
  tmuxSync(bin, ['source-file', TMUX_CONF]);
  const live = new Set(out.split('\n').filter(Boolean));
  for (const workspace of state.workspaces) {
    for (const entry of workspace.consoles) {
      if (!entry.tmux || !live.has(entry.tmux) || sessions.has(entry.id)) continue;
      const pane = tmuxPane(bin, entry.tmux);
      if (!pane) continue;
      const history = tmuxHistory(bin, entry.tmux);
      try {
        wirePty(entry, tmuxAttach(bin, entry.tmux, pane.cols, pane.rows), pane, history);
      } catch (err) {
        console.error(`tmux attach failed for ${entry.id}:`, err.message);
      }
    }
  }
}

/* ------------------------------------------------------------- consoles */

function startPty(entry, cols, rows) {
  const bin = resolveAgent(entry.agent);
  if (!bin) return false;
  if (entry.agent === 'claude' && !(entry.args ?? []).includes(SKIP_PERMS)) {
    entry.args = [...(entry.args ?? []), SKIP_PERMS];
  }
  const width = termSize(cols, 80);
  const height = termSize(rows, 24);
  const tmux = tmuxBin();
  if (tmux) {
    const pane = tmuxCreate(tmux, entry.id, entry, bin, width, height);
    if (pane) {
      entry.tmux = entry.id;
      try {
        wirePty(entry, tmuxAttach(tmux, entry.tmux, width, height), pane, '');
        return true;
      } catch (err) {
        console.error('tmux attach failed:', err.message);
        killTmuxSession(entry.tmux);
      }
    } else {
      console.error('tmux new-session failed; starting the console without tmux');
    }
  }
  entry.tmux = '';
  const proc = pty.spawn(bin, entry.args ?? [], {
    name: 'xterm-256color',
    cols: width,
    rows: height,
    cwd: entry.cwd,
    env: { ...process.env, TERM: 'xterm-256color' },
  });
  wirePty(entry, proc, null, '');
  return true;
}

// `pane` is set for a tmux console: the pty then runs a tmux client, while the
// agent itself is the pane's process on the pane's tty.
function wirePty(entry, proc, pane, history) {
  const session = {
    pty: proc,
    // the agent's own pid: the pty's child, or the tmux pane's process
    pid: pane ? pane.pid : proc.pid,
    tmux: pane ? entry.tmux : '',
    chunks: history ? [history] : [],
    bytes: history ? Buffer.byteLength(history) : 0,
    alive: true,
    // ps prints the controlling tty without its /dev/ prefix
    tty: pane ? pane.tty : typeof proc.ptsName === 'string' ? proc.ptsName.replace(/^\/dev\//, '') : '',
    oscTail: '',
    osc: false,
  };
  sessions.set(entry.id, session);
  proc.onData((chunk) => {
    const osc = oscTitle(session, chunk);
    if (osc !== null) setConsoleTitle(entry.id, osc, 'osc');
    session.chunks.push(chunk);
    session.bytes += Buffer.byteLength(chunk);
    while (session.bytes > RING_LIMIT && session.chunks.length > 1) {
      session.bytes -= Buffer.byteLength(session.chunks.shift());
    }
    broadcast({ t: 'data', id: entry.id, chunk });
  });
  // A tmux client exits once its session ends, i.e. once the agent is gone.
  proc.onExit(({ exitCode }) => {
    session.alive = false;
    // kept apart from `sessions`, which forgets the console once its tile goes
    exitedConsolePids.set(session.pid, Date.now());
    broadcast({ t: 'exit', id: entry.id, code: exitCode });
    broadcastState();
  });
}

// Dropping a tmux client only detaches it, so a tmux console's session is
// killed as well.
function killPty(id) {
  const session = sessions.get(id);
  if (!session || !session.alive) return false;
  if (session.tmux) killTmuxSession(session.tmux);
  try {
    session.pty.kill();
  } catch {
    /* already gone */
  }
  return true;
}

// SIGTERM first so the agent can save its session, SIGKILL if it lingers.
// The pid is marked as a board console right away: the process may still be
// winding down after its tile (and its `sessions` entry) are gone.
function terminatePty(session) {
  if (!session?.alive) return;
  exitedConsolePids.set(session.pid, Date.now());
  if (session.tmux) {
    // the agent is the pane's process, not the pty's; its session ends with it
    try {
      process.kill(session.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
    setTimeout(() => {
      killTmuxSession(session.tmux);
      if (!session.alive) return;
      try {
        process.kill(session.pid, 'SIGKILL');
      } catch {
        /* exited in the meantime */
      }
    }, KILL_GRACE).unref();
    return;
  }
  try {
    session.pty.kill('SIGTERM');
  } catch {
    return; // already gone
  }
  setTimeout(() => {
    if (!session.alive) return;
    try {
      session.pty.kill('SIGKILL');
    } catch {
      /* exited in the meantime */
    }
  }, KILL_GRACE).unref();
}

// A dead tile may still have a tmux session behind it (its client went away on
// its own); removing the tile must not leave that session running.
function dropDeadTmux(entry) {
  if (entry.tmux && !sessions.get(entry.id)?.alive) killTmuxSession(entry.tmux);
}

function closeConsole(id) {
  const found = findConsole(id);
  if (!found) return false;
  terminatePty(sessions.get(id));
  dropDeadTmux(found.console);
  found.workspace.consoles = found.workspace.consoles.filter((c) => c.id !== id);
  sessions.delete(id);
  saveState();
  broadcastState();
  return true;
}

// The session a `claude --resume <id>` command line names, or ''.
function resumedSession(agent, args) {
  const id = agent === 'claude' && Array.isArray(args) && (args[0] === '--resume' || args[0] === '-r') ? args[1] : '';
  return typeof id === 'string' && safeId(id) ? id : '';
}

// The command a dead console starts again with: its last known Claude session
// resumed, else a fresh claude for a claude console, else whatever other agent
// it ran, with its original args.
function relaunchCommand(entry) {
  const sid = entry.claudeSession || resumedSession(entry.agent, entry.args);
  if (sid) return { agent: 'claude', args: ['--resume', sid] };
  if (entry.agent === 'claude') return { agent: 'claude', args: [] };
  return { agent: entry.agent, args: entry.args ?? [] };
}

// A dead console comes back in its own tile (same id, position, size and
// name). A tmux session that outlived its client is attached again rather than
// replaced; otherwise a new agent starts in the same cwd. Clients get a
// `reset` carrying the new buffer before any of the new output.
function relaunchConsole(id, cols, rows) {
  const found = findConsole(id);
  if (!found || sessions.get(id)?.alive) return false;
  const entry = found.console;
  if (!isDir(entry.cwd)) return false;
  const bin = tmuxBin();
  const pane = bin && entry.tmux ? tmuxPane(bin, entry.tmux) : null;
  if (pane) {
    wirePty(entry, tmuxAttach(bin, entry.tmux, pane.cols, pane.rows), pane, tmuxHistory(bin, entry.tmux));
  } else {
    const { agent, args } = relaunchCommand(entry);
    if (!AGENT_RE.test(agent)) return false;
    const prev = { agent: entry.agent, args: entry.args };
    entry.agent = agent;
    entry.args = cleanArgs(args);
    let started = false;
    try {
      started = startPty(entry, cols, rows);
    } finally {
      if (!started) Object.assign(entry, prev);
    }
    if (!started) return false;
  }
  broadcast({ t: 'reset', id, chunk: sessions.get(id).chunks.join('') });
  saveState();
  broadcastState();
  return true;
}

function aliveIds() {
  return [...sessions.entries()].filter(([, s]) => s.alive).map(([id]) => id);
}

// The last OSC title in this chunk, or null. A sequence split across chunks is
// carried over to the next one.
function oscTitle(session, chunk) {
  const text = session.oscTail + chunk;
  if (!text.includes('\x1b')) {
    session.oscTail = '';
    return null;
  }
  let title = null;
  let end = 0;
  OSC_TITLE_RE.lastIndex = 0;
  for (let m; (m = OSC_TITLE_RE.exec(text)); ) {
    title = m[1];
    end = OSC_TITLE_RE.lastIndex;
  }
  const open = text.endsWith('\x1b') ? text.length - 1 : text.lastIndexOf('\x1b]');
  session.oscTail = open >= end && text.length - open <= OSC_TAIL_MAX ? text.slice(open) : '';
  return title;
}

// The console's live title, as the agent announces it. Once a real OSC title
// has arrived the transcript fallback stops overriding it.
function setConsoleTitle(id, raw, source) {
  const title = cleanTitle(raw);
  if (!title) return;
  const session = sessions.get(id);
  if (source === 'osc' && session) session.osc = true;
  else if (session?.osc) return;
  const found = findConsole(id);
  if (!found || found.console.liveTitle === title) return;
  found.console.liveTitle = title;
  saveState();
  broadcastState();
}

// Fallback for agents that never set a terminal title: the claude process
// running on this console's pty (its own pid, or any process on its tty) is
// one the scan already paired with a transcript, so reuse that title.
function consoleFallbackTitles(titles) {
  for (const [id, session] of sessions) {
    if (!session.alive || session.osc) continue;
    const proc =
      scanCache.find((s) => s.pid === session.pid) ??
      (session.tty ? scanCache.find((s) => s.tty === session.tty) : undefined);
    const title = proc && titles.get(proc.key);
    if (title) setConsoleTitle(id, title, 'scan');
  }
}

// Remembers which Claude session each live console runs, so a relaunch after
// the agent exits can resume it. A pairing from ~/.claude/sessions/<pid>.json
// always wins; a guess from transcript birth times only fills an empty slot.
function noteConsoleSessions() {
  let changed = false;
  for (const [id, session] of sessions) {
    if (!session.alive) continue;
    const proc =
      scanCache.find((s) => s.pid === session.pid) ??
      (session.tty ? scanCache.find((s) => s.tty === session.tty) : undefined);
    const sid = proc?.transcriptId;
    if (!sid || !safeId(sid)) continue;
    const entry = findConsole(id)?.console;
    if (!entry || entry.claudeSession === sid) continue;
    if (proc.paired !== 'meta' && entry.claudeSession) continue;
    entry.claudeSession = sid;
    changed = true;
  }
  if (!changed) return;
  saveState();
  broadcastState();
}

// True when a scanned claude process runs on a board console: it is the agent
// itself (the pty's child, or a tmux console's pane process), or a descendant
// of it, which shares the agent's tty. The agent pid
// still counts for a grace period after exit, while claude winds down; the tty
// does not, since another terminal may pick it up right away.
function onBoardConsole(entry) {
  const now = Date.now();
  for (const [pid, at] of exitedConsolePids) if (now - at > SCAN_TILE_GRACE) exitedConsolePids.delete(pid);
  if (exitedConsolePids.has(entry.pid)) return true;
  for (const session of sessions.values()) {
    if (!session.alive) continue;
    if (entry.pid === session.pid) return true;
    if (session.tty && entry.tty === session.tty) return true;
  }
  return false;
}

/* -------------------------------------------------------------- beacons */

/** sessionId -> { sessionId, cwd, project, title, surface, version, startedAt,
 *                 status, lastMessage, turns, lastSeen } */
const beacons = new Map();
/** sessionId -> [{ id, text }] */
const inboxes = new Map();

function str(value, fallback = '', max = 2000) {
  return typeof value === 'string' ? value.slice(0, max) : fallback;
}

function stamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return str(value, '', 64);
}

// Sessions group by their top-level folder under ~/Projects, so ~/Projects/x/web
// and ~/Projects/x/api both land in "x"; anywhere else it is the leaf folder.
function projectOf(cwd, fallback) {
  if (typeof cwd === 'string' && cwd) {
    const rel = path.relative(PROJECTS_DIR, cwd);
    const inside = rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
    if (inside) return rel.split(path.sep)[0];
    if (path.basename(cwd)) return path.basename(cwd);
  }
  return str(fallback, '', 120);
}

function announce(body) {
  const sessionId = str(body.sessionId, '', 200);
  if (!sessionId) return null;
  const prev = beacons.get(sessionId);
  const cwd = str(body.cwd, prev?.cwd ?? '', 1000);
  const project = projectOf(cwd, body.project);
  const entry = {
    sessionId,
    cwd,
    project,
    title: str(body.title, '', 200) || project || sessionId.slice(0, 8),
    surface: str(body.surface, '', 60),
    version: str(body.version, '', 60),
    startedAt: stamp(body.startedAt) || prev?.startedAt || new Date().toISOString(),
    status: prev?.status ?? 'idle',
    lastMessage: prev?.lastMessage ?? '',
    turns: prev?.turns ?? 0,
    lastSeen: Date.now(),
  };
  beacons.set(sessionId, entry);
  return entry;
}

function heartbeat(body) {
  const sessionId = str(body.sessionId, '', 200);
  if (!sessionId) return null;
  const entry = beacons.get(sessionId) ?? announce({ sessionId });
  if (!entry) return null;
  if (body.status === 'working' || body.status === 'idle') entry.status = body.status;
  if (typeof body.title === 'string' && body.title) entry.title = str(body.title, '', 200);
  if (typeof body.lastMessage === 'string') entry.lastMessage = str(body.lastMessage, '', 600);
  if (typeof body.turns === 'number' && Number.isFinite(body.turns)) entry.turns = body.turns;
  entry.lastSeen = Date.now();
  return entry;
}

function sweepBeacons() {
  const now = Date.now();
  for (const [id, entry] of beacons) {
    if (now - entry.lastSeen <= BEACON_TTL) continue;
    beacons.delete(id);
    inboxes.delete(id);
  }
}

/* ----------------------------------------------------------- process scan */

let scanCache = [];
let scanAt = 0;
let scanning = false;

// argv-form only: nothing here ever goes through a shell.
function run(bin, args, timeout = 4000) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      resolve('');
      return;
    }
    let out = '';
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      finish('');
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      if (out.length < 1 << 20) out += chunk;
    });
    child.on('error', () => finish(''));
    child.on('close', () => finish(out));
  });
}

function isClaudeCommand(cmd) {
  if (!cmd || cmd.includes('claude-board')) return false;
  return cmd === 'claude' || cmd.endsWith('/claude');
}

// ps etime is `[[dd-]hh:]mm:ss`; unlike lstart it does not depend on locale.
function etimeSeconds(value) {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(value);
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3]) * 60 + Number(m[4]);
}

async function claudeProcs() {
  const out = await run('ps', ['-axo', 'pid=,etime=,tty=,comm=']);
  const now = Date.now();
  const procs = [];
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\S+)\s+(.*\S)\s*$/.exec(line);
    if (!m || !isClaudeCommand(m[4])) continue;
    const pid = Number(m[1]);
    if (pid === process.pid) continue;
    const elapsed = etimeSeconds(m[2]);
    procs.push({
      pid,
      startMs: Number.isFinite(elapsed) ? now - elapsed * 1000 : NaN,
      tty: m[3] === '??' || m[3] === '-' ? '' : m[3],
    });
  }
  return procs;
}

// Claude Code keeps ~/.claude/sessions/<pid>.json with the live session id.
// It is only trusted when its start time agrees with this very process, so a
// leftover file from a recycled pid is ignored.
async function pidMeta(pid, startMs) {
  let meta;
  try {
    meta = JSON.parse(await fsp.readFile(path.join(CLAUDE_SESSIONS_DIR, `${pid}.json`), 'utf8'));
  } catch {
    return null;
  }
  if (!meta || meta.pid !== pid || typeof meta.sessionId !== 'string' || !safeId(meta.sessionId)) return null;
  if (!Number.isFinite(startMs) || typeof meta.startedAt !== 'number') return null;
  if (Math.abs(meta.startedAt - startMs) > PAIR_TOLERANCE) return null;
  return { sessionId: meta.sessionId, cwd: typeof meta.cwd === 'string' ? meta.cwd : '' };
}

async function jsonlBirths(dir) {
  let names;
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.jsonl')) continue;
    const id = name.slice(0, -6);
    if (!safeId(id)) continue;
    try {
      const { birthtimeMs } = await fsp.stat(path.join(dir, name));
      if (birthtimeMs > 0) files.push({ id, born: birthtimeMs });
    } catch {
      /* it vanished between readdir and stat */
    }
  }
  return files;
}

// Gives every process at most one transcript and every transcript at most one
// process: the pid metadata first, then the jsonl whose creation time is
// closest to the process start, within PAIR_TOLERANCE.
async function pairTranscripts(procs) {
  const claimed = new Set();
  const assign = (proc, sessionId, slug, how) => {
    proc.transcript = { sessionId, slug, how };
    claimed.add(sessionId);
  };
  const pending = [];
  for (const proc of procs) {
    const meta = proc.meta;
    if (meta && !claimed.has(meta.sessionId)) {
      const slug = slugFor(meta.cwd || proc.cwd);
      if (await exists(path.join(CLAUDE_DIR, slug, `${meta.sessionId}.jsonl`))) {
        assign(proc, meta.sessionId, slug, 'meta');
        continue;
      }
    }
    pending.push(proc);
  }

  const bySlug = new Map();
  for (const proc of pending) {
    if (!Number.isFinite(proc.startMs)) continue;
    const slug = slugFor(proc.cwd);
    if (!bySlug.has(slug)) bySlug.set(slug, []);
    bySlug.get(slug).push(proc);
  }
  for (const [slug, group] of bySlug) {
    const files = (await jsonlBirths(path.join(CLAUDE_DIR, slug))).filter((f) => !claimed.has(f.id));
    const pairs = [];
    for (const proc of group) {
      for (const file of files) {
        const gap = Math.abs(file.born - proc.startMs);
        if (gap <= PAIR_TOLERANCE) pairs.push({ proc, file, gap });
      }
    }
    pairs.sort((a, b) => a.gap - b.gap || a.proc.pid - b.proc.pid || a.file.id.localeCompare(b.file.id));
    for (const { proc, file } of pairs) {
      if (proc.transcript || claimed.has(file.id)) continue;
      assign(proc, file.id, slug, 'birth');
    }
  }

  // A brand-new session has no jsonl until its first message; keep its id so
  // the transcript shows up as soon as the file does.
  for (const proc of pending) {
    if (proc.transcript || !proc.meta || claimed.has(proc.meta.sessionId)) continue;
    assign(proc, proc.meta.sessionId, slugFor(proc.meta.cwd || proc.cwd), 'meta');
  }
}

async function scanProcesses() {
  const procs = await claudeProcs();
  const found = await Promise.all(
    procs.map(async (proc) => {
      const cwd = await pidCwd(proc.pid);
      if (!cwd) return null;
      return { ...proc, cwd, meta: await pidMeta(proc.pid, proc.startMs), transcript: null };
    }),
  );
  const live = found.filter(Boolean).sort((a, b) => a.pid - b.pid);
  await pairTranscripts(live);
  return live.map((proc) => {
    const project = projectOf(proc.cwd, proc.cwd);
    return {
      origin: 'scan',
      key: `scan:${slugFor(proc.cwd)}:${proc.pid}`,
      pid: proc.pid,
      tty: proc.tty,
      cwd: proc.cwd,
      project,
      title: `claude · ${project} · ${proc.tty || proc.pid}`,
      status: 'unknown',
      transcriptId: proc.transcript?.sessionId ?? '',
      transcriptSlug: proc.transcript?.slug ?? '',
      paired: proc.transcript?.how ?? '',
    };
  });
}

async function pidCwd(pid) {
  const out = await run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']);
  for (const line of out.split('\n')) {
    if (line.startsWith('n') && line.length > 1) return line.slice(1).trim();
  }
  return '';
}

function refreshScan() {
  if (scanning || Date.now() - scanAt < SCAN_EVERY) return;
  scanning = true;
  scanProcesses()
    .then((entries) => {
      scanCache = entries;
      noteConsoleSessions();
    })
    .catch((err) => console.error('scan failed:', err.message))
    .finally(() => {
      scanning = false;
      scanAt = Date.now();
      // newly found processes get their transcript title right away
      titlesAt = 0;
      refreshTitles();
      schedulePush();
    });
}

/* --------------------------------------------------------- merged list */

function slugFor(cwd) {
  return cwd.replace(/[/.]/g, '-');
}

// Beacons are keyed by their session id, scan entries by `scan:<slug>:<pid>`;
// either way the entry carries its key so the canvas never has to derive it.
function sessionKey(session) {
  return session.key ?? (session.origin === 'beacon' ? session.sessionId : `scan:${slugFor(session.cwd)}:${session.pid}`);
}

function mergedSessions() {
  sweepBeacons();
  const live = [...beacons.values()].map((e) => ({
    origin: 'beacon',
    key: e.sessionId,
    sessionId: e.sessionId,
    project: e.project,
    cwd: e.cwd,
    title: transcriptTitles.get(e.sessionId) || e.title,
    status: e.status,
    lastMessage: e.lastMessage,
    turns: e.turns,
    startedAt: e.startedAt,
    lastSeen: e.lastSeen,
  }));
  // A beacon hides only the one process whose transcript is its own session;
  // a process on a board console is already shown by that console's tile.
  const claimed = new Set(live.map((s) => s.sessionId));
  const scanned = scanCache
    .filter((s) => !s.transcriptId || !claimed.has(s.transcriptId))
    .filter((s) => !onBoardConsole(s))
    .map((s) => ({ ...s, title: transcriptTitles.get(s.key) || s.title }));
  return [...live, ...scanned];
}

let pushTimer = null;
let pushedAt = 0;
let pushedSig = '';

function sessionsSignature(list) {
  return JSON.stringify(
    list.map((s) => [s.origin, s.key, s.transcriptId, s.cwd, s.title, s.status, s.lastMessage, s.turns]),
  );
}

// Everything funnels through here, so canvases never get more than one
// sessions frame per second however chatty the beacons are.
function schedulePush() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushedAt = Date.now();
    const list = mergedSessions();
    ensureSessionTiles(list);
    const sig = sessionsSignature(list);
    if (sig === pushedSig) return;
    pushedSig = sig;
    broadcast({ t: 'sessions', sessions: list });
  }, Math.max(0, 1000 - (Date.now() - pushedAt)));
}

/* ----------------------------------------------------------- transcripts */

function safeId(id) {
  return SESSION_ID_RE.test(id) && !id.includes('..');
}

async function exists(file) {
  try {
    await fsp.access(file);
    return true;
  } catch {
    return false;
  }
}

// A scan entry reads whatever transcript the last scan paired with its process;
// the id is only ever a lookup key, never part of a path. No pairing, no rows.
async function transcriptSource(id) {
  if (id.startsWith('scan:')) {
    const entry = scanCache.find((s) => s.key === id);
    if (!entry?.transcriptId || !safeId(entry.transcriptId) || !safeId(entry.transcriptSlug)) return null;
    const file = path.join(CLAUDE_DIR, entry.transcriptSlug, `${entry.transcriptId}.jsonl`);
    if (!(await exists(file))) return null;
    return { file, sessionId: entry.transcriptId, guessed: entry.paired !== 'meta' };
  }
  if (!safeId(id)) return null;
  const cwd = beacons.get(id)?.cwd;
  if (cwd) {
    const file = path.join(CLAUDE_DIR, slugFor(cwd), `${id}.jsonl`);
    if (await exists(file)) return { file, sessionId: id, guessed: false };
  }
  let dirs = [];
  try {
    dirs = await fsp.readdir(CLAUDE_DIR);
  } catch {
    return null;
  }
  for (const dir of dirs) {
    const file = path.join(CLAUDE_DIR, dir, `${id}.jsonl`);
    if (await exists(file)) return { file, sessionId: id, guessed: false };
  }
  return null;
}

function textOf(content) {
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (!block || typeof block !== 'object' || block.type !== 'text') continue;
    const text = typeof block.text === 'string' ? block.text.trim() : '';
    if (text) parts.push(text);
  }
  return parts.join('\n');
}

function transcriptRow(line) {
  if (!line) return null;
  let entry;
  try {
    entry = JSON.parse(line);
  } catch {
    return null;
  }
  const message = entry?.message;
  if (!message || typeof message !== 'object') return null;
  const role = message.role;
  if (role !== 'user' && role !== 'assistant') return null;
  const text = textOf(message.content);
  if (!text) return null;
  return {
    role,
    text: text.length > TRANSCRIPT_TEXT ? `${text.slice(0, TRANSCRIPT_TEXT)}…` : text,
    ts: typeof entry.timestamp === 'string' ? entry.timestamp : '',
  };
}

async function readRange(handle, from, length) {
  if (length <= 0) return Buffer.alloc(0);
  const buf = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buf, 0, length, from);
  return buf.subarray(0, bytesRead);
}

// Rows appended since byte `after`. The returned offset stops after the last
// complete line, so a line still being written is picked up whole next time.
async function readAfter(handle, size, after) {
  let start = after;
  if (size - start > TRANSCRIPT_TAIL) start = size - TRANSCRIPT_TAIL;
  // read one byte early so a tail cut in the middle of a line can be spotted
  const from = start > 0 ? start - 1 : 0;
  const buf = await readRange(handle, from, size - from);
  let skip = 0;
  if (start > 0) {
    const nl = buf.indexOf(0x0a);
    if (nl < 0) return { rows: [], offset: after };
    skip = nl + 1;
  }
  const last = buf.lastIndexOf(0x0a);
  if (last < skip) return { rows: [], offset: from + skip };
  const rows = [];
  for (const line of buf.toString('utf8', skip, last + 1).split('\n')) {
    const row = transcriptRow(line);
    if (row) rows.push(row);
  }
  return { rows, offset: from + last + 1 };
}

// Walks back from byte `before` (a line start, or the file size) collecting up
// to `limit` rows. `start` is the line start where the next older page ends,
// `end` the end of the last complete line, which is where live polling resumes.
// One call reads at most TRANSCRIPT_SCAN bytes, so it may return fewer rows.
async function readBefore(handle, before, limit) {
  const found = [];
  let pos = before;
  let carry = Buffer.alloc(0);
  let open = true; // still inside an unfinished last line
  let end = 0;
  let cursor = 0;
  let scanned = 0;
  while (pos > 0 && found.length < limit && scanned < TRANSCRIPT_SCAN) {
    const from = Math.max(0, pos - TRANSCRIPT_CHUNK);
    const chunk = await readRange(handle, from, pos - from);
    scanned += chunk.length;
    pos = from;
    let data = carry.length ? Buffer.concat([chunk, carry]) : chunk;
    if (open) {
      const nl = data.lastIndexOf(0x0a);
      if (nl < 0) {
        carry = Buffer.alloc(0);
        continue;
      }
      data = data.subarray(0, nl + 1);
      end = from + nl + 1;
      cursor = end;
      open = false;
    }
    // bytes ahead of the first newline belong to a line that starts earlier
    const cut = from === 0 ? 0 : data.indexOf(0x0a) + 1;
    if (from > 0 && cut === 0) {
      carry = data;
      continue;
    }
    const lines = [];
    for (let s = cut; s < data.length; ) {
      let nl = data.indexOf(0x0a, s);
      if (nl < 0) nl = data.length;
      lines.push([s, nl]);
      s = nl + 1;
    }
    for (let k = lines.length - 1; k >= 0 && found.length < limit; k -= 1) {
      const [s, e] = lines[k];
      cursor = from + s;
      const row = transcriptRow(data.toString('utf8', s, e));
      if (row) found.push(row);
    }
    carry = data.subarray(0, cut);
  }
  return { rows: found.reverse(), start: cursor, end, more: cursor > 0 };
}

// `after` polls the live tail; `before` pages back through older rows; with
// neither, the tile gets its newest rows plus both cursors.
async function readTranscript(file, { after, before, limit }) {
  let handle;
  try {
    handle = await fsp.open(file, 'r');
  } catch {
    return null;
  }
  try {
    const { size } = await handle.stat();
    const count = Number.isInteger(limit) && limit > 0 ? Math.min(limit, TRANSCRIPT_PAGE_MAX) : TRANSCRIPT_ROWS;
    if (Number.isFinite(after) && after >= 0 && after <= size) return await readAfter(handle, size, after);
    if (Number.isInteger(before) && before >= 0 && before <= size) {
      const { rows, start, more } = await readBefore(handle, before, count);
      return { rows, start, more };
    }
    const { rows, start, end, more } = await readBefore(handle, size, count);
    return { rows, offset: end, start, more };
  } finally {
    await handle.close();
  }
}

/* ---------------------------------------------------------------- titles */

const TITLE_FIELDS = {
  'custom-title': 'customTitle',
  'ai-title': 'aiTitle',
  'agent-name': 'agentName',
  summary: 'summary',
};
// An explicit /rename beats the generated title, which beats the older formats.
const TITLE_ORDER = ['custom-title', 'ai-title', 'agent-name', 'summary'];
// Unescaped, so it never matches the same text quoted inside a message.
const TITLE_RE = /"type":"(?:custom-title|ai-title|agent-name|summary)"/;

/** jsonl path -> { size, mtimeMs, scanned, found: { type: title }, first, cwd } */
const titleCache = new Map();
/** session key -> title read from its transcript */
let transcriptTitles = new Map();
let titlesAt = 0;
let titling = false;

// Claude Code re-appends its title rows as a session goes on, so the last one
// of each type wins. User rows also carry the session's current cwd.
function collectTitles(text, info) {
  for (const line of text.split('\n')) {
    const titled = TITLE_RE.test(line);
    if (!titled && !line.includes('"type":"user"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry?.type === 'user' && typeof entry.cwd === 'string' && entry.cwd) info.cwd = entry.cwd;
    const field = TITLE_FIELDS[entry?.type];
    const value = field && typeof entry[field] === 'string' ? entry[field].trim() : '';
    if (value) info.found[entry.type] = value;
  }
}

async function firstPrompt(handle, size) {
  const buf = await readRange(handle, 0, Math.min(size, TITLE_HEAD));
  for (const line of buf.toString('utf8').split('\n')) {
    if (!line.includes('"user"')) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (entry?.type !== 'user' || entry.isMeta || entry.isSidechain || entry.message?.role !== 'user') continue;
    // slash commands and their output arrive wrapped in <command-…> tags
    const text = textOf(entry.message.content).replace(/\s+/g, ' ').trim();
    if (!text || text.startsWith('<')) continue;
    return text.length > TITLE_PROMPT ? `${text.slice(0, TITLE_PROMPT - 1)}…` : text;
  }
  return '';
}

// The first look reads growing tail windows until a title row turns up; after
// that only the bytes appended since are read.
async function readTitles(file) {
  let handle;
  try {
    handle = await fsp.open(file, 'r');
  } catch {
    titleCache.delete(file);
    return null;
  }
  try {
    const { size, mtimeMs } = await handle.stat();
    let info = titleCache.get(file);
    if (info && info.size === size && info.mtimeMs === mtimeMs) return info;
    const maxWindow = TITLE_WINDOWS[TITLE_WINDOWS.length - 1];
    if (info && size >= info.scanned && size - info.scanned <= maxWindow) {
      const buf = await readRange(handle, info.scanned, size - info.scanned);
      const nl = buf.lastIndexOf(0x0a);
      if (nl >= 0) {
        collectTitles(buf.toString('utf8', 0, nl + 1), info);
        info.scanned += nl + 1;
      }
    } else {
      info = { size, mtimeMs, scanned: 0, found: {}, first: '', cwd: '' };
      for (const window of TITLE_WINDOWS) {
        const from = Math.max(0, size - window);
        const buf = await readRange(handle, from, size - from);
        const skip = from > 0 ? buf.indexOf(0x0a) + 1 : 0;
        const nl = buf.lastIndexOf(0x0a);
        if (nl >= skip) collectTitles(buf.toString('utf8', skip, nl + 1), info);
        info.scanned = from + (nl >= 0 ? nl + 1 : 0);
        if (Object.keys(info.found).length || from === 0) break;
      }
    }
    if (!TITLE_ORDER.some((type) => info.found[type]) && !info.first) info.first = await firstPrompt(handle, size);
    info.size = size;
    info.mtimeMs = mtimeMs;
    titleCache.set(file, info);
    return info;
  } finally {
    await handle.close();
  }
}

function pickTitle(info) {
  if (!info) return '';
  for (const type of TITLE_ORDER) if (info.found[type]) return info.found[type];
  return info.first;
}

async function updateTitles() {
  const keys = [...beacons.keys(), ...scanCache.map((s) => s.key)];
  const next = new Map();
  const used = new Set();
  for (const key of keys) {
    const source = await transcriptSource(key);
    if (!source) continue;
    used.add(source.file);
    const info = await readTitles(source.file);
    const title = pickTitle(info);
    if (title) next.set(key, str(title, '', 200));
    // a beacon that only ever sent heartbeats (e.g. after a board restart)
    // has no cwd; the transcript knows it
    const beacon = beacons.get(key);
    if (beacon && !beacon.cwd && info?.cwd) {
      beacon.cwd = str(info.cwd, '', 1000);
      beacon.project = projectOf(beacon.cwd, beacon.project);
    }
  }
  transcriptTitles = next;
  for (const file of titleCache.keys()) if (!used.has(file)) titleCache.delete(file);
  consoleFallbackTitles(next);
}

function refreshTitles() {
  if (titling || Date.now() - titlesAt < TITLE_EVERY) return;
  titling = true;
  updateTitles()
    .catch((err) => console.error('titles failed:', err.message))
    .finally(() => {
      titling = false;
      titlesAt = Date.now();
      schedulePush();
    });
}

/* --------------------------------------------------------------- api */

function readJson(req, limit = 1 << 20) {
  return new Promise((resolve) => {
    const parts = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        return;
      }
      parts.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString('utf8')));
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

/* -------------------------------------------------------------- upload */

// Browsers never reveal a dropped file's real path, so the bytes land here and
// the terminal gets this copy's path instead.
function uploadName(raw) {
  let name = '';
  try {
    name = decodeURIComponent(String(raw ?? ''));
  } catch {
    name = String(raw ?? '');
  }
  name = path.basename(name.replace(/[\x00-\x1f\x7f]/g, '').replace(/\\/g, '/'));
  name = name.replace(/^\.+/, '').slice(-120).trim();
  return name || 'archivo';
}

let uploadsReady = null;
// strictly increasing, so files dropped in the same millisecond never collide
let lastUploadAt = 0;

function saveUpload(req) {
  return new Promise((resolve) => {
    uploadsReady ??= fsp.mkdir(UPLOADS_DIR, { recursive: true });
    lastUploadAt = Math.max(Date.now(), lastUploadAt + 1);
    const file = path.join(UPLOADS_DIR, `${lastUploadAt}-${uploadName(req.headers['x-file-name'])}`);
    let size = 0;
    let out = null;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      if (result.error) {
        out?.destroy();
        fsp.rm(file, { force: true }).catch(() => {});
      }
      resolve(result);
    };
    uploadsReady.then(
      () => {
        out = fs.createWriteStream(file, { flags: 'wx', mode: 0o600 });
        out.on('error', () => finish({ error: 'cannot write file', code: 500 }));
        out.on('finish', () => finish({ path: file }));
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > UPLOAD_LIMIT) {
            finish({ error: 'file too large', code: 413 });
            req.unpipe(out);
            req.resume();
            return;
          }
        });
        req.on('error', () => finish({ error: 'upload aborted', code: 400 }));
        req.on('aborted', () => finish({ error: 'upload aborted', code: 400 }));
        req.pipe(out);
      },
      () => finish({ error: 'cannot create uploads dir', code: 500 }),
    );
  });
}

/* ------------------------------------------------------ folder browser */

const HOME_DIR = os.homedir();
const BROWSE_SKIP = new Set(['node_modules']);

// Resolve a picker path (absolute, `~/...`, or relative to ~/Projects) to its
// real location; null when it is not a directory inside $HOME.
async function browseTarget(raw) {
  let target = PROJECTS_DIR;
  if (typeof raw === 'string' && raw.trim()) {
    const value = raw.trim();
    if (value === '~') target = HOME_DIR;
    else if (value.startsWith('~/')) target = path.join(HOME_DIR, value.slice(2));
    else target = path.resolve(PROJECTS_DIR, value);
  }
  try {
    const [real, home] = await Promise.all([fsp.realpath(target), fsp.realpath(HOME_DIR)]);
    if (real !== home && !real.startsWith(home + path.sep)) return null;
    if (!(await fsp.stat(real)).isDirectory()) return null;
    return real;
  } catch {
    return null;
  }
}

// Claude Code names a project's transcript dir after its cwd with every
// non-alphanumeric char turned into `-`; older builds only replaced `/` and `.`.
async function chatCount(dir, known) {
  for (const slug of new Set([dir.replace(/[^a-zA-Z0-9]/g, '-'), slugFor(dir)])) {
    if (!known.has(slug)) continue;
    try {
      const files = await fsp.readdir(path.join(CLAUDE_DIR, slug));
      return files.filter((f) => f.endsWith('.jsonl')).length;
    } catch {
      /* raced with a delete; try the other slug */
    }
  }
  return 0;
}

async function browseDir(dir) {
  const [entries, known] = await Promise.all([
    fsp.readdir(dir, { withFileTypes: true }),
    fsp.readdir(CLAUDE_DIR).then((names) => new Set(names), () => new Set()),
  ]);
  const dirs = await Promise.all(
    entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !BROWSE_SKIP.has(e.name))
      .map(async (e) => {
        const full = path.join(dir, e.name);
        const [git, sessions] = await Promise.all([
          fsp.access(path.join(full, '.git')).then(() => true, () => false),
          chatCount(full, known),
        ]);
        return { name: e.name, path: full, git, sessions };
      }),
  );
  const home = await fsp.realpath(HOME_DIR);
  return {
    path: dir,
    home,
    parent: dir === home ? null : path.dirname(dir),
    sessions: await chatCount(dir, known),
    dirs: dirs.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/* ---------------------------------------------------------- frame check */

// Whether a CSP source expression lets `board` (an http origin) frame a page
// served over `pageScheme`.
function ancestorMatches(source, board, pageScheme) {
  const s = source.toLowerCase();
  if (s === '*') return true;
  if (/^[a-z][a-z0-9+.-]*:$/.test(s)) return s === board.protocol;
  const m = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([a-z0-9.-]+|\*)(?::(\d+|\*))?(?:\/.*)?$/.exec(s);
  if (!m) return false; // 'self', 'none', nonces and the like never name the board
  const [, scheme, wild, host, port] = m;
  if ((scheme ?? pageScheme) !== 'http') return false;
  const hostOk = host === '*' || host === board.hostname || (wild && board.hostname.endsWith(`.${host}`));
  return hostOk && (port === '*' || (port ?? '80') === (board.port || '80'));
}

// X-Frame-Options or a CSP frame-ancestors that leaves the board out make the
// iframe show an error page, and the browser still fires `load` for it, so
// only the response headers tell. frame-ancestors, when present, wins.
function framable(headers, board, pageScheme) {
  const csp = headers.get('content-security-policy') ?? '';
  let ancestors = null;
  for (const policy of csp.split(',')) {
    for (const directive of policy.split(';')) {
      const [name, ...sources] = directive.trim().split(/\s+/);
      if (name?.toLowerCase() !== 'frame-ancestors') continue;
      ancestors = (ancestors ?? true) && sources.some((src) => ancestorMatches(src, board, pageScheme));
      break;
    }
  }
  if (ancestors !== null) return ancestors;
  return !/\b(deny|sameorigin)\b/i.test(headers.get('x-frame-options') ?? '');
}

/** YouTube video id -> whether its owner allows embedding (oEmbed's answer) */
const youtubeEmbeds = new Map();
const YOUTUBE_EMBEDS_MAX = 500;

// The video id of a youtube.com/embed/<id> URL; null for anything else,
// playlists (embed/videoseries) included.
function youtubeEmbedId(target) {
  const url = new URL(target);
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
  const m = /^\/embed\/([\w-]{6,})\/?$/.exec(url.pathname);
  return m && m[1] !== 'videoseries' ? m[1] : null;
}

// An embed page always allows framing, but the owner can switch embedding
// off per video, which only shows inside the player. oEmbed tells: 200 is
// embeddable, 401/403 is not; anything else (404, network) is no answer.
async function youtubeEmbeddable(id) {
  if (youtubeEmbeds.has(id)) return youtubeEmbeds.get(id);
  const watch = `https://www.youtube.com/watch?v=${id}`;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`, {
      signal: AbortSignal.timeout(FRAME_CHECK_TIMEOUT),
      headers: { 'user-agent': FRAME_CHECK_UA },
    });
    res.body?.cancel().catch(() => {});
    const verdict = res.ok ? true : res.status === 401 || res.status === 403 ? false : null;
    if (verdict !== null) {
      if (youtubeEmbeds.size >= YOUTUBE_EMBEDS_MAX) youtubeEmbeds.delete(youtubeEmbeds.keys().next().value);
      youtubeEmbeds.set(id, verdict);
    }
    return verdict;
  } catch {
    return null;
  }
}

/** YouTube video id -> its related video ids, best first (radio mode) */
const youtubeRelated = new Map();
const YOUTUBE_RELATED_MAX = 500;
const YOUTUBE_EXCLUDE_MAX = 50;
// The player's own "next" endpoint: unofficial and unauthenticated, so a
// minimal WEB client context is all it takes.
const YOUTUBEI_NEXT = 'https://www.youtube.com/youtubei/v1/next?prettyPrint=false';
const YOUTUBEI_CLIENT_VERSION = '2.20241025.00.00';
const YT_VIDEO_ID = /^[\w-]{6,20}$/;

// Candidate ids in the order the player would take them: the autoplay pick
// first, then the related column (lockupViewModel today, compactVideoRenderer
// on older layouts). Playlists and mixes in that column are skipped.
function relatedIds(data, self) {
  const ids = [];
  const add = (id) => {
    if (typeof id === 'string' && YT_VIDEO_ID.test(id) && id !== self && !ids.includes(id)) ids.push(id);
  };
  add(data?.playerOverlays?.playerOverlayRenderer?.autoplay?.playerOverlayAutoplayRenderer?.videoId);
  const watch = data?.contents?.twoColumnWatchNextResults;
  for (const set of watch?.autoplay?.autoplay?.sets ?? []) add(set?.autoplayVideo?.watchEndpoint?.videoId);
  for (const item of watch?.secondaryResults?.secondaryResults?.results ?? []) {
    const lockup = item?.lockupViewModel;
    if (lockup?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') add(lockup.contentId);
    add(item?.compactVideoRenderer?.videoId);
  }
  return ids;
}

// Related ids for a video, or null when YouTube could not be asked (only an
// answer is cached).
async function youtubeRelatedIds(id) {
  if (youtubeRelated.has(id)) return youtubeRelated.get(id);
  try {
    const res = await fetch(YOUTUBEI_NEXT, {
      method: 'POST',
      signal: AbortSignal.timeout(FRAME_CHECK_TIMEOUT),
      headers: { 'user-agent': FRAME_CHECK_UA, 'content-type': 'application/json' },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: YOUTUBEI_CLIENT_VERSION, hl: 'en', gl: 'US' } },
        videoId: id,
      }),
    });
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return null;
    }
    const ids = relatedIds(await res.json(), id);
    if (youtubeRelated.size >= YOUTUBE_RELATED_MAX) youtubeRelated.delete(youtubeRelated.keys().next().value);
    youtubeRelated.set(id, ids);
    return ids;
  } catch {
    return null;
  }
}

// { id } of the video radio mode plays after `raw`, skipping the ids in
// `exclude` (what the tile already played); id null when there is none.
async function youtubeNext(raw, exclude) {
  if (typeof raw !== 'string' || !YT_VIDEO_ID.test(raw)) return null;
  const skip = new Set((exclude ?? '').split(',').slice(-YOUTUBE_EXCLUDE_MAX));
  const ids = await youtubeRelatedIds(raw);
  if (!ids) return { id: null, error: 'youtube' };
  return { id: ids.find((id) => !skip.has(id)) ?? null };
}

// { embeddable: true / false / null (the page could not be asked), reason? };
// reason 'video' means a YouTube video whose owner turned embedding off.
async function frameCheck(raw, board) {
  const target = webUrl(raw);
  if (!target) return { embeddable: null };
  const videoId = youtubeEmbedId(target);
  if (videoId && (await youtubeEmbeddable(videoId)) === false) return { embeddable: false, reason: 'video' };
  return { embeddable: await headerCheck(target, board) };
}

// true / false, or null when the page could not be asked.
async function headerCheck(target, board) {
  try {
    const res = await fetch(target, {
      redirect: 'follow',
      signal: AbortSignal.timeout(FRAME_CHECK_TIMEOUT),
      headers: { 'user-agent': FRAME_CHECK_UA, accept: 'text/html,*/*;q=0.8' },
    });
    // the headers are all it takes; leave the body unread
    res.body?.cancel().catch(() => {});
    return framable(res.headers, board, new URL(res.url || target).protocol.slice(0, -1));
  } catch {
    return null;
  }
}

async function handleApi(req, res, pathname, url) {
  if (pathname === '/api/frame-check') {
    const host = `http://${req.headers.host}`;
    const board = new URL(ORIGINS.has(host) ? host : `http://${HOST}:${PORT}`);
    sendJson(res, 200, await frameCheck(url.searchParams.get('url'), board));
    return;
  }

  if (pathname === '/api/yt/next') {
    const next = await youtubeNext(url.searchParams.get('v'), url.searchParams.get('exclude'));
    if (!next) sendJson(res, 400, { error: 'v must be a YouTube video id' });
    else sendJson(res, next.error ? 502 : 200, next);
    return;
  }

  if (pathname === '/api/projects') {
    const dir = await browseTarget(url.searchParams.get('path'));
    if (!dir) {
      sendJson(res, 400, { error: 'path must be a directory inside $HOME' });
      return;
    }
    try {
      sendJson(res, 200, await browseDir(dir));
    } catch {
      sendJson(res, 400, { error: 'cannot read directory' });
    }
    return;
  }

  if (pathname === '/api/beacon/announce') {
    const body = await readJson(req);
    if (!body || typeof body !== 'object' || !announce(body)) {
      sendJson(res, 400, { error: 'sessionId required' });
      return;
    }
    schedulePush();
    sendJson(res, 200, { ok: true });
    return;
  }

  if (pathname === '/api/beacon/heartbeat') {
    const body = await readJson(req);
    const entry = body && typeof body === 'object' ? heartbeat(body) : null;
    if (!entry) {
      sendJson(res, 400, { error: 'sessionId required' });
      return;
    }
    schedulePush();
    sendJson(res, 200, { ok: true, inbox: (inboxes.get(entry.sessionId) ?? []).length });
    return;
  }

  if (pathname === '/api/beacon/bye') {
    const body = await readJson(req);
    const sessionId = str(body?.sessionId, '', 200);
    if (sessionId) {
      beacons.delete(sessionId);
      inboxes.delete(sessionId);
      schedulePush();
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (pathname === '/api/beacon/inbox') {
    const sessionId = url.searchParams.get('sessionId') ?? '';
    const messages = inboxes.get(sessionId) ?? [];
    inboxes.delete(sessionId);
    sendJson(res, 200, { messages });
    return;
  }

  if (pathname === '/api/upload') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'POST only' });
      return;
    }
    if (Number(req.headers['content-length']) > UPLOAD_LIMIT) {
      res.setHeader('connection', 'close');
      sendJson(res, 413, { error: 'file too large' });
      return;
    }
    const saved = await saveUpload(req);
    if (saved.error) {
      if (saved.code === 413) res.setHeader('connection', 'close');
      sendJson(res, saved.code, { error: saved.error });
    } else {
      sendJson(res, 200, { path: saved.path });
    }
    return;
  }

  if (pathname === '/api/sessions') {
    refreshScan();
    sendJson(res, 200, { sessions: mergedSessions() });
    return;
  }

  const route = /^\/api\/sessions\/([^/]+)\/(transcript|send)$/.exec(pathname);
  if (route && route[2] === 'transcript') {
    const source = await transcriptSource(route[1]);
    if (!source) {
      sendJson(res, 200, { rows: [], offset: 0 });
      return;
    }
    const param = (name) => {
      const raw = url.searchParams.get(name);
      return raw === null || raw === '' ? NaN : Number(raw);
    };
    const data = await readTranscript(source.file, {
      after: param('after'),
      before: param('before'),
      limit: param('limit'),
    });
    if (!data) {
      sendJson(res, 200, { rows: [], offset: 0 });
      return;
    }
    sendJson(res, 200, { ...data, sessionId: source.sessionId, guessed: source.guessed });
    return;
  }

  if (route && route[2] === 'send') {
    const body = await readJson(req);
    const text = str(body?.text, '', PROMPT_MAX).trim();
    if (!text) {
      sendJson(res, 400, { error: 'text required' });
      return;
    }
    if (!beacons.has(route[1])) {
      sendJson(res, 409, { error: 'no beacon in that session' });
      return;
    }
    const queue = inboxes.get(route[1]) ?? [];
    if (queue.length >= INBOX_LIMIT) {
      sendJson(res, 429, { error: 'inbox full' });
      return;
    }
    queue.push({ id: randomUUID(), text });
    inboxes.set(route[1], queue);
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: 'not found' });
}

/* --------------------------------------------------------------- server */

function serveFile(res, file) {
  fs.readFile(file, (err, body) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    res.writeHead(200, {
      'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  });
}

// The page itself has to be authorised, so the token is injected ahead of the
// first script tag.
function serveIndex(res) {
  fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8', (err, html) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    const tag = `<script>window.__BOARD_TOKEN__="${TOKEN}"</script>`;
    const at = html.indexOf('<script');
    const body = at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at);
    res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
    res.end(body);
  });
}

function sendJson(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let url;
  let pathname;
  try {
    url = new URL(req.url, `http://${HOST}:${PORT}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }

  // A random web page must not be able to poke this port.
  if (!hostOk(req) || !originOk(req)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    // YouTube's player refuses to play ("video unavailable") when the page
    // embedding it is an IP origin, so the board itself lives on localhost.
    // Fixed target, never derived from the request: no open redirect.
    if (req.headers.host === `${HOST}:${PORT}`) {
      res.writeHead(302, { location: `${BOARD_ORIGIN}${url.search}`, 'cache-control': 'no-cache' });
      res.end();
      return;
    }
    serveIndex(res);
    return;
  }

  if (pathname.startsWith('/api/')) {
    if (req.headers['x-board-token'] !== TOKEN) {
      sendJson(res, 403, { error: 'forbidden' });
      return;
    }
    handleApi(req, res, pathname, url).catch((err) => {
      console.error('api failed:', err.message);
      if (!res.headersSent) sendJson(res, 500, { error: 'server error' });
    });
    return;
  }

  if (VENDOR[pathname]) {
    serveFile(res, VENDOR[pathname]);
    return;
  }

  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(PUBLIC_DIR, rel);
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  serveFile(res, file);
});

const wss = new WebSocketServer({
  server,
  path: '/ws',
  // an upgrade on a foreign Host is refused before any socket exists
  verifyClient: ({ req }, done) => (hostOk(req) ? done(true) : done(false, 403, 'forbidden')),
});
const clients = new Set();

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(msg) {
  const line = JSON.stringify(msg);
  for (const ws of clients) if (ws.readyState === ws.OPEN) ws.send(line);
}

function broadcastState() {
  broadcast({ t: 'state', state, alive: aliveIds() });
}

// Tile moves reach the other tabs as one coalesced state push: a drop or an
// arrange sends a burst of moves, and the tab that sent them already shows the
// result, so it is skipped. Moves from several tabs in one window go to all.
const MOVE_PUSH_MS = 150;
const moveSenders = new Set();
let movePushTimer = null;

function pushMoves(sender) {
  moveSenders.add(sender);
  if (movePushTimer) return;
  movePushTimer = setTimeout(() => {
    movePushTimer = null;
    const skip = moveSenders.size === 1 ? [...moveSenders][0] : null;
    moveSenders.clear();
    const line = JSON.stringify({ t: 'state', state, alive: aliveIds() });
    for (const ws of clients) if (ws !== skip && ws.readyState === ws.OPEN) ws.send(line);
  }, MOVE_PUSH_MS);
}

wss.on('connection', (ws, req) => {
  if (!originOk(req)) {
    ws.close();
    return;
  }
  let authed = false;
  // A socket that cannot show the token is not a canvas of ours.
  const deadline = setTimeout(() => {
    if (!authed) ws.close();
  }, 2000);
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (!authed) {
      if (msg.t !== 'hello' || msg.token !== TOKEN) return;
      authed = true;
      clearTimeout(deadline);
      clients.add(ws);
      send(ws, { t: 'state', state, alive: aliveIds() });
      send(ws, { t: 'sessions', sessions: mergedSessions() });
      return;
    }
    try {
      handle(ws, msg);
    } catch (err) {
      console.error('message failed:', err.message);
    }
  });
  ws.on('close', () => {
    clearTimeout(deadline);
    clients.delete(ws);
  });
  ws.on('error', () => {
    clearTimeout(deadline);
    clients.delete(ws);
  });
});

function handle(ws, msg) {
  switch (msg.t) {
    case 'hello':
      send(ws, { t: 'state', state, alive: aliveIds() });
      send(ws, { t: 'sessions', sessions: mergedSessions() });
      return;

    case 'spawn': {
      const workspace = state.workspaces.find((w) => w.id === msg.workspaceId);
      if (!workspace) return;
      if (!isDir(msg.cwd)) return;
      const agent = typeof msg.agent === 'string' && msg.agent ? msg.agent : 'claude';
      if (!AGENT_RE.test(agent)) return;
      const args = cleanArgs(msg.args);
      const entry = {
        id: randomUUID(),
        title: `${agent} · ${path.basename(msg.cwd) || msg.cwd}`,
        liveTitle: '',
        named: false,
        cwd: msg.cwd,
        agent,
        args,
        tmux: '',
        // `claude --resume <id>` already says which session a relaunch resumes
        claudeSession: resumedSession(agent, args),
        x: num(msg.x, 0),
        y: num(msg.y, 0),
        w: DEFAULT_W,
        h: DEFAULT_H,
      };
      if (!startPty(entry, msg.cols, msg.rows)) return;
      workspace.consoles.push(entry);
      saveState();
      broadcastState();
      return;
    }

    case 'attach': {
      const found = findConsole(msg.id);
      const session = sessions.get(msg.id);
      if (!found || !session) return;
      if (session.alive && msg.cols > 0 && msg.rows > 0) {
        try {
          session.pty.resize(Math.floor(msg.cols), Math.floor(msg.rows));
        } catch {
          /* pty may have just exited */
        }
      }
      if (session.chunks.length) send(ws, { t: 'data', id: msg.id, chunk: session.chunks.join('') });
      if (!session.alive) send(ws, { t: 'exit', id: msg.id, code: 0 });
      return;
    }

    case 'input': {
      const session = sessions.get(msg.id);
      if (!session || !session.alive || typeof msg.data !== 'string') return;
      session.pty.write(msg.data);
      return;
    }

    case 'resize': {
      const session = sessions.get(msg.id);
      if (!session || !session.alive) return;
      const cols = Math.floor(num(msg.cols, 0));
      const rows = Math.floor(num(msg.rows, 0));
      if (cols < 1 || rows < 1) return;
      try {
        session.pty.resize(cols, rows);
      } catch {
        /* pty may have just exited */
      }
      return;
    }

    case 'kill': {
      const found = findConsole(msg.id);
      if (!found) return;
      // First click stops a live agent; a second one removes the dead tile.
      if (killPty(msg.id)) return;
      dropDeadTmux(found.console);
      found.workspace.consoles = found.workspace.consoles.filter((c) => c.id !== msg.id);
      sessions.delete(msg.id);
      saveState();
      broadcastState();
      return;
    }

    // One-step close from the sidebar: stop the process and drop the tile.
    case 'console.close':
      closeConsole(msg.id);
      return;

    // Start a dead console again in its own tile.
    case 'console.relaunch':
      relaunchConsole(msg.id, msg.cols, msg.rows);
      return;

    case 'move': {
      const found = findConsole(msg.id);
      if (!found) return;
      const c = found.console;
      c.x = num(msg.x, c.x);
      c.y = num(msg.y, c.y);
      c.w = Math.max(240, num(msg.w, c.w));
      c.h = Math.max(160, num(msg.h, c.h));
      if (typeof msg.locked === 'boolean') c.locked = msg.locked;
      saveState();
      pushMoves(ws);
      return;
    }

    case 'rename': {
      const found = findConsole(msg.id);
      if (!found || typeof msg.title !== 'string') return;
      // A typed name pins the header; clearing it hands it back to the live title.
      const title = msg.title.trim().slice(0, 120);
      found.console.named = !!title;
      if (title) found.console.title = title;
      saveState();
      broadcastState();
      return;
    }

    case 'session.move': {
      const found = findSessionTile(msg.id);
      if (!found) return;
      const s = found.session;
      s.x = num(msg.x, s.x);
      s.y = num(msg.y, s.y);
      s.w = Math.max(240, num(msg.w, s.w));
      s.h = Math.max(160, num(msg.h, s.h));
      if (typeof msg.locked === 'boolean') s.locked = msg.locked;
      saveState();
      pushMoves(ws);
      return;
    }

    case 'session.close': {
      const found = findSessionTile(msg.id);
      if (!found) return;
      found.workspace.sessions = found.workspace.sessions.filter((s) => s.sessionId !== msg.id);
      saveState();
      broadcastState();
      return;
    }

    case 'web.new': {
      const workspace = state.workspaces.find((w) => w.id === msg.workspaceId);
      const url = webUrl(msg.url);
      if (!workspace || url === null) return;
      workspace.webs.push({ id: randomUUID(), url, x: num(msg.x, 0), y: num(msg.y, 0), w: WEB_W, h: WEB_H });
      saveState();
      broadcastState();
      return;
    }

    case 'web.move': {
      const found = findWeb(msg.id);
      if (!found) return;
      const t = found.web;
      t.x = num(msg.x, t.x);
      t.y = num(msg.y, t.y);
      t.w = Math.max(240, num(msg.w, t.w));
      t.h = Math.max(160, num(msg.h, t.h));
      if (typeof msg.locked === 'boolean') t.locked = msg.locked;
      saveState();
      pushMoves(ws);
      return;
    }

    case 'web.url': {
      const found = findWeb(msg.id);
      const url = webUrl(msg.url);
      if (!found || url === null) return;
      found.web.url = url;
      saveState();
      broadcastState();
      return;
    }

    case 'web.close': {
      const found = findWeb(msg.id);
      if (!found) return;
      found.workspace.webs = found.workspace.webs.filter((t) => t.id !== msg.id);
      saveState();
      broadcastState();
      return;
    }

    case 'camera': {
      const workspace = state.workspaces.find((w) => w.id === msg.workspaceId);
      if (!workspace) return;
      workspace.camera = {
        x: num(msg.x, workspace.camera.x),
        y: num(msg.y, workspace.camera.y),
        zoom: clamp(num(msg.zoom, workspace.camera.zoom), 0.3, 2),
      };
      saveState();
      return;
    }

    case 'workspace.new': {
      const workspace = {
        id: randomUUID(),
        name: (typeof msg.name === 'string' && msg.name.trim().slice(0, 60)) || 'Board',
        camera: { x: 0, y: 0, zoom: 1 },
        consoles: [],
        sessions: [],
        webs: [],
      };
      state.workspaces.push(workspace);
      state.activeWorkspaceId = workspace.id;
      saveState();
      broadcastState();
      return;
    }

    case 'workspace.close': {
      const workspace = state.workspaces.find((w) => w.id === msg.id);
      if (!workspace) return;
      for (const c of workspace.consoles) {
        if (!killPty(c.id)) dropDeadTmux(c);
        sessions.delete(c.id);
      }
      state.workspaces = state.workspaces.filter((w) => w.id !== msg.id);
      if (!state.workspaces.length) state.workspaces.push(emptyState().workspaces[0]);
      if (state.activeWorkspaceId === msg.id) state.activeWorkspaceId = state.workspaces[0].id;
      saveState();
      broadcastState();
      return;
    }

    case 'workspace.active': {
      if (!state.workspaces.some((w) => w.id === msg.id)) return;
      state.activeWorkspaceId = msg.id;
      saveState();
      broadcastState();
      return;
    }

    case 'workspace.rename': {
      const workspace = state.workspaces.find((w) => w.id === msg.id);
      if (!workspace || typeof msg.name !== 'string' || !msg.name.trim()) return;
      workspace.name = msg.name.trim().slice(0, 60);
      saveState();
      broadcastState();
      return;
    }

    default:
      return; // unknown message types are ignored
  }
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  // tmux consoles are left running: dropping their client only detaches it,
  // and the next board process attaches again
  for (const [, session] of sessions) {
    if (!session.alive || session.tmux) continue;
    try {
      session.pty.kill();
    } catch {
      /* already gone */
    }
  }
  if (saveTimer) clearTimeout(saveTimer);
  writeStateSync();
  server.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

reattachConsoles();

server.listen(PORT, HOST, () => {
  console.log(`claude-board ${BOARD_ORIGIN}`);
  refreshScan();
});

setInterval(() => {
  refreshScan();
  refreshTitles();
  schedulePush();
}, 1000).unref();
