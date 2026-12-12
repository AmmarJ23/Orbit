// Which sessions the control room's status screens show, and how the session board lays out its
// rows. No drawing here: control-room.js draws both. See DISCUSSION.md, "Session board".
const ORDER = { waiting: 0, failed: 1, working: 2, done: 3 };
const recent = session => session.updated ?? session.started;
// Waiting, then failed, working and done; the most recent first in each state.
export const byUrgency = (a, b) => ORDER[a.state] - ORDER[b.state] || recent(b) - recent(a);

const SHARED = 4; // Finished sessions on one screen, at most.
const COLUMN = 14; // Board rows in one column, at most.

// The session on each screen, as a list for each slot. `sessions` is sorted by urgency, `shown` has
// the IDs on each screen now, and `pins` the ID you put on each screen, or null.
// - A pinned session keeps its screen. The others keep theirs while they stay in the top ones.
// - With `share`, past one session a screen, finished sessions share the screens that the others
//   leave free. A pin does not push out the last shared screen; the least urgent session goes first.
export function arrange({ sessions, shown, pins, share }) {
  const byId = new Map(sessions.map(session => [session.id, session]));
  const next = pins.map(id => byId.has(id) ? [byId.get(id)] : null);
  const rest = sessions.filter(session => !pins.includes(session.id));
  const free = next.filter(group => !group).length;
  let alone = rest.slice(0, free);
  const groups = [];
  if (share && sessions.length > pins.length) {
    const finished = rest.filter(session => session.state === 'done');
    const unfinished = sessions.filter(session => session.state !== 'done').length;
    const kept = finished.length && unfinished < pins.length ? 1 : 0;
    alone = rest.filter(session => session.state !== 'done').slice(0, Math.max(0, free - kept));
    for (let spare = free - alone.length; spare > 0 && finished.length; spare--) {
      const group = finished.splice(0, Math.min(SHARED, Math.ceil(finished.length / spare)));
      if (group.length > 1) groups.push(group); else alone.push(...group);
    }
  }
  const moving = alone.filter(session => {
    const slot = shown.findIndex((ids, i) => !next[i] && ids.length === 1 && ids[0] === session.id);
    if (slot >= 0) next[slot] = [session];
    return slot < 0;
  });
  // New sessions take the free screen nearest the centre, and leave a shared screen where it is.
  const open = next.flatMap((group, slot) => group ? [] : [slot]);
  open.sort((a, b) => (shown[a].length > 1) - (shown[b].length > 1) || a - b);
  for (const session of moving) next[open.shift()] = [session];
  open.sort((a, b) => a - b);
  for (const group of groups) next[open.shift()] = group;
  return next.map(group => group ?? []);
}

// What the centre screen shows: `planet`, `board`, or `both`.
export function centreMode(preference, count, slots) {
  if (preference !== 'auto') return preference;
  return count <= slots ? 'planet' : listMode(preference, count);
}
// The BOARD key's view of the list. Automatic keeps the planet beside it while one column is enough.
export const listMode = (preference, count) => preference === 'board' || (preference !== 'both' && count > COLUMN) ? 'board' : 'both';

// The board's rows inside a box on the HUD canvas, in pixels.
export function boardLayout({ x, width, top, height, count, page, wide }) {
  const per = wide ? COLUMN * 2 : COLUMN;
  const pages = Math.max(1, Math.ceil(count / per));
  const at = Math.min(page, pages - 1);
  // Every page has the same row height, so rows do not jump between pages.
  const columns = wide && count > COLUMN ? 2 : 1;
  const row = Math.min(44, height / Math.min(COLUMN, Math.max(1, count)));
  const columnWidth = width / columns;
  return {
    pages, page: at, columns, row, columnWidth, first: at * per, per,
    place: i => ({ x: x + Math.floor(i / COLUMN) * columnWidth, y: top + (i % COLUMN) * row }),
    // The index of the session at a point, or -1.
    find(px, py) {
      const column = Math.floor((px - x) / columnWidth), line = Math.floor((py - top) / row);
      if (column < 0 || column >= columns || line < 0 || line >= COLUMN) return -1;
      const index = at * per + column * COLUMN + line;
      return index < count ? index : -1;
    },
  };
}
