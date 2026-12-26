// Builds the complaint draft text (plan Task 10; CHHUTTI_SPEC.md v1.5 S3.3, S6: no
// send action, ever -- this only produces text for the family to copy and send
// themselves). A pure function of its inputs: no fetch, no clock read, no model call.
//
// The circular's own wording (its title, chapter, paragraph number, the paragraph's
// text, and the breach consequence) is never re-typed into `rules/in.json`'s
// `complaint.en`/`complaint.hi` templates -- it is read from
// `rules.rules.discharge_authorization` (the exact same object `decideTurn` uses for
// its own clock) and spliced in as one citation block, via `{citation}`. A template
// that quoted the circular by hand would be a second, separately-maintained copy of
// that text, which is exactly what this task removes (see `complaint_note` in
// `rules/in.json`).

/**
 * Build the citation block: the circular's title, issuer, chapter and paragraph,
 * followed by its own paragraph text and the breach consequence, verbatim from
 * `rules`. Never hand-typed elsewhere.
 *
 * :param rule: `rules.rules.discharge_authorization`, as parsed from `rules/in.json`.
 * :return: One paragraph of citation text.
 */
function buildCitation(rule) {
  const { circular, text, breach_consequence: breachConsequence } = rule;
  const quote = breachConsequence ? `${text} ${breachConsequence}` : text;
  return `Under the ${circular.title} (${circular.issuer}, ${circular.chapter}, paragraph ${circular.paragraph}): "${quote}"`;
}

/**
 * Pick the complaint template for `locale`, falling back to English when that
 * locale's template doesn't exist yet or is still the "PENDING" placeholder
 * `rules/in.json`'s own `complaint.hi` ships with (never render that placeholder text
 * as if it were a real complaint).
 *
 * :param rules: The parsed rules file.
 * :param locale: One of translations.js's LOCALES.
 * :return: {template, usedLocale, fellBack}.
 */
function pickTemplate(rules, locale) {
  const candidate = rules.complaint[locale];
  if (locale !== 'en' && candidate && !candidate.startsWith('PENDING')) {
    return { template: candidate, usedLocale: locale, fellBack: false };
  }
  return { template: rules.complaint.en, usedLocale: 'en', fellBack: locale !== 'en' };
}

/**
 * Build the complaint draft for one claim, citing the exact circular paragraph and
 * the real breach timestamps from a prior `compute_turn` call.
 *
 * :param claimNo: The claim number.
 * :param receivedAtMs: `compute_turn`'s `clock.startedAt` (epoch ms) from the call
 *   that showed the breach -- when the insurer received the discharge request.
 * :param deadlineAtMs: That same call's `clock.deadlineAt` (epoch ms).
 * :param locale: One of translations.js's LOCALES. Falls back to English per
 *   pickTemplate, above.
 * :param rules: The parsed rules file (`rules/in.json`) -- loaded by the caller, same
 *   convention as `decideTurn` and `renderTimeline`.
 * :param now: Epoch ms to compare `deadlineAtMs` against. Defaults to the real clock;
 *   a test passes a fixed value.
 * :return: {ok: true, draft, note} once the window has genuinely passed, or
 *   {ok: false, reason} if it hasn't -- drafting an accusatory complaint before the
 *   deadline has actually passed would be premature, not a draft of a real breach.
 */
export function buildComplaint(claimNo, receivedAtMs, deadlineAtMs, locale, rules, { now = Date.now() } = {}) {
  if (!(deadlineAtMs < now)) {
    return {
      ok: false,
      reason: 'The three-hour window has not actually passed yet for this claim -- ask again once compute_turn shows the discharge clock breached.',
    };
  }

  const rule = rules.rules.discharge_authorization;
  const { template, usedLocale, fellBack } = pickTemplate(rules, locale);
  const draft = template
    .replaceAll('{claim_no}', claimNo)
    .replaceAll('{received_at}', new Date(receivedAtMs).toISOString())
    .replaceAll('{deadline_at}', new Date(deadlineAtMs).toISOString())
    .replaceAll('{citation}', buildCitation(rule));

  const note = fellBack
    ? `This is a draft for you to review, copy and send yourself -- Chhutti has not sent anything. ${locale} is not ready for the complaint draft yet (native-speaker review pending), so this is in English.`
    : "This is a draft for you to review, copy and send yourself -- Chhutti has not sent anything.";

  return { ok: true, draft, note, usedLocale };
}
