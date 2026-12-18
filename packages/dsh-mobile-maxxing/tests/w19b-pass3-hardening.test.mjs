import test from "node:test";
import assert from "node:assert/strict";
import { apply } from "../index.js";
import { earlyModeScript, MANIFEST_FILE } from "../lib/device-mode.js";

function createHarness({ profileName = "web", rejection = undefined } = {}) {
	const routes = new Map();
	const webServer = {
		register(route) {
			routes.set(route.path, route);
			return () => routes.delete(route.path);
		},
		tapIndex() {
			return () => {};
		},
	};
	const ctx = {
		on() { return () => {}; },
		inject(services, fn) {
			if (services.includes("profileContext")) {
				fn({
					webServer,
					connection: { requestRejection: () => rejection },
					profileContext: { name: profileName },
				});
			} else if (services.length === 1 && services[0] === "webServer") {
				fn({ webServer });
			}
		},
	};
	apply(ctx, {});
	return routes;
}

async function invoke(route, { method = "GET", headers = {}, url = route.path } = {}) {
	let status = 0;
	let resHeaders = {};
	let body = "";
	const res = {
		writeHead(code, hdrs = {}) {
			status = code;
			resHeaders = Object.fromEntries(Object.entries(hdrs).map(([k, v]) => [k.toLowerCase(), v]));
		},
		end(chunk) {
			if (chunk !== undefined) body += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
		},
	};
	await route.handler({ method, headers, url }, res);
	return { status, headers: resHeaders, body };
}

test("manifest route sets X-Content-Type-Options: nosniff", async () => {
	const routes = createHarness();
	const route = routes.get(`/${MANIFEST_FILE}`);
	assert.ok(route, "manifest route registered");
	const res = await invoke(route, { method: "GET" });
	assert.equal(res.status, 200);
	assert.equal(res.headers["x-content-type-options"], "nosniff");
});

test("update-plugins rejects leading-dash and dot profile names with no-store", async () => {
	for (const badProfile of ["--evil", "-p", "..", ".hidden"]) {
		const routes = createHarness({ profileName: badProfile });
		const route = routes.get("/dsh-mobile-maxxing/update-plugins");
		const res = await invoke(route, { method: "POST" });
		assert.equal(res.status, 503, `expected 503 for profile ${badProfile}`);
		assert.equal(res.headers["cache-control"], "no-store");
	}
});

test("update-plugins 409 and auth rejections set Cache-Control: no-store", async () => {
	const routes = createHarness({ profileName: "web" });
	const updateRoute = routes.get("/dsh-mobile-maxxing/update-plugins");
	const conflict = await invoke(updateRoute, { method: "POST" });
	assert.equal(conflict.status, 409);
	assert.equal(conflict.headers["cache-control"], "no-store");

	const rejectedRoutes = createHarness({ profileName: "web", rejection: 401 });
	const rejectedUpdate = rejectedRoutes.get("/dsh-mobile-maxxing/update-plugins");
	const unauth = await invoke(rejectedUpdate, { method: "POST" });
	assert.equal(unauth.status, 401);
	assert.equal(unauth.headers["cache-control"], "no-store");
	assert.equal(unauth.headers["x-content-type-options"], "nosniff");
	assert.equal(unauth.headers["content-type"], "text/plain; charset=utf-8");
});

test("earlyModeScript escapes >, <, U+2028, and U+2029 in inline script JSON", () => {
	const html = earlyModeScript("default-->\u2028\u2029</script>");
	assert.ok(!html.includes("-->"));
	assert.ok(!html.includes("\u2028"));
	assert.ok(!html.includes("\u2029"));
	assert.ok(html.includes("\\u003e"));
	assert.ok(html.includes("\\u003c"));
	assert.ok(html.includes("\\u2028"));
	assert.ok(html.includes("\\u2029"));
});
