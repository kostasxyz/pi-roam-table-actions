# Table actions

Copy, expand, or download a single table from a [Pi Roam](https://pi.dev/roam) reply without copying the rest of the conversation.

![An expanded project schedule with the Copy as menu open and TSV for Excel or Google Sheets highlighted.](docs/table-actions.png)

## Install

Requires Pi Roam 1.10 or later in the 1.x series.

With Pi Roam running:

```sh
pi-roam plugin install git:github.com/kostasxyz/pi-roam-table-actions
```

Or paste `https://github.com/kostasxyz/pi-roam-table-actions.git` into **Plugins → Add plugin**.

## Using Table actions

Once a reply finishes, hover over a table or tab to its controls. On touchscreens the controls stay visible.

- **Download CSV** saves just that table as a UTF-8 file.
- **Expand table** opens a scrollable view with sticky headings and row and column counts. Press Escape to close it.
- **Copy as** offers Markdown, CSV, TSV, JSON, HTML source, or a formatted table where the browser supports it. Choose **TSV** for Excel or Google Sheets.

Everything runs in your browser. The plugin doesn’t send your tables to a server or add agent tools. It only targets rendered tables in finished chat replies, not documents, code blocks, or your own messages.

<details>
<summary>Export details</summary>

- Markdown preserves links and alignment. If the source and rendered table counts differ, it falls back to the displayed cells.
- JSON uses one object per row. Values stay strings, and blank or repeated headings get unique keys.
- CSV, TSV, and formatted pastes prefix formula-like text with an apostrophe. Signed numbers stay numeric. CSV downloads include a UTF-8 BOM.
- HTML source escapes cell text. Formatted tables include a plain-text TSV fallback.

</details>

<details>
<summary>Development</summary>

Use Node.js 26.15.1 or later and Google Chrome.

```sh
npm ci --ignore-scripts
npm run check
npm test
```

The plugin replaces `AnswerFoot` but keeps the built-in footer. Another replacement can take precedence. After Pi Roam upgrades, check the `data-transcript-answer` and `data-transcript-markdown` markers and Elanor’s table scrollers. The Chrome test uses the real Markdown renderer with a simulated transcript and clipboard.

</details>

[MIT license](LICENSE)
