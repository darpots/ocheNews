// Small shared helpers for building pages, used on the server and in the browser.

/** Text made safe to put inside HTML (element content or a quoted attribute). */
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * JSON that is safe to put inside a <script> element (or any HTML): characters that could
 * close the element or start markup are written as \u escapes, so the JSON value is unchanged.
 * Use this for every <script type="application/json"> and for JSON built into HTML strings.
 * @param {unknown} value
 */
export const jsonForScript = value => JSON.stringify(value ?? null).replace(/[<>&\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/**
 * The UK calendar date (YYYY-MM-DD) of a moment, by default now.
 * @param {Date | string | number} [when]
 */
export const ukDate = (when = new Date()) => new Date(when).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
