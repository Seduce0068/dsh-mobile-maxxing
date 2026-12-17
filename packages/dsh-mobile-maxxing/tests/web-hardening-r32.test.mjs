import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

import { fetchLatestRelease } from "../index.js";
import { COPY, copyFor } from "../lib/copy.js";
import { createSafeLookup } from "../notify/secure-push.js";

const CLIENT_SOURCE = readFileSync(new URL("../client.js", import.meta.url), "utf8");

test("copyFor ignores prototype properties, null tables/entries, and dangerous keys", () => {
	const en = copyFor("en");
	assert.deepEqual(copyFor("constructor"), en);
	assert.deepEqual(copyFor("toString"), en);
	assert.deepEqual(copyFor("__proto__"), en);
	assert.deepEqual(copyFor("ja", { en: { a: "ok" }, ja: null }), { a: "ok" });
	assert.deepEqual(copyFor("ja", null), copyFor("ja"));

	const malicious = JSON.parse('{"en":{"a":"ok"},"ja":{"__proto__":"bad","constructor":"bad","prototype":"bad","a":"ja-ok"}}');
	const merged = copyFor("ja", malicious);
	assert.equal(merged.a, "ja-ok");
	assert.equal(Object.hasOwn(merged, "__proto__"), false);
	assert.equal(Object.hasOwn(merged, "constructor"), false);
	assert.equal(Object.hasOwn(merged, "prototype"), false);
});

test("fetchLatestRelease rejects null or primitive JSON responses cleanly", async () => {
	for (const payload of [null, "v1.0.0", 42]) {
		await assert.rejects(
			fetchLatestRelease(async () => ({ ok: true, status: 200, json: async () => payload })),
			/Invalid release tag/,
		);
	}
});

test("createSafeLookup supports 2-argument (hostname, callback) calls and rejects null entries", async () => {
	const safe = createSafeLookup((_host, _opts, cb) => cb(null, [{ address: "8.8.8.8", family: 4 }]));
	const single = await new Promise((resolve, reject) => {
		safe("push.example", (err, address, family) => (err ? reject(err) : resolve({ address, family })));
	});
	assert.deepEqual(single, { address: "8.8.8.8", family: 4 });

	const broken = createSafeLookup((_host, _opts, cb) => cb(null, [null]));
	await assert.rejects(
		new Promise((resolve, reject) => {
			broken("push.example", { all: true }, (err, result) => (err ? reject(err) : resolve(result)));
		}),
		/non-public/,
	);
});

test("client.js avoids dynamic innerHTML interpolation in nav rows and crop overlay", () => {
	assert.doesNotMatch(CLIENT_SOURCE, /row\.innerHTML\s*=\s*`[^`]*\$\{navClasses\./);
	assert.doesNotMatch(CLIENT_SOURCE, /button\.innerHTML\s*=\s*`[^`]*\$\{navClasses\./);
	assert.match(CLIENT_SOURCE, /function escapeHtml\(value\)/);
	assert.doesNotMatch(CLIENT_SOURCE, /overlay\.innerHTML\s*=\s*`[^`]*\$\{t\(/);
	assert.match(CLIENT_SOURCE, /function isSafeFrameKey\(id\)/);
	assert.match(CLIENT_SOURCE, /const out = Object\.create\(null\);/);
});

test("pwaPart boots and disposes cleanly without navigator.serviceWorker, matchMedia, or replaceChildren", () => {
	const makeEl = (tag) => {
		const attrs = new Map();
		const children = [];
		const el = {
			tagName: tag.toUpperCase(),
			className: "",
			textContent: "",
			content: "",
			children,
			setAttribute(k, v) { attrs.set(k, String(v)); },
			getAttribute(k) { return attrs.get(k) ?? null; },
			removeAttribute(k) { attrs.delete(k); },
			append(...nodes) { children.push(...nodes); },
			appendChild(node) { children.push(node); return node; },
			remove() {},
			addEventListener() {},
			removeEventListener() {},
		};
		return el;
	};

	const head = makeEl("head");
	const body = makeEl("body");
	const documentElement = makeEl("html");
	documentElement.setAttribute("data-rdsh-device-mode", "mobile");

	const document = {
		baseURI: "",
		head,
		body,
		documentElement,
		visibilityState: "visible",
		createElement: makeEl,
		querySelector: () => null,
		querySelectorAll: () => [],
		addEventListener() {},
		removeEventListener() {},
	};

	let registered = null;
	const sandbox = {
		console: { log() {}, warn() {}, error() {} },
		URL,
		Set,
		Map,
		WeakMap,
		WeakSet,
		Promise,
		JSON,
		Object,
		Array,
		Number,
		String,
		Boolean,
		Date,
		Math,
		RegExp,
		Error,
		TypeError,
		setTimeout,
		clearTimeout,
		setInterval,
		clearInterval,
		queueMicrotask,
		MutationObserver: class { observe() {} disconnect() {} },
		navigator: { userAgent: "Mozilla/5.0 (iPhone)", platform: "iPhone", onLine: true },
		location: { href: "http://192.168.1.10:3000/", protocol: "http:", hostname: "192.168.1.10", reload() {} },
		document,
		isSecureContext: false,
		__RDSH_DEVICE_MODE__: "mobile",
		__RDSH_PWA_COPY__: COPY,
		__RDSH_PWA_LANG__: "en",
		__ModuleLoader__: {
			load(entry) { registered = entry; },
		},
		addEventListener() {},
		removeEventListener() {},
	};
	sandbox.window = sandbox;
	sandbox.self = sandbox;
	sandbox.globalThis = sandbox;

	vm.runInNewContext(CLIENT_SOURCE, sandbox, { filename: "client.js" });
	assert.ok(registered && typeof registered.factory === "function");

	const requireStub = (id) => {
		if (id === "react") {
			return {
				createElement: () => null,
				useState: (init) => [init, () => {}],
				useEffect: () => {},
				useMemo: (fn) => fn(),
				useRef: (v) => ({ current: v }),
				useCallback: (fn) => fn,
			};
		}
		if (id === "react-dom") return { createPortal: () => null };
		return {};
	};

	const mod = registered.factory(requireStub);
	const cleanups = [];
	const ctx = {
		effect(fn) {
			const dispose = fn();
			if (typeof dispose === "function") cleanups.push(dispose);
		},
		inject() {},
		on() {},
		slots: { register() { return () => {}; }, inject() {} },
	};

	assert.doesNotThrow(() => mod.apply(ctx));
	assert.ok(sandbox.__RDSH_PWA__, "PWA diagnostics surface should mount even without navigator.serviceWorker");
	assert.equal(sandbox.__RDSH_PWA__.state.sw, "unsupported");
	assert.doesNotThrow(() => {
		for (const dispose of cleanups) dispose();
	});
	assert.equal(sandbox.__RDSH_PWA__, undefined);
});
