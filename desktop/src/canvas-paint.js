// Gradients for canvases that become WebGL textures. macOS dithers the canvas's own gradients. On a
// see-through canvas the dither can push a colour above its alpha, and WebKit then wraps that
// channel from 255 to 0 when it uploads the texture: coloured specks. These gradients are exact.
const channels = colour => colour.startsWith('#')
  ? [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16))
  : colour.match(/[\d.]+/g).map(Number);

// Fills the canvas from top to bottom, between two opaque hex colours, in one band for each step.
export function verticalFade(g, x, y, w, h, top, bottom) {
  const a = channels(top), b = channels(bottom);
  const steps = Math.max(1, ...a.map((value, i) => Math.abs(b[i] - value)));
  for (let i = 0; i <= steps; i++) {
    const from = Math.round(h * i / (steps + 1)), to = Math.round(h * (i + 1) / (steps + 1));
    g.fillStyle = `rgb(${a.map((value, k) => Math.round(value + (b[k] - value) * i / steps)).join()})`;
    g.fillRect(x, y + from, w, to - from);
  }
}

// Draws a radial gradient of rgba() colours on the w by h area at the origin. `stops` are
// [place, colour]; `from` and `to` are the radii of the first and the last place.
export function radialFade(g, { x, y, from = 0, to, stops, w, h }) {
  const left = Math.max(0, Math.floor(x - to)), top = Math.max(0, Math.floor(y - to));
  const solidEdge = channels(stops.at(-1)[1])[3] > 0; // The last colour continues outside.
  const x0 = solidEdge ? 0 : left, y0 = solidEdge ? 0 : top;
  const width = (solidEdge ? w : Math.min(w, Math.ceil(x + to))) - x0, height = (solidEdge ? h : Math.min(h, Math.ceil(y + to))) - y0;
  if (width <= 0 || height <= 0) return;
  const places = stops.map(([place, colour]) => [place, channels(colour)]);
  const image = new ImageData(width, height);
  for (let row = 0, i = 0; row < height; row++) for (let column = 0; column < width; column++, i += 4) {
    const t = Math.min(1, Math.max(0, (Math.hypot(x0 + column + 0.5 - x, y0 + row + 0.5 - y) - from) / (to - from)));
    let next = 1;
    while (next < places.length - 1 && t > places[next][0]) next++;
    const [t0, a] = places[next - 1], [t1, b] = places[next];
    const mix = (t - t0) / (t1 - t0);
    const alpha = a[3] + (b[3] - a[3]) * mix;
    for (let k = 0; k < 3; k++) image.data[i + k] = Math.round(a[k] + (b[k] - a[k]) * mix);
    image.data[i + 3] = Math.round(alpha * 255);
  }
  const layer = Object.assign(document.createElement('canvas'), { width, height });
  layer.getContext('2d').putImageData(image, 0, 0);
  g.drawImage(layer, x0, y0);
}
