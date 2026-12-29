/*!
 * MiniGrid - a dependency-free table with sortable headers, drag-to-reorder
 * columns, edge-drag resizing and checkbox row selection.
 *
 * Usage (browser):
 *   <script src="minigrid.js"></script>
 *   const grid = new MiniGrid("#grid", {
 *     columns: [{ key: "name", title: "Name", width: 170 }],
 *     data: [{ id: 1, name: "Alice" }],
 *     onSelect: ids => console.log(ids),
 *   });
 *
 * Usage (Node/testing): const MiniGrid = require("./minigrid.js");
 *
 * API:
 *   new MiniGrid(container, options)  container: element or CSS selector
 *     options.columns  [{ key, title, width?, num?, spark?, live? }]
 *                      num = right-align; spark = true|"line"|"bar"|"step"|
 *                      "area"|"wave" draws a tiny canvas chart from an array
 *                      value (like the old Tabulator jQuery-Sparklines demos,
 *                      but no libraries): "step" = staircase, "area" = fill
 *                      under the curve down to the bottom, "wave" = bipolar
 *                      signal scaled around a 0-reference line in the middle.
 *                      live = true
 *                      appends a fresh random value to the array every
 *                      tick and repaints just that column's canvases
 *                      (mutates the row arrays in place - demo-friendly)
 *     options.data     array of row objects
 *     options.liveMs   live update interval in ms (default 1000)
 *     options.idKey    field holding unique row ids (default "id"; falls back
 *                      to the row index when missing)
 *     options.onSelect fired after every selection change with the selected ids
 *   grid.setData(rows)      replace the data (selection is pruned to surviving ids)
 *   grid.getSelected()      array of selected row ids
 *   grid.clearSelection()   deselect everything and re-render
 *   grid.destroy()          stop live timers and empty the container
 */
(function (root, factory) {
	if (typeof module === "object" && typeof module.exports !== "undefined") {
		module.exports = factory();
	} else {
		root.MiniGrid = factory();
	}
})(typeof self !== "undefined" ? self : typeof globalThis !== "undefined" ? globalThis : this, function () {
"use strict";

const CSS = `
.minigrid table { border-collapse:collapse; table-layout:fixed; width:100%; }
.minigrid th, .minigrid td { border:1px solid #d0d7de; padding:6px 10px; text-align:left; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.minigrid thead th { background:#f6f8fa; position:relative; user-select:none; cursor:pointer; }
/* Fully inside the header: th clips overflow (for title ellipsis), so a
   handle hanging past the edge (right:-4px) would be unclickable there. */
.minigrid thead th .mg-resizer { position:absolute; top:0; right:0; width:8px; height:100%; cursor:col-resize; z-index:1; }
.minigrid thead th.mg-dragging { opacity:.4; }
.minigrid thead th.mg-drop-target { background:#ddf4ff; }
.minigrid tbody tr:nth-child(even) { background:#fafbfc; }
.minigrid tbody tr.mg-selected { background:#ddf4ff; }
.minigrid td.mg-num, .minigrid th.mg-num { text-align:right; }
.minigrid th.mg-sel, .minigrid td.mg-sel { width:36px; text-align:center; padding:6px 4px; }
.minigrid td.mg-sparkcell { padding:4px 8px; }
.minigrid canvas.mg-spark { display:block; width:100%; height:26px; }
/* Sort indicator: zero-sized span drawn as a CSS triangle, exactly like
   Tabulator's .tabulator-arrow - grey when unsorted, accent-coloured and
   flipped by the aria-sort state on the header. */
.minigrid .mg-arrow { display:inline-block; width:0; height:0; margin-left:6px; vertical-align:middle; border-left:5px solid transparent; border-right:5px solid transparent; border-bottom:6px solid #bbb; }
.minigrid thead th[aria-sort="none"]:hover .mg-arrow { border-bottom-color:#555; }
.minigrid thead th[aria-sort="ascending"] .mg-arrow { border-bottom-color:#0969da; }
.minigrid thead th[aria-sort="descending"] .mg-arrow { border-bottom:none; border-top:6px solid #0969da; }
.minigrid thead th[aria-sort="ascending"]:hover .mg-arrow { border-bottom-color:#555; }
.minigrid thead th[aria-sort="descending"]:hover .mg-arrow { border-top-color:#555; }
`;

function injectStyle(doc) {
	if (!doc || doc.getElementById("minigrid-style")) return;
	const tag = doc.createElement("style");
	tag.id = "minigrid-style";
	tag.textContent = CSS;
	doc.head.appendChild(tag);
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

class MiniGrid {
	constructor(container, options = {}) {
		this.el = typeof container === "string" ? document.querySelector(container) : container;
		if (!this.el) throw new Error("MiniGrid: container element not found");
		this.columns = options.columns || [];
		this.data = options.data || [];
		this.idKey = options.idKey || "id";
		this.onSelect = typeof options.onSelect === "function" ? options.onSelect : null;
		this.liveMs = options.liveMs || 1000;
		this._timer = null;
		this._order = this.columns.map((_, i) => i); // display order of column indices
		this._widths = this.columns.map(c => c.width || 120);
		this._sortCol = null;
		this._sortDir = 1;
		this._selected = new Set();
		injectStyle(this.el.ownerDocument);
		this.render();
		this._initLive();
	}

	// (re)start the live-update interval if any column opts in. Row/cell
	// lookups go through data-ri/data-ci attributes, which render() refreshes.
	_initLive() {
		clearInterval(this._timer);
		this._timer = null;
		if (!this.columns.some(c => c.spark && c.live)) return;
		this._timer = setInterval(() => this._tick(), this.liveMs);
	}

	_tick() {
		for (const cv of this.el.querySelectorAll("canvas.mg-spark[data-ci]")) {
			const col = this.columns[Number(cv.dataset.ci)];
			if (!col || !col.live) continue;
			const tr = cv.closest("tr");
			const row = tr && this.data[Number(tr.dataset.ri)];
			if (!row || !Array.isArray(row[col.key])) continue;
			row[col.key].push(Math.round(Math.random() * 20)); // shift+push: rolling window
			row[col.key].shift();
			this._drawSpark(cv, row[col.key], typeof col.spark === "string" ? col.spark : "line");
		}
	}

	destroy() {
		clearInterval(this._timer);
		this._timer = null;
		this.el.innerHTML = "";
	}

	idOf(row, index) {
		return row[this.idKey] !== undefined ? row[this.idKey] : index;
	}

	setData(rows) {
		this.data = rows || [];
		const alive = new Set(this.data.map((r, i) => this.idOf(r, i)));
		this._selected = new Set([...this._selected].filter(id => alive.has(id)));
		this.render();
		this._initLive(); // row indices changed; restart against the new data
	}

	getSelected() {
		return [...this._selected];
	}

	clearSelection() {
		this._selected.clear();
		this._changed();
	}

	_changed() {
		this.render();
		if (this.onSelect) this.onSelect(this.getSelected());
	}

	visibleRows() {
		const rows = this.data.map((row, i) => [row, i]);
		if (this._sortCol !== null) {
			const col = this.columns[this._sortCol];
			rows.sort(([a], [b]) => {
				const x = a[col.key], y = b[col.key];
				const cmp = typeof x === "number" && typeof y === "number"
					? x - y
					: String(x ?? "").localeCompare(String(y ?? ""));
				return cmp * this._sortDir;
			});
		}
		return rows;
	}

	render() {
		const doc = this.el.ownerDocument;
		const cols = this._order.map(i => this.columns[i]);
		let html = '<table><colgroup><col style="width:36px">';
		for (const i of this._order) html += `<col style="width:${this._widths[i]}px">`;
		html += "</colgroup><thead><tr>";
		html += '<th class="mg-sel"><input type="checkbox" data-mg="selectAll" aria-label="Select all"></th>';
		cols.forEach((col, pos) => {
			// Tabulator-style state attribute drives the CSS arrow indicator
			const sortAttr = this._sortCol === this._order[pos]
				? (this._sortDir === 1 ? "ascending" : "descending") : "none";
			html += `<th data-pos="${pos}" aria-sort="${sortAttr}" class="${col.num ? "mg-num" : ""}">${esc(col.title)}<span class="mg-arrow"></span><span class="mg-resizer"></span></th>`;
		});
		html += "</tr></thead><tbody>";
		const rendered = this.visibleRows();
		for (const [row, index] of rendered) {
			const id = this.idOf(row, index);
			html += `<tr data-id="${esc(id)}" data-ri="${index}" class="${this._selected.has(id) ? "mg-selected" : ""}">`;
			html += `<td class="mg-sel"><input type="checkbox" data-mg="row" data-id="${esc(id)}" ${this._selected.has(id) ? "checked" : ""} aria-label="Select row ${esc(id)}"></td>`;
			this._order.forEach((ci, pos) => {
				const col = this.columns[ci];
				html += col.spark
					? `<td class="mg-sparkcell"><canvas class="mg-spark" data-ci="${ci}"></canvas></td>`
					: `<td class="${col.num ? "mg-num" : ""}">${row[col.key] == null ? "" : esc(row[col.key])}</td>`;
			});
			html += "</tr>";
		}
		html += "</tbody></table>";
		this.el.innerHTML = `<div class="minigrid">${html}</div>`;

		// paint sparkline canvases now that they are in the DOM (canvases appear
		// in document order: row by row, spark columns left to right)
		const canvases = this.el.querySelectorAll("tbody canvas.mg-spark");
		let ci = 0;
		for (const [row] of rendered) {
			for (const col of cols) {
				if (!col.spark) continue;
				this._drawSpark(canvases[ci++], Array.isArray(row[col.key]) ? row[col.key] : [], typeof col.spark === "string" ? col.spark : "line");
			}
		}

		const all = this.el.querySelector('[data-mg="selectAll"]');
		all.checked = this.data.length > 0 && this._selected.size === this.data.length;
		all.indeterminate = this._selected.size > 0 && this._selected.size < this.data.length;
		this.bind();
	}

	bind() {
		this.el.querySelectorAll("thead th[data-pos]").forEach(th => this.bindHeader(th));
		this.el.querySelector('[data-mg="selectAll"]').addEventListener("change", e => {
			if (e.target.checked) this.data.forEach((r, i) => this._selected.add(this.idOf(r, i)));
			else this._selected.clear();
			this._changed();
		});
		this.el.querySelectorAll('input[data-mg="row"]').forEach(cb =>
			cb.addEventListener("change", () => {
				const id = this._coerceId(cb.dataset.id);
				if (cb.checked) this._selected.add(id); else this._selected.delete(id);
				this._changed();
			}));
	}

	// ids arrive as strings from dataset attributes; recover the original value
	// (e.g. a number) so getSelected() round-trips.
	_coerceId(raw) {
		for (const row of this.data) {
			const id = row[this.idKey];
			if (id !== undefined && String(id) === raw) return id;
		}
		return raw;
	}

	// Draw a tiny line/bar chart into a cell canvas. Replaces what the old
	// Tabulator demos did with jQuery Sparklines - plain Canvas2D, no deps.
	_drawSpark(canvas, values, type) {
		if (!canvas || !values.length) return;
		const win = this.el.ownerDocument.defaultView;
		const dpr = (win && win.devicePixelRatio) || 1;
		let w = canvas.getBoundingClientRect ? canvas.getBoundingClientRect().width : 0;
		if (!w || !isFinite(w)) w = 140; // jsdom / detached: fall back to a sane size
		const h = 26, pad = 3;
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		let ctx = null;
		try { ctx = canvas.getContext("2d"); } catch (e) { /* jsdom without canvas support */ }
		if (!ctx) return;
		ctx.scale(dpr, dpr);

		const min = Math.min(...values), max = Math.max(...values);
		const span = (max - min) || 1;
		const x = i => pad + (i / Math.max(values.length - 1, 1)) * (w - pad * 2);
		const y = v => h - pad - ((v - min) / span) * (h - pad * 2);
		ctx.lineWidth = 1.5;
		ctx.strokeStyle = "#0969da";
		ctx.fillStyle = "#0969da";

		if (type === "bar") {
			// even slots across the width (not centred on line-chart points,
			// which would push the first/last bars off-canvas)
			const slot = (w - pad * 2) / values.length;
			const bw = Math.max(2, slot * 0.7);
			for (let i = 0; i < values.length; i++) {
				const cx = pad + slot * (i + 0.5);
				const base = h - pad;
				ctx.fillRect(cx - bw / 2, Math.min(y(values[i]), base), bw, Math.abs(base - y(values[i])) || 1);
			}
			return;
		}
		if (type === "area") {
			// filled region from the curve down to the bottom edge, then the
			// outline stroked on top so the edge stays crisp
			ctx.beginPath();
			values.forEach((v, i) => i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)));
			ctx.lineTo(x(values.length - 1), h);
			ctx.lineTo(x(0), h);
			ctx.closePath();
			ctx.fillStyle = "rgba(9,105,218,.18)";
			ctx.fill();
			ctx.beginPath();
			values.forEach((v, i) => i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)));
			ctx.stroke();
			return;
		}
		if (type === "wave") {
			// bipolar signal: scale around zero so the 0-voltage reference sits
			// exactly in the vertical middle, with a grey guide line across it
			const peak = Math.max(...values.map(Math.abs)) || 1;
			const mid = h / 2;
			const yw = v => mid - (v / peak) * (mid - pad);
			ctx.lineWidth = 1;
			ctx.strokeStyle = "#d0d7de";
			ctx.beginPath();
			ctx.moveTo(0, mid);
			ctx.lineTo(w, mid);
			ctx.stroke();
			ctx.lineWidth = 1.5;
			ctx.strokeStyle = "#0969da";
			ctx.beginPath();
			values.forEach((v, i) => i ? ctx.lineTo(x(i), yw(v)) : ctx.moveTo(x(i), yw(v)));
			ctx.stroke();
			return;
		}
		if (type === "step") {
			// staircase: horizontal run at the old level, then vertical jump
			ctx.beginPath();
			ctx.moveTo(x(0), y(values[0]));
			for (let i = 1; i < values.length; i++) {
				ctx.lineTo(x(i), y(values[i - 1]));
				ctx.lineTo(x(i), y(values[i]));
			}
			ctx.stroke();
			return;
		}
		ctx.beginPath();
		values.forEach((v, i) => i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)));
		ctx.stroke();
	}

	// which column header (if any) contains the given viewport point?
	_headerAt(x, y, exclude) {
		for (const h of this.el.querySelectorAll("thead th[data-pos]")) {
			if (h === exclude) continue;
			const r = h.getBoundingClientRect();
			if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return h;
		}
		return null;
	}

	bindHeader(th) {
		const pos = Number(th.dataset.pos);
		const colIdx = this._order[pos];
		let startX = 0, startWidth = 0, mode = null; // "resize" | "drag"
		let armed = false; // primary button held down on this header
		let dropTarget = null;

		th.querySelector(".mg-resizer").addEventListener("pointerdown", e => {
			if (e.button !== 0) return;
			e.preventDefault();
			e.stopPropagation(); // don't also start a reorder drag
			armed = true;
			mode = "resize";
			startX = e.clientX;
			startWidth = this._widths[colIdx];
			th.setPointerCapture?.(e.pointerId);
		});

		th.addEventListener("pointerdown", e => {
			if (e.button !== 0 || mode) return;
			e.preventDefault(); // no text-selection artefacts while dragging
			armed = true;
			startX = e.clientX;
			th.setPointerCapture?.(e.pointerId);
		});

		th.addEventListener("pointermove", e => {
			// Bare hover must never arm a drag: without this guard the default
			// startX of 0 makes any hover move look like a >=5px drag, which
			// then swallows the real pointerdown and breaks reordering.
			if (!armed) return;
			if (mode === "resize") {
				this._widths[colIdx] = Math.max(50, startWidth + e.clientX - startX);
				th.closest("table").querySelectorAll("colgroup col")[pos + 1].style.width = this._widths[colIdx] + "px";
				return;
			}
			if (!mode && Math.abs(e.clientX - startX) >= 5) mode = "drag";
			if (mode !== "drag") return;
			th.classList.add("mg-dragging");
			// Geometric hit-testing instead of document.elementFromPoint: the
			// dragged header stays under the cursor (it never moves in the DOM),
			// so a hit test would always return the dragged element itself.
			const over = this._headerAt(e.clientX, e.clientY, th);
			if (dropTarget && dropTarget !== over) dropTarget.classList.remove("mg-drop-target");
			dropTarget = over;
			if (dropTarget) dropTarget.classList.add("mg-drop-target");
		});

		th.addEventListener("pointerup", e => {
			if (th.hasPointerCapture?.(e.pointerId)) th.releasePointerCapture(e.pointerId);
			armed = false;
			if (mode === "resize") { mode = null; this.render(); return; }
			if (mode === "drag") {
				mode = null;
				th.classList.remove("mg-dragging");
				if (dropTarget) {
					const to = Number(dropTarget.dataset.pos);
					dropTarget.classList.remove("mg-drop-target");
					this._order.splice(to, 0, ...this._order.splice(this._order.indexOf(colIdx), 1));
				}
				dropTarget = null;
				this.render();
				return;
			}
			mode = null;
			// plain click: cycle sort none -> asc -> desc -> none
			if (this._sortCol !== colIdx) { this._sortCol = colIdx; this._sortDir = 1; }
			else if (this._sortDir === 1) this._sortDir = -1;
			else this._sortCol = null;
			this.render();
		});

		th.addEventListener("pointercancel", () => {
			armed = false;
			mode = null;
			th.classList.remove("mg-dragging");
			if (dropTarget) dropTarget.classList.remove("mg-drop-target");
			dropTarget = null;
		});
	}
}

return MiniGrid;
});