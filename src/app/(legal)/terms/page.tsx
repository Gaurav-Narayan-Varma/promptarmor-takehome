import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms | ClearPath Review" };

export default function Terms() {
  return (
    <>
      <h1>Terms</h1>
      <p>ClearPath Review is a product demo, offered as is and without warranty.</p>
      <h2>Not legal advice</h2>
      <p>Findings, citations, and suggested wording are examples. They don’t replace review by qualified counsel, and a clean result doesn’t mean copy is compliant.</p>
      <h2>Demo accounts</h2>
      <p>The demo accounts are shared. Anything you add can be seen, changed, or reset by others at any time.</p>
      <h2>Fair use</h2>
      <p>Don’t use the demo to store unlawful content, or try to disrupt it for others.</p>
    </>
  );
}
