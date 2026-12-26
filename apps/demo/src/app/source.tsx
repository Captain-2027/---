import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Box } from "../core/types.ts";
import type { Book } from "./book.ts";
import { type Doc, type Picture, placed, printedAt } from "./doc.ts";
import { stroke } from "./mark.ts";
import { calm, phone, useUi, type Pick } from "./ui.tsx";
import { chapterName } from "./i18n.ts";

type Shown = { n: number; pic: Picture };
/**
 * A page of the filing with the marks on it. It opens on the marks, cropped to the printed area, and never starts in the
 * middle of a printed line. `near` (the intro, and phones) comes closer; `level` keeps the mark at the height of an element.
 */
export function PageView({ doc, n, boxes, id, go, whole = false, near = false, level, fallback }:
  { doc: Doc; n: number; boxes: Box[]; id: string; go: boolean; whole?: boolean; near?: boolean; level?: () => HTMLElement | null; fallback?: string }) {
  const u = useUi();
  const view = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), marks = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown | null>(null), [bad, setBad] = useState<number | null>(null), [slow, setSlow] = useState(false);
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => live && setSlow(true), 350);
    doc.picture(n).then(async (pic) => { const i = new Image(); i.src = pic.url; await i.decode().catch(() => {}); return pic; })
      .then((pic) => { if (live) { setShown({ n, pic }); setBad(null); } }, () => { if (live) setBad(n); })
      .finally(() => { clearTimeout(wait); if (live) setSlow(false); });
    return () => { live = false; clearTimeout(wait); };
  }, [doc.code, n]);

  const ready = shown?.n === n ? shown.pic : null;
  const lay = (moving: boolean, draw: boolean) => {
    const v = view.current, s = sheet.current, m = marks.current;
    if (!v || !s || !m || !shown) return;
    const p = shown.pic, W = v.clientWidth, VH = v.clientHeight, on = shown.n === n ? boxes : [];
    if (!W || !VH) return;
    const right = on.length ? Math.max(...on.map((b) => b[0] + b[2])) : p.x1, small = phone();
    let a = Math.max(0, p.x0 - 0.035), b = Math.min(1, p.x1 + 0.035);
    if (near || (small && !whole)) { a = Math.max(0, p.x0 - 0.03); b = Math.min(1, Math.max(right + 0.03, a + (near ? 0.44 : 0.5))); }
    let w = W / (b - a);
    if (whole && !small) { w = Math.min((VH * p.w) / p.h, W); a = 0; }
    else if (whole) { w = W * 2.3; a = on.length ? Math.min(Math.max(0, on[0][0] - 0.02), 1 - W / w) : Math.max(0, p.x0 - 0.02); }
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
      {bad === n && <div className="blank"><p>{u.w.pageFail}</p>{fallback && <blockquote lang="en">{fallback}</blockquote>}</div>}
      {slow && !ready && bad !== n && <p className="slow" role="status">{u.w.loadingPage}</p>}
    </div>
  );
}

/** The words a pick stands for, as printed: a table figure, the sum behind a calculated one, or a quote. */
function caption(b: Book, sel: Pick | null) {
  if (!sel?.at.length) return null;
  const one = sel.at.length === 1 ? printedAt(b.A, sel.at[0]) : null;
  if (sel.how) return { label: "", value: sel.how };
  return one ?? { label: b.A.cites[sel.at[0].c].q, value: "" };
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
  const ch = [...F.chapters].reverse().find((c) => n >= c.from && n <= c.to), said = caption(b, sel), label = F.labels[n - 1];
  const name = (c: typeof ch) => (!c ? "" : c.key === "other" || c.key === "appendix" ? c.title : chapterName(c.key, u.lang));
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!list) return;
    menu.current?.querySelector<HTMLElement>("[aria-current]")?.scrollIntoView({ block: "center" });
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.current?.contains(e.target as Node)) { setList(false); e.stopPropagation(); } };
    addEventListener("pointerdown", off); addEventListener("keydown", off, true);
    return () => { removeEventListener("pointerdown", off); removeEventListener("keydown", off, true); };
  }, [list]);

  return (
    <aside className="src" aria-label={w.source}>
      <div className="cap">
        <div className="chap" ref={menu}>
          <button type="button" aria-expanded={list} aria-haspopup="true" onClick={() => setList(!list)}>
            <b>{w.page(n)}</b><span>{name(ch)}</span><i aria-hidden="true" />
          </button>
          {list && <ul>{F.chapters.map((c) => <li key={c.from + c.title}><button type="button" aria-current={c === ch ? "true" : undefined} onClick={() => turn(c.from)}><span>{name(c)}</span><span>{c.from}</span></button></li>)}</ul>}
        </div>
        <span className="turn">
          <button type="button" aria-label={w.prev} disabled={n <= 1} onClick={() => turn(n - 1)}>‹</button>
          <button type="button" aria-label={w.nextPage} disabled={n >= last} onClick={() => turn(n + 1)}>›</button>
        </span>
        <button type="button" className="txt" onClick={() => setWhole(!whole)}>{whole ? w.near : <><span className="wide">{w.whole}</span><span className="slim">{w.zoom}</span></>}</button>
        <button type="button" className="txt x" onClick={onClose}>{w.close}</button>
      </div>
      <div className="as">
        {spot ? <p lang="en" title={said?.label}>{said?.label && <span>{said.label}</span>}{said?.value && <em>{said.value}</em>}</p>
          : <button type="button" className="txt" onClick={() => setTurned(null)}>{w.back(home)}</button>}
        {spot && spots.filter((s) => s.n !== n).map((s) => <button type="button" className="txt" key={s.n} onClick={() => turn(s.n)}>{w.also(s.n)}</button>)}
        {label && label !== String(n) && spots.length < 2 && <span className="lab">{w.printed(label)}</span>}
      </div>
      <PageView doc={doc} n={n} boxes={spot?.boxes ?? []} id={`${sel?.key}@${n}`} go={u.fresh} whole={whole} fallback={sel?.at[0] ? doc.A.cites[sel.at[0].c].q : undefined} />
    </aside>
  );
}
