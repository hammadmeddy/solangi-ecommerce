/** Printable pages (invoices, slips, receipts, statements). The browser's print window also saves them as PDF. */

export function esc(v: unknown) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export const rs = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

/** Pakistan time, whatever the server's clock is set to. */
export const pkDateTime = (d: Date | string) =>
  new Date(d).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const pkDay = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

type Doc = {
  title: string;
  /** Label and value pairs under the heading */
  facts: [string, string][];
  columns?: string[];
  /** Columns from this one on are right-aligned numbers */
  numbersFrom?: number;
  rows?: (string | number)[][];
  totals?: [string, string][];
  note?: string;
  /** Big centred text, for certificates */
  hero?: string[];
};

export function printPage(d: Doc) {
  const cell = (tag: string, v: unknown, i: number) =>
    `<${tag}${d.numbersFrom != null && i >= d.numbersFrom ? ' class="n"' : ""}>${esc(v)}</${tag}>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(d.title)}</title><style>
body{font:14px/1.5 Arial,sans-serif;color:#1a1a1a;max-width:760px;margin:24px auto;padding:0 20px}
header{display:flex;justify-content:space-between;align-items:baseline;gap:16px;border-bottom:2px solid #0f3d3a;padding-bottom:10px}
header b{font:600 20px Georgia,serif}h1{font-size:18px;margin:0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:16px 0}dt{color:#666}dd{margin:0;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #ddd;vertical-align:top}th{font-size:12px;color:#555}
.n{text-align:right;white-space:nowrap}.t{margin-left:auto;width:auto}.t td{border:0;padding:3px 6px}.t tr:last-child{font-weight:700}
.hero{text-align:center;border:3px double #b8892d;padding:48px 20px;margin:24px 0;font:18px/1.7 Georgia,serif}.hero p:nth-child(2){font-size:34px;margin:8px 0}
footer{color:#666;font-size:12px;margin-top:24px}button{margin:20px 0;padding:10px 18px;border:0;border-radius:99px;background:#0f3d3a;color:#fff;font-weight:700;cursor:pointer}
@media print{button{display:none}body{margin:0 auto}}
</style></head><body><header><b>Solangi Ecommerce</b><h1>${esc(d.title)}</h1></header>
${d.hero ? `<div class="hero">${d.hero.map((l) => `<p>${esc(l)}</p>`).join("")}</div>` : ""}
<dl>${d.facts.filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
${d.columns ? `<table><thead><tr>${d.columns.map((c, i) => cell("th", c, i)).join("")}</tr></thead><tbody>${(d.rows ?? []).map((r) => `<tr>${r.map((v, i) => cell("td", v, i)).join("")}</tr>`).join("")}</tbody></table>` : ""}
${d.totals ? `<table class="t"><tbody>${d.totals.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${esc(v)}</td></tr>`).join("")}</tbody></table>` : ""}
${d.note ? `<p>${esc(d.note)}</p>` : ""}
<button onclick="print()">Print or save as PDF</button>
<footer>solangiecommerce.com · YOUR TRUST IS OUR WEALTH</footer></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" } });
}

/** A CSV download Excel opens correctly. Cells that look like formulas are made plain text. */
export function csvFile(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const text = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return new Response(`\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "private, no-store",
    },
  });
}

/** ?from=2026-01-01&to=2026-01-31 as Pakistan days; "to" includes the whole day. */
export function dayRange(url: URL) {
  const day = (k: string) => {
    const v = url.searchParams.get(k);
    return v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
  };
  const from = day("from");
  const to = day("to");
  return {
    from,
    to,
    start: from ? new Date(`${from}T00:00:00+05:00`) : null,
    end: to ? new Date(new Date(`${to}T00:00:00+05:00`).getTime() + 86_400_000) : null,
  };
}
