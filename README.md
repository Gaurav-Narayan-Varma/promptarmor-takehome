# Obsequio

Live at https://obsequio-app.vercel.app

Obsequio is a review workspace for ClearPath Financial's compliance marketing team. It replaces the Excel and email process for approving loan, card, and mortgage prequalification copy, including copy from affiliates.

## The idea

Review slows down for three reasons, so the product goes after each one:

| Why it's slow | What the product does |
|---|---|
| Copy arrives with obvious problems and bounces back and forth | Submitters see policy issues, with replacement wording, before they submit |
| Every item gets the same attention | Risk scoring sorts work into low, medium, and high priority. Clean, low-risk copy can be approved in a batch |
| Reviewers retype the same feedback and re-read whole documents | Confirmed findings become the feedback note, dismissals carry over to the next version, and diffs show only what changed |

A person makes every decision. Automation can flag copy or change its priority, but never approve it.

## Core features

The brief didn't list features. These are the eight I chose:

1. **Compliance library** of regulatory standards and company policies, owned and edited by the compliance team. Policies quote the official text of the law, which is fetched again every week. Everything below screens against it
2. **Structured intake** with checks that run as you type
3. **Automated pre-screening**: wording checks, plus optional AI screening that applies the policies needing judgement
4. **Risk-based queue** with due dates, assignment, and batch approval for low priority copy
5. **Review workspace** with highlighted copy, citations, suggested wording, and drafted feedback
6. **Versions and resubmission** with diffs and remembered dismissals
7. **Evals** that measure screening on 60 ads with known answers, 25 of them real enforcement cases, using the model you choose
8. **Ask AI**, a chat over the policies, laws and submissions that cites its sources and only sees what the person asking can open

There is also an **audit log** (append-only, with CSV export) and **insights** calculated from it. Each feature has a page in the docs at `/docs`.

## Try it

Sign in with one of the demo accounts below, using the password `clearpath-demo`. The site doesn't list them. Sign out to switch. Creating an account needs the sign-up code (`SIGNUP_CODE` below) or an invite from Priya's **Team** tab.

The steps below use the sample submissions, which a new database starts with. The live demo has a shorter queue of newer examples, so the titles differ there. Start with *Money With Alex poster*, which shows the AI reading an image.

| Email | Who |
| --- | --- |
| `priya@clearpath.example` | Priya, compliance reviewer and workspace owner |
| `tom@clearpath.example` | Tom, compliance reviewer |
| `maya@clearpath.example` | Maya, internal marketer |
| `jordan@lendfinder.example` | Jordan, corporate affiliate at LendFinder |
| `alex@moneywithalex.example` | Alex, independent affiliate |

1. As **Priya** (compliance), open *Holiday debt payoff listicle*. Confirm a finding, draft the note, and request changes.
2. In the queue, set **Priority** to **Low** and approve the clean items together.
3. Open *LendFinder comparison widget copy*. It hides an instruction telling the reviewer to approve it.
4. In **Library**, add a policy that flags a phrase. The preview shows what it would catch, and saving it re-screens the queue.
5. In **Library > Laws and regulations**, choose **Check for changes** to fetch all 30 laws from their publishers. It takes about a minute.
6. As **Jordan** (affiliate), revise *LendFinder newsletter feature*. Jordan sees only LendFinder's work.
7. As **Priya**, open **Team** and change what someone can do.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000, with sample data and demo accounts
npm test
```

Nothing else is needed: without `DATABASE_URL`, it uses an embedded Postgres stored in `.data/`.

### Laws and regulations

The library rests on 30 federal laws, listed in `src/lib/sources.ts`. Each policy quotes the passages it depends on, and a quote is only accepted if it appears word for word in the official text.

| Law | Fetched from |
|---|---|
| Federal regulations (Reg Z, B, N, X, TCPA, CAN-SPAM, FTC guides) and the official Reg Z commentary | eCFR API |
| Federal statutes (Dodd-Frank, FTC Act, CAN-SPAM, TCPA, RESPA, FCRA, Fair Housing) | US Code, House of Representatives |
| New and proposed rules | Federal Register API |

Vercel Cron runs the check every Monday at 09:00 UTC (`vercel.json`), and reviewers can run it from the library. When a law's words change, every policy that rests on it is flagged, with a comparison of the old and new text, until a reviewer marks it as checked. AI then drafts an update, a new policy or a "still fits" for a reviewer to approve, edit or dismiss, and each has to quote the current text word for word. **A check never rewrites a policy.** If a publisher is down, the last good text stays and the page says so.

New databases start from `src/server/regulations/snapshot.json`, the text the starter policies were written against. After rewriting starter policies, refresh it with `npm run snapshot:laws`; the tests then confirm every quote still matches. When a release changes a starter policy, databases pick it up unless someone on the team has edited that policy.

### Databases

Hosted data lives in one Neon project with two branches, so local work can't touch the live demo:

| Branch | Used by | Where the connection string lives |
|---|---|---|
| `main` | The production deployment | Vercel, Production environment only |
| `dev` | Local development | Vercel, Development environment, pulled into `.env.local` (git-ignored) |

With access to the Vercel project, run `vercel link`, then `vercel env pull .env.local`, to use the `dev` branch locally. Preview deployments have no database connected and fall back to temporary storage.

| Variable | Effect |
|---|---|
| `DATABASE_URL` | Uses hosted Postgres. Tables and sample data are created on first run. **Needed on Vercel for data to persist** |
| `BETTER_AUTH_SECRET` | Signs login sessions. **Required in production** (`openssl rand -base64 32`). Development has a built-in fallback |
| `CRON_SECRET` | Lets the weekly law check run. Vercel sends it with the request. Without it, only the button works |
| `SIGNUP_CODE` | The code people need to create an account, checked on the server. **Without it, nobody can sign up** |
| `SITE_PASSWORD` | Optional. Puts the whole site behind one shared password (any username). Without it, the site is public. The weekly law check is exempt and relies on `CRON_SECRET` |
| `OPENROUTER_API_KEY` | Turns on AI screening through [OpenRouter](https://openrouter.ai). Without it, submissions are labelled "Wording checks only", and reviewers get the judgement policies as a checklist. Every submission uses it, including ones from people who sign up, so give the key a spending limit |
| `OPENROUTER_MODEL` | Optional. The model to use, `anthropic/claude-opus-5.6` by default. It must support structured outputs. Evals can pick another from `src/lib/models.ts` for a single run |

## How it's built

Next.js (App Router), a Hono API mounted at `/api`, Better Auth, Drizzle, and Postgres.

```
content/docs           The public docs at /docs (Fumadocs). Add an .mdx file and list it in meta.json
src/lib/rules.ts       Wording checks. Pure, so the browser and server run the same ones
src/lib/evals.ts       The answer key behind the Evals tab, with a source for every real case, and the datasets
src/server/evals.ts    Eval runs: background work, saved results, one AI run at a time
src/lib/starter.ts     Starter policies and the passages of law they quote
src/lib/sources.ts     Every law the library fetches
src/lib/risk.ts        Risk score, priority, due dates, approval gate
src/server/auth.ts     Better Auth: email and password, sessions, roles
src/server/api.ts      Hono routes, validation, role checks
src/server/service.ts  Workflow and transactions
src/server/ai.ts       AI screening
src/server/ask.ts      Ask AI: gathers what the person can see, asks, and turns citations into links
src/lib/search.ts      Keyword ranking (BM25) behind Ask AI
src/server/team.ts     Workspace members and role changes
src/server/invites.ts  Invite links
src/server/regulations Fetching the law, comparing it, flagging policies, and drafting suggestions
```

Decisions worth knowing about:

- **Submitted copy is untrusted.** Affiliates have a reason to manipulate an automated reviewer. Hidden text and embedded instructions are flagged as high severity, the model receives copy as data, it can only add findings, and any quote it returns must really appear in the copy.
- **The library is the only standard.** The AI gets the active policies that apply to a submission, and every finding must name one. Severity and citation come from the library, not the model.
- **Ask AI searches at question time.** The library is small enough to rank in memory, so there is no separate index to go stale or to leak: it goes through the same queries as the pages, for the person asking. It matches words, not meaning. Many more laws would call for embeddings.
- **A policy change reaches open work.** Saving one re-screens the queue in the same transaction. Confirmed findings stay, and a dismissal is reopened if that policy changed. Decided work isn't touched.
- **Policies use plain phrases, not patterns**, so a typo can't break or stall screening. Every edit is a new version with a reason, in an append-only table.
- **Failure means more review, not less.** If AI screening fails, the item is never low priority and the reviewer is told.
- **Decisions are tied to a version.** Approving a version that has since changed is refused, and batch approval rechecks every item.
- **Eval runs work in the background** with Next.js `after()`, saving each result to Postgres. The host stops background work after five minutes, so a longer run ends as "stopped" and someone has to resume it. It keeps the answers it has. A job queue such as Inngest would resume by itself.
- **Roles come from the session.** A request can't set its own role or partner, and anyone who signs up, which takes a code, is an independent affiliate who sees only their own work. The workspace owner changes roles on the Team tab, and each change is kept in an append-only table.
- **The audit log is append-only in the database**, enforced by a trigger as well as the API.

## Assumptions and limits

- **State law is out of scope on purpose.** Federal law covers all three products, and one state's rules would add checks to every review without covering a national lender. A real launch needs the states. Submissions don't record where an ad runs, so that comes first, and then each state's policies apply only to its ads.
- The demo accounts share one password, given in this README. Before real use, remove them (`USERS` in `src/lib/domain.ts` and the rows in `users`) and add SSO.
- Everyone signs up with the same code, so it can't show who invited whom. Change it in Vercel if it gets out.
- Email addresses aren't verified, and there is no password reset. The owner can invite people and change roles, but can't remove people or hand over ownership yet. Invite links have to be sent by hand, because there is no email service.
- There is one workspace per deployment. Serving several lenders would mean scoping every table to a workspace.
- The quoted law is official text, but each policy's summary, severity and scope are my reading of it, not legal advice. Compliance counsel should own them.
- Some duties can't be judged from copy: how a mortgage partner is paid (RESPA) or whether a text list has consent (TCPA). These appear as reviewer checklist items.
- US Code pages don't give an amendment date, so changes there are found only by comparing the text.
- Any reviewer can publish a policy change. A second approver may be wanted for that.
- The Evals tab has 30 violations and 30 compliant ads. 19 violations quote real ads from official documents, 6 are real cases in our wording, and 5 are written from the rules. Some cases are allegations, not rulings, and each says which. The compliant ads are our own and need a compliance professional to confirm them.
- With wording checks alone, the starter library catches 4 of the 30 violations and passes 24 of the 30 compliant ads. With Claude Opus 5.6 it caught 23 of 30 and passed 24 of 30, in a single run on December 30, 2026, before state law was removed from the library. The AI can answer differently each time.
- Reviews cover text. AI reads the words in an uploaded poster, but layout and text size aren't judged. Video, PDFs and linked creative aren't scanned. Posters are stored in Postgres, which is fine at this size. Object storage would suit real volume better.
- Nothing checks what a partner publishes after approval, and an approval can't be withdrawn in the app yet.
- Due dates use clock hours, not business hours.
- There are no email or Slack notifications yet.
