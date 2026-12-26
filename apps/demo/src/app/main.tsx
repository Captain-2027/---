import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Cite } from "../core/assemble.ts";
import type { Lang } from "../core/prompts.ts";
import { Ask } from "./ask.tsx";
import { Book, isFig } from "./book.ts";
import { type Doc, openSample } from "./doc.ts";
import { Start, type SampleCard } from "./entry.tsx";
import { TASK_OF, VIEWS, words, type View } from "./i18n.ts";
import { analyse, type Run, type Sample, type Upload } from "./live.ts";
import { say } from "./say.ts";
import { SECTION } from "./sections.tsx";
import { Source } from "./source.tsx";
import { calm, keyOf, phone, UiContext, type Pick } from "./ui.tsx";

declare const __SAMPLES__: SampleCard[];
declare global { namespace JSX { interface IntrinsicElements { "claude-people": object; "claude-comment": object; "claude-share": object } } }

const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* not kept */ } } };
type Route = { code: string; view: View; sheet: boolean } | null;
/** #02636-results, and #02636-results-source while the page of the filing is open on a phone. */
const parse = (): Route => {
  const [code, view, extra] = location.hash.slice(1).split("-");
  return /^u?\d+$/.test(code ?? "") ? { code, view: VIEWS.includes(view as View) ? (view as View) : "company", sheet: extra === "source" } : null;
};

function App() {
  const [lang, setLang] = useState<Lang>(() => (store.get("lang") === "en" ? "en" : "zh")), [route, setRoute] = useState<Route>(parse), [docs, setDocs] = useState<Record<string, Doc>>({});
  const [seen, setSeen] = useState(() => store.get("intro") === "seen"), [busy, setBusy] = useState<string | null>(null), [wash, setWash] = useState(false), [failed, setFailed] = useState(false);
  const kept = useRef(docs), runs = useRef<Record<string, Run>>({});
  const put = (d: Doc) => { kept.current = { ...kept.current, [d.code]: d }; setDocs(kept.current); };
  const w = words[lang], sample = (c: string) => __SAMPLES__.some((s) => s.code === c);
  const load = async (code: string) => { if (!kept.current[code]) put(await openSample(code)); };

  useEffect(() => { const f = () => { setRoute(parse()); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  useEffect(() => { document.documentElement.lang = lang === "zh" ? "zh-CN" : "en"; store.set("lang", lang); }, [lang]);
  // the intro and a direct link both need a sample
  const want = route && sample(route.code) ? route.code : !route ? __SAMPLES__[0].code : null;
  useEffect(() => { if (want) load(want).then(() => setFailed(false), () => setFailed(true)); }, [want]);
  const see = (v: boolean) => { setSeen(v); store.set("intro", v ? "seen" : ""); };

  const doc = route ? docs[route.code] : undefined;
  if (route && doc) return (
    <Reader key={doc.code} doc={doc} view={route.view} sheet={route.sheet} lang={lang} onLang={() => setLang(lang === "zh" ? "en" : "zh")} wash={wash} onWashed={() => setWash(false)}
      again={runs.current[doc.code]?.again}
      cite={(add) => { const r = runs.current[doc.code]; if (r) return r.cite(add); const d = kept.current[doc.code], n = d.A.cites.length; put({ ...d, A: { ...d.A, cites: [...d.A.cites, ...add] } }); return n; }} />
  );
  if (route && sample(route.code)) return <div className="opening" role="status">{failed ? w.openFail : w.opening}</div>;
  return (
    <Start lang={lang} onLang={() => setLang(lang === "zh" ? "en" : "zh")} samples={__SAMPLES__} demo={docs[__SAMPLES__[0].code] ?? null} seen={seen} onSeen={see} busy={busy}
      onOpen={async (code) => { setBusy(code); try { await load(code); see(true); setWash(true); location.hash = `${code}-company`; } catch { setFailed(true); } finally { setBusy(null); } }}
      onAgree={(up: Upload, s: Sample) => { const r = analyse(up, s, put); runs.current[up.code] = r; put(r.doc); see(true); setWash(true); location.hash = `${up.code}-company`; }} />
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
  const start = useMemo(() => { const f = say(view, b).find((x) => isFig(x) && x.at.length > 0); return isFig(f) ? { key: keyOf(f.at), at: f.at, how: f.how } : null; }, [view, b]);
  const sel = own?.view === view ? own.sel : start, fresh = own?.view === view;
  const here = `${doc.code}-${view}`;
  const pick = (p: Pick, quiet?: boolean) => { setOwn({ view, sel: p }); if (!quiet && phone()) location.hash = `${here}-source`; };
  const task = TASK_OF[view], state = doc.state[task], Section = SECTION[view], next = VIEWS[VIEWS.indexOf(view) + 1];

  useLayoutEffect(() => { scrollTo(0, 0); }, [view]);
  useEffect(() => { document.title = `${(lang === "zh" && F.short.zh) || F.short.en} – ${w.name}`; }, [lang, F]);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { const n = nav.current, c = n?.querySelector<HTMLElement>("[aria-current]"); if (n && c && n.scrollWidth > n.clientWidth + 8) n.scrollTo({ left: c.offsetLeft - n.offsetLeft - 64 }); }, [view, lang]);
  // on a phone the page rises from below; the figure that was tapped stays in sight above it
  useEffect(() => {
    document.body.classList.toggle("sheeton", sheet);
    if (sheet && phone()) {
      const e = document.querySelector<HTMLElement>(".read [aria-pressed=true]"), s = document.querySelector<HTMLElement>(".src");
      if (e && s) { const y = e.getBoundingClientRect(), room = innerHeight - s.offsetHeight; if (y.bottom > room - 12 || y.top < 8) scrollBy({ top: y.top - room * 0.55 }); }
    }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && sheet) location.hash = here; };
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

  const ok = doc.A.checks.filter((c) => c.ok).length, ready = Object.values(doc.state).every((s) => s === "done");
  return (
    <UiContext.Provider value={{ lang, w, b, sel, fresh, pick }}>
      <div className="book">
        <div className="read">
          <header className="run">
            <b>{(lang === "zh" && F.short.zh) || F.short.en}</b><span className="m">{F.code && `${F.code}.HK`}<i>{w.pages(F.pages)}</i></span>
            <span className="tools"><a className="txt" href="#start">{w.change}</a><button type="button" className="txt" lang={lang === "zh" ? "en" : "zh-CN"} title={w.otherTitle} onClick={onLang}>{w.other}</button><claude-people /><claude-comment /><claude-share /></span>
          </header>
          <nav className="six" ref={nav} aria-label={w.name}>{VIEWS.map((v) => { const s = doc.state[TASK_OF[v]]; return <a key={v} href={`#${doc.code}-${v}`} aria-current={v === view ? "page" : undefined} className={`s-${s}`}>{w.views[v]}{s === "run" && <span className="dot" role="img" aria-label={w.running} />}</a>; })}</nav>
          <article className="main" key={view}>
            {state === "done" ? <Section doc={doc} /> : (
              <div className="hold-on" role="status">
                <h1 className="ans">{state === "fail" ? (doc.error === "not_granted" ? w.denied : doc.error === "rate_limited" ? w.limited : w.failed) : state === "run" ? w.running : w.wait}</h1>
                {state === "fail" ? <button type="button" className="btn" onClick={() => again?.(task)}>{w.retry}</button> : <div className="prog busy"><i /></div>}
              </div>
            )}
            {next && <a className="next" href={`#${doc.code}-${next}`}>{w.nextQ}{lang === "zh" ? "：" : ": "}{w.views[next]}</a>}
            <footer className="end">
              {ready && doc.A.cites.length > 0 && <span>{w.proof(doc.A.cites.length, ok, doc.A.checks.length)}</span>}
              {!doc.sample && doc.A.dropped.length > 0 && <span>{w.dropped(doc.A.dropped.length)}</span>}
              <span>{w.legal}</span>
              {F.url && <a className="txt" href={F.url} target="_blank" rel="noreferrer">{w.official}</a>}
            </footer>
          </article>
          <Ask doc={doc} cite={cite} />
        </div>
        <Source doc={doc} onClose={() => { location.hash = here; }} />
      </div>
    </UiContext.Provider>
  );
}

createRoot(document.getElementById("app")!).render(<App />);
