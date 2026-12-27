import { Fragment, useEffect, useRef, useState } from "react";
import type { Cite } from "../core/assemble.ts";
import { told } from "../core/told.ts";
import { air } from "./book.ts";
import type { Doc, Reply } from "./doc.ts";
import { loc } from "./format.ts";
import { answer, claude, type Sample } from "./live.ts";
import { where } from "./files.ts";
import { keyOf, Page, tailAt, Tx, useUi } from "./ui.tsx";

type Turn = { q: string; state: "find" | "write" | "done" | "off" | "fail"; text: string; reply?: Reply; error?: string };

/** A question picked before its filing was open. It is answered as soon as the filing opens. */
let first: string | null = null;
export const askFirst = (q: string) => { first = q; };

/** One question at a time under the answers. Prepared questions open at once; any other goes to Claude with the pages that fit it. */
export function Ask({ doc, cite }: { doc: Doc; cite(add: Cite[]): number }) {
  const u = useUi(), { w, lang } = u, now = useRef(u);
  now.current = u;
  const [turn, setTurn] = useState<Turn | null>(null), [q, setQ] = useState(""), [all, setAll] = useState(false), [fn, setFn] = useState<Sample | null | undefined>(undefined);
  const past = useRef<{ q: string; a: string }[]>([]), stop = useRef<AbortController | null>(null), box = useRef<HTMLInputElement>(null), out = useRef<HTMLDivElement>(null);
  useEffect(() => { let on = true; claude().then((f) => on && setFn(() => f)); return () => { on = false; stop.current?.abort(); }; }, []);
  useEffect(() => { const q = first; first = null; if (q) send(q); }, []);
  // a prepared answer follows the language of the page; a live one was written in the language it was asked in
  const prepared = (t: string) => doc.qa.find((x) => Object.values(x.q).some((s) => same(s, t)));
  useEffect(() => { if (turn?.state === "done") { const p = prepared(turn.q); if (p?.[lang]) setTurn({ ...turn, q: loc(p.q, lang), reply: p[lang] }); } }, [lang]);
  const show = (r: Reply) => { const first = Number(r.a.match(/\[(\d+)\]/)?.[1]), c = r.at[first]; if (c !== undefined) { const at = [{ c }]; now.current.pick({ key: keyOf(at), at }, true); } };

  async function send(text: string) {
    const t = text.trim();
    if (!t) return box.current?.focus();
    // a new question takes the place of one that is still running
    const before = stop.current;
    stop.current = null;
    before?.abort();
    setQ("");
    out.current?.scrollTo(0, 0);
    const p = prepared(t)?.[lang];
    if (p) { setTurn({ q: t, state: "done", text: "", reply: p }); show(p); return; }
    const f = fn === undefined ? await claude() : fn;
    if (!f) return setTurn({ q: t, state: "off", text: "" });
    const ctl = (stop.current = new AbortController());
    let seen = "";
    setTurn({ q: t, state: "find", text: "" });
    try {
      const r = await answer(doc, t, lang, past.current, f, ctl.signal, (step, s) => { seen = s; if (!ctl.signal.aborted) setTurn({ q: t, state: step, text: s }); });
      if (ctl.signal.aborted) return;
      const ok = r.refs.filter((x) => x.cite), base = cite(ok.map((x) => x.cite!));
      const reply: Reply = { a: r.a, at: Object.fromEntries(ok.map((x, i) => [x.n, base + i])) };
      past.current.push({ q: t, a: r.a.replace(/\s*\[\d+\]/g, "") });
      setTurn({ q: t, state: "done", text: "", reply });
      show(reply);
    } catch (e: any) {
      if (stop.current !== ctl) return;
      if (e?.code !== "cancelled" && !ctl.signal.aborted) setTurn({ q: t, state: "fail", text: seen, error: e?.code });
      else if (seen) setTurn({ q: t, state: "done", text: "", reply: { a: seen.replace(/\s*\[\d+\]/g, ""), at: {} } });
      // stopped before a word came: the question goes back into the box
      else { setTurn(null); setQ(t); box.current?.focus({ preventScroll: true }); }
    }
  }
  const busy = turn?.state === "find" || turn?.state === "write";
  const free = where !== "site"; // the public copy has the prepared questions only
  const list = doc.qa.length ? doc.qa.map((x) => loc(x.q, lang)) : fn ? w.generic : [];
  return (
    <section className={`ask${turn ? " open" : ""}${free ? "" : " set"}`} aria-label={w.ask}>
      {turn && (
        <div className="rep" ref={out}>
          <div className="rh"><h2>{turn.q}</h2>{busy ? <button type="button" className="txt" onClick={() => { stop.current?.abort(); }}>{w.stop}</button> : <button type="button" className="txt" onClick={() => { setTurn(null); box.current?.focus({ preventScroll: true }); }}>{w.fold}</button>}</div>
          <div aria-live="polite">
            {turn.state === "find" && <p className="wait">{w.thinking}</p>}
            {turn.state === "write" && !turn.text && <p className="wait">{w.writing}</p>}
            {turn.state === "write" && turn.text && <Text a={turn.text.replace(/\s*\[\d*\]?/g, "")} at={{}} />}
            {turn.state === "done" && turn.reply && <><Text a={turn.reply.a} at={turn.reply.at} />{!/\[\d+\]/.test(turn.reply.a) && told(turn.reply.a).length > 0 && <p className="wait lost">{w.noProof}</p>}</>}
            {turn.state === "off" && <p className="wait">{w.askOff(where)}</p>}
            {turn.state === "fail" && <p className="wait">{turn.error === "not_granted" ? w.denied : turn.error === "rate_limited" ? w.limited : w.noAnswer} <button type="button" className="txt" onClick={() => send(turn.q)}>{w.retry}</button></p>}
          </div>
        </div>
      )}
      {list.length > 0 && <div className={`sug${all ? " all" : ""}`}>{!free && <button type="button" className="fold" aria-expanded={all} onClick={() => setAll(!all)}>{w.common(list.length)}<i aria-hidden="true" /></button>}{list.map((s) => <button type="button" key={s} onClick={() => { setAll(false); send(s); }}>{s}</button>)}</div>}
      {free && <form onSubmit={(e) => { e.preventDefault(); if (!busy) send(q); }}>
        <input id="question" name="question" ref={box} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" enterKeyHint="send" maxLength={500} placeholder={w.ask} aria-label={w.ask} />
        <button disabled={busy}>{w.send}</button>
      </form>}
    </section>
  );
}
const same = (a: string, b: string) => { const n = (s: string) => s.toLowerCase().replace(/[\s?？。.]/g, ""); return n(a) === n(b); };

/** An answer: paragraphs or a list, with the page of each fact behind it. References to one page stand as one. */
export function Text({ a, at }: Reply) {
  const { b, w } = useUi();
  const line = (t: string) => t.split(/((?:\s*\[\d+\])+)/).map((x, i, all) => {
    // the last word before a page tag goes with the tag
    const words = (s: string) => air(s).trimEnd();
    if (i % 2 === 0) return <Tx key={i} t={all[i + 1] ? words(x).slice(0, tailAt(words(x))) : air(x)} />;
    const tail = words(all[i - 1]).slice(tailAt(words(all[i - 1])));
    const by = new Map<number, number[]>();
    let lost = false;
    for (const m of x.matchAll(/\[(\d+)\]/g)) { const c = at[Number(m[1])]; if (c === undefined) lost = true; else { const p = b.A.cites[c].p; by.set(p, [...(by.get(p) ?? []), c]); } }
    const [head, ...rest] = [...by];
    return <Fragment key={i}><span className="nb">{tail}{head && <Page at={head[1].map((c) => ({ c }))} />}</span>{rest.map(([p, c]) => <Page key={p} at={c.map((c) => ({ c }))} />)}{lost && <span className="lost">{w.noProof}</span>}</Fragment>;
  });
  const out: React.ReactNode[] = [];
  let items: React.ReactNode[] = [];
  const flush = (k: number) => { if (items.length) out.push(<ul key={`u${k}`}>{items}</ul>); items = []; };
  a.split(/\n+/).map((s) => s.trim()).filter(Boolean).forEach((s, i) => {
    if (/^[-•*] /.test(s)) items.push(<li key={i}>{line(s.slice(2))}</li>);
    else { flush(i); out.push(<p key={i}>{line(s)}</p>); }
  });
  flush(-1);
  return <div className="reply">{out}</div>;
}
