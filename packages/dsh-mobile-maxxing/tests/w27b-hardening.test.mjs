import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, "..");

test("legacy-parity.run.sh passes bash -n and avoids SIGPIPE under pipefail", () => {
	const scriptPath = path.join(pkgRoot, "tests/legacy-parity.run.sh");
	execFileSync("bash", ["-n", scriptPath], { stdio: "pipe" });
	const src = fs.readFileSync(scriptPath, "utf8");
	assert.match(src, /^set -euo pipefail$/m);
	assert.doesNotMatch(src, /tr\s+[^\n]+\|\s*grep\s+-[A-Za-z]*q/);
	assert.doesNotMatch(src, /ss\s+-ltn[^\n]*\|\s*grep\s+-[A-Za-z]*q/);
});

test("tools/cdp.mjs rejects non-finite numeric CLI flags before connecting", () => {
	const cdpPath = path.join(pkgRoot, "tools/cdp.mjs");
	const cases = [
		["http://127.0.0.1:1", "--viewport", "NaNx800"],
		["http://127.0.0.1:1", "--viewport", "390x0"],
		["http://127.0.0.1:1", "--scale", "Infinity"],
		["http://127.0.0.1:1", "--safe", "10,-5"],
		["http://127.0.0.1:1", "--wait", "NaN"],
	];
	for (const argv of cases) {
		const res = spawnSync(process.execPath, [cdpPath, ...argv], {
			encoding: "utf8",
			timeout: 5000,
		});
		assert.notEqual(res.status, 0, `expected failure for ${argv.join(" ")}`);
		assert.match(res.stderr, /invalid --/);
	}

	const badPort = spawnSync(process.execPath, [cdpPath, "http://127.0.0.1:1"], {
		env: { ...process.env, CDP_PORT: "99999" },
		encoding: "utf8",
		timeout: 5000,
	});
	assert.notEqual(badPort.status, 0);
	assert.match(badPort.stderr, /invalid CDP_PORT/);
});
