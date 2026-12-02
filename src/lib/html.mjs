// Small shared helpers for building pages, used on the server and in the browser.

/** Text made safe to put inside HTML (element content or a quoted attribute). */
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * The UK calendar date (YYYY-MM-DD) of a moment, by default now.
 * @param {Date | string | number} [when]
 */
export const ukDate = (when = new Date()) => new Date(when).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
