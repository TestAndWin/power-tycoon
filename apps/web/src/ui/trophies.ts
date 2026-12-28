/** The trophies in the showcase: one picture per award, in gold or silver; `null` = not won yet (a shadow). */
import type { AwardKey } from '@power-tycoon/engine';

const EDGE = '#2a2016';
const LINE = `stroke="${EDGE}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const METAL = { gold: { a: '#f0bf3f', b: '#c98a17' }, silver: { a: '#d3d7dc', b: '#9aa1aa' } };

type Metal = (typeof METAL)['gold'];

const SHAPE: Record<Exclude<AwardKey, 'cup'>, (m: Metal) => string> = {
  // a spade
  firstPlant: (m) =>
    `<path d="M62 12h8v52h-8z" fill="#9a6a3a" ${LINE}/><path d="M50 6h32v9H50z" fill="${m.a}" ${LINE}/><path d="M44 58h44v22c0 14-12 20-22 26-10-6-22-12-22-26z" fill="${m.a}" ${LINE}/><path d="M66 64v32" ${LINE}/>`,
  // a turbine in the waves
  offshore: (m) =>
    `<path d="M63 44h6l3 60H60z" fill="${m.a}" ${LINE}/><path d="M24 102q10-9 21 0t21 0 21 0 21 0" fill="none" stroke="#5f9fd8" stroke-width="6" stroke-linecap="round"/><g fill="${m.a}" ${LINE}><path d="M66 42 62 4q8 6 7 36z"/><path d="M66 42 34 64q-1-10 30-25z"/><path d="M66 42 99 63q-10 4-34-19z"/></g><circle cx="66" cy="42" r="6" fill="${m.b}" ${LINE}/>`,
  // four regions around a globe
  europe: (m) =>
    `<circle cx="66" cy="54" r="44" fill="#2f5bd3" ${LINE}/><path d="M50 82q-8-18 6-26 2-18 20-20 14 2 12 16 6 14-8 18-6 14-30 12z" fill="${m.a}" ${LINE}/><g fill="${m.a}" ${LINE}><circle cx="66" cy="10" r="6"/><circle cx="110" cy="54" r="6"/><circle cx="22" cy="54" r="6"/><circle cx="66" cy="98" r="6"/></g>`,
  // a flash
  mw500: (m) => `<path d="M76 4 38 60h24l-10 44 42-60H68z" fill="${m.a}" ${LINE}/>`,
  // a seedling
  co2: (m) =>
    `<path d="M66 104V60" ${LINE}/><path d="M66 76C22 74 22 32 30 12c30 4 46 26 36 64z" fill="#4aa35a" ${LINE}/><path d="M66 84c2-34 20-42 42-42 2 26-14 44-42 42z" fill="${m.a}" ${LINE}/>`,
  // a battery
  storage: (m) =>
    `<path d="M54 6h24v10H54z" fill="${m.b}" ${LINE}/><rect x="38" y="16" width="56" height="86" rx="9" fill="${m.a}" ${LINE}/><path d="M70 28 50 62h14l-4 28 22-36H68z" fill="#fff" ${LINE}/>`,
};

export const trophy = (k: Exclude<AwardKey, 'cup'>, metal: keyof typeof METAL | null): string =>
  `<svg class="trophy${metal ? '' : ' none'}" viewBox="0 0 132 124" aria-hidden="true"><path d="M34 118h64l-6-14H40z" fill="#3a2d20" ${LINE}/>${SHAPE[k](METAL[metal ?? 'gold'])}</svg>`;
