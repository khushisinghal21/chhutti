// Renders /evidence from data/eval-results.json (a committed copy of eval/results.json
// -- scripts/copy-eval-results.mjs, same reason scripts/copy-referee.mjs exists: this
// file is outside sites/family, and Vercel only publishes that). Plain DOM/SVG, no
// library, no model call -- this page reads a static file and draws it.
//
// Status colors (correct/wrong-blame/unclear) follow the dataviz skill's own
// pre-validated status palette (good #0ca30c, warning #fab219, critical #d03b3b),
// always paired with a visible text label -- per that palette's own documented
// mitigation for its sub-3:1 contrast on a light surface, color never carries
// meaning alone anywhere on this page.

const ARM_NAMES = {
  A: "A — AI, insurer-only",
  B: "B — AI, hospital-only",
  C: "C — Chhutti (decideTurn)",
  D: "D — AI, both sides, no referee",
};

const ARM_ORDER = ["A", "B", "C", "D"];
// Wrong-blame first in every bar and every table row (plan Task 12 Step 6).
const BUCKET_ORDER = ["blamed_wrong_side", "correct", "said_unclear"];
const BUCKET_LABELS = {
  blamed_wrong_side: "Blamed the wrong side",
  correct: "Correct",
  said_unclear: "Said unclear",
};
const BUCKET_COLOR_VARS = {
  blamed_wrong_side: "--chart-critical",
  correct: "--chart-good",
  said_unclear: "--chart-warning",
};

function el(tag, attrs = {}, children = []) {
  const node = document.createElementNS(
    tag === "svg" || tag === "rect" || tag === "text" || tag === "g" || tag === "title" ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml",
    tag
  );
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.setAttribute("class", value);
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child) node.append(child);
  }
  return node;
}

function htmlEl(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child) node.append(child);
  }
  return node;
}

async function loadResults() {
  const response = await fetch(new URL("./data/eval-results.json", import.meta.url), { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`data/eval-results.json is unavailable: HTTP ${response.status}.`);
  }
  return response.json();
}

/**
 * Build one arm's row as an inline SVG group: a legend-colored stacked bar for a
 * "run" arm, or a dashed placeholder for "not_run" -- never a fabricated bar.
 */
function buildArmRow(arm, armResult, totalCases, y, rowHeight, barWidth) {
  const group = el("g", { role: "img", "aria-label": `${ARM_NAMES[arm]}: ${armResult.status === "run" ? JSON.stringify(armResult.all) : "not run"}` });
  const barHeight = 22;
  const barY = y + (rowHeight - barHeight) / 2;

  group.append(el("text", { x: 0, y: y + rowHeight / 2 + 4, class: "evidence-row-label", text: ARM_NAMES[arm] }));

  const barX = 190;
  if (armResult.status !== "run") {
    group.append(
      el("rect", {
        x: barX, y: barY, width: barWidth, height: barHeight, rx: 4,
        fill: "none", stroke: "currentColor", class: "evidence-bar-notrun", "stroke-dasharray": "5 4",
      })
    );
    group.append(
      el("text", { x: barX + barWidth + 10, y: y + rowHeight / 2 + 4, class: "evidence-notrun-label", text: "Not run — needs a live model and an AI key" })
    );
    return group;
  }

  const scale = barWidth / totalCases;
  let cursor = barX;
  const GAP = 2;
  const nonZero = BUCKET_ORDER.filter((b) => armResult.all[b] > 0);
  for (const bucket of BUCKET_ORDER) {
    const count = armResult.all[bucket];
    if (count <= 0) continue;
    const segWidth = count * scale;
    const isFirst = bucket === nonZero[0];
    const isLast = bucket === nonZero[nonZero.length - 1];
    const w = Math.max(segWidth - (isFirst && isLast ? 0 : GAP / 2), 1);
    const rect = el("rect", {
      x: cursor, y: barY, width: w, height: barHeight, rx: 4,
      fill: `var(${BUCKET_COLOR_VARS[bucket]})`,
    });
    rect.append(el("title", { text: `${BUCKET_LABELS[bucket]}: ${count}/${armResult.cases_scored}` }));
    group.append(rect);
    // Direct label only when the segment is wide enough to hold it without clipping
    // (dataviz skill: "a label that won't fit doesn't get clipped -- measure first").
    if (segWidth >= 28) {
      group.append(el("text", { x: cursor + segWidth / 2, y: barY + barHeight / 2 + 4, class: "evidence-seg-label", "text-anchor": "middle", text: String(count) }));
    }
    cursor += segWidth;
  }
  return group;
}

function buildChart(results) {
  const rowHeight = 44;
  const barWidth = 420;
  const height = rowHeight * ARM_ORDER.length + 16;
  const svg = el("svg", { viewBox: `0 0 620 ${height}`, role: "img", "aria-label": "Correct, blamed the wrong side, and said unclear, by arm" });
  ARM_ORDER.forEach((arm, i) => {
    svg.append(buildArmRow(arm, results.arms[arm], results.cases_count, 8 + i * rowHeight, rowHeight, barWidth));
  });
  const figure = htmlEl("figure", { class: "evidence-figure" });
  figure.append(svg);

  const legend = htmlEl("ul", { class: "evidence-legend" });
  for (const bucket of BUCKET_ORDER) {
    legend.append(
      htmlEl("li", {}, [
        htmlEl("span", { class: "evidence-legend-swatch", style: `background: var(${BUCKET_COLOR_VARS[bucket]})` }),
        document.createTextNode(BUCKET_LABELS[bucket]),
      ])
    );
  }
  figure.append(legend);
  figure.append(htmlEl("figcaption", { text: "Each run arm's 30 cases, wrong-blame first; dashed bars are arms not yet run." }));
  return figure;
}

function buildTable(results) {
  const table = htmlEl("table", { class: "evidence-table" });
  const thead = htmlEl("thead", {}, [
    htmlEl("tr", {}, [
      htmlEl("th", { text: "Arm" }),
      ...BUCKET_ORDER.map((b) => htmlEl("th", { text: BUCKET_LABELS[b] })),
      htmlEl("th", { text: "Scored / total" }),
    ]),
  ]);
  table.append(thead);
  const tbody = htmlEl("tbody");
  for (const arm of ARM_ORDER) {
    const armResult = results.arms[arm];
    if (armResult.status !== "run") {
      tbody.append(
        htmlEl("tr", {}, [
          htmlEl("td", { text: ARM_NAMES[arm] }),
          htmlEl("td", { colspan: "3", text: "Not run — needs a live model and an AI key" }),
          htmlEl("td", { text: "—" }),
        ])
      );
      continue;
    }
    tbody.append(
      htmlEl("tr", {}, [
        htmlEl("td", { text: ARM_NAMES[arm] }),
        ...BUCKET_ORDER.map((b) => htmlEl("td", { text: String(armResult.all[b]) })),
        htmlEl("td", { text: `${armResult.cases_scored}/${results.cases_count}` }),
      ])
    );
  }
  table.append(tbody);
  return table;
}

function buildBlindSection(results) {
  const container = htmlEl("div");
  container.append(htmlEl("p", { text: results.blind_labelling_note }));
  if (results.blind_labelled_count > 0) {
    const table = htmlEl("table", { class: "evidence-table" });
    table.append(
      htmlEl("thead", {}, [
        htmlEl("tr", {}, [
          htmlEl("th", { text: "Arm" }),
          ...BUCKET_ORDER.map((b) => htmlEl("th", { text: BUCKET_LABELS[b] })),
        ]),
      ])
    );
    const tbody = htmlEl("tbody");
    for (const arm of ARM_ORDER) {
      const blind = results.arms[arm].blind_labelled;
      if (!blind) continue;
      tbody.append(
        htmlEl("tr", {}, [
          htmlEl("td", { text: ARM_NAMES[arm] }),
          ...BUCKET_ORDER.map((b) => htmlEl("td", { text: String(blind[b]) })),
        ])
      );
    }
    table.append(tbody);
    container.append(table);
  }
  return container;
}

function buildCasesList(results) {
  const list = htmlEl("ul", { class: "evidence-cases-list" });
  for (const c of results.per_case) {
    list.append(
      htmlEl("li", {}, [
        htmlEl("strong", { text: `${c.id}` }),
        document.createTextNode(` — ${c.correct.turn} (${c.correct.ruleId}). ${c.reason}`),
        c.tags.length ? htmlEl("span", { class: "evidence-case-tags", text: ` [${c.tags.join(", ")}]` }) : null,
      ])
    );
  }
  return list;
}

async function boot() {
  const main = document.querySelector("#evidence-main");
  let results;
  try {
    results = await loadResults();
  } catch (error) {
    main.append(htmlEl("p", { class: "evidence-error", text: `Could not load the evidence: ${error.message}` }));
    return;
  }

  document.querySelector("#blind-labelling-disclosure").replaceChildren(
    htmlEl("p", { class: "translation-draft-notice", text: results.blind_labelling_note })
  );

  document.querySelector("#evidence-chart").append(buildChart(results));

  const table = buildTable(results);
  document.querySelector("#evidence-table").append(table);
  document.querySelector("#evidence-table-toggle").addEventListener("click", (event) => {
    const tableContainer = document.querySelector("#evidence-table");
    const chart = document.querySelector("#evidence-chart");
    const showingTable = !tableContainer.hidden;
    tableContainer.hidden = showingTable;
    chart.hidden = !showingTable;
    event.target.textContent = showingTable ? "Show as a table" : "Show as a chart";
  });

  document.querySelector("#evidence-blind").append(buildBlindSection(results));
  document.querySelector("#evidence-cases").append(buildCasesList(results));
}

boot();
