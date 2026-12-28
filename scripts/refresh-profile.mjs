#!/usr/bin/env node
/**
 * Daily Profile README Refresher for bobtech-IIT
 * Zero dependencies — runs natively on Node 20+ inside GitHub Actions.
 * Fetches public, non-fork, non-archived repositories and updates the
 * STATS and LATEST-ACTIVITY blocks in README.md cleanly.
 */

import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "bobtech-IIT";
const TOKEN = process.env.GITHUB_TOKEN || "";
const README_PATH = path.resolve(process.cwd(), "README.md");

const headers = {
  Accept: "application/vnd.github+json",
  "User-Agent": `${USERNAME}-profile-refresher`,
  "X-GitHub-Api-Version": "2022-11-28",
};
if (TOKEN) {
  headers.Authorization = `Bearer ${TOKEN}`;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub API error ${res.status} for ${url}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

function truncate(text, max = 96) {
  if (!text) return "Active engineering repository";
  const cleaned = text.replace(/\s+/g, " ").replace(/\|/g, "·").trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1).trimEnd()}…` : cleaned;
}

function replaceBlock(content, markerName, newBody) {
  const start = `<!-- ${markerName}:START -->`;
  const end = `<!-- ${markerName}:END -->`;
  const regex = new RegExp(`${start}[\\s\\S]*?${end}`, "m");
  if (!regex.test(content)) {
    throw new Error(`Markers ${start} / ${end} not found in README.md`);
  }
  return content.replace(regex, `${start}\n${newBody}\n${end}`);
}

async function main() {
  const repos = await fetchJson(
    `https://api.github.com/users/${USERNAME}/repos?type=owner&sort=pushed&per_page=100`
  );

  // Exclude profile repo itself, forks, and archived repos from showcase telemetry
  const activePublic = repos.filter(
    (r) => !r.private && !r.fork && !r.archived && r.name.toLowerCase() !== USERNAME.toLowerCase()
  );

  const totalStars = activePublic.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);

  // Tally top languages
  const langCounts = new Map();
  for (const r of activePublic) {
    if (r.language) {
      langCounts.set(r.language, (langCounts.get(r.language) || 0) + 1);
    }
  }
  const topLangs = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([lang]) => `\`${lang}\``)
    .join(", ");

  const today = new Date().toISOString().slice(0, 10);

  const statsBlock = `> **Snapshot (auto-refreshed daily):** \`${activePublic.length}\` active public repositories · \`${totalStars}\` stars · Primary stacks: ${topLangs || "`TypeScript`, `Python`"} · Updated \`${today}\``;

  const latestFive = activePublic
    .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at))
    .slice(0, 5);

  const tableRows = latestFive.map((r) => {
    const pushed = (r.pushed_at || "").slice(0, 10) || "-";
    const lang = r.language ? `\`${r.language}\`` : "`Docs`";
    const desc = truncate(r.description, 92);
    return `| [**\`${r.name}\`**](${r.html_url}) | \`${pushed}\` | ${lang} | ${desc} |`;
  });

  const activityBlock = [
    "| Repository | Last Updated | Primary Stack | Summary |",
    "| :--- | :--- | :--- | :--- |",
    ...tableRows,
  ].join("\n");

  const original = fs.readFileSync(README_PATH, "utf8");
  let updated = replaceBlock(original, "STATS", statsBlock);
  updated = replaceBlock(updated, "LATEST-ACTIVITY", activityBlock);

  if (updated !== original) {
    fs.writeFileSync(README_PATH, updated, "utf8");
    console.log(`Updated README.md with ${latestFive.length} latest repositories.`);
  } else {
    console.log("README.md is already up to date.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
