"use client";
import { ArrowUp, SquarePen } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { api, useApi, useUser, type Answer } from "@/components/client";
import { Mark } from "@/components/logo";
import { ErrorNote } from "@/components/ui";
import { modelName } from "@/lib/models";

type Turn = { role: "user"; text: string } | { role: "assistant"; text: string; sources: Answer["sources"]; model?: string };
/** Keeps the chat while someone opens a source and comes back. It isn't stored anywhere, so a reload clears it. */
const chats = new Map<string, Turn[]>();

const IDEAS = {
  reviewer: ["What’s overdue, and what should I look at first?", "Which open submissions promise approval?", "What does Reg Z require when an ad mentions a monthly payment?"],
  submitter: ["What do I need to fix in my submissions?", "Can I say “no credit check”?", "What do I have to disclose when I advertise a 0% intro APR?"],
};

export default function Ask() {
  const user = useUser();
  const [turns, setTurns] = useState<Turn[]>(() => chats.get(user.id) ?? []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: offered } = useApi<{ models: string[] }>("/ask/models", { revalidateOnFocus: false });
  const [picked, setPicked] = useState(() => (typeof window === "undefined" ? null : localStorage.getItem(`gpt-model:${user.id}`)));
  // A model that was picked before may have been taken off the list since.
  const model = offered && (picked && offered.models.includes(picked) ? picked : offered.models[0]);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (turns.length) end.current?.scrollIntoView({ block: "end" }); }, [turns, busy]);
  const save = (next: Turn[]) => { chats.set(user.id, next); setTurns(next); };

  async function send(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: q }];
    setBusy(true);
    setError("");
    setText("");
    setTurns(next);
    try {
      const r = await api<Answer>("/ask", { turns: next.slice(-9).map(({ role, text }) => ({ role, text })), model });
      save([...next, { role: "assistant", text: r.answer, sources: r.sources, model }]);
    } catch (e) {
      // Puts the question back, so it can be sent again.
      setTurns(turns);
      setText(q);
      setError((e as Error).message);
    }
    setBusy(false);
    box.current?.focus();
  }
  const sees = user.role === "reviewer" ? "any submission" : user.type === "corporate_affiliate" ? "your company’s submissions" : "your own submissions";
  const empty = !turns.length;
  const fine = <p className="mt-3 text-center text-xs text-muted">ObsequioGPT is AI and can be wrong, so check the sources. Only a reviewer can approve copy.</p>;
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-11.5rem)] max-w-3xl flex-col md:min-h-[calc(100dvh-3rem)]">
      <div aria-hidden className={`chat-glow pointer-events-none fixed inset-0 -z-10 transition-opacity duration-700 md:left-56 ${empty ? "" : "opacity-0"}`} />
      <h1 className="sr-only">ObsequioGPT</h1>
      <div className="flex h-9 items-center justify-end">
        {!empty && <button className="flex cursor-pointer items-center gap-2 rounded-full bg-subtle px-4 py-2 text-sm hover:bg-emphasis disabled:cursor-not-allowed disabled:opacity-50" disabled={busy} onClick={() => { save([]); setError(""); box.current?.focus(); }}><SquarePen className="size-4" aria-hidden />New chat</button>}
      </div>
      {empty && (
        <div className="flex flex-1 flex-col items-center justify-center pb-8 text-center md:justify-end">
          <p className="text-4xl font-light tracking-tight text-balance">Hello, {user.name.split(" ")[0]}</p>
          <p className="mt-3 text-sm text-pretty text-muted">Ask about the policies, the laws or {sees}.</p>
        </div>
      )}
      <div className={empty ? "sr-only" : "flex-1 space-y-8 pt-8"} role="log" aria-label="Chat">
        {turns.map((t, i) => t.role === "user"
          ? <p key={i} className="ml-auto w-fit max-w-[85%] rounded-3xl rounded-tr-md bg-emphasis px-5 py-3 text-[15px] leading-6 break-words whitespace-pre-wrap"><span className="sr-only">You: </span>{t.text}</p>
          : <Reply key={i} turn={t} />)}
        {busy && <div className="flex items-center gap-4"><Mark className="size-6 motion-safe:animate-spin" /><p className="text-[15px] text-muted motion-safe:animate-pulse">Looking through the policies, laws and submissions…</p></div>}
      </div>
      <div ref={end} className="scroll-mb-48" />
      <form className={empty ? "order-2 md:order-none" : "sticky bottom-18 mt-4 bg-linear-to-t from-panel from-80% to-transparent pt-8 pb-2 md:bottom-0"} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <div className="mb-2"><ErrorNote>{error}</ErrorNote></div>
        <div className="flex flex-wrap items-center justify-end gap-x-2 rounded-[32px] border border-transparent bg-canvas py-2 pr-2 pl-6 shadow-lg in-data-[theme=light]:border-line focus-within:border-muted!">
          <textarea ref={box} rows={1} className="field-sizing-content max-h-48 min-h-12 min-w-0 basis-full resize-none sm:flex-1 sm:basis-0 bg-transparent py-3 text-base leading-6 outline-none! placeholder:text-muted" aria-label="Your question" placeholder="Ask ObsequioGPT" maxLength={2000} value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
          {offered && (
            <select aria-label="Model" value={model} disabled={busy} className="field-sizing-content h-10 cursor-pointer rounded-full bg-transparent pl-3 text-sm text-muted hover:bg-emphasis hover:text-ink"
              onChange={(e) => { setPicked(e.target.value); localStorage.setItem(`gpt-model:${user.id}`, e.target.value); }}>
              {offered.models.map((id) => <option key={id} value={id} className="bg-canvas text-ink">{modelName(id)}</option>)}
            </select>
          )}
          <button className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-full bg-brand text-on-brand hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-transparent disabled:text-muted" aria-label="Send" disabled={busy || !text.trim()}><ArrowUp className="size-5" aria-hidden /></button>
        </div>
        {!empty && fine}
      </form>
      {empty && (
        <>
          <ul className="order-1 mb-4 flex flex-wrap content-start justify-center gap-2 md:order-none md:mt-4 md:mb-0 md:flex-1">
            {IDEAS[user.role].map((q) => <li key={q}><button className="cursor-pointer rounded-full bg-canvas px-4 py-2.5 text-left text-sm hover:bg-emphasis in-data-[theme=light]:border in-data-[theme=light]:border-line" disabled={busy} onClick={() => send(q)}>{q}</button></li>)}
          </ul>
          <div className="order-3">{fine}</div>
        </>
      )}
    </div>
  );
}

const KIND = { policy: "Policy", law: "Law", submission: "Submission" };

function Reply({ turn }: { turn: Extract<Turn, { role: "assistant" }> }) {
  const blocks = turn.text.split(/\n{2,}|\n(?=- )|(?<=^- .*)\n(?!- )/m).map((b) => b.trim()).filter(Boolean);
  const groups: { list: boolean; items: string[] }[] = [];
  for (const b of blocks) {
    const list = /^[-•*] /.test(b);
    if (list && groups.at(-1)?.list) groups.at(-1)!.items.push(b.slice(2));
    else groups.push({ list, items: [list ? b.slice(2) : b] });
  }
  return (
    <div className="flex gap-4">
      <Mark className="mt-0.5 size-6" />
      <div className="min-w-0 flex-1 space-y-3 text-[15px] leading-7 break-words">
      <span className="sr-only">ObsequioGPT: </span>
      {groups.map((g, i) => g.list
        ? <ul key={i} className="list-disc space-y-1.5 pl-5">{g.items.map((x, j) => <li key={j}><Inline text={x} sources={turn.sources} /></li>)}</ul>
        : <p key={i} className="whitespace-pre-line"><Inline text={g.items[0]} sources={turn.sources} /></p>)}
      {turn.sources.length > 0 && (
        <ol aria-label="Sources" className="flex flex-wrap gap-2 pt-1 text-xs">
          {turn.sources.map((s, i) => <li key={s.href}><Link href={s.href} className="block rounded-full border border-line bg-canvas px-3 py-1.5 leading-5 hover:border-line-strong"><span className="text-muted">{i + 1}. {KIND[s.kind]}</span> {s.title}</Link></li>)}
        </ol>
      )}
      {turn.model && <p className="text-xs text-muted">Answered by {modelName(turn.model)}</p>}
      </div>
    </div>
  );
}

/** Bold and citations only. Anything else the AI writes shows as plain text, so it can't produce a link of its own. */
function Inline({ text, sources }: { text: string; sources: Answer["sources"] }) {
  return text.split(/(\*\*[^*]+\*\*|\[\d+\])/g).map((part, i) => {
    const s = /^\[\d+\]$/.test(part) ? sources[Number(part.slice(1, -1)) - 1] : undefined;
    if (s) return <Link key={i} href={s.href} title={s.title} aria-label={`Source: ${s.title}`} className="ml-0.5 rounded bg-emphasis px-1 align-super text-[10px] leading-none font-medium text-muted hover:text-ink">{part.slice(1, -1)}</Link>;
    return part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i} className="font-medium text-ink"><Inline text={part.slice(2, -2)} sources={sources} /></strong> : <Fragment key={i}>{part}</Fragment>;
  });
}
