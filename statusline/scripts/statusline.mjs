#!/usr/bin/env node
// A status line for Claude Code: three gauges, the session's inventory, and
// where you are working.
//
// It shows what Claude Code already hands it on stdin, plus what it can count
// on disk. It computes no spend, reads no transcript and keeps no cache, so a
// render costs the same on the first day as on the thousandth.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const HOME = os.homedir();
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, ".claude");
// The plugin was called cost-dashboard until 3.0.0; keep reading that file so
// an existing configuration survives the rename.
const CONFIG_FILES = [
  path.join(CLAUDE_DIR, "statusline.json"),
  path.join(CLAUDE_DIR, "cost-dashboard.json"),
];

const DEFAULT_CONFIG = {
  locale: "en",
  sections: {
    clock: true,
    context: true,
    limits: true,
    counters: true,
    git: true,
  },
  clock24h: false,
  // Trailing path segments to show. 0 keeps the whole path.
  cwdSegments: 2,
  // Column the inventory starts at, in visible characters.
  sideColumn: 54,
  barWidth: { context: 12 },
  // Percentages at which a gauge turns amber and then red.
  levels: { warn: 60, alert: 85 },
};

const LABELS = {
  en: { noRepo: "no repo", skills: "Skills", plugins: "Plugins" },
  es: { noRepo: "sin repo", skills: "Skills", plugins: "Plugins" },
};

function loadConfig() {
  let user = {};
  for (const file of CONFIG_FILES) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      // A file holding null, a list or a string parses fine and would then
      // throw on every property read below.
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        user = parsed;
        break;
      }
    } catch {
      // missing or unreadable: try the next, then fall back to defaults
    }
  }
  return {
    ...DEFAULT_CONFIG,
    ...user,
    sections: { ...DEFAULT_CONFIG.sections, ...(user.sections || {}) },
    barWidth: { ...DEFAULT_CONFIG.barWidth, ...(user.barWidth || {}) },
    levels: { ...DEFAULT_CONFIG.levels, ...(user.levels || {}) },
  };
}

const CONFIG = loadConfig();
const T = LABELS[CONFIG.locale] || LABELS.en;

const GREEN = "\x1b[92m";
const YELLOW = "\x1b[93m";
const RED = "\x1b[91m";
const GRAY = "\x1b[90m";
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";

function fmtNum(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

// Colour carries the level, so a full bar never reads like an empty one.
function levelColor(p) {
  const { warn, alert } = CONFIG.levels;
  return p >= alert ? RED : p >= warn ? YELLOW : GREEN;
}

function pctBar(pct, width) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  const filled = Math.round((p / 100) * width);
  return `${levelColor(p)}${"█".repeat(filled)}${RESET}${GRAY}${"░".repeat(width - filled)}${RESET}`;
}

// `pct` null means the reading has not arrived yet: the row keeps its place
// with an empty bar and a dash, so the status line does not change shape
// between the first render of a session and the next.
function gaugeRow(label, pct, detail) {
  const known = typeof pct === "number" && Number.isFinite(pct);
  const p = known ? Math.round(Math.max(0, Math.min(100, pct))) : 0;
  const width = CONFIG.barWidth.context;
  const bar = known ? pctBar(p, width) : `${GRAY}${"░".repeat(width)}${RESET}`;
  const num = known ? `${String(p).padStart(3)}%` : "   –";
  const tail = detail ? `   ${GRAY}${detail}${RESET}` : "";
  return `${DIM}${label.padEnd(4)}${RESET}${bar}  ${BOLD}${num}${RESET}${tail}`;
}

function contextBar(ctx) {
  if (!ctx || typeof ctx.used_percentage !== "number") {
    return gaugeRow("ctx", null, "");
  }
  const size = ctx.context_window_size || 0;
  const pct = Math.round(Math.max(0, Math.min(100, ctx.used_percentage)));
  // The percentage Claude Code reports counts the system prompt and the tool
  // schemas, which its token fields do not. Deriving the figure from that
  // percentage keeps the pair consistent instead of printing a fraction that
  // contradicts it.
  const used = Math.round((pct / 100) * size);
  return gaugeRow("ctx", pct, `${fmtNum(used)}/${fmtNum(size)}`);
}

function fmtDuration(resetsAtSec) {
  if (!resetsAtSec) return "";
  const diffMs = resetsAtSec * 1000 - Date.now();
  if (diffMs <= 0) return "0m";
  const totalMin = Math.round(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtCountdownDH(resetsAtSec) {
  if (!resetsAtSec) return "";
  const diffMs = resetsAtSec * 1000 - Date.now();
  if (diffMs <= 0) return "0h";
  const totalHours = Math.floor(diffMs / 3_600_000);
  const d = Math.floor(totalHours / 24);
  const h = totalHours % 24;
  return d > 0 ? `${d}d ${h}h` : `${h}h`;
}

// Both rows always, whether or not the limits have been reported yet.
function limitRows(rateLimits) {
  const five = rateLimits && rateLimits.five_hour;
  const seven = rateLimits && rateLimits.seven_day;
  return [
    gaugeRow("5h", five ? five.used_percentage : null, five ? `↻ ${fmtDuration(five.resets_at)}` : ""),
    gaugeRow("7d", seven ? seven.used_percentage : null, seven ? `↻ ${fmtCountdownDH(seven.resets_at)}` : ""),
  ];
}

function readJsonSafe(p) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function listSkillMds(dir) {
  let count = 0;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    if (e.isDirectory()) {
      if (fs.existsSync(path.join(dir, e.name, "SKILL.md"))) count++;
      else count += listSkillMds(path.join(dir, e.name));
    }
  }
  return count;
}

function enabledPluginKeys(cwd) {
  const keys = new Set();
  const global = readJsonSafe(path.join(CLAUDE_DIR, "settings.json"));
  if (global && global.enabledPlugins) {
    for (const [k, v] of Object.entries(global.enabledPlugins)) if (v) keys.add(k);
  }
  for (const p of [
    path.join(cwd || "", ".claude", "settings.json"),
    path.join(cwd || "", ".claude", "settings.local.json"),
  ]) {
    const proj = readJsonSafe(p);
    if (proj && proj.enabledPlugins) {
      for (const [k, v] of Object.entries(proj.enabledPlugins)) {
        if (v) keys.add(k);
        else keys.delete(k);
      }
    }
  }
  return keys;
}

// Only the newest version directory of each plugin, so a plugin whose older
// versions are still in the cache is not counted several times over.
function countPluginSkills(pluginKeys) {
  const cacheRoot = path.join(CLAUDE_DIR, "plugins", "cache");
  let total = 0;
  for (const key of pluginKeys) {
    const [pluginName, marketplace] = key.split("@");
    if (!marketplace) continue;
    const pluginDir = path.join(cacheRoot, marketplace, pluginName);
    let versions;
    try {
      versions = fs.readdirSync(pluginDir, { withFileTypes: true });
    } catch {
      continue;
    }
    const dirs = versions.filter((v) => v.isDirectory()).map((v) => v.name).sort();
    const newest = dirs[dirs.length - 1];
    if (newest) total += listSkillMds(path.join(pluginDir, newest, "skills"));
  }
  return total;
}

function countMcpServers(cwd) {
  const names = new Set();
  for (const [file, key] of [
    [path.join(CLAUDE_DIR, "settings.json"), "mcpServers"],
    [path.join(cwd || "", ".mcp.json"), "mcpServers"],
    [path.join(cwd || "", ".claude", "settings.json"), "mcpServers"],
  ]) {
    const data = readJsonSafe(file);
    if (data && data[key]) for (const k of Object.keys(data[key])) names.add(k);
  }
  return names.size;
}

function gitInfo(cwd) {
  const NO_REPO = `  ${GRAY}⎇ ${T.noRepo}${RESET}`;
  if (!cwd) return NO_REPO;
  const run = (cmd) => {
    try {
      // --no-optional-locks keeps this out of the way of the user's own git,
      // and core.fsmonitor=false stops a cloned repository's config running a
      // hook of its own on every render.
      return execFileSync("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...cmd], {
        cwd,
        encoding: "utf8",
        timeout: 1500,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      return null;
    }
  };
  const branch = run(["branch", "--show-current"]);
  if (!branch) return NO_REPO;
  const dirty = run(["status", "--porcelain"]) ? "*" : "";
  let sync = "";
  const counts = run(["rev-list", "--left-right", "--count", "@{upstream}...HEAD"]);
  if (counts) {
    const [behind, ahead] = counts.split(/\s+/).map(Number);
    if (behind || ahead) sync = ` ${behind}↓${ahead}↑`;
  }
  return `  ⎇ ${branch}${dirty}${sync}`;
}

// The leading segments of a project path are constant across a session and
// cost more columns than they inform.
function shortPath(cwd) {
  const full = (cwd || "").replace(HOME, "~");
  const keep = CONFIG.cwdSegments;
  if (!keep || keep <= 0) return full;
  const parts = full.split("/").filter(Boolean);
  if (parts.length <= keep) return full;
  return `…/${parts.slice(-keep).join("/")}`;
}

// The gauge rows leave the right half of the line empty, so the inventory
// lives there as its own column instead of competing on line 1.
function countersColumn(cwd) {
  const pluginKeys = enabledPluginKeys(cwd);
  const skills =
    listSkillMds(path.join(CLAUDE_DIR, "skills")) +
    listSkillMds(path.join(cwd || "", ".claude", "skills")) +
    countPluginSkills(pluginKeys);
  const rows = [
    [T.skills, skills],
    ["MCP", countMcpServers(cwd)],
    [T.plugins, pluginKeys.size],
  ];
  const label = Math.max(...rows.map(([l]) => l.length));
  const num = Math.max(...rows.map(([, n]) => String(n).length));
  return rows.map(([l, n]) => `${DIM}${l.padEnd(label)}${RESET} ${String(n).padStart(num)}`);
}

// Visible width, so padding is not thrown off by the escape codes.
function visibleWidth(s) {
  return s.replace(/\x1b\[[0-9;]*m/g, "").length;
}

function padVisible(s, width) {
  const gap = width - visibleWidth(s);
  return gap > 0 ? s + " ".repeat(gap) : s + "  ";
}

function metaLine(hookData, cwd) {
  const name = hookData.model?.display_name;
  const level = hookData.effort?.level;
  const ratio = hookData.prompt_cache?.hit_ratio;
  return (
    `📁 ${shortPath(cwd)}` +
    (name ? `  🤖 ${name}${level ? `/${level}` : ""}` : "") +
    (hookData.fast_mode ? "  ⚡" : "") +
    (hookData.thinking?.enabled ? "  🧠" : "") +
    (typeof ratio === "number" ? `  cache ${Math.round(ratio * 100)}%` : "") +
    (CONFIG.sections.git ? gitInfo(cwd) : "")
  );
}

function fmtClock() {
  const now = new Date();
  const mm = String(now.getMinutes()).padStart(2, "0");
  if (CONFIG.clock24h) {
    return `${BOLD}${YELLOW}🕐 ${String(now.getHours()).padStart(2, "0")}:${mm}${RESET}`;
  }
  let h = now.getHours() % 12;
  if (h === 0) h = 12;
  const ampm = now.getHours() >= 12 ? "PM" : "AM";
  return `${BOLD}${YELLOW}🕐 ${String(h).padStart(2, "0")}:${mm} ${ampm}${RESET}`;
}

function render(hookData) {
  const sec = CONFIG.sections;
  const cwd = hookData.cwd || hookData.workspace?.project_dir;

  const head = [];
  if (sec.clock) head.push(fmtClock());
  if (sec.counters || sec.git) head.push(metaLine(hookData, cwd));

  const gauges = [];
  if (sec.context) gauges.push(contextBar(hookData.context_window));
  if (sec.limits) gauges.push(...limitRows(hookData.rate_limits));

  const side = sec.counters ? countersColumn(cwd) : [];

  const rows = [];
  for (let i = 0; i < Math.max(gauges.length, side.length); i++) {
    const left = gauges[i] || "";
    rows.push(side[i] ? padVisible(left, CONFIG.sideColumn) + side[i] : left);
  }

  const lines = [];
  if (head.length) lines.push(head.join("  "));
  lines.push(...rows);
  return lines.join("\n");
}

function main() {
  let hookData = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(0, "utf8"));
    if (parsed && typeof parsed === "object") hookData = parsed;
  } catch {
    // no stdin, or not JSON: render what we can
  }
  process.stdout.write(render(hookData));
}

try {
  main();
} catch {
  // A status line that throws leaves the user with a blank bar and no clue
  // why, so fall back to the one thing that never depends on input.
  process.stdout.write(fmtClock());
}
