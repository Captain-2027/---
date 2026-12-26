import { useEffect, useMemo, useRef, useState } from "react";
import type { Lang } from "../core/prompts.ts";
import type { Loc } from "../core/schema.ts";
import { Book, isFig } from "./book.ts";
import { type Doc, placed } from "./doc.ts";
import { loc, upper } from "./format.ts";
import { words } from "./i18n.ts";
import { claude, readFile, Refused, type Sample, type Upload } from "./live.ts";
import { PageView } from "./source.tsx";
import { path } from "./files.ts";
import { F, keyOf, phone, UiContext, type Pick } from "./ui.tsx";
import { Text } from "./ask.tsx";

export type SampleCard = { code: string; short: Loc; line: Loc; pages: number; chapters: number; cost: number };
type Reading = { at: "reading"; n: number; all: number } | { at: "ready"; up: Upload } | { at: "error"; why: Refused["why"] | "openFail" };
const usd = (n: number) => `US$${n.toFixed(2)}`;

/** The way in: four steps that show how it works, then a prospectus to pick or a PDF to add. */
export function Start({ lang, onLang, samples, demo, seen, onSeen, onOpen, onAgree, busy }: {
  lang: Lang; onLang(): void; samples: SampleCard[]; demo: Doc | null; seen: boolean; onSeen(v: boolean): void; onOpen(code: string): void; onAgree(up: Upload, s: Sample): void; busy: string | null;
}) {
  const w = words[lang], [step, setStep] = useState(0), [read, setRead] = useState<Reading | null>(null), [over, setOver] = useState(false), [fn, setFn] = useState<Sample | null | undefined>(undefined);
  const job = useRef(0), head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { let on = true; claude().then((f) => on && setFn(() => f)); return () => { on = false; job.current++; }; }, []);

  async function take(f: File | undefined) {
    if (!f) return;
    const me = ++job.current, gone = () => me !== job.current;
    setRead({ at: "reading", n: 0, all: 0 });
    try {
      const up = await readFile(f, lang, (n, all) => { if (!gone() && (n % 3 === 0 || n === all)) setRead({ at: "reading", n, all }); }, gone);
      if (up && !gone()) setRead({ at: "ready", up });
    } catch (e) { if (!gone()) setRead({ at: "error", why: e instanceof Refused ? e.why : "openFail" }); }
  }
  const drag = (on: boolean) => (e: React.DragEvent) => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); setOver(on); };
  const cancel = () => { job.current++; setRead(null); };
  const go = (n: number) => { if (n > 3) onSeen(true); else { onSeen(false); setStep(n); } head.current?.focus({ preventScroll: true }); };
  const title = read ? (read.at === "reading" ? w.readingIt : read.at === "ready" ? w.steps[1] : w[read.why]) : seen ? w.pick : w.steps[step];
  const mode = read ? "reads" : seen ? "done" : "intro";

  return (
    <div className={`start ${mode}`} onDragOver={drag(true)} onDragLeave={drag(false)} onDrop={(e) => { drag(false)(e); take(e.dataTransfer.files[0]); }}>
      <header className="top">
        <span className="brand">{w.name}</span>
        <span className="tools"><button type="button" className="txt" lang={lang === "zh" ? "en" : "zh-CN"} title={w.otherTitle} onClick={onLang}>{w.other}</button><claude-people /><claude-comment /><claude-share /></span>
      </header>
      <section className="fore" aria-live="polite">
        <div className="say">
          <h1 ref={head} tabIndex={-1} key={title}>{title.split("|").map((t, i) => <span key={i}>{t}</span>)}</h1>
          {mode === "intro" && <div className="steps">{w.steps.map((s, i) => <button type="button" key={i} aria-label={w.stepNo(i + 1, s.replaceAll("|", ""))} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}><i /></button>)}</div>}
          <div className="go">
            {mode === "intro" && <><button type="button" className="btn" onClick={() => go(step + 1)}>{step === 3 ? w.start : w.next}</button>{step < 3 && <button type="button" className="txt" onClick={() => go(4)}>{w.skip}</button>}</>}
            {mode === "done" && <button type="button" className="txt" onClick={() => go(0)}>{w.again}</button>}
            {mode === "reads" && <button type="button" className="txt" onClick={cancel}>{w.cancel}</button>}
          </div>
        </div>
        {mode !== "done" && <div className="sheet">{read ? <Card lang={lang} read={read} fn={fn} onAgree={onAgree} /> : <Step n={step} lang={lang} samples={samples} demo={demo} />}</div>}
      </section>
      {mode !== "reads" && (
        <section className="pick" aria-label={w.pick}>
          {samples.map((s) => (
            <button type="button" className="f" key={s.code} disabled={busy !== null} onClick={() => onOpen(s.code)}>
              <img src={path(`covers/${s.code}.webp`)} alt="" width="450" height="600" />
              <span><b>{loc(s.short, lang)}</b><span>{busy === s.code ? w.opening : upper(loc(s.line, lang))}</span><span>{w.pages(s.pages)}</span></span>
            </button>
          ))}
          <label className={`drop${over ? " on" : ""}`}>
            <span>{over ? w.dropHere : w.drop}<small>{w.dropHint}</small></span>
            <input type="file" id="pdf" name="pdf" accept="application/pdf,.pdf" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </section>
      )}
      <p className="legal">{mode === "done" && <span>{w.samples}</span>}<span>{w.legal}</span></p>
    </div>
  );
}

/** What was read, what it will cost, and the button without which nothing is sent. */
function Card({ lang, read, fn, onAgree }: { lang: Lang; read: Reading; fn: Sample | null | undefined; onAgree(up: Upload, s: Sample): void }) {
  const w = words[lang];
  if (read.at === "error") return <div className="d2"><p className="needs">{w[read.why]}</p></div>;
  const up = read.at === "ready" ? read.up : null;
  return (
    <div className="d2">
      <dl>
        <div><dt>{w.company}</dt><dd className={up ? "" : "nil"}>{up ? (lang === "zh" && up.zh) || up.name : "…"}</dd></div>
        <div><dt>{w.pagesN}</dt><dd>{read.at === "reading" ? w.read(read.n, read.all) : read.up.read.pages.length}</dd></div>
        <div><dt>{w.chaptersN}</dt><dd className={up ? "" : "nil"}>{up ? up.read.chapters.length : "…"}</dd></div>
        <div><dt>{w.cost}</dt><dd className={up ? "" : "nil"}>{up ? w.about(usd(up.cost)) : "…"}</dd></div>
      </dl>
      {read.at === "reading" ? <div className="prog" role="progressbar" aria-valuemin={0} aria-valuemax={read.all || 1} aria-valuenow={read.n} aria-label={w.reading}><i style={{ width: `${read.all ? (read.n / read.all) * 100 : 0}%` }} /></div>
        : fn === null ? <p className="needs">{w.needClaude}</p>
        : <><button type="button" className="btn" disabled={!fn} onClick={() => up && fn && onAgree(up, fn)}>{w.agree}</button><p className="hint">{w.costHint}</p></>}
    </div>
  );
}

/** One step of the introduction, shown with real material from the first sample. */
function Step({ n, lang, samples, demo }: { n: number; lang: Lang; samples: SampleCard[]; demo: Doc | null }) {
  const w = words[lang], s = samples[0];
  const b = useMemo(() => demo && new Book(demo.A, lang), [demo, lang]);
  const lines = b ? (["revenue", "gross_profit", "profit"] as const).map((k) => b.amount("pl", k, b.y)) : [];
  const [own, setOwn] = useState<Pick | null>(null), last = lines[2];
  const sel = own ?? (last ? { key: keyOf(last.at), at: last.at } : null), box = useRef<HTMLDivElement>(null);
  if (n === 0) return <div className="d1"><img src={path(`covers/${s.code}.webp`)} alt="" width="450" height="600" /><div className="slot">{w.dropHere}</div></div>;
  if (n === 1) return (
    <div className="d2"><dl>
      <div><dt>{w.company}</dt><dd>{loc(s.short, lang)}</dd></div><div><dt>{w.pagesN}</dt><dd>{s.pages}</dd></div><div><dt>{w.chaptersN}</dt><dd>{s.chapters}</dd></div><div><dt>{w.cost}</dt><dd>{w.about(usd(s.cost))}</dd></div>
    </dl><span className="btn" aria-hidden="true">{w.agree}</span></div>
  );
  if (!demo || !b) return <p className="slow">{w.opening}</p>;
  const ui = { lang, w, b, sel, fresh: own !== null, pick: (p: Pick) => setOwn({ ...p }) };
  if (n === 3) {
    const qa = demo.qa[0], r = qa[lang];
    // the first sentences are enough to show what an answer looks like
    const a = r ? r.a.split(lang === "zh" ? /(?<=。)/ : /(?<=\.) (?=[A-Z])/).slice(0, 2).join(lang === "zh" ? "" : " ") : "";
    return <UiContext.Provider value={{ ...ui, pick: () => {} }}><div className="d4"><p className="q1">{loc(qa.q, lang)}</p>{r && <Text a={a} at={r.at} />}</div></UiContext.Provider>;
  }
  const spot = sel ? placed(demo.A, sel.at)[0] : null, Y = b.period(b.y);
  return (
    <UiContext.Provider value={ui}>
      <div className="demo" ref={box}>
        <div className="l">
          {lang === "zh" ? <><p>{Y}</p>{lines.map((f, i) => isFig(f) && <p key={i}>{[w.rev, w.pl.gross_profit, w.np][i]} <F f={f} big />{i === 2 ? "。" : "，"}</p>)}</>
            : <p>In {Y}, revenue was <F f={lines[0]} big />, gross profit <F f={lines[1]} big /> and net profit <F f={lines[2]} big />.</p>}
          <small>{w.tryIt}</small>
        </div>
        <div className="r">{spot && <PageView doc={demo} n={spot.n} boxes={spot.boxes} id={sel!.key} go={own !== null} near level={() => (phone() ? null : box.current?.querySelector<HTMLElement>(".fig[aria-pressed=true]") ?? null)} />}</div>
      </div>
    </UiContext.Provider>
  );
}
