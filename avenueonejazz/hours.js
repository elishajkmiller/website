// Minutes after midnight, Joplin time. Index 0 is Sunday.
const DAY = [540, 840], EARLY = [420, 840], NIGHT = [1020, 1260];
export const WEEK = [[DAY], [], [], [EARLY, NIGHT], [EARLY, NIGHT], [EARLY, NIGHT], [DAY, NIGHT]];
const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const clock = m => `${Math.floor(m / 60) % 12 || 12}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''} ${m < 720 ? 'AM' : 'PM'}`;

export function joplin(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', weekday: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
  }).formatToParts(date).map(x => [x.type, x.value]));
  return { day: NAMES.indexOf(p.weekday), min: +p.hour * 60 + +p.minute };
}

export function status({ day, min }) {
  const now = WEEK[day].find(([a, b]) => min >= a && min < b);
  if (now) return { open: true, text: `Open now until ${clock(now[1])}` };
  for (let i = 0; i <= 7; i++) {
    const d = (day + i) % 7;
    const next = WEEK[d].find(([a]) => i > 0 || a > min);
    if (next) return { open: false, text: `Closed now, opens ${i === 0 ? 'today' : i === 1 ? 'tomorrow' : NAMES[d]} at ${clock(next[0])}` };
  }
}
