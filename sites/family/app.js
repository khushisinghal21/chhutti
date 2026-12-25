// Boots the "Try a sample case" control and the timeline it renders into. Runs before
// the chat's own assistant mount (site.js) and does not depend on it: the timeline
// works with the model entirely off (CHHUTTI_SPEC.md v1.5 S3.9, Task 7, Step 4). The
// chat's own real compute_turn calls (site-actions.js) render into the same
// #timeline element, from the same real result -- the timeline is the one place a
// verdict is ever shown, whether it came from a sample case or a live question.

import { computeTurn } from "./compute-turn.js";
import { listSampleCases, mockConfirm, mockFetchStatus } from "./mock-cases.js";
import { renderTimeline } from "./timeline.js";

async function runSampleCase(claimNo) {
  const timeline = document.querySelector("#timeline");
  const status = document.querySelector("#sample-case-status");
  if (status) status.textContent = `Loading ${claimNo}...`;
  try {
    const result = await computeTurn(claimNo, { confirm: mockConfirm, fetchStatus: mockFetchStatus });
    await renderTimeline(timeline, result, { claimNo, isSample: true });
    if (status) status.textContent = "";
  } catch (error) {
    if (status) status.textContent = `Could not load ${claimNo}: ${error.message}`;
  }
}

async function boot() {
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
