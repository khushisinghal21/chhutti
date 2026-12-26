// The locale engine for Task 8 (CHHUTTI_SPEC.md v1.5, Task 8): which of
// translations.js's three locales (en, hi, hi-Latn) is current, where that choice is
// remembered, and how a toggle control stays in sync with it. Holds no translated
// text itself -- that is all in translations.js, which this file never duplicates.

import { LOCALES } from "./translations.js";

const STORAGE_KEY = "chhutti-locale";
const listeners = new Set();

function detectDefault() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && LOCALES.includes(stored)) return stored;
  } catch {
    // Private windows and some embeds throw on localStorage access -- fall through
    // to the browser-language default rather than failing the whole page.
  }
  const browserLanguage = (navigator.language || "en").toLowerCase();
  return browserLanguage.startsWith("hi") ? "hi" : "en";
}

let currentLocale = detectDefault();

/**
 * :return: The current locale, one of translations.js's LOCALES.
 */
export function getLocale() {
  return currentLocale;
}

/**
 * Change the current locale, persist it, and notify every listener registered via
 * onLocaleChange (so an already-rendered timeline can be asked to re-render).
 *
 * :param locale: One of translations.js's LOCALES.
 * :raises Error: If `locale` is not one of LOCALES.
 */
export function setLocale(locale) {
  if (!LOCALES.includes(locale)) {
    throw new Error(`Unknown locale: ${locale}. Expected one of ${LOCALES.join(", ")}.`);
  }
  currentLocale = locale;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Not persisting across visits is fine; losing the change for this visit is not.
  }
  for (const listener of listeners) listener(currentLocale);
}

/**
 * Register a callback to run whenever setLocale changes the locale.
 *
 * :param listener: Called with the new locale.
 * :return: A function that removes this listener.
 */
export function onLocaleChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Wire a <select> element to the current locale: set its initial value, change the
 * locale when the visitor picks a new option, and keep it in sync if setLocale is
 * called from elsewhere (e.g. another control on the page).
 *
 * :param selectElement: A <select> whose <option value> attributes are locale codes.
 */
export function wireLocaleToggle(selectElement) {
  selectElement.value = currentLocale;
  selectElement.addEventListener("change", () => setLocale(selectElement.value));
  onLocaleChange((locale) => {
    selectElement.value = locale;
  });
}
