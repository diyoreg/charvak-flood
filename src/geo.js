// Локальные координаты сцены: x — восток, z — юг, y — высота над уровнем моря, метры.
export const SIZE = 163840;
export const HALF = SIZE / 2;
export const CX = 466000 + HALF;
export const CY = 4499000 + HALF;
export const R_EARTH = 6371000;
export const toLocal = (e, n) => [e - CX, CY - n];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// К западу от квадрата карта продолжается ещё на полширины: там Сырдарья и Чардара. Снимок кончается чуть раньше тайлов.
export const WEST = -HALF - SIZE / 2;
export const BOX = { x0: -147000, x1: HALF, z0: -HALF, z1: HALF };
export const inside = (x, z, m = 0) => x > BOX.x0 + m && x < BOX.x1 - m && z > BOX.z0 + m && z < BOX.z1 - m;

// переход подробной земли в грубую у края карты; на западе и юге он узкий, там вода
export const edgeOf = (x, z) => Math.max(smooth(HALF - 7500, HALF - 600, Math.max(x, -z)), smooth(HALF - 3000, HALF - 600, z), smooth(140300, 146600, -x));
