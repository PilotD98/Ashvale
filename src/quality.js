// Graphics quality tiers. Read once at load; changing the tier reloads the page, because shaders,
// texture sizes, shadow maps and the post-processing chain are all built for one tier.
//   low     no shadows, no post-processing, 0.75 render scale, thinner grass and forests
//   medium  shadows, bloom, colour grade, FXAA                                    (the default)
//   high    medium + ambient occlusion, sun shafts, a larger shadow map, denser grass
// The tier comes from ?quality=low|medium|high in the address, else from the saved setting.
// For a settings screen:  import { getQuality, setQuality, QUALITY_LEVELS } from './quality.js'
//   getQuality()          -> 'low' | 'medium' | 'high'
//   setQuality('high')    saves the choice and reloads the page if it changed (returns false for a bad level)
const KEY = 'ashvale.quality';
export const QUALITY_LEVELS = ['low', 'medium', 'high'];
function read() {
  const m = /[?&]quality=(low|medium|high)\b/.exec(location.search);
  if (m) return m[1];
  try { const s = localStorage.getItem(KEY); if (QUALITY_LEVELS.includes(s)) return s; } catch (e) { /* storage blocked */ }
  return 'medium';
}
export const QUALITY = read();
export const LOWQ = QUALITY === 'low', HIGHQ = QUALITY === 'high';
export const getQuality = () => QUALITY;
export function setQuality(level, reload = true) {
  if (!QUALITY_LEVELS.includes(level)) return false;
  try { localStorage.setItem(KEY, level); } catch (e) { /* storage blocked: the address still carries it */ }
  if (level !== QUALITY && reload) {
    const u = new URL(location.href); u.searchParams.set('quality', level); location.href = u.toString();
  }
  return true;
}
// the title screen's Graphics button steps through the tiers
export const nextQuality = () => QUALITY_LEVELS[(QUALITY_LEVELS.indexOf(QUALITY) + 1) % QUALITY_LEVELS.length];
