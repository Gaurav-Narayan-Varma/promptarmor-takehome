"use client";
import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { api, useUser, type Answer } from "@/components/client";
import { ErrorNote, PageHead } from "@/components/ui";

type Turn = { role: "user"; text: string } | { role: "assistant"; text: string; sources: Answer["sources"] };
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
      const r = await api<Answer>("/ask", { turns: next.slice(-9).map(({ role, text }) => ({ role, text })) });
      save([...next, { role: "assistant", text: r.answer, sources: r.sources }]);
    } catch (e) {
      // Puts the question back, so it can be sent again.
      setTurns(turns);
      setText(q);
      setError((e as Error).message);
    }
    setBusy(false);
    box.current?.focus();
  }
  const sees = user.role === "reviewer" ? "every submission" : user.type === "corporate_affiliate" ? "your company’s submissions" : "your own submissions";
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-10rem)] max-w-3xl flex-col md:min-h-[calc(100dvh-3rem)]">
      <PageHead title="Ask AI" sub={`Answers come from the policies, the laws and ${sees}, with links to check them.`}>
        {turns.length > 0 && <button className="btn" disabled={busy} onClick={() => { save([]); setError(""); box.current?.focus(); }}>New chat</button>}
      </PageHead>
      <div className="flex-1 space-y-6" role="log" aria-label="Chat">
        {!turns.length && (
          <ul className="space-y-2">
            {IDEAS[user.role].map((q) => <li key={q}><button className="panel w-full cursor-pointer px-4 py-3 text-left text-sm hover:border-line-strong" disabled={busy} onClick={() => send(q)}>{q}</button></li>)}
          </ul>
        )}
        {turns.map((t, i) => t.role === "user"
          ? <p key={i} className="ml-auto w-fit max-w-[85%] rounded-2xl bg-emphasis px-4 py-2.5 text-sm break-words whitespace-pre-wrap"><span className="sr-only">You: </span>{t.text}</p>
          : <Reply key={i} turn={t} />)}
        {busy && <p className="text-sm text-muted motion-safe:animate-pulse">Looking through the policies, laws and submissions…</p>}
      </div>
      <div ref={end} className="scroll-mb-40" />
      <form className="sticky bottom-16 mt-6 bg-panel pt-2 pb-2 md:bottom-0" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <div className="mb-2"><ErrorNote>{error}</ErrorNote></div>
        <div className="flex items-end gap-2">
          <textarea ref={box} rows={2} className="field max-h-48 min-h-11 flex-1 resize-none leading-6" aria-label="Your question" placeholder="Ask about a policy, a law or a submission" maxLength={2000} value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} />
          <button className="btn btn-primary size-11 px-0!" aria-label="Send" disabled={busy || !text.trim()}><ArrowUp className="size-5" aria-hidden /></button>
        </div>
        <p className="mt-2 text-xs text-muted">AI can be wrong, so check the sources. Only a reviewer can approve copy.</p>
      </form>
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
    <div className="space-y-3 text-[15px] leading-7 break-words">
      <span className="sr-only">Ask AI: </span>
      {groups.map((g, i) => g.list
        ? <ul key={i} className="list-disc space-y-1.5 pl-5">{g.items.map((x, j) => <li key={j}><Inline text={x} sources={turn.sources} /></li>)}</ul>
        : <p key={i} className="whitespace-pre-line"><Inline text={g.items[0]} sources={turn.sources} /></p>)}
      {turn.sources.length > 0 && (
        <ol aria-label="Sources" className="flex flex-wrap gap-2 pt-1 text-xs">
          {turn.sources.map((s, i) => <li key={s.href}><Link href={s.href} className="block rounded-md border border-line bg-canvas px-2 py-1 leading-5 hover:border-line-strong"><span className="text-muted">{i + 1}. {KIND[s.kind]}</span> {s.title}</Link></li>)}
        </ol>
      )}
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
