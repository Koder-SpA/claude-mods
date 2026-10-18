#!/usr/bin/env node
// Resolves the newest installed cost-dashboard and runs it.
//
// The plugin cache is versioned (…/cost-dashboard/2.0.0/…), so a statusLine
// pointing straight at it breaks on every update. This file never moves, so
// the setting is written once and keeps working.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const PLUGIN = path.join(CLAUDE_DIR, "plugins", "cache", "koderspa", "cost-dashboard");

// What the user actually installed. A `marketplace update` downloads a newer
// version into the cache before `plugin update` adopts it, and running that
// one would be running code nobody chose.
function installed() {
  try {
    const file = path.join(CLAUDE_DIR, "plugins", "installed_plugins.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const records = data.plugins?.["cost-dashboard@koderspa"];
    if (Array.isArray(records) && records.length) return records[0].version || null;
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
  if (chosen && fs.existsSync(path.join(PLUGIN, chosen))) return chosen;
  return newest(PLUGIN);
}

const version = resolve();
const target = version && path.join(PLUGIN, version, "scripts", "statusline.mjs");

if (!target || !fs.existsSync(target)) {
  // Uninstalled, or installed somewhere else: say so in one line rather than
  // leaving a blank status bar with no explanation.
  process.stdout.write("cost-dashboard: not installed — run /dashboard-setup");
} else {
  // Imported rather than spawned: the status line runs on every render, and a
  // second process would double its cost. The script reads stdin itself.
  await import(pathToFileURL(target).href);
}
