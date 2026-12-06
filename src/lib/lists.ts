// Build-time helpers for the extra ranking lists (src/data/lists.json).
import rankings from '../data/rankings.json';
import { loadProfile } from './players';

const slugs = new Map(rankings.players.map(p => [String(p.id), p.slug]));
const world = new Map(rankings.players.map(p => [String(p.id), p.pos]));

/** The player's page on this site, or null when there isn't one. */
export function playerLink(id: string): string | null {
  const slug = slugs.get(String(id));
  return slug && loadProfile(String(id)) ? `/players/${slug}` : null;
}

/** World ranking position, or null outside the Order of Merit. */
export const worldPos = (id: string): number | null => world.get(String(id)) ?? null;

export type ListPlayer = { pos: number; id: string; name: string; country: string | null; money: number };
