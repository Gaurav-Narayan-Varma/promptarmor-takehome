"use client";
import { ImageUp } from "lucide-react";
import { useRef, useState } from "react";
import { normalise } from "@/lib/sources";
import { api, type Detail } from "./client";
import { Diff } from "./copy";
import { ErrorNote } from "./ui";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
/** Small print has to stay readable, so shrink no further than the upload limit needs. */
const LONGEST = 2400;
const MAX_DATA = 3_900_000;

/** Re-encodes the image as a JPEG that fits in one request. */
async function shrink(file: File) {
  const image = await createImageBitmap(file).catch(() => { throw new Error("That image couldn’t be opened. Try another file."); });
  for (const [longest, quality] of [[LONGEST, 0.9], [LONGEST, 0.75], [1600, 0.75]]) {
    const scale = Math.min(1, longest / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#fff"; // JPEG has no transparency
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length <= MAX_DATA) return url;
  }
  throw new Error("That image is too large. Try a smaller one.");
}

/** Puts a poster's text into the copy, in place of the last poster's text if that's still there untouched. */
export function mergeCopy(body: string, text: string, previous: string) {
  if (previous && body.includes(previous)) return body.replace(previous, () => text).trim();
  return [body.trim(), text].filter(Boolean).join("\n\n");
}

export function PosterDrop({ onPoster, onBusy, setBody }: {
  onPoster: (id: number | null) => void; onBusy: (busy: boolean) => void; setBody: (update: (body: string) => string) => void;
}) {
  const [preview, setPreview] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function add(file: File | undefined) {
    if (!file || reading) return;
    setError("");
    if (!TYPES.includes(file.type)) return setError("Use a PNG, JPEG or WebP image.");
    setReading(true);
    onBusy(true);
    setNote("");
    try {
      const url = await shrink(file);
      const r = await api<{ id: number; text: string | null; problem: string | null }>("/posters", { data: url.slice(url.indexOf(",") + 1) });
      setPreview(url);
      onPoster(r.id);
      setBody((b) => mergeCopy(b, r.text ?? "", text));
      setText(r.text ?? "");
      setNote(r.problem ?? "AI put the poster’s text in the marketing copy below. Check it against the poster, especially the small print.");
    } catch (e) {
      setError((e as Error).message);
    }
    setReading(false);
    onBusy(false);
  }
  function remove() {
    setBody((b) => mergeCopy(b, "", text));
    onPoster(null);
    setPreview("");
    setText("");
    setNote("");
  }

  return (
    <div>
      <p className="mb-1 text-sm font-medium">Poster <span className="font-normal text-muted">(optional)</span></p>
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files[0]); }}
        className={`flex cursor-pointer items-center gap-4 rounded-lg border border-dashed p-4 text-sm hover:border-brand has-focus-visible:border-brand ${over ? "border-brand bg-subtle" : "border-line-strong"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="The poster you added" className="max-h-28 max-w-28 rounded-md object-contain" /> : <ImageUp className="size-6 shrink-0 text-muted" aria-hidden />}
        <span aria-live="polite">
          <span className="block font-medium">{reading ? "Reading the poster…" : preview ? "Drop another poster to replace it, or click to choose" : "Drop a poster here, or click to choose"}</span>
          <span className="mt-0.5 block text-muted">{reading ? "This can take up to a minute." : note || "PNG, JPEG or WebP. AI reads the text in it, so you can check it before you submit."}</span>
        </span>
        <input ref={input} type="file" accept={TYPES.join(",")} className="sr-only" aria-label="Poster" disabled={reading}
          onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {preview && !reading && <button type="button" className="mt-1.5 cursor-pointer text-xs text-muted underline hover:text-ink" onClick={remove}>Remove poster</button>}
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
    </div>
  );
}

/** Lets a reviewer hold the poster against the copy that was screened. */
export function PosterPanel({ poster, body }: { poster: NonNullable<Detail["versions"][number]["poster"]>; body: string }) {
  const edited = !!poster.text && !normalise(body).includes(normalise(poster.text));
  return (
    <section className="panel">
      <h2 className="border-b border-line px-4 py-2.5 text-sm font-semibold">Poster</h2>
      <div className="space-y-3 p-5 text-sm">
        <a href={`/api/posters/${poster.id}`} target="_blank" rel="noopener" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/posters/${poster.id}`} alt="Poster sent with this version. Opens full size" className="mx-auto max-h-[32rem] rounded-md" />
        </a>
        {poster.text === null ? <p className="rounded-lg bg-medium-soft px-3 py-2 text-medium">AI didn’t read this poster, so the copy was typed in. Check it against the image.</p>
          : edited ? (
            <details className="rounded-lg bg-medium-soft px-3 py-2 text-medium">
              <summary className="cursor-pointer font-medium">The copy was changed after AI read this poster. See the differences</summary>
              <div className="mt-2 text-ink"><Diff before={poster.text} after={body} /></div>
            </details>
          ) : <p className="text-muted">{poster.text ? "The copy includes all the text AI read in this poster. " : "AI found no text in this poster. "}Layout and text size aren’t screened, so check those yourself.</p>}
      </div>
    </section>
  );
}
