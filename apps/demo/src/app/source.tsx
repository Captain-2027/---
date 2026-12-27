import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Box } from "../core/types.ts";
import { air, type Book } from "./book.ts";
import { beside, type Doc, opens, type Picture, placed, printedAt } from "./doc.ts";
import { stroke } from "./mark.ts";
import { calm, phone, useUi, type Pick } from "./ui.tsx";
import { chapterTitle } from "./i18n.ts";

type Shown = { n: number; pic: Picture };
/**
 * A page of the filing with the marks on it. It opens on the marks, cropped to the printed area, and never starts in the
 * middle of a printed line. `near` (the intro, and phones) comes closer; `level` keeps the mark at the height of an element.
 * Marked words that would be too small to read are brought closer still, as long as all of them stay in sight.
 */
export function PageView({ doc, n, boxes, id, go, whole = false, near = false, level, fallback }:
  { doc: Doc; n: number; boxes: Box[]; id: string; go: boolean; whole?: boolean; near?: boolean; level?: () => HTMLElement | null; fallback?: string }) {
  const u = useUi();
  const view = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), marks = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown | null>(null), [bad, setBad] = useState<number | null>(null), [slow, setSlow] = useState(false), [tries, setTries] = useState(0);
  const absent = !!doc.only && !doc.only.includes(n);
  useEffect(() => {
    if (absent) return setBad(n);
    let live = true;
    const wait = setTimeout(() => live && setSlow(true), 350);
    doc.picture(n).then(async (pic) => { if (!(await opens(pic.url))) throw new Error("picture"); return pic; })
      .then((pic) => { if (live) { setShown({ n, pic }); setBad(null); } }, () => { if (live) setBad(n); })
      .finally(() => { clearTimeout(wait); if (live) setSlow(false); });
    return () => { live = false; clearTimeout(wait); };
  }, [doc.code, n, tries]);

  const ready = shown?.n === n ? shown.pic : null;
  const lay = (moving: boolean, draw: boolean) => {
    const v = view.current, s = sheet.current, m = marks.current;
    if (!v || !s || !m || !shown) return;
    const p = shown.pic, W = v.clientWidth, VH = v.clientHeight, on = shown.n === n ? boxes : [];
    if (!W || !VH) return;
    const right = on.length ? Math.max(...on.map((b) => b[0] + b[2])) : p.x1, left = on.length ? Math.min(...on.map((b) => b[0])) : p.x0, small = phone();
    let a = Math.max(0, p.x0 - 0.035), b = Math.min(1, p.x1 + 0.035);
    if (near || (small && !whole)) { a = Math.max(0, p.x0 - 0.03); b = Math.min(1, Math.max(right + (near ? 0.012 : 0.03), a + (near ? 0.44 : 0.5))); }
    let w = W / (b - a);
    if (whole && !small) { w = Math.min((VH * p.w) / p.h, W); a = 0; }
    else if (whole) { w = W * 2.3; a = on.length ? Math.min(Math.max(0, on[0][0] - 0.02), 1 - W / w) : Math.max(0, p.x0 - 0.02); }
    else if (p.w > p.h && w < p.w * 1.1) {
      // a table printed sideways: large enough to read, with the marks in the middle
      w = p.w * 1.1;
      const part = W / w;
      a = Math.min(Math.max(0, right - left > part || !on.length ? left - 0.02 : (left + right - part) / 2), Math.max(0, 1 - part));
    }
    else if (on.length && !near) {
      const tall = Math.min(...on.map((b) => b[3])) * ((w * p.h) / p.w), k = Math.min(2.2, (small ? 12 : 10) / tall), part = (b - a) / k;
      if (k > 1.2 && right - left + 0.05 < part) { w *= k; a = Math.max(a, right + 0.03 - part); }
    }
    const h = (w * p.h) / p.w;
    s.style.width = `${w}px`; s.style.height = `${h}px`;
    s.classList.toggle("mid", whole && !small);
    if (draw) m.innerHTML = on.map((x, i) => {
      const mh = Math.max(x[3] * h * 1.42, 14), mx = Math.max(4, w * 0.006), mw = x[2] * w + 2 * mx;
      return `<svg class="s${moving && !calm() ? " go" : ""}" aria-hidden="true" style="left:${x[0] * w - mx}px;top:${(x[1] + x[3] / 2) * h - mh / 2}px;width:${mw}px;height:${mh}px;animation-delay:${Math.min(i, 8) * 70}ms">${stroke(mw, mh, id + i)}</svg>`;
    }).join("");
    const mid = on.length ? on.reduce((t, x) => t + x[1] + x[3] / 2, 0) / on.length : 0;
    let top = Math.max(0, mid * h - VH * 0.5);
    const e = level?.();
    if (e && on.length && !small) { const r = e.getBoundingClientRect(); top = mid * h - (r.top + r.height / 2 - v.getBoundingClientRect().top); }
    else if (top > 0) { const max = h - VH; top = p.cuts.map((c) => c * h).filter((c) => c <= max).reduce((x, c) => (Math.abs(c - top) < Math.abs(x - top) ? c : x), 0); }
    v.scrollTo({ left: a * w, top, behavior: moving && !calm() && last.current === n ? "smooth" : "auto" });
    last.current = n;
  };
  const last = useRef(0);
  useLayoutEffect(() => { lay(go, true); }, [shown, id, whole, n]);
  const again = useRef(lay);
  again.current = lay;
  useEffect(() => {
    let w = 0, h = 0;
    const ro = new ResizeObserver(([e]) => { const r = e.contentRect; if (Math.abs(r.width - w) < 1 && Math.abs(r.height - h) < 1) return; w = r.width; h = r.height; again.current(false, true); });
    ro.observe(view.current!);
    document.fonts?.ready.then(() => again.current(false, true));
    return () => ro.disconnect();
  }, []);

  return (
    <div className="view" ref={view} tabIndex={near ? undefined : 0} role={near ? undefined : "region"} aria-label={near ? undefined : u.w.page(n)} aria-busy={!ready}>
      <div className="sheetpage" ref={sheet} hidden={bad === n}>
        {shown && <img src={shown.pic.url} alt={u.w.page(shown.n)} />}
        <div className="marks" ref={marks} />
      </div>
      {bad === n && <div className="blank"><p>{absent ? u.w.notShown : fallback ? u.w.pageReads : u.w.pageFail}</p>{fallback && <blockquote lang="en">{fallback}</blockquote>}{doc.A.filing.url && <a className="txt" href={`${doc.A.filing.url}#page=${n}`} target="_blank" rel="noreferrer">{u.w.officialPage(n)}</a>}{!absent && <button type="button" className="txt" onClick={() => { setBad(null); setTries(tries + 1); }}>{u.w.retry}</button>}</div>}
      {slow && !ready && bad !== n && <p className="slow" role="status">{u.w.loadingPage}</p>}
    </div>
  );
}

/** The words a pick stands for, as printed: a table figure, the sum behind a calculated one, or the passage on this page. */
function caption(b: Book, sel: Pick | null, n: number): { label: string; value: string; unit?: string; is?: string } | null {
  if (!sel?.at.length) return null;
  const one = sel.at.length === 1 ? printedAt(b.A, sel.at[0]) : null, here = sel.at.map((r) => b.A.cites[r.c]).filter((c) => c?.p === n);
  const digits = (s: string) => s.replace(/[^\d.]/g, ""), t = sel.t ?? "";
  if (sel.how) return { label: "", value: sel.how, is: !sel.how.includes("→") && /\d/.test(t) ? t : "" };
  // the unit stands at the head of the table, so it is said here
  const S = b.S, row = S && [...S.pl, ...S.bs, ...S.cf, S.adjusted].some((r) => (r as { c?: number } | null | undefined)?.c === sel.at[0].c);
  if (one) return { ...one, unit: row ? S.unit : "", is: digits(t) && digits(t) !== digits(one.value) ? `${/^\(/.test(one.value) && !/^−/.test(t) ? "−" : ""}${t}` : "" };
  return { label: (here.length ? here : [b.A.cites[sel.at[0].c]]).map((c) => c.q).join(" … "), value: "" };
}

/** The number of the page, which can be typed over. */
function PageNo({ n, last, on }: { n: number; last: number; on(n: number): void }) {
  const { w, lang } = useUi(), [v, setV] = useState<string | null>(null);
  const go = () => { const to = Number(v); setV(null); if (v && to && to !== n) on(to); };
  return (
    <form className="no" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <label htmlFor="page-number">{lang === "zh" ? "第" : "Page"}</label>
      <input id="page-number" name="page-number" inputMode="numeric" autoComplete="off" aria-label={w.goPage} maxLength={4} style={{ width: `${String(last).length + 0.6}ch` }} value={v ?? n}
        onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} onBlur={go} onKeyDown={(e) => { if (e.key === "Escape" && v !== null) { setV(null); e.stopPropagation(); } }} />
      {lang === "zh" && <span>页</span>}
    </form>
  );
}

/** The right half of the book: the filing itself. */
export function Source({ doc, onClose }: { doc: Doc; onClose(): void }) {
  const u = useUi(), { w, sel, b } = u;
  const spots = useMemo(() => placed(doc.A, sel?.at ?? []), [sel, doc.A]);
  // turning pages by hand holds until something else is picked
  const [turned, setTurned] = useState<{ of: Pick | null; n: number } | null>(null), [whole, setWhole] = useState(false), [list, setList] = useState(false);
  const home = spots[0]?.n ?? 1, n = turned && turned.of === sel ? turned.n : home;
  const spot = spots.find((s) => s.n === n), F = doc.A.filing, last = F.pages;
  const turn = (to: number) => { setTurned({ of: sel, n: Math.min(last, Math.max(1, to)) }); setList(false); };
  const ch = [...F.chapters].reverse().find((c) => n >= c.from && n <= c.to), said = caption(b, sel, n), label = F.labels[n - 1];
  const before = beside(n, -1, last, doc.only), after = beside(n, 1, last, doc.only);
  const name = (c: typeof ch) => (c ? chapterTitle(c, u.lang) : "");
  const menu = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null), was = useRef(false);
  useEffect(() => {
    // the list took the focus with it
    if (!list && was.current && document.activeElement === document.body) opener.current?.focus({ preventScroll: true });
    was.current = list;
    if (!list) return;
    menu.current?.querySelector<HTMLElement>("[aria-current]")?.scrollIntoView({ block: "center" });
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node)) { setList(false); e.stopPropagation(); } };
    addEventListener("pointerdown", off); addEventListener("keydown", off, true);
    return () => { removeEventListener("pointerdown", off); removeEventListener("keydown", off, true); };
  }, [list]);

  return (
    <aside className="src" aria-label={w.source}>
      <div className="cap">
        <PageNo n={n} last={last} on={turn} />
        <div className="chap" ref={menu}>
          <button type="button" ref={opener} aria-expanded={list} aria-haspopup="true" aria-label={ch ? undefined : w.chapters} onClick={() => setList(!list)}><span>{name(ch) || w.chapters}</span><i aria-hidden="true" /></button>
          {list && <ul>{F.chapters.map((c) => <li key={c.from + c.title}><button type="button" aria-current={c === ch ? "true" : undefined} onClick={() => turn(c.from)}><span>{name(c)}</span><span>{c.from}</span></button></li>)}</ul>}
        </div>
        <span className="turn">
          <button type="button" aria-label={w.prev} disabled={!before} onClick={() => turn(before!)}>‹</button>
          <button type="button" aria-label={w.nextPage} disabled={!after} onClick={() => turn(after!)}>›</button>
        </span>
        {(!doc.only || doc.only.includes(n)) && <button type="button" className="txt" onClick={() => setWhole(!whole)}>{whole ? w.near : <><span className="wide">{w.whole}</span><span className="slim">{w.zoom}</span></>}</button>}
        <button type="button" className="txt x" onClick={onClose}>{w.close}</button>
      </div>
      <div className="as">
        {spot ? <p lang="en" title={said?.label}>{said?.label && <span>{said.label}</span>}{said?.value && <em>{said.value}</em>}{said?.is && <i>{said.unit && `${said.unit} `}= {air(said.is)}</i>}</p>
          : spots.length > 0 && <button type="button" className="txt" onClick={() => setTurned(null)}>{w.back(home)}</button>}
        {spot && spots.filter((s) => s.n !== n).map((s) => <button type="button" className="txt" key={s.n} onClick={() => turn(s.n)}>{w.also(s.n)}</button>)}
        {label && label !== String(n) && spots.length < 2 && <span className="lab">{w.printed(label)}</span>}
      </div>
      <PageView doc={doc} n={n} boxes={spot?.boxes ?? []} id={`${sel?.key}@${n}`} go={u.fresh} whole={whole} fallback={sel?.at.map((r) => doc.A.cites[r.c]).find((c) => c?.p === n)?.q} />
    </aside>
  );
}
