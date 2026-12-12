// Orbit's agent icon for the control room's canvases. The shapes come from the same SVG that the
// launch console shows, so there is one drawing. design/agent-icon/final.py writes that file.
import markup from './assets/agent-mark.svg?raw';

const facets = [...markup.matchAll(/<path fill="([^"]+)"[^>]* d="([^"]+)"/g)].map(([, colour, d]) => ({ colour, path: new Path2D(d) }));
export const MARK_FACETS = facets.length;

// Draws the icon with its left edge at x, centred on y. `tone` makes it one flat colour. `lit` is
// the number of the facet that catches the light, for the working animation.
export function drawAgentMark(g, x, y, size, { tone, lit } = {}) {
  g.save();
  g.translate(x, y - size / 2);
  g.scale(size / 256, size / 256);
  g.lineWidth = 2; // Covers the hairline between two facets.
  g.lineJoin = 'round';
  facets.forEach(({ colour, path }, i) => {
    g.fillStyle = g.strokeStyle = tone ?? (i === lit ? '#e4f2ff' : colour);
    g.fill(path);
    g.stroke(path);
  });
  g.restore();
}
