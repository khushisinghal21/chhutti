// Renders a complaint draft (complaint.js's output) as a copy-to-clipboard view --
// never a send button, since Chhutti has no send action anywhere (plan Task 10 Step 2;
// CHHUTTI_SPEC.md v1.5 S3.3, S6). The family reads the draft, copies it, and sends it
// themselves from their own email or portal.

import { getLocale } from "./i18n.js";
import { UI_STRINGS } from "./translations.js";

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
 * Render a complaint draft into `container`: the draft text in a read-only `<pre>`, a
 * Copy button (Clipboard API), and the note explaining nothing has been sent. No send
 * button exists in this function or anywhere else in this site.
 *
 * :param container: The DOM element to render into. Its previous contents are replaced.
 * :param result: complaint.js's buildComplaint() return value: {ok, draft, note} on
 *   success, or {ok: false, reason} when the window hasn't passed yet.
 * :param options.locale: One of translations.js's LOCALES. Defaults to the current
 *   locale from i18n.js.
 */
export function renderComplaintDraft(container, result, { locale = getLocale() } = {}) {
  const strings = UI_STRINGS[locale] || UI_STRINGS.en;
  container.replaceChildren();
  container.hidden = false;

  if (!result.ok) {
    container.append(el("p", { class: "complaint-refused", text: result.reason }));
    return;
  }

  container.append(el("h3", { class: "complaint-heading", text: strings.complaintHeading }));
  const pre = el("pre", { class: "complaint-text", text: result.draft });
  container.append(pre);

  const status = el("span", { class: "complaint-copy-status", role: "status" });
  const copyButton = el("button", { type: "button", class: "complaint-copy-button", text: strings.complaintCopyButton });
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(result.draft);
      status.textContent = strings.complaintCopiedStatus;
    } catch (error) {
      status.textContent = `${error.message}`;
    }
  });
  container.append(el("div", { class: "complaint-actions" }, [copyButton, status]));

  container.append(el("p", { class: "complaint-note", text: result.note }));
}
