// The news page's sections (the first filter chips), and which one a story belongs to.

/** The sections, in the order the filter shows them. */
export const SECTIONS = /** @type {const} */ (['Results', 'Previews', 'News', 'Interviews', 'Rankings', 'Equipment', 'Features']);

/**
 * Which section a story belongs to, from its kind (and an interview video).
 * @param {{ kind?: string, video?: unknown, tags?: string[] }} story
 * @returns {(typeof SECTIONS)[number]}
 */
export function sectionOf(story) {
  if (story.video || story.tags?.includes('Interview')) return 'Interviews';
  switch (story.kind) {
    case 'preview':
      return 'Previews';
    case 'gear':
      return 'Equipment';
    case 'movers':
    case 'winners-losers':
      return 'Rankings';
    case 'feature':
    case 'analysis':
    case 'talking-points':
    case 'numbers':
      return 'Features';
    case 'match-report':
    case 'session':
    case 'morning':
    case 'recap':
      return 'Results';
    default:
      return story.tags?.some(t => /^(rankings|order of merit)$/i.test(t)) ? 'Rankings' : 'News';
  }
}
