import { useEffect, useMemo, useRef, useState } from "react";
import type { Lang } from "../core/prompts.ts";
import type { Loc } from "../core/schema.ts";
import { Book, isFig } from "./book.ts";
import { type Doc, placed } from "./doc.ts";
import { loc, upper } from "./format.ts";
import { VIEWS, words, type View } from "./i18n.ts";
import type { Cover } from "./keep.ts";
import { claude, nameOf, readFile, Refused, type Sample, type Upload } from "./live.ts";
import { PageView } from "./source.tsx";
import { path, where } from "./files.ts";
import { F, keyOf, Mark, phone, UiContext, type Pick } from "./ui.tsx";
import { askFirst, Text } from "./ask.tsx";

export type SampleCard = { code: string; short: Loc; line: Loc; pages: number; chapters: number; cost: number };
type Reading = { at: "reading"; n: number; all: number } | { at: "ready"; up: Upload } | { at: "error"; why: Refused["why"] | "openFail" | "noReader" };
/** Where every listed company's documents can be found, in English. */
const HKEX = "https://www1.hkexnews.hk/search/titlesearch.xhtml?lang=en";
const usd = (n: number) => `US$${n.toFixed(2)}`;

/** The way in: four steps that show how it works, then a prospectus to pick or a PDF to add. A public copy has the prospectuses only. */
export function Start({ lang, onLang, samples, mine, demo, seen, notice, failed, busy, onSeen, onOpen, onKnown, onAgree, onDrop }: {
  lang: Lang; onLang(): void; samples: SampleCard[]; /** Filings of the reader kept in this browser. */ mine: Cover[]; demo: Doc | null; seen: boolean;
  /** Why the address that was opened leads nowhere. */ notice: "lostUpload" | "notHere" | null; failed: string | null; busy: string | null;
  onSeen(v: boolean): void; onOpen(code: string, view?: View): void; /** Opens a file that was analysed before; false when it is new. */ onKnown(code: string): Promise<boolean>; onAgree(up: Upload, s: Sample): void; onDrop(code: string): void;
}) {
  const w = words[lang], [step, setStep] = useState(0), [read, setRead] = useState<Reading | null>(null), [over, setOver] = useState(false), [fn, setFn] = useState<Sample | null | undefined>(where === "site" ? null : undefined);
  const off = fn === null; // nothing here can send a filing to Claude, so none is asked for
  const job = useRef(0), head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { let on = true; claude().then((f) => on && setFn(() => f)); return () => { on = false; job.current++; }; }, []);

  async function take(f: File | undefined) {
    if (!f || off) return;
    const me = ++job.current, gone = () => me !== job.current;
    setRead({ at: "reading", n: 0, all: 0 });
    try {
      const data = await f.arrayBuffer(), code = nameOf(data);
      if (gone() || (await onKnown(code)) || gone()) return;
      const up = await readFile(f, data, code, (n, all) => { if (!gone() && (n % 3 === 0 || n === all)) setRead({ at: "reading", n, all }); }, gone);
      if (up && !gone()) setRead({ at: "ready", up });
    } catch (e) { if (!gone()) setRead({ at: "error", why: e instanceof Refused ? e.why : (e as Error).message === "pdf.js" ? "noReader" : "openFail" }); }
  }
  const drag = (on: boolean) => (e: React.DragEvent) => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); setOver(on && !off); };
  const go = (n: number) => { if (n > 3) onSeen(true); else { onSeen(false); setStep(n); } scrollTo(0, 0); head.current?.focus({ preventScroll: true }); };
  const mode = read ? "reads" : seen || notice ? "done" : "intro";
  const title = read ? (read.at === "reading" ? w.readingIt : read.at === "ready" ? (fn === null ? w.signIn : w.agreeFirst) : w[read.why]) : notice ? (off ? w.noFiling : w[notice]) : seen ? w.pick : off && step === 0 ? w.pickOnly : off && step === 3 ? w.askPick : w.steps[step];
  // one input: in the box of the first step, in the row of covers, or on the card that says why a file was refused
  const input = <input type="file" id="pdf" name="pdf" accept="application/pdf,.pdf" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />;
  const box = (kind: "drop" | "slot") => where === "site" ? <p className="note"><b>{w.open}</b>{w.openText}</p>
    : off ? <p className={`${kind} off`}><span>{w.onlySamples}<small>{w.noClaude(where)}</small></span></p>
    : <label className={`${kind}${over ? " on" : ""}`}><span>{over ? w.dropHere : w.drop}<small>{w.dropHint}</small></span>{input}</label>;

  return (
    <div className={`start ${mode}`} onDragOver={drag(true)} onDragLeave={drag(false)} onDrop={(e) => { drag(false)(e); take(e.dataTransfer.files[0]); }}>
      <header className="top">
        <span className="brand">{w.name}</span>
        <span className="tools"><button type="button" className="txt" lang={lang === "zh" ? "en" : "zh-CN"} title={w.otherTitle} onClick={onLang}>{w.other}</button><claude-people /><claude-comment /><claude-share /></span>
      </header>
      <section className={`fore s${step}`} aria-live="polite">
        <div className="say">
          <h1 ref={head} tabIndex={-1} key={title} className={read?.at === "error" || notice ? "long" : ""}>{title.split("|").map((t, i) => <span key={i}>{t}</span>)}</h1>
          {mode === "intro" && <div className="steps">{w.steps.map((s, i) => <button type="button" key={i} aria-label={w.stepNo(i + 1, s.replaceAll("|", ""))} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}><i /></button>)}</div>}
          <div className="go">
            {mode === "intro" && <><button type="button" className="btn" onClick={() => go(step + 1)}>{step === 3 ? w.start : w.next}</button>{step < 3 && <button type="button" className="txt" onClick={() => go(4)}>{w.skip}</button>}</>}
            {mode === "done" && <button type="button" className="txt" onClick={() => go(0)}>{w.again}</button>}
            {mode === "reads" && <button type="button" className="txt" onClick={() => { job.current++; setRead(null); }}>{w.cancel}</button>}
          </div>
        </div>
        {mode !== "done" && <div className="sheet">{read ? <Card lang={lang} read={read} fn={fn} onAgree={onAgree} file={box("drop")} /> : <Step n={step} lang={lang} samples={samples} demo={demo} busy={busy} slot={where === "site" ? null : box("slot")} onOpen={onOpen} />}</div>}
      </section>
      {mode === "done" && mine.length > 0 && <Mine lang={lang} mine={mine} busy={busy} onOpen={onOpen} onDrop={onDrop} />}
      {mode === "done" && (
        <section className="pick" aria-label={w.pick}>
          {samples.map((s) => (
            <button type="button" className="f" key={s.code} disabled={busy !== null} onClick={() => onOpen(s.code)}>
              <img src={path(`covers/${s.code}.webp`)} alt="" width="450" height="600" />
              <span><b>{loc(s.short, lang)}</b><span>{busy === s.code ? w.opening : failed === s.code ? w.openFail : upper(loc(s.line, lang)).replace(/公司$/, "")}</span><span>{w.pages(s.pages)}</span></span>
            </button>
          ))}
          {box("drop")}
        </section>
      )}
      <p className="legal">{mode === "done" && <span>{w.samples}</span>}<span>{where === "site" ? w.openLegal : w.legal}</span></p>
    </div>
  );
}

/** The reader's own filings: small covers in one row, each with a way to delete it. */
function Mine({ lang, mine, busy, onOpen, onDrop }: { lang: Lang; mine: Cover[]; busy: string | null; onOpen(code: string): void; onDrop(code: string): void }) {
  const w = words[lang], [sure, setSure] = useState<string | null>(null);
  return (
    <section className="mine" aria-label={w.mine}>
      <ul>{mine.map((m) => (
        <li key={m.code}>
          <button type="button" className="f" disabled={busy !== null} onClick={() => onOpen(m.code)}><Thumb blob={m.cover} /><span><b>{(lang === "zh" && m.zh) || m.name}</b><span>{busy === m.code ? w.opening : w.pages(m.pages)}</span></span></button>
          <button type="button" className="txt" onBlur={() => setSure(null)} onClick={() => { if (sure === m.code) onDrop(m.code); else setSure(m.code); }}>{sure === m.code ? w.removeSure : w.remove}</button>
        </li>
      ))}</ul>
      <p>{w.mine}</p>
    </section>
  );
}
function Thumb({ blob }: { blob: Blob | null }) {
  const [url, setUrl] = useState("");
  useEffect(() => { if (!blob) return; const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return url ? <img src={url} alt="" width="54" height="72" /> : <i className="noimg" />;
}

/** What was read, what it will cost, and the button without which nothing is sent. */
function Card({ lang, read, fn, onAgree, file }: { lang: Lang; read: Reading; fn: Sample | null | undefined; onAgree(up: Upload, s: Sample): void; file: React.ReactNode }) {
  const w = words[lang];
  if (read.at === "error") return <div className="d1 err">{file}{read.why === "chinese" && <p>{w.chineseWhy}<a className="txt" href={HKEX} target="_blank" rel="noreferrer">{w.findEnglish}</a></p>}</div>;
  const up = read.at === "ready" ? read.up : null, nil = up ? "" : "nil";
  return (
    <div className="d2">
      <dl>
        <div><dt>{w.company}</dt><dd className={nil}>{up ? (lang === "zh" && up.zh) || up.name : "…"}</dd></div>
        <div><dt>{w.pagesN}</dt><dd>{read.at === "reading" ? w.read(read.n, read.all) : read.up.read.pages.length}</dd></div>
        <div><dt>{w.chaptersN}</dt><dd className={nil}>{up ? up.read.chapters.length : "…"}</dd></div>
        <div><dt>{w.cost}</dt><dd className={nil}>{up ? w.about(usd(up.cost)) : "…"}</dd></div>
        <div><dt>{w.time}</dt><dd className={nil}>{up ? w.minutes : "…"}</dd></div>
      </dl>
      {read.at === "reading" ? <div className="prog" role="progressbar" aria-valuemin={0} aria-valuemax={read.all || 1} aria-valuenow={read.n} aria-label={w.reading}><i style={{ width: `${read.all ? (read.n / read.all) * 100 : 0}%` }} /></div>
        : fn === null ? <p className="needs">{w.needClaude(where)}</p>
        : <><button type="button" className="btn" disabled={!fn} onClick={() => up && fn && onAgree(up, fn)}>{w.agree}</button><p className="hint">{w.costHint}</p></>}
    </div>
  );
}

/** One step of the introduction, shown with real material from the first sample. What it shows works: covers, questions and figures can be clicked. */
function Step({ n, lang, samples, demo, busy, slot, onOpen }: { n: number; lang: Lang; samples: SampleCard[]; demo: Doc | null; busy: string | null; slot: React.ReactNode; onOpen(code: string, view?: View): void }) {
  const w = words[lang], s = samples[0];
  const b = useMemo(() => demo && new Book(demo.A, lang), [demo, lang]);
  const lines = b ? (["revenue", "gross_profit", "profit"] as const).map((k) => b.amount("pl", k, b.y)) : [];
  // revenue stands right under the years, so the first page shown says which year is marked
  const [own, setOwn] = useState<Pick | null>(null), first = lines[0];
  const sel = own ?? (first ? { key: keyOf(first.at), at: first.at } : null), box = useRef<HTMLDivElement>(null);
  if (n === 0) return (
    <div className={`d1${slot ? "" : " three"}`}>
      {(slot ? [s] : samples).map((s) => <button type="button" key={s.code} disabled={busy !== null} onClick={() => onOpen(s.code)} aria-label={loc(s.short, lang)}><img src={path(`covers/${s.code}.webp`)} alt="" width="450" height="600" /></button>)}
      {slot}
    </div>
  );
  if (n === 1) return (
    <div className="d3">
      <ol>{VIEWS.map((v) => <li key={v}><button type="button" disabled={busy !== null} onClick={() => onOpen(s.code, v)}><b><span>{w.views[v]}{v === "watch" && <Mark kind="wave" />}</span></b><span>{w.inside[v]}</span></button></li>)}</ol>
      <p>{w.redMeans}</p>
    </div>
  );
  if (!demo || !b) return <p className="slow">{w.opening}</p>;
  const ui = { lang, w, b, sel, fresh: own !== null, pick: (p: Pick) => setOwn({ ...p }) };
  if (n === 3) {
    const qa = demo.qa[0], r = qa[lang];
    // the first sentences are enough to show what an answer looks like
    const a = r ? r.a.split(lang === "zh" ? /(?<=。)/ : /(?<=\.) (?=[A-Z])/).slice(0, 2).join(lang === "zh" ? "" : " ") : "";
    // the question and its page tags open the filing with the whole answer
    const go = () => { askFirst(loc(qa.q, lang)); onOpen(s.code); };
    return <UiContext.Provider value={{ ...ui, sel: null, pick: go }}><div className="d4"><button type="button" className="q1" disabled={busy !== null} onClick={go}>{loc(qa.q, lang)}</button>{r && <Text a={a} at={r.at} />}</div></UiContext.Provider>;
  }
  const spot = sel ? placed(demo.A, sel.at)[0] : null, Y = b.period(b.y);
  return (
    <UiContext.Provider value={ui}>
      <div className="demo" ref={box}>
        <div className="l">
          {lang === "zh" ? <><p>{Y}</p>{lines.map((f, i) => isFig(f) && <p key={i}>{[w.rev, w.pl.gross_profit, w.np][i]} <F f={f} big />{i === 2 ? "。" : "，"}</p>)}</>
            : <p>In {Y}, revenue was <F f={lines[0]} big />, gross profit <F f={lines[1]} big /> and net profit <F f={lines[2]} big />.</p>}
        </div>
        <div className="r">{spot && <PageView doc={demo} n={spot.n} boxes={spot.boxes} id={sel!.key} go={own !== null} near level={() => (phone() ? null : box.current?.querySelector<HTMLElement>(".fig[aria-pressed=true]") ?? null)} />}</div>
      </div>
    </UiContext.Provider>
  );
}
