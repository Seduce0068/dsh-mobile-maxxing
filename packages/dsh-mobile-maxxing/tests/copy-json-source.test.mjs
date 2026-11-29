/**
 * The copy dictionary is decoded as JSON, never evaluated as code.
 *
 * A save to `lib/copy.js` used to be handed to `new Function`; a syntax error
 * was caught, but the file was still executed on every mtime change. These
 * tests pin that the reader now slices the two data literals out and decodes
 * them with JSON.parse: extra statements cannot run, and the reloaded tables
 * are the ones the pure helpers read.
 */

import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { COPY_FILE, createCopySource } from "../lib/copy-source.js";
import { PROBES } from "../lib/copy.js";

const scratch = mkdtempSync(join(tmpdir(), "dsh-copy-json-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** A private dictionary file with a unique name, seeded from the shipped one. */
function dictionary(name) {
	const file = join(scratch, `${name}.js`);
	copyFileSync(COPY_FILE, file);
	return file;
}

/** A reader over one file, with a call counter for the cache assertions. */
function reader(file) {
	let reads = 0;
	const source = createCopySource({
		file,
		read: (path, encoding) => {
			reads += 1;
			return readFileSync(path, encoding);
		},
	});
	return { source, get reads() { return reads; } };
}

test("the shipped dictionary decodes as JSON and keeps every probe value", () => {
	const { source } = reader(dictionary("shipped"));
	const table = source();
	assert.deepEqual(table.PROBES, PROBES, "the decoded probes equal the imported dictionary");
	assert.ok(typeof table.COPY.en["tab.mobile"] === "string");
	assert.equal(table.copyFor("ja")["tab.mobile"], table.COPY.ja["tab.mobile"],
		"copyFor reads the reloaded snapshot");
	assert.ok(Object.values(table.serviceWorkerCopy("ja")).every((value) => typeof value === "string"),
		"serviceWorkerCopy reads the reloaded snapshot");
});

test("a statement outside the data literals is never executed", () => {
	const file = dictionary("code");
	const marker = join(scratch, "executed");
	const injected = `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "ran");`;
	writeFileSync(file, `${readFileSync(file, "utf8")}\n${injected}\n`, "utf8");
	const { source } = reader(file);
	const table = source();
	assert.deepEqual(table.PROBES, PROBES, "the table still loads");
	assert.equal(existsSync(marker), false, "the injected statement was never evaluated");
	assert.ok(readFileSync(file, "utf8").includes("require(\"node:fs\")"), "the statement stayed in the file");
});

test("a save that is not JSON data keeps the previous snapshot", () => {
	const file = dictionary("broken");
	const { source } = reader(file);
	assert.ok(source().COPY.en["tab.mobile"] === "Mobile");
	// Well-formed JavaScript that is not a data dictionary: the old evaluator
	// would have run it; the JSON reader rejects it and keeps the last table.
	writeFileSync(file, `export const COPY = { en: { "tab.mobile": "Broken" } }; globalThis.__PWNED__ = 1;`, "utf8");
	const later = new Date(Date.now() + 5000);
	utimesSync(file, later, later);
	const table = source();
	assert.equal(table.COPY.en["tab.mobile"], "Mobile", "the previous table survives");
});

test("an mtime change reloads the decoded table, an unchanged file is read once", () => {
	const file = dictionary("cached");
	const reader1 = reader(file);
	const source = reader1.source;
	for (let i = 0; i < 3; i += 1) source();
	assert.equal(reader1.reads, 1, "three requests share one read");
	writeFileSync(file, readFileSync(file, "utf8").replace('"tab.mobile": "Mobile"', '"tab.mobile": "Mobil"'), "utf8");
	const later = new Date(Date.now() + 5000);
	utimesSync(file, later, later);
	assert.equal(source().COPY.en["tab.mobile"], "Mobil", "the new value is decoded");
	assert.equal(reader1.reads, 2, "the save caused exactly one more read");
});
