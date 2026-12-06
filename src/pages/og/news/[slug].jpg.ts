// Pictures for each news story: its cover photo, or its player panel. The share card
// is 1200×630 (/og/news/<slug>.jpg); Google also asks for 4:3 and square pictures of a
// news story (/og/news/<slug>-4x3.jpg, /og/news/<slug>-square.jpg), named in its structured data.
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { chooseCover } from '../../../lib/covers';
import { ogPhoto, ogCutouts, jpeg, type Shape } from '../../../lib/og';

export async function getStaticPaths() {
  const shapes: [Shape, string][] = [
    ['wide', ''],
    ['4x3', '-4x3'],
    ['square', '-square'],
  ];
  return (await getCollection('news')).flatMap(n => shapes.map(([shape, end]) => ({ params: { slug: n.data.slug + end }, props: { story: n.data, shape } })));
}

export const GET: APIRoute = async ({ props }) => {
  const { story, shape } = props as { story: Parameters<typeof chooseCover>[0]; shape: Shape };
  const shots = chooseCover(story);
  if (shots[0]?.cut)
    return jpeg(
      await ogCutouts(
        shots.map(s => s.src.replace('-400.', '-800.').slice(1)),
        shots[0].tone,
        shape,
      ),
    );
  return jpeg(await ogPhoto(shots[0].src.slice(1), shots[0].focus, shape));
};
