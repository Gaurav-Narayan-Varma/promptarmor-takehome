import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy | Obsequio" };

export default function Privacy() {
  return (
    <>
      <h1>Privacy</h1>
      <p>This is a product demo. Please don’t enter personal, customer, or confidential information.</p>
      <h2>What we store</h2>
      <p>If you’re invited, we store your email address and the role you were offered. If you create an account, we store your name, email address, and a hashed password. We also store the submissions, posters, comments, and decisions you make. Reviewers can see your name, email address, and submissions. ClearPath’s own marketers can see your name and email address on the Team page, and so can people from your company if you’re a corporate affiliate. The demo accounts, including the reviewers’, are shared. For each sign-in we also store the IP address and browser type, and we use IP addresses to limit repeated login attempts.</p>
      <h2>Cookies and browser storage</h2>
      <p>One cookie keeps you signed in, and your browser remembers your light or dark theme. We don’t use advertising or analytics cookies.</p>
      <h2>Who processes it</h2>
      <p>The site runs on Vercel and its database on Neon. When AI screening is turned on, submitted copy is sent through OpenRouter to an AI provider to be checked. Posters are sent the same way as soon as you add them, so their text can be read. When an ad is approved after changes, its copy and the reviewers’ feedback are sent, to look for a missing policy. Questions you put to ObsequioGPT are sent too, with the policies, laws and submissions that may answer them. We don’t keep the questions or answers, only the time of each one, to limit how many you can ask.</p>
    </>
  );
}
