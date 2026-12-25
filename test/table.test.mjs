import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { csv, html, plainMarkdown, records, sources } from "../export.ts";

const first = `| Project | Note | Status |
|:---|:---|---:|
| **Pi** | [Preview](https://example.com) | Ready |
| Lanes | A \\| B | -23 |`;
const second = `| Name | Value |\n|---|---|\n| Δ | =1+2 |`;
const message = `Compare these projects.\n\n${first}\n\nAnd an example:\n\n\`\`\`markdown\n${first}\n\`\`\`\n\n${second}`;

test("source preserves links, alignment, pipes and ignores code fences", () => {
	assert.deepEqual(sources(message), [first, second]);
});
test("CSV quotes multiline fields, protects against formulas, keeps signed numbers", () => {
	const table = {
		rows: [{ cells: [" A | B ", 'X,"Y"\nZ', "-13.2", " @X", "+SUM(1)"].map((innerText) => ({ innerText })) }],
	};
	assert.equal(csv(table), `"A | B","X,""Y""\nZ","-13.2","'@X","'+SUM(1)"\r\n`);
	assert.match(plainMarkdown(table), /A \\\| B/);
});

test("JSON keys are unique and text never becomes active HTML", () => {
	const rows = [
		["", "Part", "Part", "Part (2)"],
		["0001", "<img src=x>", "A & B", "4"],
	];
	assert.deepEqual(JSON.parse(records(rows)), [
		{ "Column 1": "0001", Part: "<img src=x>", "Part (2)": "A & B", "Part (2) (2)": "4" },
	]);
	assert.match(html(rows), /&lt;img src=x&gt;/);
	assert.match(html(rows, true), /A &amp; B/);
});

// Use the same Markdown renderer and buttons as Pi, and the two transcript data
// attributes used by the extension. Isolate the test from any real Pi or clipboard.
test("chat table controls in Chrome", async (t) => {
	const result = await build({
		stdin: {
			resolveDir: process.cwd(),
			loader: "tsx",
			contents: `
 import '@earendil-works/design-tokens/pi.css';
 import '@earendil-works/elanor-react/elanor.min.css';
 import '@earendil-works/elanor-markdown/markdown.css';
 import {Markdown} from '@earendil-works/elanor-markdown/react';
 import {createRoot} from 'react-dom/client';
 import {StrictMode} from 'react';
 import {TableFoot} from './actions.tsx';
 const root = createRoot(document.getElementById('root'));
 const BuiltIn = ()=> <footer>Answer footer</footer>;
 window.show = markdown=>root.render(<StrictMode><article data-transcript-answer="final"><div data-transcript-markdown=""><Markdown text={markdown}/></div><TableFoot BuiltIn={BuiltIn} answer={{markdown}}/></article></StrictMode>);
 window.ClipboardItem=class{constructor(values){this.values=values}};
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text},write:async ([item])=>{window.rich=await item.values['text/html'].text();window.plain=await item.values['text/plain'].text()}}});
 `,
		},
		bundle: true,
		write: false,
		outdir: "out",
		jsx: "automatic",
		loader: { ".module.css": "local-css" },
		plugins: [
			{
				name: "web-icons",
				setup(b) {
					b.onResolve({ filter: /^@earendil-works\/pi-roam\/v1\/web$/ }, () => ({
						path: "icons",
						namespace: "icons",
					}));
					b.onLoad({ filter: /.*/, namespace: "icons" }, () => ({
						contents: `export {CheckIcon} from '@earendil-works/elanor-icons-react/check';export {ErrorIcon} from '@earendil-works/elanor-icons-react/error';export {DownloadIcon} from '@earendil-works/elanor-icons-react/download';export {CloseIcon} from '@earendil-works/elanor-icons-react/close';export {OpenInFullIcon} from '@earendil-works/elanor-icons-react/open-in-full';`,
						resolveDir: process.cwd(),
					}));
				},
			},
		],
	});
	const browser = await chromium.launch({ channel: "chrome" });
	t.after(() => browser.close());
	const errors = [];
	const page = await browser.newPage({ viewport: { width: 920, height: 690 } });
	page.setDefaultTimeout(4000);
	page.on("pageerror", (e) => {
		errors.push(e.message);
		console.error(e.message);
	});
	await page.setContent(
		'<!DOCTYPE html><style>:root{--semantic-typography-primary:15px/1.5 system-ui;--semantic-typography-prose-primary-font-family:system-ui}body{font-family:system-ui;margin:32px auto;max-width:520px;background:var(--semantic-color-background-canvas)} footer{color:#777;margin-top:1em}</style><div id="root"></div>',
	);
	for (const file of result.outputFiles) {
		if (file.path.endsWith("css")) await page.addStyleTag({ content: file.text });
		else await page.addScriptTag({ content: file.text });
	}
	await page.evaluate((text) => window.show(text), message);
	const rail = page.locator("[data-table-actions]");
	const controls = rail.first().locator("div").first();
	const opacity = () => getComputedStyle(document.querySelector("[data-table-actions] > div")).opacity;
	await rail.first().waitFor();
	assert.equal(await rail.count(), 2);
	assert.equal(await controls.locator("button").count(), 3);
	assert.equal(await page.evaluate(opacity), "0");
	await page.locator("table").first().hover();
	await page.waitForFunction(
		() => getComputedStyle(document.querySelector("[data-table-actions] > div")).opacity === "1",
	);
	if (process.env.PREVIEW) await page.screenshot({ path: `${process.env.PREVIEW}/hover.png` });
	const trigger = controls.getByLabel("Copy table as");
	const item = (name) => page.getByRole("menuitem", { name, exact: true });
	await trigger.click();
	await item("Markdown").waitFor();
	if (process.env.PREVIEW) await page.screenshot({ path: `${process.env.PREVIEW}/menu.png`, animations: "disabled" });
	await item("Markdown").click();
	assert.equal(await page.evaluate(() => window.copied), first);
	await controls.getByLabel("Expand table").click();
	const dialog = page.getByRole("dialog");
	await dialog.waitFor();
	assert.equal(await dialog.locator("tr").count(), 3);
	if (process.env.PREVIEW) await page.screenshot({ path: `${process.env.PREVIEW}/dialog.png` });
	await page.keyboard.press("Escape");
	await dialog.waitFor({ state: "hidden" });
	await rail.last().getByLabel("Expand table").focus();
	await page.waitForFunction(
		() => getComputedStyle(document.querySelectorAll("[data-table-actions] > div")[1]).opacity === "1",
	);
	await page.keyboard.press("Enter");
	const modalCopy = dialog.getByLabel("Copy table as", { exact: true }).first();
	await modalCopy.click();
	await item("CSV").waitFor();
	if (process.env.PREVIEW)
		await page.screenshot({ path: `${process.env.PREVIEW}/modal-menu.png`, animations: "disabled" });
	await page.keyboard.press("Escape");
	await page.getByRole("menu").waitFor({ state: "hidden" });
	assert.ok(await dialog.isVisible());
	async function copy(name) {
		await modalCopy.click();
		await item(name).click();
		await page.getByRole("menu").waitFor({ state: "hidden" });
		return page.evaluate(() => window.copied);
	}
	assert.equal(await copy("CSV"), `"Name","Value"\r\n"Δ","'=1+2"`);
	assert.equal(await copy("TSV · Excel / Sheets"), `Name\tValue\r\nΔ\t'=1+2`);
	assert.deepEqual(JSON.parse(await copy("JSON")), [{ Name: "Δ", Value: "=1+2" }]);
	assert.match(await copy("HTML source"), /<td>Δ<\/td>/);
	await copy("Formatted table");
	assert.match(await page.evaluate(() => window.rich), /<table style=/);
	assert.equal(await page.evaluate(() => window.plain), `Name\tValue\r\nΔ\t'=1+2`);
	await copy("Markdown");
	assert.equal(await page.evaluate(() => window.copied), second);
	const pending = page.waitForEvent("download");
	await dialog.getByLabel("Download CSV").click();
	const file = await pending;
	assert.equal(file.suggestedFilename(), "table-2.csv");
	assert.equal(await readFile(await file.path(), "utf8"), `\uFEFF"Name","Value"\r\n"Δ","'=1+2"\r\n`);
	await dialog.getByLabel("Close table").click();
	await dialog.waitFor({ state: "hidden" });
	await page.evaluate((text) => window.show(text), first);
	await rail.nth(1).waitFor({ state: "detached" });
	assert.equal(await rail.count(), 1);
	await page.addStyleTag({ content: "article{width:225px} table{min-width:720px}" });
	const left = (await controls.boundingBox()).x;
	await controls.evaluate((e) => {
		e.parentElement.parentElement.scrollLeft = 300;
	});
	assert.equal(await controls.evaluate((e) => e.parentElement.parentElement.scrollLeft), 300);
	assert.equal((await controls.boundingBox()).x, left);
	await controls.getByLabel("Expand table").click();
	await dialog.waitFor();
	await page.mouse.click(6, 6);
	await dialog.waitFor({ state: "hidden" });
	await page.evaluate(() => window.show("No tables here."));
	await rail.waitFor({ state: "detached" });
	assert.deepEqual(errors, []);
});
