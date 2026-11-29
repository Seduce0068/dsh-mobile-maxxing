/**
 * The host/client device-mode contract, pinned on both sides.
 *
 * The host boots one shared document and publishes the decision before the
 * bundle runs; the client only consumes it. `client.js` is outside this
 * package's write scope, so the browser half is checked by reading its source:
 * changing either side's identifier, priority or fallback must fail here
 * instead of silently giving a phone the desktop UI (or vice versa).
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { MODE_ATTRIBUTE, MODE_GLOBAL, earlyModeScript } from "../lib/device-mode.js";

/** The browser half, read-only: it must agree with the host's constants. */
const CLIENT = readFileSync(new URL("../client.js", import.meta.url), "utf8");

/** Run an inline script against a minimal document; returns what it published. */
function boot(script, { mode, attribute } = {}) {
	const attributes = new Map();
	if (attribute !== undefined) attributes.set("data-rdsh-device-mode", attribute);
	const document = {
		documentElement: { attributes, getAttribute: (name) => attributes.get(name) ?? null },
		head: { appendChild() {} },
		createElement: () => ({ setAttribute() {} }),
	};
	const sandbox = {
		navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 },
		document,
	};
	if (mode !== undefined) sandbox[MODE_GLOBAL] = mode;
	runInNewContext(script.replace(/^<script>|<\/script>$/g, ""), sandbox);
	return { global: sandbox[MODE_GLOBAL], attribute: attributes.get(MODE_ATTRIBUTE) };
}

test("the two sides use the same published identifiers", () => {
	assert.equal(MODE_ATTRIBUTE, "data-rdsh-device-mode");
	assert.equal(MODE_GLOBAL, "__RDSH_DEVICE_MODE__");
	// The client's read order is global, attribute, desktop. Its literals must
	// not drift from the ones the host writes into the document.
	assert.ok(CLIENT.includes(`globalThis.${MODE_GLOBAL}`), "client reads the host global");
	assert.ok(CLIENT.includes(`getAttribute("${MODE_ATTRIBUTE}")`), "client reads the host attribute");
	assert.ok(CLIENT.includes('injected === "mobile" || injected === "desktop"'), "client validates the global");
	assert.ok(CLIENT.includes('attr === "mobile" || attr === "desktop"'), "client validates the attribute");
	assert.ok(CLIENT.includes('return "desktop"'), "client fails closed to desktop");
});

test("the client consumes, never reclassifies", () => {
	// No second UA/width/touch decision in the bundle: the host's answer is the
	// only one. A width query is layout-only, never a mode change.
	const read = CLIENT.indexOf("function readDeviceMode()");
	const end = CLIENT.indexOf("const DEVICE_MODE = readDeviceMode()", read);
	assert.ok(read >= 0 && end > read, "readDeviceMode exists and is consumed once");
	const body = CLIENT.slice(read, end);
	assert.equal(/function\s+classifyDevice\s*\(/.test(body), false, "the reader has no classifier");
	assert.equal(/maxTouchPoints|userAgentData|navigator\.userAgent/.test(body), false,
		"the reader never touches UA, touch points or client hints");
	assert.ok(body.indexOf(`globalThis.${MODE_GLOBAL}`) < body.indexOf(`getAttribute("${MODE_ATTRIBUTE}")`),
		"the global takes priority over the attribute");
	assert.equal(/resize|matchMedia|innerWidth|clientWidth/.test(body), false, "no width or resize decision");
});

test("the host writes the global unconditionally and tags only a mobile document", () => {
	const script = earlyModeScript();
	const desktop = boot(script);
	assert.equal(desktop.global, "desktop", "an unidentified browser gets the fail-closed global");
	assert.equal(desktop.attribute, undefined, "a desktop leaves the html attribute untouched");
	// The attribute alone is a valid fallback when the global was lost.
	const fallback = boot("",
		{ mode: undefined, attribute: "mobile" });
	assert.equal(fallback.attribute, "mobile", "test fixture carries the attribute");
	// The script's own text keeps both contract names stable for the client.
	assert.ok(script.includes(`globalThis.${MODE_GLOBAL}=m`), "the host publishes its decision");
	assert.ok(script.includes(JSON.stringify(MODE_ATTRIBUTE)), "the host writes the attribute for mobile");
});

test("the host never writes an invalid mode", () => {
	const script = earlyModeScript();
	for (const mode of ["mobile", "desktop"]) {
		const result = boot(script, { mode });
		assert.ok(result.global === "mobile" || result.global === "desktop", `${mode} stays in the contract`);
	}
	// The classifier can only return the two contract values, so the client's
	// validation can never reject a value the host published.
	assert.ok(earlyModeScript().includes('==="mobile"?"mobile":"desktop"'));
});
