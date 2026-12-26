import { createContext, Fragment, useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Ref } from "../core/metrics.ts";
import type { Lang } from "../core/prompts.ts";
import type { Loc } from "../core/schema.ts";
import { air, isFig, type Book, type Fig, type Seg } from "./book.ts";
import type { Words } from "./i18n.ts";
import { loc } from "./format.ts";
import { ring, stroke, wave } from "./mark.ts";

/** What is marked right now. One thing at a time, on the answer and on the page of the filing alike. */
export type Pick = { key: string; at: Ref[]; how?: string };
export type Ui = { lang: Lang; w: Words; b: Book; sel: Pick | null; fresh: boolean; /** `quiet` marks without opening the page on a phone. */ pick(p: Pick, quiet?: boolean): void };
export const UiContext = createContext<Ui>(null as unknown as Ui);
export const useUi = () => useContext(UiContext);

export const keyOf = (at: Ref[]) => at.map((r) => `${r.c}${r.k === undefined ? "" : `.${r.k}`}${r.pct ? "p" : ""}`).join("_");
export const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
export const phone = () => innerWidth < 600;

/** Draws a mark that fits the element it stands in, and again when that element changes size. */
export function Mark({ kind, id, go }: { kind: "full" | "under" | "row" | "wave" | "ring"; id?: string; go?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const s = ref.current!, el = s.parentElement!;
    const draw = () => {
      const W = el.offsetWidth, H = el.offsetHeight;
      if (!W) return;
      const size = parseFloat(getComputedStyle(el).fontSize), k = id ?? "";
      const put = (x: number, y: number, w: number, h: number, d: string) => { s.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; s.innerHTML = d; };
      if (kind === "full") { const o = size * 0.13, h = Math.max(size * 1.12, 20); put(-o, H / 2 - h / 2 + size * 0.02, W + 2 * o, h, stroke(W + 2 * o, h, k)); }
      else if (kind === "under") { const o = size * 0.05, h = Math.max(size * 0.2, 5); put(-o, H / 2 + size * 0.36, W + 2 * o, h, stroke(W + 2 * o, h, k)); }
      else if (kind === "row") { const h = phone() ? H - 8 : 30; put(-9, (H - h) / 2, W + 18, h, stroke(W + 18, h, k)); }
      else if (kind === "wave") put(0, H - 3, W, 6, wave(W));
      else put(-14, -7, W + 23, H + 15, ring(W + 23, H + 15));
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [kind, id]);
  return <svg ref={ref} aria-hidden="true" className={kind === "wave" || kind === "ring" ? "red" : `s m-${kind}${go && !calm() ? " go" : ""}`} />;
}

/** A figure. Every one that has a place in the filing can be clicked. `big` is underlined at rest, the others on hover. */
export function F({ f, big, children, className = "" }: { f: Fig | null | undefined; big?: boolean; children?: ReactNode; className?: string }) {
  const u = useUi();
  if (!f) return <span className="nil">–</span>;
  const body = children ?? <Unit t={f.t} />;
  if (!f.at.length) return <span className={`num ${className}`}>{body}</span>;
  const key = keyOf(f.at), on = u.sel?.key === key;
  return (
    <button type="button" className={`fig ${big ? "big" : "q"} ${className}`} aria-pressed={on} onClick={() => u.pick({ key, at: f.at, how: f.how })}>
      {body}{on ? <Mark kind="full" id={key} go={u.fresh} /> : big ? <Mark kind="under" id={key} /> : null}
    </button>
  );
}
/** "655.9 亿元": the unit is set smaller where the stylesheet asks for it. */
const Unit = ({ t }: { t: string }) => {
  const m = t.match(/^([−(]?)((?:HK\$|US\$|RMB)?)([\d,.–]+%?)(.*)$/);
  return m && (m[2] || m[4]) ? <>{m[1]}{m[2] && <u>{m[2]}</u>}{m[3]}{m[4] && <u>{m[4]}</u>}</> : <>{t}</>;
};

/** Text with figures in it. */
export function T({ s, big }: { s: Seg[]; big?: boolean }) {
  return <>{s.map((x, i) => (isFig(x) ? <F key={i} f={x} big={big} /> : <span key={i}>{air(x.replaceAll("|", ""))}</span>))}</>;
}

/** The sentence at the top of a view. Chinese breaks only between phrases, and a new sentence takes a new line. */
export function Answer({ s }: { s: Seg[] }) {
  const u = useUi();
  if (u.lang === "en") return <h1 className="ans"><T s={s} big /></h1>;
  const groups: Seg[][] = [[]];
  for (const x of s) {
    if (isFig(x)) { groups.at(-1)!.push(x); continue; }
    x.split("|").forEach((t, i) => { if (i) groups.push([]); if (t) groups.at(-1)!.push(t); });
  }
  const all = groups.filter((g) => g.length), ends = (g: Seg[]) => { const z = g.at(-1); return typeof z === "string" && z.endsWith("。"); };
  return <h1 className="ans">{all.map((g, i) => <Fragment key={i}><span className="ph"><T s={g} big /></span>{ends(g) && i < all.length - 1 && <br />}</Fragment>)}</h1>;
}

/** The page a statement comes from. Clicking it marks the words there. */
export function Page({ c }: { c: number | number[] | undefined | null }) {
  const u = useUi(), all = (Array.isArray(c) ? c : [c]).filter((x): x is number => typeof x === "number");
  if (!all.length) return null;
  const at = all.map((x) => ({ c: x })), key = keyOf(at), on = u.sel?.key === key, n = u.b.A.cites[all[0]].p;
  return (
    <button type="button" className="pg" aria-pressed={on} aria-label={u.w.page(n)} onClick={() => u.pick({ key, at })}>
      <span>p.{n}{on && <Mark kind="full" id={key} go={u.fresh} />}</span>
    </button>
  );
}

/** Words that end with their page. The tag keeps the last word with it, so it never starts a line alone. */
export function Cited({ t, c }: { t: string; c: number | number[] | undefined | null }) {
  const s = air(t).trimEnd(), k = /[\u4e00-\u9fff。；）」]$/.test(s) ? s.length - 2 : Math.max(s.lastIndexOf(" ") + 1, s.length - 16);
  return <>{s.slice(0, k)}<span className="nb">{s.slice(k)}<Page c={c} /></span></>;
}

/** A statement of the model with its page. */
export function Said({ x, className = "" }: { x: (Loc & { c?: number }) | null | undefined; className?: string }) {
  const u = useUi();
  return x ? <p className={`said ${className}`}><Cited t={loc(x, u.lang)} c={x.c} /></p> : null;
}
