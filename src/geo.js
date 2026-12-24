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

// переход подробной земли в грубую у края карты; на западе он узкий, там Сырдарья и дома
export const edgeOf = (x, z) => Math.max(smooth(HALF - 7500, HALF - 600, Math.max(x, Math.abs(z))), smooth(HALF - 3000, HALF - 600, -x));
