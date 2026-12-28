// Boots the "Try a sample case" control, the timeline it renders into, and the
// language toggle (Task 7, Task 8). Runs before the chat's own assistant mount
// (site.js) and does not depend on it: the timeline works with the model entirely off
// (CHHUTTI_SPEC.md v1.5 S3.9, Task 7, Step 4). The chat's own real compute_turn calls
// (site-actions.js) render into the same #timeline element, from the same real
// result -- the timeline is the one place a verdict is ever shown, whether it came
// from a sample case or a live question.

import { computeTurn } from "./compute-turn.js";
import { listSampleCases, mockConfirm, mockFetchStatus } from "./mock-cases.js";
import { renderTimeline } from "./timeline.js";
import { getLocale, onLocaleChange, wireLocaleToggle } from "./i18n.js";
import { UI_STRINGS, translationsReviewStatus } from "./translations.js";

let lastShown = null; // {claimNo, result}: redrawn on a locale change, without asking again.
let busy = false; // One question at a time, so a slow live answer never overwrites a newer one.

/**
 * Show one verdict in the timeline.
 *
 * :param claimNo: The claim number.
 * :param result: computeTurn's return value.
 */
async function show(claimNo, result) {
  lastShown = { claimNo, result };
  await renderTimeline(document.querySelector("#timeline"), result, { claimNo, isSample: true });
}

/**
 * Run one question with both buttons disabled until it finishes.
 *
 * :param question: An async function to run.
 */
async function whileBusy(question) {
  if (busy) return;
  busy = true;
  const buttons = document.querySelectorAll("#try-sample-case, #ask-desks-live");
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await question();
  } finally {
    busy = false;
    buttons.forEach((button) => { button.disabled = false; });
  }
}

/**
 * Ask both desks for real: the consent step, then one bridge call to each desk's own
 * site. No AI model is involved, so this works for a visitor with no key.
 *
 * :param claimNo: The claim number to ask both desks about.
 */
async function askDesksLive(claimNo) {
  const status = document.querySelector("#sample-case-status");
  status.textContent = UI_STRINGS[getLocale()].liveLoading;
  try {
    const result = await computeTurn(claimNo);
    await show(claimNo, result);
    const strings = UI_STRINGS[getLocale()];
    const bothAnswered = result.hospitalSilent === false && result.insurerSilent === false;
    status.textContent = bothAnswered ? strings.liveAnswered : "";
  } catch (error) {
    status.textContent = `Could not ask about ${claimNo}: ${error.message}`;
  }
}

async function runSampleCase(claimNo) {
  const status = document.querySelector("#sample-case-status");
  if (status) status.textContent = UI_STRINGS[getLocale()].sampleCaseLoading(claimNo);
  try {
    const result = await computeTurn(claimNo, { confirm: mockConfirm, fetchStatus: mockFetchStatus });
    await show(claimNo, result);
    if (status) status.textContent = "";
  } catch (error) {
    if (status) status.textContent = `Could not load ${claimNo}: ${error.message}`;
  }
}

/**
 * Apply the current locale's strings to every static piece of copy on the page that
 * isn't inside the timeline (that part re-renders itself). Called once at boot and
 * again every time the toggle changes locale.
 */
function applyStaticStrings(locale) {
  const strings = UI_STRINGS[locale];
  const tagline = document.querySelector("#page-tagline");
  if (tagline) tagline.textContent = strings.pageTagline;
  const sampleLabel = document.querySelector("#sample-case-label");
  if (sampleLabel) sampleLabel.textContent = strings.sampleCasePickerLabel;
  const sampleButton = document.querySelector("#try-sample-case");
  if (sampleButton) sampleButton.textContent = strings.sampleCaseButton;
  const liveButton = document.querySelector("#ask-desks-live");
  if (liveButton) liveButton.textContent = strings.liveButton;
  const assistantHeading = document.querySelector("#assistant-heading");
  if (assistantHeading) assistantHeading.textContent = strings.assistantHeading;
  const notice = document.querySelector("#translation-draft-notice");
  if (notice) {
    notice.hidden = locale === "en";
    notice.textContent = locale === "en" ? "" : translationsReviewStatus;
  }
}

function wireLanguageToggle() {
  const select = document.querySelector("#language-select");
  if (!select) return;
  wireLocaleToggle(select);
  applyStaticStrings(getLocale());
  onLocaleChange((locale) => {
    applyStaticStrings(locale);
    document.querySelector("#sample-case-status").textContent = "";
    if (lastShown) show(lastShown.claimNo, lastShown.result);
  });
}

async function boot() {
  wireLanguageToggle();

  const picker = document.querySelector("#sample-case-picker");
  const button = document.querySelector("#try-sample-case");
  const liveButton = document.querySelector("#ask-desks-live");
  if (picker) {
    try {
      const claims = await listSampleCases();
      picker.replaceChildren(...claims.map((claimNo) => {
        const option = document.createElement("option");
        option.value = claimNo;
        option.textContent = claimNo;
        return option;
      }));
    } catch (error) {
      if (button) button.disabled = true;
      if (liveButton) liveButton.disabled = true;
      console.error("Could not list sample cases", error);
    }
  }
  if (button && picker) {
    button.addEventListener("click", () => whileBusy(() => runSampleCase(picker.value)));
  }
  if (liveButton && picker) {
    liveButton.addEventListener("click", () => whileBusy(() => askDesksLive(picker.value)));
  }

  // ?mock=1&case=CH-1001 auto-runs a sample case with no interaction -- this is what
  // Task 7's Step 4 check opens with the model and both desk origins blocked.
  const params = new URLSearchParams(location.search);
  if (params.get("mock") === "1") {
    const claimNo = params.get("case") || (await listSampleCases())[0];
    if (picker) picker.value = claimNo;
    await runSampleCase(claimNo);
  }
}

boot();
