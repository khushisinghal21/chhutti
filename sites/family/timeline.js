// Renders one big line, a clock, the reasons, and a sources panel -- entirely from
// decideTurn's (and computeTurn's) own return value. No model output anywhere in this
// file (CHHUTTI_SPEC.md v1.5 S3.4, Task 7, Step 2): in English, `because`, `missing`
// and `askWhom` are rendered verbatim, as the referee wrote them, never paraphrased or
// regenerated here. In Hindi and Hinglish (Task 8), they are reconstructed from the
// same result by translations.js's localizeBecause/localizeDeclined/localizeUnreadable
// -- dispatching on `ruleId` (or, for computeTurn's own two non-referee outcomes,
// `turn`), never retranslating the English sentence word for word. The chat may say
// the same thing in its own words; this is the version that cannot drift from what the
// referee actually decided.

import { getLocale } from "./i18n.js";
import { UI_STRINGS, clockSentence, localizeBecause, localizeDeclined, localizeUnreadable } from "./translations.js";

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

function formatWireTime(locale, value, strings) {
  if (value === "" || value === null || value === undefined) {
    return strings.fieldNotYet;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const localeTag = locale === "en" ? undefined : "hi-IN";
  return date.toLocaleString(localeTag, {
    dateStyle: "medium",
    timeStyle: "short",
  });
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

function renderSourceFields(locale, fields, labels, said, strings) {
  const list = el("dl", { class: "source-fields" });
  if (!said) {
    list.append(el("dd", { text: strings.sourceNoAnswer }));
    return list;
  }
  const waitingForLabels = {
    none: strings.waitingForNone,
    hospital_document: strings.waitingForHospitalDocument,
    insurer_response: strings.waitingForInsurerResponse,
    family_document: strings.waitingForFamilyDocument,
  };
  for (const field of fields) {
    const label = labels[field];
    if (!label) continue;
    const value = field === "waiting_for" ? waitingForLabels[said[field]] ?? said[field] : formatWireTime(locale, said[field], strings);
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
 * because/missing/askWhom for this result, in this locale. English passes
 * decideTurn's/computeTurn's own fields straight through. Hindi and Hinglish
 * reconstruct them via translations.js, dispatching on `ruleId` when present
 * (every decideTurn outcome has one) or, for computeTurn's own declined/unreadable
 * outcomes (neither reaches decideTurn, so neither has a ruleId), on `turn` and the
 * silent flags instead.
 */
function localizeResultText(locale, result) {
  if (result.ruleId) {
    return localizeBecause(locale, result, {
      hospitalSilent: result.hospitalSilent,
      insurerSilent: result.insurerSilent,
      sources: result.sources,
    });
  }
  if (result.turn === "declined") {
    return localizeDeclined(locale);
  }
  if (result.turn === "unclear") {
    const sides = ["hospital", "insurer"].filter((side) => result[`${side}Silent`] === false);
    if (sides.length) return localizeUnreadable(locale, sides);
  }
  return { because: result.because, missing: result.missing, askWhom: result.askWhom };
}

/**
 * Render the timeline into `container`, entirely from `result` (computeTurn's or
 * decideTurn's return shape) -- no model call happens in this function.
 *
 * :param container: The DOM element to render into. Its previous contents are replaced.
 * :param result: {ruleId?, stage, turn, clock, disagreement, because, missing, askWhom,
 *   hospitalSilent?, insurerSilent?, sources?}.
 * :param options.claimNo: Shown in the heading.
 * :param options.isSample: When true, labels the result as sample data (spec S3.9) --
 *   never presented as live.
 * :param options.locale: One of translations.js's LOCALES. Defaults to the current
 *   locale from i18n.js, so most callers never need to pass this explicitly.
 */
export async function renderTimeline(container, result, { claimNo, isSample = false, locale = getLocale() } = {}) {
  const strings = UI_STRINGS[locale] || UI_STRINGS.en;
  container.replaceChildren();
  container.hidden = false;

  if (isSample) {
    container.append(el("p", { class: "timeline-sample-note", text: strings.timelineSampleNote }));
  }

  container.append(el("p", { class: "timeline-claim", text: `${strings.timelineClaimPrefix} ${claimNo}` }));
  container.append(el("h2", { class: "timeline-headline", text: strings.headlines[result.turn] || `Turn: ${result.turn}` }));

  const clockText = clockSentence(locale, result.clock);
  if (clockText) {
    container.append(el("p", { class: `timeline-clock${result.clock.breached ? " breached" : ""}`, text: clockText }));
  }

  const text = localizeResultText(locale, result);

  const reasons = el("ul", { class: "timeline-because" });
  for (const sentence of text.because || []) {
    reasons.append(el("li", { text: sentence }));
  }
  container.append(reasons);

  if (result.turn === "unclear" || result.turn === "declined") {
    if (text.missing) {
      container.append(el("p", { class: "timeline-missing" }, [el("strong", { text: strings.timelineMissingLabel }), document.createTextNode(text.missing)]));
    }
    if (text.askWhom) {
      container.append(el("p", { class: "timeline-ask-whom" }, [el("strong", { text: strings.timelineAskLabel }), document.createTextNode(text.askWhom)]));
    }
  }

  if (result.sources && result.sources.length) {
    const details = el("details", { class: "timeline-sources" });
    details.append(el("summary", { text: strings.timelineSourcesSummary }));
    const citation = await ruleCitationFor(result.clock?.name);
    if (citation) {
      details.append(el("p", { class: "timeline-rule", text: citation }));
    }
    for (const source of result.sources) {
      const who = source.who === "hospital" ? strings.hospitalDeskName : strings.insurerDeskName;
      const block = el("div", { class: "timeline-source" });
      block.append(el("h3", { text: who }));
      block.append(el("p", { class: "timeline-asked-at", text: strings.timelineAskedAt(formatWireTime(locale, source.askedAt, strings)) }));
      const fields = source.who === "hospital" ? Object.keys(strings.hospitalFieldLabels) : Object.keys(strings.insurerFieldLabels);
      const labels = source.who === "hospital" ? strings.hospitalFieldLabels : strings.insurerFieldLabels;
      block.append(renderSourceFields(locale, fields, labels, source.said, strings));
      details.append(block);
    }
    container.append(details);
  }
}
