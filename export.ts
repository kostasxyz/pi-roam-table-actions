import { marked } from "marked";

// Keep the author's Markdown (links, inline styles, alignment and escaped pipes), not a
// transcription of the rendered text. A fenced example isn't a table token.
export function sources(markdown: string): string[] {
	const tables: string[] = [];
	marked.walkTokens(marked.lexer(markdown, { gfm: true, silent: true }), (token) => {
		if (token.type === "table") tables.push(token.raw.trimEnd());
	});
	return tables;
}

function read(table: HTMLTableElement) {
	return Array.from(table.rows, (row) => Array.from(row.cells, (cell) => cell.innerText.trim()));
}

// Used if the renderer differs from marked, e.g. a mix of HTML and GFM tables.
export function plainMarkdown(table: HTMLTableElement) {
	const rows = read(table);
	const lines = rows.map(
		(row) =>
			`| ${row.map((text) => text.replaceAll("\\", "\\\\").replaceAll("|", "\\|").replace(/\r?\n/g, "<br>")).join(" | ")} |`,
	);
	lines.splice(1, 0, `| ${rows[0].map(() => "---").join(" | ")} |`);
	return lines.join("\n");
}

function spreadsheetValue(value: string) {
	// Defuse formula-like values before a spreadsheet opens them.
	const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value);
	return !numeric && /^[=+@\-＝＋＠－]/.test(value) ? `'${value}` : value;
}

function delimited(rows: string[][], separator: "," | "\t") {
	return rows
		.map((row) =>
			row
				.map((value) => {
					const safe = spreadsheetValue(value);
					if (separator === "\t" && !/["\t\n\r]/.test(safe)) return safe;
					return `"${safe.replaceAll('"', '""')}"`;
				})
				.join(separator),
		)
		.join("\r\n");
}

export function csv(table: HTMLTableElement) {
	return `${delimited(read(table), ",")}\r\n`;
}

// Preserve empty and repeated columns instead of silently losing values. Strings
// stay strings so IDs, leading zeroes and currency amounts round-trip.
export function records([head, ...body]: string[][]) {
	const used = new Set<string>();
	const keys = head.map((label, i) => {
		const base = label || `Column ${i + 1}`;
		let name = base;
		for (let n = 2; used.has(name); n++) name = `${base} (${n})`;
		used.add(name);
		return name;
	});
	return JSON.stringify(
		body.map((row) => Object.fromEntries(keys.map((key, i) => [key, row[i] ?? ""]))),
		null,
		2,
	);
}

// Generate fresh markup from text only. Don't put Pi's controls, paths or event
// attributes from the page onto the clipboard.
export function html(rows: string[][], formatted = false) {
	const body = rows.map((row, i) => {
		const tag = i === 0 ? "th" : "td";
		const style = formatted ? ' style="border:1px solid #b9c2cc;padding:6px 10px;text-align:left"' : "";
		const cells = row.map((value) => {
			const text = formatted ? spreadsheetValue(value) : value;
			const escaped = text
				.replaceAll("&", "&amp;")
				.replaceAll("<", "&lt;")
				.replaceAll(">", "&gt;")
				.replace(/\r?\n/g, "<br>");
			return `<${tag}${style}>${escaped}</${tag}>`;
		});
		return `<tr>${cells.join("")}</tr>`;
	});
	return `<table${formatted ? ' style="border-collapse:collapse"' : ""}>\n<thead>${body[0]}</thead>\n<tbody>\n${body.slice(1).join("\n")}\n</tbody>\n</table>`;
}

export const formats = ["Markdown", "CSV", "TSV · Excel / Sheets", "JSON", "HTML source", "Formatted table"] as const;
export type Format = (typeof formats)[number];

export async function copyTable(format: Format, table: HTMLTableElement, markdown: () => string) {
	const clipboard = navigator.clipboard;
	if (format === "Markdown") return clipboard.writeText(markdown());
	const rows = read(table);
	switch (format) {
		case "CSV":
			return clipboard.writeText(delimited(rows, ","));
		case "TSV · Excel / Sheets":
			return clipboard.writeText(delimited(rows, "\t"));
		case "JSON":
			return clipboard.writeText(records(rows));
		case "HTML source":
			return clipboard.writeText(html(rows));
		case "Formatted table":
			return clipboard.write([
				new ClipboardItem({
					"text/html": new Blob([html(rows, true)], { type: "text/html" }),
					"text/plain": new Blob([delimited(rows, "\t")], { type: "text/plain" }),
				}),
			]);
	}
}

export function download(table: HTMLTableElement, number: number) {
	const blob = new Blob(["\uFEFF", csv(table)], { type: "text/csv;charset=utf-8" });
	const link = document.createElement("a");
	link.href = URL.createObjectURL(blob);
	link.download = `table-${number}.csv`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
