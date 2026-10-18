#!/usr/bin/env node
// Resolves the installed statusline plugin and runs it.
//
// The plugin cache is versioned (…/cost-dashboard/2.0.0/…), so a statusLine
// pointing straight at it breaks on every update. This file never moves, so
// the setting is written once and keeps working.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const MARKETPLACE = "koderspa";
const NAME = "statusline";
// The plugin was called cost-dashboard until 3.0.0.
const LEGACY = "cost-dashboard";

function cacheDir(name) {
  return path.join(CLAUDE_DIR, "plugins", "cache", MARKETPLACE, name);
}

// What the user actually installed. A `marketplace update` downloads a newer
// version into the cache before `plugin update` adopts it, and running that
// one would be running code nobody chose.
function installed() {
  try {
    const file = path.join(CLAUDE_DIR, "plugins", "installed_plugins.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const name of [NAME, LEGACY]) {
      const records = data.plugins?.[`${name}@${MARKETPLACE}`];
      if (Array.isArray(records) && records.length && records[0].version) {
        return { name, version: records[0].version };
      }
    }
  } catch {
    // fall through to the cache
  }
  return null;
}

// Highest version wins, compared number by number so 2.10.0 beats 2.9.0.
function newest(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const versions = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => {
      const pa = a.split(".").map(Number);
      const pb = b.split(".").map(Number);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d) return d;
      }
      return a.localeCompare(b);
    });
  return versions.length ? versions[versions.length - 1] : null;
}

function resolve() {
  const chosen = installed();
  if (chosen) {
    const dir = path.join(cacheDir(chosen.name), chosen.version);
    if (fs.existsSync(dir)) return dir;
  }
  for (const name of [NAME, LEGACY]) {
    const base = cacheDir(name);
    const version = newest(base);
    if (version) return path.join(base, version);
  }
  return null;
}

const root = resolve();
const target = root && path.join(root, "scripts", "statusline.mjs");

if (!target || !fs.existsSync(target)) {
  // Uninstalled, or installed somewhere else: say so in one line rather than
  // leaving a blank status bar with no explanation.
  process.stdout.write("statusline: not installed — run /setup");
} else {
  // Imported rather than spawned: the status line runs on every render, and a
  // second process would double its cost. The script reads stdin itself.
  await import(pathToFileURL(target).href);
}
