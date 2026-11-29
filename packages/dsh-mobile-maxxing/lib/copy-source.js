/**
 * dsh-mobile-maxxing — the copy dictionary as it is on disk right now.
 *
 * `lib/copy.js` is edited while the host runs: a wording fix has to reach the
 * next page without a restart. The index assemble step is synchronous — the
 * Web server's `tapIndex` takes a pure `(html) => string` — so this module
 * reads the dictionary synchronously and caches it on the file's mtime and
 * size. A save is a cache miss, not a restart. Nothing here touches the
 * service worker: its config is pinned to the bytes the process started with,
 * which is what keeps `sw.js`'s build hash and cache name stable (see
 * `serviceWorkerSource` in `index.js`).
 *
 * The dictionary itself is JSON data: string keys, string or string-array
 * values, nothing computed. It used to be reloaded by stripping `export` from
 * the module and handing the result to `new Function` — arbitrary code
 * execution on every save, just to read a table. Now only the two data
 * literals are sliced out of the file and decoded with `JSON.parse`. The
 * helper functions stay the ones this process imported at startup; they are
 * pure and take the reloaded table as an argument.
 *
 * @module dsh-mobile-maxxing/copy-source
 */

import { readFileSync, statSync } from "node:fs";
import { COPY, PROBES, copyFor, serviceWorkerCopy } from "./copy.js";

/** The dictionary this package ships. */
export const COPY_FILE = new URL("./copy.js", import.meta.url);

/**
 * The namespace this process started with.
 *
 * The static import above already proved it is a valid dictionary, so it is
 * what a failed read falls back to: a page must never be served without copy,
 * and a half-written file must not become half a document.
 */
const STARTUP = Object.freeze({ COPY, PROBES, copyFor, serviceWorkerCopy });

/** Header of the `COPY` data literal. */
const COPY_HEAD = /export\s+const\s+COPY\s*=\s*\{/g;
/** Header of the `PROBES` data literal. */
const PROBES_HEAD = /export\s+const\s+PROBES\s*=\s*\{/g;

/**
 * Return the source text of a brace-delimited literal that starts at `match`.
 *
 * `copy.js` is our own file, so this is a structural read, not a parser for
 * arbitrary JavaScript: a mismatched brace means a half-written save and
 * yields null. Strings are skipped so a `}` inside a label cannot end the
 * literal early.
 *
 * @param {string} source - the whole file.
 * @param {RegExp} head - the declaration matcher to start from.
 * @returns {string|null} the literal, including its braces.
 */
function literal(source, head) {
	head.lastIndex = 0;
	const match = head.exec(source);
	if (match === null) return null;
	let depth = 0;
	let quote = null;
	let escaped = false;
	for (let i = match.index + match[0].length - 1; i < source.length; i += 1) {
		const char = source[i];
		if (quote !== null) {
			if (escaped) escaped = false;
			else if (char === "\\") escaped = true;
			else if (char === quote) quote = null;
			continue;
		}
		// Only a double quote starts a JSON string here. Apostrophes and
		// backticks occur inside values and comments; treating them as quote
		// openers made the brace scan never terminate.
		if (char === '"') {
			quote = char;
		} else if (char === "{") {
			depth += 1;
		} else if (char === "}") {
			depth -= 1;
			if (depth === 0) return source.slice(match.index + match[0].length - 1, i + 1);
		}
	}
	return null;
}

/**
 * Strip the comments a data module carries without touching string contents.
 *
 * `copy.js` documents its keys inline; JSON has no comments. Both `//` and
 * block comment forms are handled, and a quote opener is only a string when it is
 * not itself inside a string. A trailing comma is allowed in JavaScript but
 * not in JSON, so those are dropped too.
 *
 * @param {string} text - one data literal.
 * @returns {string} the same literal as valid JSON.
 */
function toJson(text) {
	let out = "";
	let quote = null;
	let escaped = false;
	let line = false;
	let block = false;
	for (let i = 0; i < text.length; i += 1) {
		const char = text[i];
		const next = text[i + 1];
		if (line) {
			if (char === "\n" || char === "\r") {
				line = false;
				out += char;
			}
			continue;
		}
		if (block) {
			if (char === "*" && next === "/") {
				block = false;
				i += 1;
			}
			continue;
		}
		if (quote !== null) {
			out += char;
			if (escaped) escaped = false;
			else if (char === "\\") escaped = true;
			else if (char === quote) quote = null;
			continue;
		}
		if (char === "/" && next === "/") {
			line = true;
			i += 1;
			continue;
		}
		if (char === "/" && next === "*") {
			block = true;
			i += 1;
			continue;
		}
		// Only a double quote opens a JSON string. Apostrophes inside a
		// double-quoted value (e.g. "You're offline") are ordinary characters;
		// treating them as quote openers broke decoding of the shipped table.
		if (char === '"') quote = char;
		out += char;
	}
	if (quote !== null || line || block) return null;
	// The source is a JavaScript object literal, so keys such as `en:` and
	// `navPlugins:` are unquoted. JSON requires quoted property names. Only
	// bare identifiers at the start of a member are rewritten; string values
	// were skipped above, so no quoted text can be touched here.
	const quoted = out.replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1"$2"$3');
	// Drop trailing commas before a closing brace or bracket. Values are JSON
	// scalars/arrays, so no other comma can be followed by a closer.
	return quoted.replace(/,\s*([}\]])/g, "$1");
}

/**
 * Decode the two data literals in a copy module without evaluating its code.
 *
 * @param {string} source - the module file, as text.
 * @returns {{COPY: object, PROBES: object, copyFor: Function, serviceWorkerCopy: Function}|null}
 *   the namespace, or null when the file is not (or no longer) a data module.
 */
function decode(source) {
	const copyText = literal(source, COPY_HEAD);
	const probesText = literal(source, PROBES_HEAD);
	if (copyText === null || probesText === null) return null;
	const copyJson = toJson(copyText);
	const probesJson = toJson(probesText);
	if (copyJson === null || probesJson === null) return null;
	let copy;
	let probes;
	try {
		copy = JSON.parse(copyJson);
		probes = JSON.parse(probesJson);
	} catch {
		// A syntax error is what a save looks like halfway through. The previous
		// snapshot keeps answering until the next save moves the mtime.
		return null;
	}
	if (copy === null || typeof copy !== "object" || typeof copy.en !== "object" || copy.en === null) return null;
	if (probes === null || typeof probes !== "object" || Array.isArray(probes)) return null;
	for (const [key, values] of Object.entries(probes)) {
		if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) return null;
	}
	return Object.freeze({
		COPY: copy,
		PROBES: probes,
		// The helpers are pure: rebind them to this snapshot rather than
		// re-evaluating their source from the file.
		copyFor: (lang) => copyFor(lang, copy),
		serviceWorkerCopy: (lang) => serviceWorkerCopy(lang, copy),
	});
}

/**
 * A synchronous, mtime-cached reader for a copy dictionary.
 *
 * @param {object} [options] - injection points for tests; production keeps the
 *   defaults.
 * @param {string|URL} [options.file] - the module to read.
 * @param {Function} [options.read] - replaces `readFileSync`.
 * @param {Function} [options.stat] - replaces `statSync`.
 * @returns {() => {COPY: object, PROBES: object, copyFor: Function, serviceWorkerCopy: Function}}
 *   a reader returning the current namespace.
 */
export function createCopySource({ file = COPY_FILE, read = readFileSync, stat = statSync } = {}) {
	/** "`mtimeMs`:`size`" of the bytes behind `table`; undefined = not read yet. */
	let fingerprint;
	let table = STARTUP;
	return function copyTable() {
		let stats;
		try {
			stats = stat(file);
		} catch {
			// The file vanished mid-run (a packaging change, not a request error):
			// keep answering with the last good table instead of failing the page.
			return table;
		}
		const next = `${stats.mtimeMs}:${stats.size}`;
		if (next === fingerprint) return table;
		// Remember a failed read too: without this, every navigation would pay for
		// re-reading a file whose bytes are already known to be unusable. The next
		// save moves the mtime, which retries.
		fingerprint = next;
		let source;
		try {
			source = read(file, "utf8");
		} catch {
			return table;
		}
		const loaded = decode(source);
		if (loaded === null) {
			console.warn(`[dsh-mobile-maxxing] ${String(file)} is not a usable copy dictionary; keeping the previous copy`);
			return table;
		}
		table = loaded;
		return table;
	};
}

/** The process-wide reader used by the index decoration. */
export const copyTable = createCopySource();
