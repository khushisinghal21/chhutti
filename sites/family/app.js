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

let lastSampleCase = null; // Re-rendered on a locale change so the toggle is immediate.

async function runSampleCase(claimNo) {
  lastSampleCase = claimNo;
  const timeline = document.querySelector("#timeline");
  const status = document.querySelector("#sample-case-status");
  if (status) status.textContent = UI_STRINGS[getLocale()].sampleCaseLoading(claimNo);
  try {
    const result = await computeTurn(claimNo, { confirm: mockConfirm, fetchStatus: mockFetchStatus });
    await renderTimeline(timeline, result, { claimNo, isSample: true });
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
    if (lastSampleCase) runSampleCase(lastSampleCase);
  });
}

async function boot() {
  wireLanguageToggle();

  const picker = document.querySelector("#sample-case-picker");
  const button = document.querySelector("#try-sample-case");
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
      console.error("Could not list sample cases", error);
    }
  }
  if (button && picker) {
    button.addEventListener("click", () => runSampleCase(picker.value));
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
