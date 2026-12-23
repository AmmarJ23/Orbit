// Everything printed on the control room's walls and equipment: gauge faces, safety labels, bag tags.
// It is drawn once on one sheet, so all of it is one material and merges into one mesh. The hatch and
// its labels follow the hatches of the International Space Station (NASA brief OCHMO-TB-028), and the
// gauges show what NASA requires a cabin to record: pressure, oxygen, carbon dioxide, temperature and
// humidity (NASA-STD-3001, V2 6020). The readings are nominal values, not live data.
import * as THREE from 'three';

const SHEET = { w: 2048, h: 1024 };
const SANS = '"DIN Alternate", "Avenir Next Condensed", "Helvetica Neue", Arial, sans-serif';
// Places on the sheet: x, y, width, height.
const PLACES = {
  pressure: [0, 0, 420, 420], oxygen: [430, 0, 240, 240], carbon: [680, 0, 240, 240], temperature: [930, 0, 240, 240], humidity: [1180, 0, 240, 240],
  crank: [430, 250, 260, 260], valve: [700, 250, 200, 200], opening: [910, 250, 250, 210], closing: [1170, 250, 250, 210],
  warning: [0, 430, 400, 190], status: [0, 630, 560, 130], alarms: [0, 770, 1000, 110], medkit: [1010, 520, 420, 330],
  extinguisher: [1440, 0, 600, 860], tag1: [570, 520, 210, 240], tag2: [790, 520, 210, 240], planter: [0, 890, 420, 90], stripes: [430, 890, 560, 60], bottle: [1010, 860, 300, 150],
  mask: [1320, 870, 400, 110],
};
// Each gauge: its scale, its coloured bands, and the reading.
export const GAUGES = {
  pressure: { title: 'CABIN PRESS', unit: 'mmHg', min: 0, max: 1000, step: 200, small: 50, bands: [[0, 490, 'red'], [490, 724, 'amber'], [724, 770, 'green'], [770, 1000, 'amber']], value: 757 },
  oxygen: { title: 'O₂', unit: 'kPa', min: 10, max: 30, step: 5, small: 1, bands: [[10, 16, 'red'], [16, 19.5, 'amber'], [19.5, 23.1, 'green'], [23.1, 30, 'amber']], value: 21.3 },
  carbon: { title: 'CO₂', unit: 'mmHg', min: 0, max: 10, step: 2, small: 0.5, bands: [[0, 4, 'green'], [4, 6, 'amber'], [6, 10, 'red']], value: 2.3 },
  temperature: { title: 'TEMP', unit: '°C', min: 0, max: 40, step: 10, small: 2, bands: [[0, 18, 'amber'], [18, 27, 'green'], [27, 40, 'amber']], value: 22 },
  humidity: { title: 'HUMID', unit: '%', min: 0, max: 100, step: 25, small: 5, bands: [[0, 25, 'amber'], [25, 75, 'green'], [75, 100, 'amber']], value: 46 },
};
const BANDS = { red: '#c0392f', amber: '#d9972f', green: '#4f9d62' };
// Clockwise from lower left to lower right, as an angle from the x axis with y up.
const sweep = (gauge, value) => Math.PI * (1.25 - 1.5 * (value - gauge.min) / (gauge.max - gauge.min));
export const needleAngle = name => sweep(GAUGES[name], GAUGES[name].value);

const DRAW = {
  crank(g, w) {
    const c = w / 2;
    g.fillStyle = '#20262f'; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
    // Two arrows round the crank: the way to unlatch and the way to latch.
    for (const [from, to, tip] of [[-2.6, -0.65, -1], [0.55, 2.5, 1]]) {
      const end = tip < 0 ? from : to, r = c - 24;
      g.strokeStyle = '#e6b23c'; g.lineWidth = 17; g.beginPath(); g.arc(c, c, r, from, to); g.stroke();
      g.fillStyle = '#e6b23c'; g.save(); g.translate(c + Math.cos(end) * r, c + Math.sin(end) * r); g.rotate(end - Math.PI / 2);
      g.beginPath(); g.moveTo(-tip * 22, 0); g.lineTo(tip * 4, -20); g.lineTo(tip * 4, 20); g.fill(); g.restore();
    }
    g.fillStyle = '#eef1f5'; g.font = `bold 27px ${SANS}`; g.fillText('UNLATCH', c, 72); g.fillText('LATCH', c, w - 70);
  },
  valve(g, w) {
    const c = w / 2;
    g.fillStyle = '#b9c1cd'; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#4f9d62'; g.lineWidth = 12; g.beginPath(); g.arc(c, c, c - 14, -2.5, -1.7); g.stroke();
    g.strokeStyle = '#c0392f'; g.beginPath(); g.arc(c, c, c - 14, -1.4, -0.6); g.stroke();
    g.fillStyle = '#1b2230'; g.font = `bold 21px ${SANS}`; g.fillText('EQUALIZE', c, w - 24);
    g.fillText('OPEN', 62, 44); g.fillText('CLOSED', w - 62, 44, 62);
  },
  opening(g, w, h) { steps(g, w, h, 'OPENING HATCH', ['1  Look through window', '2  Open equalize valve', '3  Wait for ΔP 0', '4  Engage crank', '5  Turn to UNLATCH', '6  Stow crank']); },
  closing(g, w, h) { steps(g, w, h, 'CLOSING HATCH', ['1  Clean hatch seal', '2  Seat hatch in frame', '3  Turn to LATCH', '4  Stow crank', '5  Close equalize valve', '6  Check for leaks']); },
  warning(g, w, h) {
    g.fillStyle = '#e2ab35'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#16191f'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#16191f'; g.fillRect(9, 9, w - 18, 56);
    g.fillStyle = '#e2ab35'; g.font = `bold 46px ${SANS}`; g.fillText('WARNING', w / 2, 39);
    g.fillStyle = '#16191f'; g.font = `bold 28px ${SANS}`;
    ['EQUALIZE PRESSURE', 'BEFORE UNLATCHING', 'HATCH'].forEach((line, i) => g.fillText(line, w / 2, 90 + i * 34));
  },
  status(g, w, h) {
    g.fillStyle = '#1a212c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#cdd6e4'; g.font = `bold 30px ${SANS}`;
    ['CLOSED', 'LATCHED', 'ΔP ZERO'].forEach((text, i) => g.fillText(text, w * (i + 0.5) / 3, h - 30));
  },
  // The station's alarm lights, all off.
  alarms(g, w, h) {
    ['FIRE', 'ΔP', 'ATM', 'WARNING', 'CAUTION'].forEach((text, i) => {
      const x = i * w / 5, cap = i < 3 ? '#5a201d' : i === 3 ? '#5a201d' : '#5c4417';
      g.fillStyle = cap; g.fillRect(x, 0, w / 5, h);
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 8; g.strokeRect(x + 4, 4, w / 5 - 8, h - 8);
      g.fillStyle = '#f0e2d6'; g.font = `bold 40px ${SANS}`; g.fillText(text, x + w / 10, h / 2 + 2, w / 5 - 24);
    });
  },
  medkit(g, w, h) {
    g.fillStyle = '#c9d0da'; g.fillRect(0, 0, w, h);
    // White cross on green: the ISO sign for first aid.
    g.fillStyle = '#2f7d4f'; g.fillRect(w / 2 - 82, 34, 164, 164);
    g.fillStyle = '#eef2f4'; g.fillRect(w / 2 - 20, 54, 40, 124); g.fillRect(w / 2 - 62, 96, 124, 40);
    g.fillStyle = '#1b2230'; g.font = `bold 50px ${SANS}`; g.fillText('MEDICAL KIT', w / 2, 242);
    g.fillStyle = '#44505f'; g.font = `bold 25px ${SANS}`; g.fillText('FIRST AID · BURNS · TRAUMA', w / 2, 290);
  },
  extinguisher(g, w, h) {
    g.fillStyle = '#d8dce2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8f1f1a'; g.fillRect(0, 0, w, 150);
    g.fillStyle = '#f3efec'; g.font = `bold 64px ${SANS}`; g.fillText('FIRE EXTINGUISHER', w / 2, 58, w - 50);
    g.font = `bold 42px ${SANS}`; g.fillText('FINE WATER MIST', w / 2, 116);
    const step = (i, title, text, paint) => {
      const y = 172 + i * 158;
      g.fillStyle = '#f2f4f6'; g.fillRect(24, y, w - 48, 144); g.strokeStyle = '#1b2230'; g.lineWidth = 4; g.strokeRect(24, y, w - 48, 144);
      g.fillStyle = '#1b2230'; g.fillRect(24, y, 54, 144); g.fillStyle = '#f2f4f6'; g.font = `bold 50px ${SANS}`; g.fillText(String(i + 1), 51, y + 74);
      g.save(); g.translate(172, y + 72); g.strokeStyle = g.fillStyle = '#1b2230'; g.lineWidth = 9; g.lineCap = 'round'; paint(); g.restore();
      g.textAlign = 'left'; g.fillStyle = '#1b2230'; g.font = `bold 48px ${SANS}`; g.fillText(title, 270, y + 50); g.font = `bold 29px ${SANS}`; g.fillText(text, 270, y + 102, w - 310); g.textAlign = 'center';
    };
    const line = (...points) => { g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
    step(0, 'PULL PIN', 'Break the seal', () => { g.beginPath(); g.arc(-34, 0, 24, 0, Math.PI * 2); g.stroke(); line([-10, 0], [58, 0]); });
    step(1, 'AIM', 'At base of fire', () => { line([-62, -34], [-20, -14]); g.setLineDash([4, 16]); line([-8, -10], [34, 6]); line([-8, -4], [30, 28]); g.setLineDash([]); g.beginPath(); g.moveTo(34, 46); g.quadraticCurveTo(30, 10, 52, -14); g.quadraticCurveTo(54, 8, 70, 16); g.quadraticCurveTo(74, 34, 66, 46); g.fill(); });
    step(2, 'SQUEEZE', 'Sweep side to side', () => { line([-56, -18], [52, -30]); line([-56, 18], [52, 30]); line([0, -56], [0, -34]); line([0, 56], [0, 34]); });
    // Classes of fire, and the fill.
    [['A', '#2f7d4f'], ['C', '#2c5da8']].forEach(([letter, colour], i) => { g.fillStyle = colour; g.fillRect(30 + i * 104, 660, 90, 90); g.fillStyle = '#f2f4f6'; g.font = `bold 66px ${SANS}`; g.fillText(letter, 75 + i * 104, 708); });
    g.textAlign = 'left'; g.fillStyle = '#1b2230'; g.font = `bold 30px ${SANS}`; g.fillText('Water, nitrogen charge', 256, 684, w - 280); g.fillText('Safe to breathe', 256, 726); g.textAlign = 'center';
    g.fillStyle = '#e2ab35'; g.fillRect(0, h - 90, w, 90); g.fillStyle = '#1b2230'; g.font = `bold 34px ${SANS}`; g.fillText('INSPECT EVERY 12 MONTHS', w / 2, h - 43, w - 50);
  },
  tag1(g, w, h) { tag(g, w, h, 'CTB 04', 'FILTERS', 'QTY 6'); },
  tag2(g, w, h) { tag(g, w, h, 'CTB 11', 'PUMP PARTS', 'QTY 2'); },
  planter(g, w, h) {
    g.fillStyle = '#c9d0da'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f7d4f'; g.fillRect(0, 0, 118, h); g.fillStyle = '#eef2f4'; g.font = `bold 40px ${SANS}`; g.fillText('VEG', 59, h / 2 + 2);
    g.fillStyle = '#1b2230'; g.font = `bold 34px ${SANS}`; g.fillText('LETTUCE · DAY 21', 268, h / 2 + 2, w - 140);
  },
  stripes(g, w, h) {
    g.fillStyle = '#16191f'; g.fillRect(0, 0, w, h); g.fillStyle = '#d9a432';
    for (let x = -h; x < w; x += 56) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 28, 0); g.lineTo(x + 28, h); g.fill(); }
  },
  bottle(g, w, h) {
    g.fillStyle = '#c9d0da'; g.fillRect(0, 0, w, h); g.fillStyle = '#2c5da8'; g.fillRect(0, 0, w, 46);
    g.fillStyle = '#eef2f4'; g.font = `bold 32px ${SANS}`; g.fillText('NITROGEN', w / 2, 24);
    g.fillStyle = '#1b2230'; g.font = `bold 54px ${SANS}`; g.fillText('N₂', w / 2, 86); g.font = `bold 22px ${SANS}`; g.fillText('200 BAR', w / 2, 130);
  },
  mask(g, w, h) {
    g.fillStyle = '#c9d0da'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b2230'; g.font = `bold 32px ${SANS}`; g.fillText('1  MASK ON', w / 2, 34); g.fillText('2  OPEN VALVE', w / 2, 78);
  },
};
function steps(g, w, h, title, lines) {
  g.fillStyle = '#c9d0da'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b2230'; g.fillRect(0, 0, w, 42);
  g.fillStyle = '#eef1f5'; g.font = `bold 26px ${SANS}`; g.fillText(title, w / 2, 22);
  g.textAlign = 'left'; g.fillStyle = '#1b2230'; g.font = `bold 20px ${SANS}`; lines.forEach((line, i) => g.fillText(line, 16, 62 + i * 26, w - 28)); g.textAlign = 'center';
}
function tag(g, w, h, id, name, count) {
  g.fillStyle = '#e4e6e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#c4643f'; g.fillRect(0, 0, w, 58);
  g.fillStyle = '#fff'; g.font = `bold 42px ${SANS}`; g.fillText(id, w / 2, 31);
  g.fillStyle = '#1b2230'; g.font = `bold 34px ${SANS}`; g.fillText(name, w / 2, 90, w - 20); g.font = `bold 28px ${SANS}`; g.fillText(count, w / 2, 128);
  for (let x = 24, i = 0; x < w - 28; i++) { const bar = 3 + (i * 7) % 5; g.fillRect(x, 154, bar, 62); x += bar + 3 + (i * 5) % 4; }
}
function dial(g, w, gauge) {
  const c = w / 2, big = w > 300, r = c - (big ? 20 : 12), at = (value, d) => { const a = sweep(gauge, value); return [c + Math.cos(a) * d, c - Math.sin(a) * d]; };
  g.fillStyle = '#0d131d'; g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.fill();
  g.lineWidth = big ? 14 : 9;
  for (const [from, to, colour] of gauge.bands) { g.strokeStyle = BANDS[colour]; g.beginPath(); g.arc(c, c, r, -sweep(gauge, from), -sweep(gauge, to)); g.stroke(); }
  g.strokeStyle = g.fillStyle = '#e6ebf3';
  for (let i = 0; i <= Math.round((gauge.max - gauge.min) / gauge.small); i++) {
    const value = gauge.min + i * gauge.small, major = Math.abs(value / gauge.step - Math.round(value / gauge.step)) < 1e-6;
    g.lineWidth = major ? (big ? 5 : 4) : 2; g.beginPath(); g.moveTo(...at(value, r - (big ? 12 : 8))); g.lineTo(...at(value, r - (big ? (major ? 40 : 26) : major ? 24 : 16))); g.stroke();
    if (major) { g.font = `bold ${big ? 34 : 25}px ${SANS}`; g.fillText(String(value), ...at(value, r - (big ? 68 : 42))); }
  }
  g.font = `bold ${big ? 29 : 24}px ${SANS}`; g.fillText(gauge.title, c, big ? c + 134 : c + 74);
  g.fillStyle = '#9fadc2'; g.font = `bold ${big ? 25 : 18}px ${SANS}`; g.fillText(gauge.unit, c, big ? c + 164 : c + 97);
}

export function createDecals() {
  const canvas = Object.assign(document.createElement('canvas'), { width: SHEET.w, height: SHEET.h });
  const g = canvas.getContext('2d');
  g.fillStyle = '#20262f'; g.fillRect(0, 0, SHEET.w, SHEET.h);
  for (const [name, [x, y, w, h]] of Object.entries(PLACES)) {
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (GAUGES[name]) dial(g, w, GAUGES[name]); else DRAW[name](g, w, h);
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return {
    material: new THREE.MeshStandardMaterial({ map, color: 0xb4bac6, roughness: 0.7, metalness: 0 }),
    // Puts one place of the sheet on a geometry whose uv runs from 0 to 1. `part` takes a slice of its width.
    print(name, geometry, part = [0, 1]) {
      const [x, y, w, h] = PLACES[name], { uv } = geometry.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + w * (part[0] + uv.getX(i) * (part[1] - part[0]))) / SHEET.w, 1 - (y + h * (1 - uv.getY(i))) / SHEET.h);
      return geometry;
    },
  };
}
