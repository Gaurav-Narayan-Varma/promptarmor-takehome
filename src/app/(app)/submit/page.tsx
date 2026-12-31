"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { api, useUser } from "@/components/client";
import { PosterDrop } from "@/components/poster";
import { Preflight } from "@/components/preflight";
import { ErrorNote, PageHead } from "@/components/ui";
import { CHANNELS, INDEPENDENT, LABELS, PARTNERS, PRODUCTS, partnerName, type Channel, type Product } from "@/lib/domain";

export default function Submit() {
  const user = useUser();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [product, setProduct] = useState<Product>("personal_loan");
  const [channel, setChannel] = useState<Channel>("affiliate");
  const [partner, setPartner] = useState("");
  const [assetUrl, setAssetUrl] = useState("");
  const [goLive, setGoLive] = useState("");
  const [body, setBody] = useState("");
  const [posterId, setPosterId] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** An affiliate’s partner comes from their account. */
  const fixed = user.type === "internal" ? null : user.partnerId ?? INDEPENDENT;
  const partnerId = fixed ?? (channel === "affiliate" ? partner || null : null);
  const input = useMemo(() => ({ body, product, channel, partnerId }), [body, product, channel, partnerId]);

  if (user.role !== "submitter") return <p className="text-sm text-muted">Reviewers can’t submit copy. Sign in with a marketing or affiliate account to do that.</p>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ id: number }>("/submissions", {
        ...input, title, posterId, assetUrl: assetUrl.trim() || null, goLiveAt: goLive ? new Date(goLive).toISOString() : null,
      });
      router.push(`/submissions/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const label = "mb-1 block text-sm font-medium";
  return (
    <>
      <PageHead title="New submission" />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <form onSubmit={submit} className="panel space-y-5 p-5">
          <div><label className={label} htmlFor="title">Title</label><input id="title" className="field" required maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label className={label} htmlFor="product">Product</label>
              <select id="product" className="field" value={product} onChange={(e) => setProduct(e.target.value as Product)}>{PRODUCTS.map((p) => <option key={p} value={p}>{LABELS[p]}</option>)}</select></div>
            <div><label className={label} htmlFor="channel">Channel</label>
              <select id="channel" className="field" value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>{CHANNELS.map((p) => <option key={p} value={p}>{LABELS[p]}</option>)}</select></div>
            {fixed ? (
              <div><span className={label}>Partner</span><p className="py-2 text-sm">{partnerName(fixed)}</p></div>
            ) : channel === "affiliate" && (
              <div><label className={label} htmlFor="partner">Partner</label>
                <select id="partner" className="field" required value={partner} onChange={(e) => setPartner(e.target.value)}><option value="">Choose a partner</option>{PARTNERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            )}
            <div><label className={label} htmlFor="golive">Go-live <span className="font-normal text-muted">(optional)</span></label><input id="golive" type="datetime-local" className="field" value={goLive} onChange={(e) => setGoLive(e.target.value)} /></div>
          </div>
          <div><label className={label} htmlFor="asset">Link to creative <span className="font-normal text-muted">(optional)</span></label><input id="asset" type="url" className="field" placeholder="https://" value={assetUrl} onChange={(e) => setAssetUrl(e.target.value)} />
            <p className="mt-1 text-xs text-muted">For the reviewer to open. What’s behind the link isn’t screened, only the copy below.</p></div>
          <PosterDrop onPoster={setPosterId} onBusy={setReading} setBody={setBody} />
          <div><label className={label} htmlFor="body">Marketing copy</label>
            <textarea id="body" className="field min-h-64 leading-6" required maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Paste all consumer-facing text, including disclosures and footers." /></div>
          <ErrorNote>{error}</ErrorNote>
          <button className="btn btn-primary" disabled={busy || reading}>{reading ? "Reading the poster…" : busy ? "Submitting…" : "Submit for review"}</button>
        </form>
        <Preflight input={input} />
      </div>
    </>
  );
}
