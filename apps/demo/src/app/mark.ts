/** The hand-made marks of the page as SVG paths: a highlighter stroke, a wavy red line, a red ring. Seeded, so a mark keeps its shape. */
const random = (s: number) => () => {
  s |= 0; s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const seed = (k: string) => [...k].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
const f = (n: number) => n.toFixed(1);

/** A chisel tip pulled from left to right: slanted ends, an edge that wavers, ink that pools where it stops. */
export function stroke(w: number, h: number, key: string): string {
  const r = random(seed(key)), k = Math.min(h * 0.26, 9), a = Math.min(h * 0.045, 1.6), tilt = Math.min(w * 0.012, h * 0.09) * (r() > 0.3 ? -1 : 1);
  const n = Math.max(2, Math.round(w / 70)), top: number[][] = [], bot: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    top.push([k + (w - k) * t + (i && i < n ? (r() - 0.5) * 8 : 0), tilt * t + (r() - 0.5) * 2 * a]);
    bot.push([(w - k) * t, h + tilt * t + (r() - 0.5) * 2 * a]);
  }
  const curve = (p: number[][]) => p.slice(1).map((q, i) => {
    const o = p[i], m = (q[0] - o[0]) / 3;
    return `C${f(o[0] + m)} ${f(o[1] + (r() - 0.5) * a)} ${f(q[0] - m)} ${f(q[1] + (r() - 0.5) * a)} ${f(q[0])} ${f(q[1])}`;
  }).join("");
  const e = w + h * 0.05 * r(), back = [...bot].reverse(), z = Math.min(h * 0.2, 7), y0 = h * (0.6 + r() * 0.08);
  const body = `M${f(top[0][0])} ${f(top[0][1])}${curve(top)}Q${f(e + 1.5)} ${f(tilt + h * 0.12)} ${f(w - k * 0.35)} ${f(h * 0.6 + tilt)}L${f(back[0][0])} ${f(back[0][1])}${curve(back)}Q-1.5 ${f(h * 0.86)} ${f(k * 0.35)} ${f(h * 0.5)}Z`;
  const pool = `M${f(w - z)} ${f(tilt + 1)}Q${f(w - z * 0.4)} ${f(tilt)} ${f(w - 1)} ${f(tilt + h * 0.03)}Q${f(w)} ${f(tilt + h * 0.2)} ${f(w - k * 0.45)} ${f(h * 0.62 + tilt)}L${f(w - k - 0.5)} ${f(h + tilt - 0.6)}L${f(w - k - z * 0.8)} ${f(h + tilt - 0.6)}Q${f(w - z - k * 0.2)} ${f(h * 0.5)} ${f(w - z)} ${f(tilt + 1)}Z`;
  const lap = `M${f(k * 0.4)} ${f(y0)}Q${f(w * 0.3)} ${f(y0 - h * 0.05)} ${f(w * 0.55)} ${f(y0 + tilt * 0.5)}T${f(w - k * 0.5)} ${f(y0 + tilt - h * 0.02)}L${f(w - k * 0.62)} ${f(y0 + tilt + h * 0.055)}Q${f(w * 0.6)} ${f(y0 + h * 0.07 + tilt * 0.5)} ${f(w * 0.3)} ${f(y0 + h * 0.035)}T${f(k * 0.3)} ${f(y0 + h * 0.05)}Z`;
  return `<path class="a" d="${body}"/><path class="b" opacity=".62" d="${pool}"/>${h > 9 ? `<path class="b" opacity=".5" d="${lap}"/>` : ""}`;
}

/** The red pen: a wavy line under a warning. */
export function wave(w: number): string {
  const r = random(w * 7 + 3);
  let d = "M0 2", x = 0, u = 1;
  while (x < w - 4) { const s = 5.2 + r() * 1.6; d += `q${f(s / 2)} ${f(u * (3.4 + r()))} ${f(s)} ${f((r() - 0.5) * 0.5)}`; x += s; u = -u; }
  return `<path d="${d}"/>`;
}
/** The red pen: a ring drawn round a figure. */
export const ring = (w: number, h: number) =>
  `<path d="M${f(w * 0.62)} 3C${f(w * 0.3)} -3 ${f(w * 0.02)} ${f(h * 0.12)} 2 ${f(h * 0.52)}C-1 ${f(h * 0.95)} ${f(w * 0.34)} ${f(h + 1)} ${f(w * 0.6)} ${f(h * 0.97)}C${f(w * 0.93)} ${f(h * 0.93)} ${f(w + 3)} ${f(h * 0.66)} ${f(w - 2)} ${f(h * 0.4)}C${f(w * 0.95)} ${f(h * 0.05)} ${f(w * 0.66)} ${f(-h * 0.06)} ${f(w * 0.42)} ${f(h * 0.07)}"/>`;
