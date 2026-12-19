import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { apply, DOWNLOAD_PATH, resolveDownloadTarget } from "../lib/mobile-ux.js";

function runDownloadRoute(workspace, filename) {
	return new Promise((resolve, reject) => {
		const routes = new Map();
		const ctx = {
			on() {},
			inject(services, cb) {
				const scope = {
					webServer: {
						tapIndex() { return () => {}; },
						register(route) {
							routes.set(route.path, route);
							return () => routes.delete(route.path);
						},
					},
					connection: {
						requestRejection() { return undefined; },
					},
					sessions: {
						get(id) {
							return id === "s1" ? { header: { cwd: workspace } } : undefined;
						},
					},
				};
				cb(scope);
			},
		};
		apply(ctx, {});
		const route = routes.get(DOWNLOAD_PATH);
		assert.ok(route, "download route should be registered");

		const res = new PassThrough();
		let statusCode = null;
		let headers = {};
		const chunks = [];
		res.writeHead = (code, hdrs = {}) => {
			statusCode = code;
			headers = hdrs;
			res.headersSent = true;
			return res;
		};
		res.on("data", (c) => chunks.push(c));
		res.on("end", () => resolve({ statusCode, headers, body: Buffer.concat(chunks).toString("utf8") }));
		res.on("error", reject);

		const req = {
			method: "GET",
			url: `${DOWNLOAD_PATH}?sessionId=s1&path=${encodeURIComponent(filename)}`,
			headers: {},
		};
		route.handler(req, res, { id: "peer-1" });
	});
}

test("download route avoids Object.prototype MIME lookup, handles extensionless names, and sets nosniff", async () => {
	const dir = mkdtempSync(path.join(tmpdir(), "dsh-dl-test-"));
	try {
		writeFileSync(path.join(dir, "evil.constructor"), "proto-test");
		writeFileSync(path.join(dir, "txt"), "no-ext");
		writeFileSync(path.join(dir, "note.txt"), "hello");

		const protoRes = await runDownloadRoute(dir, "evil.constructor");
		assert.equal(protoRes.statusCode, 200);
		assert.equal(protoRes.headers["content-type"], "application/octet-stream");
		assert.equal(protoRes.headers["x-content-type-options"], "nosniff");
		assert.equal(protoRes.body, "proto-test");

		const noExtRes = await runDownloadRoute(dir, "txt");
		assert.equal(noExtRes.statusCode, 200);
		assert.equal(noExtRes.headers["content-type"], "application/octet-stream");
		assert.equal(noExtRes.headers["x-content-type-options"], "nosniff");

		const txtRes = await runDownloadRoute(dir, "note.txt");
		assert.equal(txtRes.statusCode, 200);
		assert.equal(txtRes.headers["content-type"], "text/plain");
		assert.equal(txtRes.headers["x-content-type-options"], "nosniff");

		// Parent directory traversal is rejected
		const sessions = { get: () => ({ header: { cwd: dir } }) };
		assert.equal(await resolveDownloadTarget(sessions, "s1", ".."), null);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("sw.js notificationclick restricts openWindow targets to SCOPE origin", async () => {
	const swSource = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
	const listeners = new Map();
	const openedUrls = [];
	const selfObj = {
		__RDSH_PWA_BUILD__: "test-build",
		__RDSH_PWA_CONFIG__: { navigationTimeoutMs: 5000, lang: "en", copy: {} },
		location: { href: "https://app.example.test/sw.js", origin: "https://app.example.test" },
		registration: { scope: "https://app.example.test/" },
		clients: {
			matchAll: async () => [],
			openWindow: async (url) => { openedUrls.push(url); },
		},
		addEventListener(type, fn) {
			listeners.set(type, fn);
		},
	};

	vm.runInNewContext(swSource, {
		self: selfObj,
		URL,
		console,
		caches: { open: async () => ({}) },
		navigator: { userAgent: "test" },
		fetch: async () => ({ ok: false }),
	});

	const clickHandler = listeners.get("notificationclick");
	assert.equal(typeof clickHandler, "function");

	const fireClick = async (url) => {
		let pending = Promise.resolve();
		clickHandler({
			notification: { close() {}, data: { url } },
			waitUntil(p) { pending = p; },
		});
		await pending;
	};

	// Cross-origin URL must fall back to SHELL_URL (SCOPE.href)
	await fireClick("https://evil.example.net/phish");
	assert.equal(openedUrls[0], "https://app.example.test/");

	// javascript: URL must fall back to SHELL_URL
	await fireClick("javascript:alert(1)");
	assert.equal(openedUrls[1], "https://app.example.test/");

	// Same-origin relative URL is allowed
	await fireClick("/sessions/abc");
	assert.equal(openedUrls[2], "https://app.example.test/sessions/abc");
});

test("sw.js escapes copy strings in OFFLINE_HTML and bypasses same-origin URLs outside SCOPE", async () => {
	const swSource = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
	const listeners = new Map();
	const selfObj = {
		__RDSH_PWA_BUILD__: "test-build",
		__RDSH_PWA_CONFIG__: {
			navigationTimeoutMs: 5000,
			lang: "en",
			copy: {
				"sw.documentTitle": "<script>alert(1)</script>",
				"sw.offlineHeading": "Offline <b>now</b>",
				"sw.offlineBody1": "A & B",
				"sw.offlineBody2": '"quoted"',
				"sw.retry": "Retry <img src=x onerror=alert(1)>",
			},
		},
		location: { href: "https://app.example.test/dsh/sw.js", origin: "https://app.example.test" },
		registration: { scope: "https://app.example.test/dsh/" },
		addEventListener(type, fn) {
			listeners.set(type, fn);
		},
	};

	const ctx = {
		self: selfObj,
		URL,
		Response,
		console,
		caches: { open: async () => ({ match: async () => undefined }) },
		navigator: { userAgent: "test" },
		fetch: async () => { throw new Error("offline"); },
	};
	vm.runInNewContext(swSource, ctx);

	const fetchHandler = listeners.get("fetch");
	assert.equal(typeof fetchHandler, "function");

	// Out-of-scope same-origin URL must be bypassed (not responded to)
	let outOfScopeResponded = false;
	fetchHandler({
		request: {
			method: "GET",
			url: "https://app.example.test/other/assets/app.js",
			mode: "no-cors",
			cache: "default",
			headers: new Headers(),
		},
		respondWith() { outOfScopeResponded = true; },
		waitUntil() {},
	});
	assert.equal(outOfScopeResponded, false);

	// In-scope offline navigation returns escaped OFFLINE_HTML
	let navResponsePromise = null;
	fetchHandler({
		request: {
			method: "GET",
			url: "https://app.example.test/dsh/",
			mode: "navigate",
			cache: "default",
			headers: new Headers(),
		},
		respondWith(p) { navResponsePromise = p; },
		waitUntil() {},
	});
	assert.ok(navResponsePromise);
	const res = await navResponsePromise;
	const html = await res.text();
	assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
	assert.doesNotMatch(html, /<img src=x onerror=alert\(1\)>/);
	assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
	assert.match(html, /A &amp; B/);
	assert.match(html, /&quot;quoted&quot;/);
});
