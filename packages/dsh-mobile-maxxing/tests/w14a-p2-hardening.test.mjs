import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";

import { PushStore, applyNotify, toBase64Url } from "../notify/host.js";
import { createSecurePushTransport } from "../notify/secure-push.js";
import { apply as applyMobileUx, DOWNLOAD_PATH } from "../lib/mobile-ux.js";

function validKeys() {
	return {
		p256dh: toBase64Url(Buffer.alloc(65, 4)),
		auth: toBase64Url(Buffer.alloc(16, 7)),
	};
}

function fakeReq(method, url, body, headers = {}) {
	const req = new EventEmitter();
	req.method = method;
	req.url = url;
	req.headers = headers;
	req.destroy = () => {};
	queueMicrotask(() => {
		if (body !== undefined) req.emit("data", Buffer.from(body));
		req.emit("end");
	});
	return req;
}

function fakeRes() {
	let resolveDone;
	const done = new Promise((r) => { resolveDone = r; });
	const chunks = [];
	const res = {
		status: 0,
		headers: {},
		headersSent: false,
		destroyed: false,
		body: "",
		done,
		writeHead(status, headers = {}) {
			this.status = status;
			this.headersSent = true;
			for (const [k, v] of Object.entries(headers)) {
				this.headers[k.toLowerCase()] = v;
			}
		},
		write(chunk) {
			chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
			return true;
		},
		end(chunk) {
			if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
			this.body = Buffer.concat(chunks).toString("utf8");
			resolveDone();
		},
		destroy() {
			this.destroyed = true;
			resolveDone();
		},
		on() { return this; },
		once() { return this; },
		emit() { return false; },
		removeListener() { return this; },
	};
	return res;
}

test("PushStore.add rejects trailing-dot local and internal hostnames", () => {
	const dir = mkdtempSync(join(tmpdir(), "dsh-w14a-push-"));
	try {
		const store = new PushStore(join(dir, "push.json"));
		for (const endpoint of [
			"https://localhost./push",
			"https://sub.localhost./push",
			"https://printer.local./push",
			"https://metadata.google.internal../push",
		]) {
			assert.throws(
				() => store.add({ endpoint, keys: validKeys() }, { origin: "https://app.example" }),
				/public push service/,
				`expected rejection for ${endpoint}`,
			);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("createSecurePushTransport rejects trailing-dot local hostnames before DNS lookup", () => {
	let lookupCalled = false;
	const transport = createSecurePushTransport(
		() => { lookupCalled = true; },
		() => { throw new Error("request should not run"); },
	);
	for (const endpoint of [
		"https://localhost./push",
		"https://metadata.google.internal./push",
		"https://box.local./push",
	]) {
		assert.throws(
			() => transport(endpoint, { method: "POST", headers: {}, body: Buffer.alloc(0) }),
			/public address/,
		);
	}
	assert.equal(lookupCalled, false);
});

test("mobile-send rejects oversized sessionId and preview handles malformed URLs", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dsh-w14a-notify-"));
	const prevHome = process.env.DSH_HOME;
	process.env.DSH_HOME = dir;
	try {
		const routes = new Map();
		const ctx = {
			get: () => undefined,
			inject(services, cb) {
				if (services.includes("webServer") && services.includes("connection")) {
					cb({
						connection: { requestRejection: () => undefined },
						webServer: {
							getOrigin: () => "https://app.example",
							register(route) { routes.set(route.path, route); return () => {}; },
						},
						effect(fn) { return fn(); },
					});
				}
			},
		};
		applyNotify(ctx, {});

		const mobileSend = routes.get("/api/dsh-mobile-maxxing/push/mobile-send");
		assert.ok(mobileSend);
		const res1 = fakeRes();
		await mobileSend.handler(
			fakeReq("POST", "/api/dsh-mobile-maxxing/push/mobile-send", JSON.stringify({
				sessionId: "s".repeat(257),
				requestId: "req-1",
			})),
			res1,
		);
		await res1.done;
		assert.equal(res1.status, 400);

		const preview = routes.get("/api/dsh-mobile-maxxing/push/preview");
		assert.ok(preview);
		const res2 = fakeRes();
		preview.handler(fakeReq("GET", "//[::1/bad"), res2);
		await res2.done;
		assert.equal(res2.status, 400);
	} finally {
		if (prevHome === undefined) delete process.env.DSH_HOME;
		else process.env.DSH_HOME = prevHome;
		rmSync(dir, { recursive: true, force: true });
	}
});

test("mobile-ux routes return 400 on malformed URLs and set sandbox CSP on downloads", async () => {
	const dir = mkdtempSync(join(tmpdir(), "dsh-w14a-dl-"));
	try {
		writeFileSync(join(dir, "report.html"), "<h1>hi</h1>");
		const routes = new Map();
		const ctx = {
			on() {},
			inject(services, cb) {
				const scope = {
					connection: { requestRejection: () => undefined },
					webServer: {
						tapIndex: () => () => {},
						register(route) { routes.set(route.path, route); return () => {}; },
					},
					sessions: {
						get: (id) => (id === "s1" ? { header: { cwd: dir } } : undefined),
					},
				};
				cb(scope);
			},
		};
		applyMobileUx(ctx, {});

		const liveSpeed = routes.get("/api/rdsh-mobile-ux/live-speed");
		const resBad1 = fakeRes();
		liveSpeed.handler(fakeReq("GET", "//[::1/bad"), resBad1);
		await resBad1.done;
		assert.equal(resBad1.status, 400);

		const download = routes.get(DOWNLOAD_PATH);
		const resBad2 = fakeRes();
		download.handler(fakeReq("GET", "//[::1/bad"), resBad2);
		await resBad2.done;
		assert.equal(resBad2.status, 400);

		const resHtml = fakeRes();
		download.handler(fakeReq("HEAD", `${DOWNLOAD_PATH}?sessionId=s1&path=report.html`), resHtml);
		await resHtml.done;
		assert.equal(resHtml.status, 200);
		assert.equal(resHtml.headers["content-security-policy"], "sandbox");
		assert.equal(resHtml.headers["x-content-type-options"], "nosniff");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
