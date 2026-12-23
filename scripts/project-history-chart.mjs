// Draws the project history measured by scripts/project-history.mjs as one SVG: a shared time axis,
// four lines with their own left axes, and the dated events above the plot.

const WIDTH = 1300;
const PLOT_LEFT = 280;
const PLOT_RIGHT = 1190;
const PLOT_HEIGHT = 330;
const BAND_TOP = 112;
const BOX_HEIGHT = 15;
const ROW_PITCH = BOX_HEIGHT + 3;
const BOX_GAP = 5;
const LEADER_MARGIN = 3;
const INK = "#374151";
const MUTED = "#52606d";

const SERIES = [
  { key: "loc", color: "#1f5fa8", dash: "", max: 100_000, axisX: 280, digits: 0, end: "LOC", legend: "LOC (Sonar-Quellbereich, Proxy)" },
  { key: "tests", color: "#c2570c", dash: "8 4", max: 6000, axisX: 218, digits: 0, end: "Tests", legend: "Testdefinitionen (it/test)" },
  { key: "commits", color: "#14795a", dash: "1.5 4.5", max: 3000, axisX: 156, digits: 0, end: "Commits", legend: "Commits kumuliert" },
  { key: "complexPerThousand", color: "#b42318", dash: "5 2 1 2", max: 25, axisX: 94, digits: 1, end: "je 1.000 Fkt.", legend: "Komplexe Funktionen je 1.000 (zykl. > 15)" },
];

/** Events dated from the commit history (see docs/PROJEKTBERICHT.md): f feature, r refactoring, q quality tooling. */
const EVENTS = [
  { day: "2025-12-16", text: "16.12. Sandbox-Runner", kind: "f" },
  { day: "2026-01-05", text: "05.01. Serial Plotter", kind: "f" },
  { day: "2026-01-15", text: "15.01. I/O Registry", kind: "f" },
  { day: "2026-01-19", text: "19.01. Output-Tabs", kind: "f" },
  { day: "2026-01-29", text: "29.01. Debug-Konsole", kind: "f" },
  { day: "2026-02-16", text: "16.–22.02. Refactoring", kind: "r" },
  { day: "2026-03-23", text: "23.03. Sonar, Knip, ESLint + Refactoring", kind: "q" },
  { day: "2026-04-02", text: "02.04. postMessage-API", kind: "f" },
  { day: "2026-05-12", text: "12.05. Knip integriert", kind: "q" },
  { day: "2026-09-02", text: "02.–06.09. Refactoring", kind: "r" },
  { day: "2026-09-07", text: "07.09. Repo-Beispiele", kind: "f" },
  { day: "2026-09-09", text: "09.09. Tutor", kind: "f" },
  { day: "2026-09-29", text: "29.09. Knip-Gate Nullbasis", kind: "q" },
  { day: "2026-10-19", text: "19.10. Browser-Emulation", kind: "f" },
  { day: "2026-10-23", text: "23.10. ATtiny85", kind: "f" },
  { day: "2026-12-01", text: "01.12. Refactoring", kind: "r" },
  { day: "2026-12-10", text: "10.–12.12. Audit + Refactoring", kind: "q" },
  { day: "2026-12-16", text: "16.12. Aktivitätsdiagramm", kind: "f" },
  { day: "2026-12-20", text: "20.12. UI-Refactoring", kind: "r" },
  { day: "2026-12-23", text: "23.12. Komplexitäts-Gate + Refactoring", kind: "q" },
];

const NOTES = [
  "Methode: Messpunkt = letzter Commit (Commit-Datum) bis 23:59 UTC des Stichtags; Werte aus dem jeweiligen Git-Snapshot. Linien verbinden nur die Messpunkte (Kreise).",
  "LOC: Dateien im Sonar-Quellbereich; Leer-/Kommentarzeilen ausgenommen. Sprachparser weichen von Sonars ncloc im Detail ab.",
  "Tests: statische it(/test(-Aufrufe in *.test.*/*.spec.* (Vitest, Playwright); .each zählt einmal. Commits: alle Vorfahren von {end} bis zum Stichtag.",
  "Komplexität: TS/TSX-Funktionen mit zyklomatischer Komplexität > 15 je 1.000 TS/TSX-Funktionen (ESLint-Regel complexity); nicht Sonars Cognitive Complexity.",
  "Refactoring: Häufung von refactor-Commits bzw. nummerierte Serie. Erzeugt mit scripts/project-history.mjs.",
];

const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const DAY_MS = 86_400_000;

const fixed = (value) => value.toFixed(1);
const german = (value, digits = 0) =>
  value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const escapeXml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const utcDay = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
const dayMonth = (time) => {
  const date = new Date(time);
  return `${String(date.getUTCDate()).padStart(2, "0")}.${String(date.getUTCMonth() + 1).padStart(2, "0")}.`;
};
const longDate = (time) => new Date(time).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function scales(history) {
  const start = utcDay(new Date(history.first));
  const end = utcDay(new Date(history.last));
  const x = (time) => PLOT_LEFT + ((time - start) / (end - start)) * (PLOT_RIGHT - PLOT_LEFT);
  return { start, end, x, xDay: (day) => x(Date.parse(`${day}T00:00:00Z`)) };
}

// ---- Event labels: rows above the plot, no box overlaps a box or a leader line ----

function anchorBox(event, anchor) {
  event.anchor = anchor;
  event.left = anchor === "left" ? event.x : event.x - event.width;
  event.right = event.left + event.width;
}

function sharesRow(event, other) {
  return !(event.right + BOX_GAP <= other.left || other.right + BOX_GAP <= event.left);
}

function crossesBox(leaderX, box) {
  return box.left - LEADER_MARGIN <= leaderX && leaderX <= box.right + LEADER_MARGIN;
}

function fits(event, row, placed) {
  if (event.left < PLOT_LEFT - 60 || event.right > WIDTH - 8) return false;
  return placed.every((other) => {
    if (other.row === row) return !sharesRow(event, other);
    if (other.row < row) return !crossesBox(event.x, other);
    return !crossesBox(other.x, event);
  });
}

function placeFrom(events, index, placed, rows, budget) {
  budget.left--;
  if (budget.left < 0) return false;
  if (index === events.length) return true;
  const event = events[index];
  for (let row = rows - 1; row >= 0; row--) {
    for (const anchor of ["left", "right"]) {
      anchorBox(event, anchor);
      if (fits(event, row, placed)) {
        event.row = row;
        placed.push(event);
        if (placeFrom(events, index + 1, placed, rows, budget)) return true;
        placed.pop();
      }
    }
  }
  return false;
}

function placeEvents(scale) {
  const events = EVENTS.map((event) => ({ ...event, x: scale.xDay(event.day), width: event.text.length * 5.5 + 10 }));
  for (let rows = 4; rows <= 14; rows++) {
    if (placeFrom(events, 0, [], rows, { left: 3_000_000 })) return { events, rows: Math.max(...events.map((event) => event.row)) + 1 };
  }
  throw new Error("The event labels do not fit above the plot");
}

// ---- Drawing ----

function dashAttribute(dash) {
  return dash ? ` stroke-dasharray="${dash}"` : "";
}

function drawHeader(out, history, rowCount) {
  out.push(
    '<text x="24" y="30" font-size="21" font-weight="700">UnoSim: Entwicklung über die gesamte Projektlaufzeit</text>',
    `<text x="24" y="50" font-size="12" fill="${MUTED}">${longDate(history.first)} bis ${longDate(history.last)} (erster Commit bis ${history.end}) · ${rowCount} Messstichtage · jede Reihe mit eigener Y-Achse links</text>`,
  );
  let x = 24;
  for (const series of SERIES) {
    out.push(
      `<line x1="${x}" y1="74" x2="${x + 30}" y2="74" stroke="${series.color}" stroke-width="2.6" stroke-linecap="round"${dashAttribute(series.dash)}/>`,
      `<circle cx="${x + 15}" cy="74" r="2.6" fill="#fff" stroke="${series.color}" stroke-width="1.6"/>`,
      `<text x="${x + 36}" y="78" font-size="11.5" font-weight="700" fill="${series.color}">${series.legend}</text>`,
    );
    x += 36 + series.legend.length * 6.1 + 20;
  }
  out.push(
    `<path d="M24 90 l6 0 l-3 6 z" fill="${INK}"/><text x="35" y="98" font-size="11.5">Feature</text>`,
    `<path d="M96 93 l3.5 -3.5 l3.5 3.5 l-3.5 3.5 z" fill="#fff" stroke="${INK}" stroke-width="1.3"/><text x="110" y="98" font-size="11.5">Refactoring</text>`,
    `<rect x="194" y="89.5" width="7" height="7" fill="${INK}"/><text x="207" y="98" font-size="11.5">Qualitäts-Tooling (Sonar, Knip, Gates)</text>`,
  );
}

function eventMarker(event, plotTop) {
  const x = event.x;
  if (event.kind === "q") return `<rect x="${fixed(x - 3.5)}" y="${plotTop - 9}" width="7" height="7" fill="${INK}"/>`;
  if (event.kind === "f") return `<path d="M${fixed(x - 3.5)} ${plotTop - 8} h7 l-3.5 7 z" fill="${INK}"/>`;
  return `<path d="M${fixed(x)} ${plotTop - 9} l3.8 3.8 l-3.8 3.8 l-3.8 -3.8 z" fill="#fff" stroke="${INK}" stroke-width="1.3"/>`;
}

function drawEvents(out, events, plotTop) {
  out.push('<g id="events" font-size="10.5">');
  for (const event of events) {
    const y = plotTop - 14 - (event.row + 1) * ROW_PITCH + 3;
    const refactoring = event.kind === "r";
    out.push(
      `<rect x="${fixed(event.left)}" y="${fixed(y)}" width="${fixed(event.width)}" height="${BOX_HEIGHT}" rx="2.5" fill="${refactoring ? "#eef0f3" : "#fff"}" stroke="${INK}" stroke-width="${event.kind === "q" ? 1.6 : 1}"${dashAttribute(refactoring ? "3 2" : "")}/>`,
      `<text x="${fixed(event.left + 5)}" y="${fixed(y + 11)}" font-weight="600">${escapeXml(event.text)}</text>`,
      `<line x1="${fixed(event.x)}" y1="${fixed(y + BOX_HEIGHT)}" x2="${fixed(event.x)}" y2="${plotTop - 8}" stroke="#b4bcc6" stroke-width="0.7"/>`,
      eventMarker(event, plotTop),
    );
  }
  out.push("</g>");
}

function drawPauses(out, history, scale, plotTop) {
  for (const pause of history.pauses) {
    const lastDay = utcDay(new Date(pause.last));
    const nextDay = utcDay(new Date(pause.next));
    const left = scale.x(lastDay + DAY_MS);
    const right = scale.x(nextDay);
    const middle = fixed((left + right) / 2);
    out.push(
      `<rect x="${fixed(left)}" y="${plotTop}" width="${fixed(right - left)}" height="${PLOT_HEIGHT}" fill="#eef1f5"/>`,
      `<text x="${middle}" y="${plotTop + 20}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${MUTED}">Keine Commits ${dayMonth(lastDay + DAY_MS)}–${dayMonth(nextDay - DAY_MS)}</text>`,
      `<text x="${middle}" y="${plotTop + 35}" text-anchor="middle" font-size="10.5" fill="${MUTED}">${Math.round((nextDay - lastDay) / DAY_MS)} Tage zwischen letztem und nächstem Commit</text>`,
    );
  }
}

function drawTimeAxis(out, scale, plotTop, plotBottom) {
  const years = new Map();
  let month = new Date(scale.start);
  month = Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1);
  while (month < scale.end) {
    const date = new Date(month);
    const next = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
    const from = Math.max(month, scale.start);
    const to = Math.min(next, scale.end);
    if (month >= scale.start) out.push(`<line x1="${fixed(scale.x(month))}" y1="${plotBottom}" x2="${fixed(scale.x(month))}" y2="${plotBottom + 5}" stroke="#7b8794"/>`);
    out.push(`<text x="${fixed((scale.x(from) + scale.x(to)) / 2)}" y="${plotBottom + 18}" text-anchor="middle" font-size="11">${MONTHS[date.getUTCMonth()]}</text>`);
    const span = years.get(date.getUTCFullYear()) ?? { from, to };
    years.set(date.getUTCFullYear(), { from: Math.min(span.from, from), to: Math.max(span.to, to) });
    month = next;
  }
  for (const [year, span] of years) {
    out.push(`<text x="${fixed((scale.x(span.from) + scale.x(span.to)) / 2)}" y="${plotBottom + 33}" text-anchor="middle" font-size="11" font-weight="700" fill="${MUTED}">${year}</text>`);
  }
  for (let i = 0; i <= 5; i++) {
    const y = fixed(plotTop + (PLOT_HEIGHT * i) / 5);
    out.push(`<line x1="${PLOT_LEFT}" y1="${y}" x2="${PLOT_RIGHT}" y2="${y}" stroke="#e3e7ec" stroke-width="1"/>`);
  }
  out.push(
    `<line x1="${PLOT_LEFT}" y1="${plotBottom}" x2="${PLOT_RIGHT}" y2="${plotBottom}" stroke="#7b8794"/>`,
    `<line x1="${PLOT_RIGHT}" y1="${plotTop}" x2="${PLOT_RIGHT}" y2="${plotBottom}" stroke="#e3e7ec"/>`,
  );
}

function drawValueAxes(out, plotTop, plotBottom) {
  for (const series of SERIES) {
    out.push(`<line x1="${series.axisX}" y1="${plotTop}" x2="${series.axisX}" y2="${plotBottom}" stroke="${series.color}" stroke-width="2"/>`);
    for (let i = 0; i <= 5; i++) {
      const y = fixed(plotBottom - (PLOT_HEIGHT * i) / 5);
      out.push(
        `<line x1="${series.axisX - 5}" y1="${y}" x2="${series.axisX}" y2="${y}" stroke="${series.color}" stroke-width="1.5"/>`,
        `<text x="${series.axisX - 8}" y="${fixed(Number(y) + 3.7)}" text-anchor="end" font-size="10.5" font-weight="600" fill="${series.color}">${german((series.max * i) / 5)}</text>`,
      );
    }
  }
}

function drawSeries(out, rows, scale, plotBottom) {
  const y = (series, row) => fixed(plotBottom - (row[series.key] / series.max) * PLOT_HEIGHT);
  for (const series of SERIES) {
    const points = rows.map((row) => `${fixed(scale.xDay(row.day))},${y(series, row)}`).join(" ");
    out.push(`<polyline points="${points}" fill="none" stroke="${series.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"${dashAttribute(series.dash)}/>`);
  }
  for (const series of SERIES) {
    for (const row of rows) {
      out.push(`<circle cx="${fixed(scale.xDay(row.day))}" cy="${y(series, row)}" r="2.2" fill="#fff" stroke="${series.color}" stroke-width="1.5"/>`);
    }
  }
}

/** Final values right of the plot, pushed apart where they would overlap. */
function drawEndLabels(out, rows, plotBottom) {
  const last = rows.at(-1);
  const labels = SERIES.map((series) => ({ series, y: plotBottom - (last[series.key] / series.max) * PLOT_HEIGHT }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 15);
  for (const { series, y } of labels) {
    out.push(`<text x="${PLOT_RIGHT + 8}" y="${fixed(y + 4)}" font-size="11" font-weight="700" fill="${series.color}">${german(last[series.key], series.digits)} ${series.end}</text>`);
  }
}

function description(history) {
  const first = history.rows[0];
  const last = history.rows.at(-1);
  const peak = history.rows.reduce((top, row) => (row.complexPerThousand > top.complexPerThousand ? row : top));
  const pauses = history.pauses.map((pause) => `zwischen dem ${longDate(utcDay(new Date(pause.last)) + DAY_MS)} und dem ${longDate(utcDay(new Date(pause.next)) - DAY_MS)}`);
  const from = (key, digits = 0) => `${german(first[key], digits)} auf ${german(last[key], digits)}`;
  const pauseText = pauses.length ? ` Keine Commits ${pauses.join(", ")}; alle Reihen bleiben dort konstant.` : "";
  return `Liniendiagramm über den gesamten Git-Zeitraum vom ${longDate(history.first)} bis ${longDate(history.last)} (${history.end}) mit gemeinsamer Zeitachse und vier getrennt skalierten Y-Achsen: Codezeilen-Proxy im Sonar-Quellbereich (${from("loc")}), statische Testdefinitionen (${from("tests")}), kumulierte Commits (${from("commits")}) und TS/TSX-Funktionen mit zyklomatischer Komplexität über 15 je 1.000 Funktionen (${from("complexPerThousand", 1)}, Höchststand ${german(peak.complexPerThousand, 1)} am ${dayMonth(Date.parse(peak.day))}). Oberhalb des Plots stehen Feature-, Refactoring- und Tooling-Ereignisse.${pauseText}`;
}

export function renderHistoryChart(history) {
  const scale = scales(history);
  const { events, rows } = placeEvents(scale);
  const plotTop = BAND_TOP + rows * ROW_PITCH + 14;
  const plotBottom = plotTop + PLOT_HEIGHT;
  const notesTop = plotBottom + 56;
  const height = notesTop + NOTES.length * 15 + 6;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-labelledby="t d">`,
    '<title id="t">UnoSim: Quellcode, Tests, Commits und Komplexität über die Projektlaufzeit</title>',
    `<desc id="d">${escapeXml(description(history))}</desc>`,
    `<rect width="${WIDTH}" height="${height}" fill="#fff"/>`,
    '<g font-family="Arial, Helvetica, sans-serif" fill="#1f2933">',
  ];
  drawHeader(out, history, history.rows.length);
  drawEvents(out, events, plotTop);
  drawPauses(out, history, scale, plotTop);
  drawTimeAxis(out, scale, plotTop, plotBottom);
  drawValueAxes(out, plotTop, plotBottom);
  drawSeries(out, history.rows, scale, plotBottom);
  drawEndLabels(out, history.rows, plotBottom);
  NOTES.forEach((note, i) => {
    out.push(`<text x="24" y="${notesTop + i * 15}" font-size="10.5" fill="${MUTED}">${escapeXml(note.replace("{end}", history.end))}</text>`);
  });
  out.push("</g>", "</svg>");
  return out.join("\n") + "\n";
}
