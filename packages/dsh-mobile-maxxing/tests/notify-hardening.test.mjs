import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { PushStore, applyNotify } from "../notify/host.js";
import { SummarySettingsStore } from "../notify/summary.js";

function withTempHome(fn) {
	const dir = mkdtempSync(join(tmpdir(), "dsh-notify-hardening-"));
	const prev = process.env.DSH_HOME;
	process.env.DSH_HOME = dir;
	return Promise.resolve()
		.then(() => fn(dir))
		.finally(() => {
			if (prev === undefined) delete process.env.DSH_HOME;
			else process.env.DSH_HOME = prev;
			rmSync(dir, { recursive: true, force: true });
		});
}

function makeMockReq(method, url, bodyText, headers = {}) {
	const req = new EventEmitter();
	req.method = method;
	req.url = url;
	req.headers = headers;
	req.destroy = () => {};
	queueMicrotask(() => {
		if (bodyText !== undefined && bodyText !== "") {
			req.emit("data", Buffer.from(bodyText, "utf8"));
		}
		req.emit("end");
	});
	return req;
}

function makeMockRes() {
	let statusCode = 0;
	let headers = {};
	const chunks = [];
	let resolveDone;
	const done = new Promise((resolve) => {
		resolveDone = resolve;
	});
	const res = {
		writeHead(status, hdrs = {}) {
			statusCode = status;
			headers = hdrs;
		},
		end(chunk) {
			if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
			resolveDone({ status: statusCode, headers, body: Buffer.concat(chunks).toString("utf8") });
		},
	};
	return { res, done };
}

function mountNotifyHost({ profileName = "web" } = {}) {
	const routes = new Map();
	const ctx = {
		get() {
			return undefined;
		},
		inject(services, callback) {
			if (services.includes("profileContext")) {
				callback({ profileContext: { name: profileName } });
			}
			if (services.includes("webServer")) {
				callback({
					connection: { requestRejection: () => undefined },
					webServer: {
						getOrigin: () => "https://example.test",
						register(route) {
							routes.set(route.path, route.handler);
							return () => routes.delete(route.path);
						},
					},
					effect(fn) {
						return fn();
					},
				});
			}
		},
	};
	applyNotify(ctx, {});
	return routes;
}

test("push POST routes tolerate null and non-object JSON payloads without throwing", async () => {
	await withTempHome(async () => {
		const routes = mountNotifyHost();
		for (const payload of ["null", "[]", "123", '"hello"']) {
			// unsubscribe
			{
				const req = makeMockReq("POST", "/api/dsh-mobile-maxxing/push/unsubscribe", payload);
				const { res, done } = makeMockRes();
				await routes.get("/api/dsh-mobile-maxxing/push/unsubscribe")(req, res);
				const out = await done;
				assert.equal(out.status, 200);
				assert.equal(JSON.parse(out.body).ok, true);
			}
			// mobile-send
			{
				const req = makeMockReq("POST", "/api/dsh-mobile-maxxing/push/mobile-send", payload);
				const { res, done } = makeMockRes();
				await routes.get("/api/dsh-mobile-maxxing/push/mobile-send")(req, res);
				const out = await done;
				assert.equal(out.status, 400);
			}
			// test
			{
				const req = makeMockReq("POST", "/api/dsh-mobile-maxxing/push/test", payload);
				const { res, done } = makeMockRes();
				await routes.get("/api/dsh-mobile-maxxing/push/test")(req, res);
				const out = await done;
				assert.equal(out.status, 200);
				assert.equal(JSON.parse(out.body).ok, false);
			}
		}
	});
});

test("corrupted null/array push-origins file does not crash profileContext mount", async () => {
	await withTempHome(async (home) => {
		const stateDir = join(home, "dsh-mobile-maxxing");
		mkdirSync(stateDir, { recursive: true });
		for (const badContent of ["null\n", "[]\n", '"broken"\n']) {
			writeFileSync(join(stateDir, "push-origins-web.json"), badContent, "utf8");
			assert.doesNotThrow(() => mountNotifyHost({ profileName: "web" }));
		}
	});
});

test("atomic JSON writers remove temporary .tmp files when rename fails", async () => {
	await withTempHome(async (home) => {
		const stateDir = join(home, "dsh-mobile-maxxing");
		mkdirSync(join(stateDir, "push.json"), { recursive: true });
		assert.throws(() => new PushStore(join(stateDir, "push.json")));
		assert.deepEqual(
			readdirSync(stateDir).filter((name) => name.endsWith(".tmp")),
			[],
			"PushStore should clean up its .tmp file after renameSync failure",
		);

		mkdirSync(join(stateDir, "push-summary.json"), { recursive: true });
		const summaryStore = new SummarySettingsStore(stateDir);
		assert.throws(() => summaryStore.write({ mode: "off" }));
		assert.deepEqual(
			readdirSync(stateDir).filter((name) => name.endsWith(".tmp")),
			[],
			"SummarySettingsStore should clean up its .tmp file after renameSync failure",
		);
	});
});
