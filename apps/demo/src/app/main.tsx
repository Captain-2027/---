import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Cite } from "../core/assemble.ts";
import type { Lang } from "../core/prompts.ts";
import { Ask } from "./ask.tsx";
import { Book, isFig } from "./book.ts";
import { type Doc, openSample } from "./doc.ts";
import { Start, type SampleCard } from "./entry.tsx";
import { TASK_OF, VIEWS, words, type View } from "./i18n.ts";
import { covers, drop, take, type Cover } from "./keep.ts";
import { analyse, reopen, type Run } from "./live.ts";
import { where } from "./files.ts";
import { say } from "./say.ts";
import { SECTION } from "./sections.tsx";
import { Source } from "./source.tsx";
import { calm, keyOf, phone, UiContext, type Pick } from "./ui.tsx";

declare const __SAMPLES__: SampleCard[];
declare global { namespace JSX { interface IntrinsicElements { "claude-people": object; "claude-comment": object; "claude-share": object } } }

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* not kept */ } } };
type Route = { code: string; view: View; sheet: boolean } | null;
/** #02636-results, and #02636-results-source while the page of the filing is open on a phone. A reader's own filing has "u" and a hash of its bytes in place of the stock code. */
const parse = (): Route => {
  const [code, view, extra] = location.hash.slice(1).split("-");
  return /^(\d{5}|u[0-9a-f]{6,14})$/.test(code ?? "") ? { code, view: VIEWS.includes(view as View) ? (view as View) : "company", sheet: extra === "source" } : null;
};
/** A link can name its language: ?lang=zh. Without one the public copy opens in English, the others in Chinese. */
const named = new URLSearchParams(location.search).get("lang");
const firstLang = (): Lang => { const l = named ?? store.get("lang"); return l === "en" || l === "zh" ? l : where === "site" ? "en" : "zh"; };
const isSample = (c: string) => __SAMPLES__.some((s) => s.code === c);

function App() {
  const [lang, setLang] = useState<Lang>(firstLang), [route, setRoute] = useState<Route>(parse), [docs, setDocs] = useState<Record<string, Doc>>({}), [mine, setMine] = useState<Cover[]>([]);
  const [seen, setSeen] = useState(() => store.get("intro") === "seen"), [busy, setBusy] = useState<string | null>(null), [wash, setWash] = useState(false);
  // a sample whose data did not arrive, and an address nothing is kept for
  const [failed, setFailed] = useState<string | null>(null), [lost, setLost] = useState<string | null>(null);
  const kept = useRef(docs), runs = useRef<Record<string, Run>>({});
  const put = (d: Doc) => { kept.current = { ...kept.current, [d.code]: d }; setDocs(kept.current); };
  const w = words[lang], other = () => { setLang(lang === "zh" ? "en" : "zh"); if (named) history.replaceState(history.state, "", location.pathname + location.hash); };

  /** Makes a filing ready to read: a sample from its files, the reader's own from this browser. False when there is none. */
  async function load(code: string): Promise<boolean> {
    if (kept.current[code]) return true;
    if (isSample(code)) { const d = await openSample(code); if (!kept.current[code]) put(d); return true; }
    const k = code[0] === "u" ? await take(code) : null;
    if (k && !kept.current[code]) { const r = reopen(k, put); runs.current[code] = r; put(r.doc); }
    return !!k;
  }
  const reach = (code: string) => load(code).then((ok) => { setFailed(null); if (!ok) setLost(code); }, () => setFailed(code));
  const see = (v: boolean) => { setSeen(v); store.set("intro", v ? "seen" : ""); };
  const enter = (code: string, view: View = "company") => { see(true); setWash(true); location.hash = `${code}-${view}`; };

  useEffect(() => { const f = () => { setRoute(parse()); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  useEffect(() => { document.documentElement.lang = lang === "zh" ? "zh-CN" : "en"; store.set("lang", lang); }, [lang]);
  // the introduction is told with the first sample
  const code = route?.code ?? null;
  useEffect(() => { if (code) reach(code); else { load(__SAMPLES__[0].code).catch(() => {}); covers().then(setMine); document.title = w.name; } }, [code]);

  const doc = code ? docs[code] : undefined;
  if (route && doc) return (
    <Reader key={doc.code} doc={doc} view={route.view} sheet={route.sheet} lang={lang} onLang={other} wash={wash} onWashed={() => setWash(false)} again={runs.current[doc.code]?.again}
      cite={(add) => { const r = runs.current[doc.code]; if (r) return r.cite(add); const d = kept.current[doc.code], n = d.A.cites.length; put({ ...d, A: { ...d.A, cites: [...d.A.cites, ...add] } }); return n; }} />
  );
  if (code && lost !== code) return (
    <div className="opening" role="status">{failed === code ? <div><p>{w.openFail}</p><button type="button" className="btn" onClick={() => { setFailed(null); reach(code); }}>{w.retry}</button><a className="txt" href="#start">{w.change}</a></div> : w.opening}</div>
  );
  return (
    <Start lang={lang} onLang={other} samples={__SAMPLES__} mine={mine} demo={docs[__SAMPLES__[0].code] ?? null} seen={seen} notice={!code ? null : code[0] === "u" ? "lostUpload" : "notHere"} failed={failed} busy={busy}
      onSeen={(v) => { see(v); if (code) location.hash = "start"; }}
      onOpen={async (c, v) => { setBusy(c); setFailed(null); try { if (await load(c)) enter(c, v); else setLost(c); } catch { setFailed(c); } finally { setBusy(null); } }}
      onKnown={async (c) => { const ok = await load(c); if (ok) enter(c); return ok; }}
      onAgree={(up, s) => { const r = analyse(up, s, put); runs.current[up.code] = r; put(r.doc); enter(up.code); }}
      onDrop={(c) => { runs.current[c]?.stop(); delete runs.current[c]; const { [c]: _, ...rest } = kept.current; kept.current = rest; setDocs(rest); setMine(mine.filter((m) => m.code !== c)); drop(c); }} />
  );
}

/** The open book: answers on the left, the filing on the right. */
function Reader({ doc, view, sheet, lang, onLang, wash, onWashed, again, cite }: {
  doc: Doc; view: View; sheet: boolean; lang: Lang; onLang(): void; wash: boolean; onWashed(): void; again?: Run["again"]; cite(add: Cite[]): number;
}) {
  const w = words[lang], F = doc.A.filing;
  const b = useMemo(() => new Book(doc.A, lang), [doc.A, lang]);
  // on arrival the first figure of the sentence is marked; after that, whatever was clicked in this view
  const [own, setOwn] = useState<{ view: View; sel: Pick } | null>(null);
  const start = useMemo(() => { const f = say(view, b).find((x) => isFig(x) && x.at.length > 0); return isFig(f) ? { key: keyOf(f.at, f.id), at: f.at, how: f.how, t: f.eq ?? f.t } : null; }, [view, b]);
  const sel = own?.view === view ? own.sel : start, fresh = own?.view === view;
  const here = `${doc.code}-${view}`;
  // the page of the filing that rose over the answers goes the way it came: with the back button, or as if by it
  const rose = useRef(false);
  const pick = (p: Pick, quiet?: boolean) => { setOwn({ view, sel: p }); if (!quiet && phone() && !sheet) { rose.current = true; location.hash = `${here}-source`; } };
  const close = () => { if (rose.current) history.back(); else location.replace(`#${here}`); };
  useEffect(() => { if (!sheet) rose.current = false; }, [sheet]);
  const task = TASK_OF[view], state = doc.state[task], Section = SECTION[view], next = VIEWS[VIEWS.indexOf(view) + 1];

  const came = useRef(true);
  useLayoutEffect(() => {
    scrollTo(0, 0);
    // the link that was followed may have gone with the view it stood in
    if (!came.current && document.activeElement === document.body) document.querySelector<HTMLElement>("h1.ans")?.focus({ preventScroll: true });
    came.current = false;
  }, [view]);
  useEffect(() => { document.title = `${(lang === "zh" && F.short.zh) || F.short.en} – ${w.name}`; }, [lang, F]);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { const n = nav.current, c = n?.querySelector<HTMLElement>("[aria-current]"); if (n && c && n.scrollWidth > n.clientWidth + 8) n.scrollTo({ left: c.offsetLeft - n.offsetLeft - 64 }); }, [view, lang]);
  // the figure that was tapped stays in sight above the page
  useEffect(() => {
    document.body.classList.toggle("sheeton", sheet);
    if (sheet && phone()) {
      const e = document.querySelector<HTMLElement>(".read [aria-pressed=true]"), s = document.querySelector<HTMLElement>(".src");
      if (e && s) { const y = e.getBoundingClientRect(), room = innerHeight - s.offsetHeight; if (y.bottom > room - 12 || y.top < 8) scrollBy({ top: y.top - room * 0.55 }); }
    }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && sheet) close(); };
    addEventListener("keydown", esc);
    return () => { removeEventListener("keydown", esc); document.body.classList.remove("sheeton"); };
  }, [sheet, here, sel]);
  // the field of ink shrinks to the one stroke on the first figure
  useLayoutEffect(() => {
    if (!wash) return;
    onWashed();
    if (calm()) return;
    const d = document.createElement("div");
    d.className = "wash";
    document.body.append(d);
    requestAnimationFrame(() => {
      const r = document.querySelector(".ans .fig[aria-pressed=true]")?.getBoundingClientRect() ?? { top: 90, right: innerWidth * 0.3, bottom: 130, left: 56 };
      const a = d.animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: `inset(${r.top}px ${innerWidth - r.right}px ${innerHeight - r.bottom}px ${r.left}px)` }], { duration: 620, easing: "cubic-bezier(.7,0,.15,1)" });
      a.onfinish = a.oncancel = () => d.remove();
    });
  }, []);

  const ok = doc.A.checks.filter((c) => c.ok).length, tasks = Object.values(doc.state), done = tasks.filter((s) => s === "done").length;
  const why = doc.error === "not_granted" ? w.denied : doc.error === "rate_limited" ? w.limited : doc.error === "unfinished" ? w.unfinished : w.failed;
  return (
    <UiContext.Provider value={{ lang, w, b, sel, fresh, pick }}>
      <div className="book">
        <div className="read" data-view={view}>
          <header className="run">
            <b>{(lang === "zh" && F.short.zh) || F.short.en}</b><span className="m">{F.code && `${F.code}.HK`}<i>{w.pages(F.pages)}</i></span>
            <span className="tools"><a className="txt" href="#start">{w.change}</a><button type="button" className="txt" lang={lang === "zh" ? "en" : "zh-CN"} title={w.otherTitle} onClick={onLang}>{w.other}</button><claude-people /><claude-comment /><claude-share /></span>
          </header>
          <nav className="six" ref={nav} aria-label={w.name}>{VIEWS.map((v) => { const s = doc.state[TASK_OF[v]]; return <a key={v} href={`#${doc.code}-${v}`} aria-current={v === view ? "page" : undefined} className={`s-${s}`}>{w.views[v]}{s === "run" && <span className="dot" role="img" aria-label={w.running} />}</a>; })}</nav>
          <article className="main" key={view}>
            {state === "done" ? <Section doc={doc} /> : (
              <div className="hold-on" role="status">
                <h1 className="ans" tabIndex={-1}>{state === "fail" ? why : state === "run" ? w.running : w.wait}</h1>
                {state === "fail" ? <>{doc.error === "signed_out" && <p className="lead">{w.needClaude(where)}</p>}<button type="button" className="btn" onClick={() => again?.()}>{doc.error === "unfinished" ? w.resume : w.retry}</button></>
                  : <><div className="cells" aria-hidden="true">{VIEWS.map((v) => <i key={v} className={`s-${doc.state[TASK_OF[v]]}`} />)}</div><p className="lead">{w.doneOf(done, tasks.length)}</p></>}
              </div>
            )}
            {next && state === "done" && <a className="next" href={`#${doc.code}-${next}`}>{w.nextQ}{lang === "zh" ? "：" : ": "}{w.views[next]}</a>}
            <footer className="end">
              {view === "company" && done === tasks.length && doc.A.cites.length > 0 && <span>{w.proof(doc.A.cites.length, ok, doc.A.checks.length)}</span>}
              {view === "company" && !doc.sample && doc.A.dropped.length > 0 && <span>{w.dropped(doc.A.dropped.length)}</span>}
              <span>{where === "site" ? w.openLegal : w.legal}</span>
              {F.url && <a className="txt" href={F.url} target="_blank" rel="noreferrer">{w.official}</a>}
            </footer>
          </article>
          <Ask doc={doc} cite={cite} />
        </div>
        <Source doc={doc} onClose={close} />
      </div>
    </UiContext.Provider>
  );
}

createRoot(document.getElementById("app")!).render(<App />);
