// Renders one big line, a clock, the reasons, and a sources panel -- entirely from
// decideTurn's (and computeTurn's) own return value. No model output anywhere in this
// file (CHHUTTI_SPEC.md v1.5 S3.4, Task 7, Step 2): `because`, `missing` and `askWhom`
// are rendered verbatim, as the referee wrote them, never paraphrased or regenerated
// here. The chat may say the same thing in its own words; this is the version that
// cannot drift from what the referee actually decided, since it IS what the referee
// decided, unedited.

const HOSPITAL_FIELD_LABELS = {
  stage: "Stage",
  preauth_requested_at: "Pre-authorisation requested",
  discharge_request_sent_at: "Discharge request sent",
  released_at: "Patient released",
  waiting_for: "Waiting on",
};

const INSURER_FIELD_LABELS = {
  preauth_decided_at: "Pre-authorisation decided",
  discharge_request_received_at: "Discharge request received",
  discharge_authorized_at: "Discharge authorised",
  waiting_for: "Waiting on",
};

const WAITING_FOR_LABELS = {
  none: "nothing",
  hospital_document: "a document from the hospital",
  insurer_response: "a response from the insurer",
  family_document: "a document from the family",
};

const HEADLINES = {
  hospital: "It's the hospital's turn.",
  insurer: "It's the insurer's turn.",
  family: "It's the family's turn.",
  nobody: "This claim is cleared. Nobody needs to act.",
  unclear: "It isn't clear whose turn it is.",
  declined: "You chose not to contact the desks.",
};

let rulesPromise = null;

function loadRules() {
  if (!rulesPromise) {
    rulesPromise = fetch(new URL("./referee/rules/in.json", import.meta.url), { cache: "no-store" }).then((r) => {
      if (!r.ok) {
        rulesPromise = null;
        throw new Error(`referee/rules/in.json is unavailable: HTTP ${r.status}.`);
      }
      return r.json();
    });
  }
  return rulesPromise;
}

function formatWireTime(value) {
  if (value === "" || value === null || value === undefined) {
    return "not yet";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatMinutes(ms) {
  const minutes = Math.round(Math.abs(ms) / 60_000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function el(tag, attrs = {}, children = []) {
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

/**
 * Render the clock as one plain sentence -- never claiming a state the data doesn't
 * support (e.g. never says a clock "has not paused": CHHUTTI_SPEC.md v1.5 S3.4, rule 6).
 */
function clockSentence(clock) {
  if (!clock) return null;
  const name = clock.name === "pre-authorisation" ? "The one-hour pre-authorisation clock" : "The three-hour discharge clock";
  if (clock.startedAt === null) {
    return `${name} has not started yet.`;
  }
  if (clock.breached) {
    return `${name} ran out ${formatMinutes(clock.msLeft)} ago.`;
  }
  return `${name} has ${formatMinutes(clock.msLeft)} left.`;
}

function renderSourceFields(fields, labels, said) {
  const list = el("dl", { class: "source-fields" });
  if (!said) {
    list.append(el("dd", { text: "This desk did not answer." }));
    return list;
  }
  for (const field of fields) {
    const label = labels[field];
    if (!label) continue;
    const value = field === "waiting_for" ? WAITING_FOR_LABELS[said[field]] ?? said[field] : formatWireTime(said[field]);
    list.append(el("dt", { text: label }), el("dd", { text: value }));
  }
  return list;
}

async function ruleCitationFor(clockName) {
  if (!clockName) return null;
  try {
    const rules = await loadRules();
    const entry = clockName === "pre-authorisation" ? rules.rules.admission_preauth : rules.rules.discharge_authorization;
    const circular = entry.circular;
    return `${circular.title}, ${circular.chapter}, paragraph ${circular.paragraph}.`;
  } catch {
    return null; // The timeline still renders everything else without this.
  }
}

/**
 * Render the timeline into `container`, entirely from `result` (computeTurn's or
 * decideTurn's return shape) -- no model call happens in this function.
 *
 * :param container: The DOM element to render into. Its previous contents are replaced.
 * :param result: {stage, turn, clock, disagreement, because, missing, askWhom,
 *   hospitalSilent?, insurerSilent?, sources?}.
 * :param options.claimNo: Shown in the heading.
 * :param options.isSample: When true, labels the result as sample data (spec S3.9) --
 *   never presented as live.
 */
export async function renderTimeline(container, result, { claimNo, isSample = false } = {}) {
  container.replaceChildren();
  container.hidden = false;

  if (isSample) {
    container.append(
      el("p", { class: "timeline-sample-note", text: "Sample case. Times are set relative to now." })
    );
  }

  container.append(el("p", { class: "timeline-claim", text: `Claim ${claimNo}` }));
  container.append(el("h2", { class: "timeline-headline", text: HEADLINES[result.turn] || `Turn: ${result.turn}` }));

  const clockText = clockSentence(result.clock);
  if (clockText) {
    container.append(el("p", { class: `timeline-clock${result.clock.breached ? " breached" : ""}`, text: clockText }));
  }

  const reasons = el("ul", { class: "timeline-because" });
  for (const sentence of result.because || []) {
    reasons.append(el("li", { text: sentence }));
  }
  container.append(reasons);

  if (result.turn === "unclear" || result.turn === "declined") {
    if (result.missing) {
      container.append(el("p", { class: "timeline-missing" }, [el("strong", { text: "What's missing: " }), document.createTextNode(result.missing)]));
    }
    if (result.askWhom) {
      container.append(el("p", { class: "timeline-ask-whom" }, [el("strong", { text: "Ask: " }), document.createTextNode(result.askWhom)]));
    }
  }

  if (result.sources && result.sources.length) {
    const details = el("details", { class: "timeline-sources" });
    details.append(el("summary", { text: "Sources -- who said what, and when" }));
    const citation = await ruleCitationFor(result.clock?.name);
    if (citation) {
      details.append(el("p", { class: "timeline-rule", text: citation }));
    }
    for (const source of result.sources) {
      const who = source.who === "hospital" ? "Shanti Hospital desk" : "BharatInsure desk";
      const block = el("div", { class: "timeline-source" });
      block.append(el("h3", { text: who }));
      block.append(el("p", { class: "timeline-asked-at", text: `Asked at ${formatWireTime(source.askedAt)}` }));
      const fields = source.who === "hospital" ? Object.keys(HOSPITAL_FIELD_LABELS) : Object.keys(INSURER_FIELD_LABELS);
      const labels = source.who === "hospital" ? HOSPITAL_FIELD_LABELS : INSURER_FIELD_LABELS;
      block.append(renderSourceFields(fields, labels, source.said));
      details.append(block);
    }
    container.append(details);
  }
}
