#!/usr/bin/env node
import { spawnSync } from "node:child_process";

// Distribution owner is Seduce0068 (the fork): package.json repository/homepage
// and the host's RELEASE_URL/readOwnManifest update spec were switched in e33a5bc.
// Keep the default tag in sync with package.json (1.0.19): the README documents
// this default, and pnpm caches per URL, so a stale tag serves an old tarball.
const profile = process.env.DSH_PROFILE?.trim() || process.argv[2] || "web";
const tag = process.env.DSH_BUNDLE_TAG?.trim() || "v1.0.19";
const rawBase = process.env.DSH_BUNDLE_BASE_URL?.trim() || ("https://github.com/Seduce0068/dsh-mobile-maxxing/releases/download/" + tag);
const base = rawBase.replace(/\/+$/, "");
const markdownVersion = process.env.DSH_MD_VERSION?.trim() || "0.1.4";
const localeVersion = process.env.DSH_LOCALE_VERSION?.trim() || "0.1.4";
const localeRef = process.env.DSH_LOCALE_REF?.trim() || "";
const packages = [
  "github:Seduce0068/dsh-mobile-maxxing#" + tag,
  base + `/dsh-md-rendering-${markdownVersion}.tgz`,
  localeRef !== ""
    ? "github:Seduce0068/dsh-locale-ja#" + localeRef
    : base + `/dsh-locale-ja-${localeVersion}.tgz`,
];

const command = process.platform === "win32" ? "dsh.cmd" : "dsh";
const result = spawnSync(command, ["plugin", "--profile", profile, "add", ...packages], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (result.error !== undefined) throw result.error;
process.exitCode = result.status ?? 1;
