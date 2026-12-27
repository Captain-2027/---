import { createContext, Fragment, useContext, useLayoutEffect, useRef, type ReactNode } from "react";
import type { Ref } from "../core/metrics.ts";
import type { Lang } from "../core/prompts.ts";
import type { Loc } from "../core/schema.ts";
import { air, isFig, type Book, type Fig, type Seg } from "./book.ts";
import type { Words } from "./i18n.ts";
import { loc } from "./format.ts";
import { ring, stroke, wave } from "./mark.ts";

/** What is marked right now. One thing at a time, on the answer and on the page of the filing alike. */
export type Pick = { key: string; at: Ref[]; how?: string; /** The figure as the answer writes it. */ t?: string };
export type Ui = { lang: Lang; w: Words; b: Book; sel: Pick | null; fresh: boolean; /** `quiet` marks without opening the page on a phone. */ pick(p: Pick, quiet?: boolean): void };
export const UiContext = createContext<Ui>(null as unknown as Ui);
export const useUi = () => useContext(UiContext);

export const keyOf = (at: Ref[], id = "") => at.map((r) => `${r.c}${r.k === undefined ? "" : `.${r.k}`}${r.pct ? "p" : ""}`).join("_") + (id && `~${id}`);
export const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
/** Too little room for the filing beside the answers: it opens over them. The stylesheet draws the line at the same sizes. */
export const phone = () => innerWidth < 600 || innerHeight < 500;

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
      else put(-11, -4, W + 19, H + 8, ring(W + 19, H + 8));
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
  const key = keyOf(f.at, f.id), on = u.sel?.key === key;
  return (
    <button type="button" className={`fig ${big ? "big" : "q"} ${className}`} aria-pressed={on} onClick={() => u.pick({ key, at: f.at, how: f.how, t: f.eq ?? f.t })}>
      {body}{on ? <Mark kind="full" id={key} go={u.fresh} /> : big ? <Mark kind="under" id={key} /> : null}
    </button>
  );
}
/** "655.9 亿元": the unit is set smaller where the stylesheet asks for it. The closing bracket of a negative hangs, so that digits stand under digits. */
const Unit = ({ t }: { t: string }) => {
  if (/^\(.*\)$/.test(t)) return <>{t.slice(0, -1)}<span className="hb">)</span></>;
  const m = t.match(/^([−(]?)((?:HK\$|US\$|RMB)?)([\d,.–]+%?)(.*)$/);
  return m && (m[2] || m[4]) ? <>{m[1]}{m[2] && <u>{m[2]}</u>}{m[3]}{m[4] && <u>{m[4]}</u>}</> : <>{t}</>;
};

const words = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
/** Chinese with a place to break between words, for lines that would otherwise break inside one. */
const loose = (t: string): ReactNode => {
  if (!words || !/[\u4e00-\u9fff]{5}/.test(t)) return t;
  const all = [...words.segment(t)];
  return all.map((x, i) => <Fragment key={i}>{i > 0 && x.isWordLike && all[i - 1].isWordLike && <wbr />}{x.segment}</Fragment>);
};
/** Running text. A number never leaves its unit at the end of a line. */
export function Tx({ t, big }: { t: string; big?: boolean }) {
  return <>{air(t).split(/((?:人民币 )?\d[\d,.]*\u00a0(?:[亿万千]+(?:[港美]?元|部|台|股|人|次|个|家|套|件|颗|吨|平方米)?|[港美]元|百万元|平方米|小时|[\u4e00-\u9fff]))/).map((x, i) => (i % 2 ? <span className="nb" key={i}>{x}</span> : big ? <Fragment key={i}>{loose(x)}</Fragment> : x))}</>;
}

const plain = (t: string) => t.replace(/[|¦]/g, "");
/** Text with figures in it. A figure keeps the punctuation that follows it. */
export function T({ s, big }: { s: Seg[]; big?: boolean }) {
  const out: ReactNode[] = [];
  for (let i = 0; i < s.length; i++) {
    const x = s[i], next = s[i + 1];
    if (!isFig(x)) { out.push(<Tx key={i} t={plain(x)} big={big} />); continue; }
    const stop = typeof next === "string" ? next.match(/^[，。；、：,.;:!?）)]+/)?.[0] : undefined;
    if (!stop) { out.push(<F key={i} f={x} big={big} />); continue; }
    out.push(<span className="nb" key={i}><F f={x} big={big} />{stop}</span>, <Tx key={`t${i}`} t={plain((next as string).slice(stop.length))} big={big} />);
    i++;
  }
  return <>{out}</>;
}

/** Cuts text with figures at a mark. */
const split = (s: Seg[], at: string): Seg[][] => {
  const groups: Seg[][] = [[]];
  for (const x of s) {
    if (isFig(x)) { groups.at(-1)!.push(x); continue; }
    x.split(at).forEach((t, i) => { if (i) groups.push([]); if (t) groups.at(-1)!.push(t); });
  }
  return groups.filter((g) => g.length);
};
/** The sentence at the top of a view. Chinese breaks only between phrases, inside one only where it has to, and a new sentence takes a new line. */
export function Answer({ s }: { s: Seg[] }) {
  const u = useUi();
  if (u.lang === "en") return <h1 className="ans" tabIndex={-1}><T s={s} big /></h1>;
  const all = split(s, "|"), ends = (g: Seg[]) => { const z = g.at(-1); return typeof z === "string" && z.endsWith("。"); };
  return <h1 className="ans" tabIndex={-1}>{all.map((g, i) => <Fragment key={i}><span className="ph">{split(g, "¦").map((p, k, of) => (of.length > 1 ? <span className="ph" key={k}><T s={p} big /></span> : <T key={k} s={p} big />))}</span>{ends(g) && i < all.length - 1 && <br />}</Fragment>)}</h1>;
}

/** The places that prove an item: one, or more when one passage does not hold every fact of it. */
export const proof = (x: { c?: number; c2?: number; c3?: number } | null | undefined): Ref[] => [x?.c, x?.c2, x?.c3].flatMap((c) => (typeof c === "number" ? [{ c }] : []));

/** Says which figures of a sentence its pages do not print. */
export function Odd({ at }: { at: Ref[] }) {
  const u = useUi(), x = at.flatMap((r) => u.b.A.cites[r.c].odd?.[u.lang] ?? []);
  return x.length ? <small className="odd">{air(u.w.odd([...new Set(x)]))}</small> : null;
}

/** The page a statement comes from, or all of its pages. Clicking it marks the words there. */
export function Page({ at }: { at: Ref[] }) {
  const u = useUi();
  if (!at.length) return null;
  const key = keyOf(at), on = u.sel?.key === key, n = [...new Set(at.map((r) => u.b.A.cites[r.c].p))].join(", ");
  return (
    <>
      <button type="button" className="pg" aria-pressed={on} aria-label={u.w.page(n)} onClick={() => u.pick({ key, at })}>
        <span>p.{n}{on && <Mark kind="full" id={key} go={u.fresh} />}</span>
      </button>
      <Odd at={at} />
    </>
  );
}

/** Where the last word of a text begins: it stays on one line with the page tag behind it. */
export function tailAt(s: string): number {
  let k = /[\u4e00-\u9fff。；）」]$/.test(s) ? Math.max(0, s.length - 2) : Math.max(s.lastIndexOf(" ") + 1, s.length - 16);
  while (k > 0 && /[\d.,%\u00a0亿万千百港美]/.test(s[k - 1])) k--;
  return k;
}
/** Words that end with their page. A click anywhere on them opens it; the tag is there for the keyboard. */
export function Cited({ t, at }: { t: string; at: Ref[] }) {
  // the page tag closes the sentence
  const u = useUi(), s = air(t).trimEnd().replace(/。$|(?<!\b(?:Ltd|Inc|Co|Corp|No|[A-Z]))\.$/, ""), k = tailAt(s);
  return (
    <span className={at.length ? "cite" : undefined} onClick={at.length ? (e) => { if (!(e.target as Element).closest("button") && getSelection()?.isCollapsed !== false) u.pick({ key: keyOf(at), at }); } : undefined}>
      <Tx t={s.slice(0, k)} /><span className="nb">{s.slice(k)}<Page at={at} /></span>
    </span>
  );
}

/** A statement of the model with its page. */
export function Said({ x, className = "" }: { x: (Loc & { c?: number; c2?: number }) | null | undefined; className?: string }) {
  const u = useUi();
  return x ? <p className={`said ${className}`}><Cited t={loc(x, u.lang)} at={proof(x)} /></p> : null;
}
