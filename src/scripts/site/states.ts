// Shared helpers for loading skeletons, empty states and error states.
import { esc } from '../../lib/html.mjs';

export function setBusy(el: Element | null | undefined, busy: boolean) {
  if (!el) return;
  if (busy) el.setAttribute('aria-busy', 'true');
  else el.removeAttribute('aria-busy');
}

export type SkelVariant = 'rows' | 'cards' | 'h2h' | 'match' | 'player-cards';

export function skelHtml(label: string, variant: SkelVariant = 'rows', count = 3): string {
  const status = `<span class="visually-hidden" role="status">${esc(label)}</span>`;
  if (variant === 'match') {
    return `${status}<div class="skel-match" aria-hidden="true">
      <div class="skel skel-match__meta"></div>
      <div class="skel-match__board">
        <div class="skel skel-match__side"></div>
        <div class="skel skel-match__score"></div>
        <div class="skel skel-match__side"></div>
      </div>
    </div>`;
  }
  if (variant === 'h2h') {
    const rows = Array.from({ length: count }, () => '<div class="skel skel--row"></div>').join('');
    return `${status}<div class="skel-stack" aria-hidden="true"><div class="skel skel--line"></div><div class="skel skel--bar"></div>${rows}</div>`;
  }
  if (variant === 'cards') {
    const cards = Array.from({ length: count }, () => '<div class="skel skel--card"></div>').join('');
    return `${status}<div class="skel-stack" aria-hidden="true">${cards}</div>`;
  }
  if (variant === 'player-cards') {
    const cards = Array.from({ length: count }, () => '<div class="skel skel--player"></div>').join('');
    return `${status}<div class="skel-grid" aria-hidden="true">${cards}</div>`;
  }
  const rows = Array.from({ length: count }, () => '<div class="skel skel--row"></div>').join('');
  return `${status}<div class="skel-stack" aria-hidden="true">${rows}</div>`;
}

export interface ErrorOptions {
  retryId?: string;
  retryAttr?: string;
  retryLabel?: string;
  inline?: boolean;
  stage?: boolean;
}

export function errorHtml(message: string, options: ErrorOptions = {}): string {
  const { retryId, retryAttr, retryLabel = 'Try again', inline = false, stage = false } = options;
  const cls = ['state-error', inline ? 'state-error--inline' : '', stage ? 'state-error--stage' : ''].filter(Boolean).join(' ');
  const attrs = [retryId ? `id="${esc(retryId)}"` : '', retryAttr ? esc(retryAttr) : ''].filter(Boolean).join(' ');
  const btn = attrs ? `<button type="button" class="btn" ${attrs}>${esc(retryLabel)}</button>` : '';
  return `<div class="${cls}" role="alert"><p>${esc(message)}</p>${btn}</div>`;
}

export interface EmptyOptions {
  heading?: string;
  actionHtml?: string;
  stage?: boolean;
  box?: boolean;
}

export function emptyHtml(htmlMessage: string, options: EmptyOptions = {}): string {
  const { heading, actionHtml = '', stage = false, box = false } = options;
  const cls = ['empty', 'state-empty', stage ? 'state-empty--stage' : '', box ? 'state-empty--box' : ''].filter(Boolean).join(' ');
  const h = heading ? `<h3>${esc(heading)}</h3>` : '';
  const actions = actionHtml ? `<div class="state-empty__actions">${actionHtml}</div>` : '';
  return `<div class="${cls}">${h}<p>${htmlMessage}</p>${actions}</div>`;
}
