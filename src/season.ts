/** Season and snow. Shaders take the uniforms by reference, so that everything changes while the game runs. */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

/** From 0 to 1. green: how fresh and full meadows and leaves are; autumn: leaves have turned; bare: broadleaved trees have none; snow: it lies. */
export const SEASON = { green: { value: 1 }, autumn: { value: 0 }, bare: { value: 0 }, snow: { value: 0 } };
const LOOK: Record<Season, [green: number, autumn: number, bare: number]> = { spring: [0.85, 0, 0], summer: [1, 0, 0], autumn: [0.45, 1, 0], winter: [0.15, 0, 1] };

const STORE = 'velo-olten-jahreszeit';
const known = (s: unknown): s is Season => SEASONS.includes(s as Season);
const listeners: ((s: Season, snow: boolean) => void)[] = [];
let now: { season: Season; snow: boolean } = { season: 'summer', snow: false };

function apply(season: Season, snow: boolean) {
  now = { season, snow }; [SEASON.green.value, SEASON.autumn.value, SEASON.bare.value] = LOOK[season]; SEASON.snow.value = snow ? 1 : 0;
}

/** The start: ?season=winter&snow=1, else what was chosen last, else the calendar, without snow. */
function first(): [Season, boolean] {
  const url = new URLSearchParams(location.search), wish = url.get('season'), month = new Date().getMonth();
  let [season, snow]: [Season, boolean] = [SEASONS[Math.floor(((month + 10) % 12) / 3)], false]; // March begins the spring
  try { const [s, w] = (localStorage.getItem(STORE) ?? '').split(' '); if (known(s)) [season, snow] = [s, w === 'snow']; } catch { /* private mode: the calendar decides */ }
  if (known(wish)) [season, snow] = [wish, false];
  if (url.has('snow')) snow = url.get('snow') !== '0';
  return [season, snow];
}

/** Changes the uniforms, tells everybody who listens and keeps the choice for the next visit. */
export function setSeason(season: Season, snow: boolean): void {
  apply(season, snow);
  try { localStorage.setItem(STORE, snow ? `${season} snow` : season); } catch { /* private mode: lasts for this visit */ }
  for (const f of listeners) f(season, snow);
}
/** `f` is called after every change, not at the start. */
export function onSeason(f: (s: Season, snow: boolean) => void): void { listeners.push(f); }
export const current = (): { season: Season; snow: boolean } => ({ ...now });

apply(...first());
