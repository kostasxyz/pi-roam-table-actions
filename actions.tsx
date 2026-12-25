import { announce, IconButton, Menu } from "@earendil-works/elanor-react";
import { CheckIcon, CloseIcon, DownloadIcon, ErrorIcon, OpenInFullIcon } from "@earendil-works/pi-roam/v1/web";
import type { AnswerFootProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { copyTable, download, type Format, formats, plainMarkdown, sources } from "./export.ts";
import styles from "./table.module.css";

type Target = { table: HTMLTableElement; number: number; markdown: () => string };

// Join the existing scrollers, without replacing any React-owned nodes or observing the page.
// The foot is mounted after the streaming reveal finishes, with the original answer source.
export function TableFoot(props: AnswerFootProps) {
	const { BuiltIn, answer } = props;
	return (
		<>
			<BuiltIn {...props} />
			{answer.markdown.includes("|") && <TablePortals key={answer.key} markdown={answer.markdown} />}
		</>
	);
}

function TablePortals({ markdown }: { markdown: string }) {
	const marker = useRef<HTMLSpanElement>(null);
	const [tables, setTables] = useState<Target[]>([]);
	useLayoutEffect(() => {
		const article = marker.current?.closest("[data-transcript-answer]");
		if (!article) return;
		const found = Array.from(
			article.querySelectorAll<HTMLTableElement>("[data-transcript-markdown] div > table"),
		).filter((table) => table.rows.length && !table.parentElement?.closest("table"));
		let originals: string[] | undefined;
		setTables(
			found.map((table, index) => ({
				table,
				number: index + 1,
				markdown: () => {
					originals ??= sources(markdown);
					return originals.length === found.length ? originals[index] : plainMarkdown(table);
				},
			})),
		);
	}, [markdown]);
	return (
		<>
			<span hidden ref={marker} />
			{tables.map((target) =>
				createPortal(<Actions target={target} />, target.table.parentElement!, String(target.number)),
			)}
		</>
	);
}

function Actions({ target }: { target: Target }) {
	const [expanded, setExpanded] = useState(false);
	return (
		<div className={styles.rail} data-table-actions="">
			<div className={styles.buttons}>
				<Tools target={target} expand={() => setExpanded(true)} />
			</div>
			{expanded && createPortal(<Preview target={target} dismiss={() => setExpanded(false)} />, document.body)}
		</div>
	);
}

function Tools({
	target,
	expand,
	modal,
}: {
	target: Target;
	expand?: () => void;
	modal?: RefObject<HTMLDialogElement | null>;
}) {
	return (
		<>
			<IconButton
				aria-label="Download CSV"
				title="Download CSV"
				onClick={() => download(target.table, target.number)}
			>
				<DownloadIcon />
			</IconButton>
			{expand && (
				<IconButton aria-label="Expand table" title="Expand table" aria-haspopup="dialog" onClick={expand}>
					<OpenInFullIcon />
				</IconButton>
			)}
			<CopyMenu target={target} modal={modal} />
		</>
	);
}

function CopyMenu({ target, modal }: { target: Target; modal?: RefObject<HTMLDialogElement | null> }) {
	const button = useRef<HTMLButtonElement>(null);
	const [feedback, setFeedback] = useState<{ message: string; ok: boolean }>();
	useEffect(() => {
		if (!feedback) return;
		const timer = setTimeout(() => setFeedback(undefined), feedback.ok ? 1800 : 4500);
		return () => clearTimeout(timer);
	}, [feedback]);
	async function copy(format: Format) {
		let ok = true;
		try {
			await copyTable(format, target.table, target.markdown);
		} catch {
			ok = false;
		}
		if (!button.current) return;
		const message = ok ? `Copied: ${format}` : "Could not copy. Check clipboard permissions.";
		announce(message, button.current);
		setFeedback({ message, ok });
	}
	const rich = typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;
	return (
		<Menu.Root modal={false}>
			<Menu.Trigger
				render={
					<IconButton
						ref={button}
						className={styles.copy}
						aria-label="Copy table as"
						title={feedback?.message ?? "Copy table as…"}
					/>
				}
			>
				{feedback ? (
					feedback.ok ? (
						<CheckIcon />
					) : (
						<ErrorIcon />
					)
				) : (
					<svg
						aria-hidden="true"
						width="18"
						height="18"
						viewBox="0 0 20 20"
						stroke="currentColor"
						fill="none"
						strokeWidth="1.6"
					>
						<rect x="6.5" y="5.5" width="10" height="12" rx="1.4" />
						<path d="M13 3H4a1 1 0 0 0-1 1v10" />
					</svg>
				)}
				<svg aria-hidden="true" className={styles.chevron} width="10" height="10" viewBox="0 0 10 10">
					<path d="m1.5 3.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
				</svg>
			</Menu.Trigger>
			<Menu.Portal container={modal}>
				<Menu.Positioner align="end" sideOffset={5} className={styles.positioner}>
					<Menu.Popup aria-label="Copy table as" className={styles.menu}>
						<Menu.Group>
							<Menu.GroupLabel className={styles.menuLabel}>Copy as</Menu.GroupLabel>
							{formats.map((format) =>
								format === "Formatted table" && !rich ? null : (
									<Menu.Item key={format} closeOnClick onClick={() => void copy(format)}>
										{format}
									</Menu.Item>
								),
							)}
						</Menu.Group>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

function Preview({ target, dismiss }: { target: Target; dismiss: () => void }) {
	const modal = useRef<HTMLDialogElement>(null);
	const viewport = useRef<HTMLDivElement>(null);
	const { table, number } = target;
	useLayoutEffect(() => {
		const dialog = modal.current!;
		// Copy only the already-rendered table. No innerHTML, Markdown re-parsing or live
		// controls from the host. Keep the original table and its scroll position intact.
		const snapshot = table.cloneNode(true) as HTMLTableElement;
		snapshot.removeAttribute("id");
		for (const el of snapshot.querySelectorAll("[id]")) el.removeAttribute("id");
		for (const button of snapshot.querySelectorAll("button")) button.replaceWith(...button.childNodes);
		viewport.current!.replaceChildren(snapshot);
		dialog.showModal();
		return () => dialog.close();
	}, [table]);
	const rows = table.tBodies[0]?.rows.length ?? 0;
	const columns = table.rows[0].cells.length;
	return (
		<dialog
			ref={modal}
			className={styles.dialog}
			aria-label={`Table ${number}`}
			onClose={(event) => {
				if (!event.currentTarget.open) dismiss();
			}}
			onKeyDown={(event) => {
				if (
					event.key === "Escape" &&
					!event.defaultPrevented &&
					!event.currentTarget.querySelector('[aria-expanded="true"]')
				) {
					event.stopPropagation();
					event.currentTarget.close();
				}
			}}
			onClick={(event) => {
				if (event.target === event.currentTarget) event.currentTarget.close();
			}}
		>
			<section className={styles.panel}>
				<header className={styles.header}>
					<strong>Table {number}</strong>
					<span>
						{rows} {rows === 1 ? "row" : "rows"} · {columns} {columns === 1 ? "column" : "columns"}
					</span>
					<Tools target={target} modal={modal} />
					<IconButton aria-label="Close table" title="Close table (Esc)" onClick={() => modal.current?.close()}>
						<CloseIcon />
					</IconButton>
				</header>
				<div className={styles.viewport} ref={viewport} />
			</section>
		</dialog>
	);
}
