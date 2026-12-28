/** The landscape of the start screen while the player's own region is still (nearly) empty: a made-up busy region. */
import { plantDef, type PlantSize, type PlantType, type SiteView } from '@power-tycoon/engine';

/** Fewer plants than this in the region look bleak on the start screen. */
const BUSY = 4;

/** Plot index, owner, plant type and size; the other plots stay free. */
const PLANTS: [number, number, PlantType, PlantSize][] = [
  [0, 1, 'wind', 'std'],
  [1, 0, 'wind', 'std'],
  [2, 3, 'wind', 'std'],
  [3, 1, 'wind', 'std'],
  [4, 0, 'solar', 'std'],
  [5, 0, 'wind', 'large'],
  [7, 2, 'solar', 'std'],
  [8, 0, 'wind', 'std'],
  [9, 2, 'solar', 'large'],
  [10, 2, 'batt', 'std'],
  [12, 3, 'batt', 'std'],
  [13, 0, 'solar', 'std'],
  [15, 1, 'wind', 'std'],
];

const SITES: SiteView[] = Array.from({ length: 16 }, (_, i) => {
  const [, owner, type, size] = PLANTS.find((p) => p[0] === i) ?? [i, -1, null, 'std' as const];
  return {
    id: 'show' + i,
    r: 'nd',
    i,
    owner,
    type,
    permit: type ? 'approved' : null,
    built: !!type,
    fail: false,
    grid: !!type,
    fault: false,
    curtail: 0,
    lease: 0,
    surveyCost: 0,
    surveyed: false,
    known: false,
    wind: null,
    sun: null,
    hydro: null,
    size,
    mw: type ? plantDef(type, size).mw : 0,
    offline: 0,
    peace: 0,
  };
});

/** Whether a region with these sites is busy enough to be shown on the start screen. */
export const isBusy = (sites: SiteView[]): boolean => sites.filter((x) => x.built).length >= BUSY;

/** The made-up sites (North Germany) for the start screen, or null if the region's real `sites` can be shown. */
export const showcase = (sites: SiteView[]): SiteView[] | null => (isBusy(sites) ? null : SITES);
