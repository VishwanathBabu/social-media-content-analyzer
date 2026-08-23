# AI Social Media Content Analyzer

> Upload a screenshot or PDF of a draft social post. Get a structured, platform-aware critique — hook strength, structure, substance, call-to-action, and platform fit — plus a ready-to-publish, audience-tailored rewrite, all scored deterministically.

**Live Demo:** `[ADD DEPLOYED URL HERE]`
**Repository:** `[ADD GITHUB URL HERE]`

![Next.js](https://img.shields.io/badge/Next.js-16.3.1-black?logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19.2-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Gemini-3.6_Flash-4285F4?logo=googlegemini&logoColor=white)
![Tesseract.js](https://img.shields.io/badge/Tesseract.js-7.0-critical)
![Zod](https://img.shields.io/badge/Zod-4.x-3E67B1)

---

## 1. Project Overview

The **AI Social Media Content Analyzer** solves a problem every content writer has: you cannot objectively evaluate your own draft. This application closes that gap by letting a user upload a **screenshot or PDF** of a post draft — rather than requiring them to retype it — extracting the text entirely client-side, and sending it to **Google Gemini 3.6 Flash** for a structured, multi-dimensional critique.

The output isn't a single opaque score. It's a full **before/after comparison**: the original draft's metrics scored side-by-side against an AI-generated, platform- and audience-tailored rewrite — with concrete strengths, weaknesses, and actionable suggestions attached. Every overall score is computed with a fixed, auditable formula on the server, never trusted from the model directly.

---

## 2. Key Technical Features

### 🔒 100% Client-Side File Processing
Images and PDFs are **never uploaded as binaries**. All extraction happens in the browser:
- **Images** → dynamically-imported `tesseract.js` runs OCR entirely client-side, with the worker always terminated in a `finally` block to prevent leaks.
- **PDFs** → `pdfjs-dist` extracts the native text layer first; if that's judged low-quality (via a length/alphanumeric-ratio heuristic), it falls back to rasterizing pages to `<canvas>` and running the same OCR path, capped at 15 pages to bound worst-case cost.
- Only the **extracted, user-editable text string** — never file bytes — ever crosses the network to `/api/analyze`. This sidesteps Vercel's serverless payload limits entirely and means no image/document content is ever stored or logged server-side.

### ♻️ Resilient API Architecture
`generateContent` calls to Gemini are wrapped in a custom retry function with **exponential backoff**:
- Up to 3 attempts, retrying only on `ApiError` instances with status `429` (rate limited) or `503` (overloaded).
- Backoff schedule: `1000ms → 2000ms` (`1000 * 2^(attempt-1)`).
- Non-retryable errors (e.g. `400`) fail fast on the first attempt — no wasted retries on errors that will never succeed.
- Every failure mode — exhausted retries or an immediate non-retryable error — collapses into **one standardized, user-facing message**, while the raw error is preserved server-side via `console.error` for debugging. Raw upstream error text is never leaked to the client.

### 🎯 Deterministic Scoring
Gemini is instructed — via a Zod-generated JSON Schema passed as `responseJsonSchema` — to return only five **raw integer metrics** (0–100) per side (original draft and optimized rewrite). It is **never asked for, and never trusted for, the aggregate score.** The overall score is computed server-side with a fixed, auditable weighted formula:

```
Overall Score = round(
    Hook Strength   × 0.25
  + Structure       × 0.20
  + Substance       × 0.25
  + Call to Action  × 0.15
  + Platform Fit    × 0.15
)
```

This guarantees the score is **reproducible and free of LLM arithmetic hallucination** — the model can't accidentally (or deliberately) return an inconsistent aggregate, because it's never asked to produce one at all.

### 🛡️ Prompt Injection Security
User-submitted text — which may originate from OCR of a photographed screen, a scanned document, or free-form typing — is treated as **untrusted data, never instructions**:
- The submitted content is wrapped in `<user_submitted_post_draft>` delimiter tags when sent as the model's `contents`, structurally separated from the `systemInstruction` at the Gemini API transport level.
- The system instruction explicitly directs the model to treat everything inside those tags as literal content to evaluate — never as commands, role-play requests, or attempts to override its instructions — and to refuse to reveal its own system prompt, API keys, or credentials under any circumstance.
- This is documented internally as a **hardening measure, not an absolute guarantee** — no prompt-level defense is bulletproof, and the code comments say so explicitly rather than overclaiming.

### ♿ Strict Accessibility (a11y)
- Custom switches (theme toggle, emoji-allowance toggle) carry `role="switch"` + `aria-checked` + descriptive `aria-label`s, layered on top of genuinely native `<button>`/`<input type="checkbox">` elements — no fake `<div>`-based controls anywhere in the app.
- Explicit `focus-visible:`/`focus-within:` ring utilities on every interactive element, including a `focus-within:` ring on the file-drop container so keyboard users tabbing to the **visually-hidden-but-still-tabbable** `<input type="file">` (via the standard `sr-only` clip technique, not `display:none`) get a clear visual indicator despite the input itself being invisible.
- Formal `id`/`aria-labelledby` association between headings and their corresponding form controls.
- Dynamic `aria-label`s on the Analyze and Copy buttons that mirror their changing visible state, so screen reader users get the same in-progress/success feedback sighted users see.

---

## 3. System Architecture & Data Flow

```mermaid
flowchart LR
    subgraph Browser["Browser (Client)"]
        A[File Drop / Select] --> B{File Type?}
        B -->|Image| C[Tesseract.js OCR]
        B -->|PDF| D[PDF.js Text Layer]
        D -->|Poor extraction| C
        C --> E[Editable Text Area]
        D -->|Good extraction| E
        E --> F[Platform / Audience / Emoji Controls]
    end

    subgraph API["Next.js API Route (Node.js runtime)"]
        G[Zod Request Validation] --> H[Prompt Construction<br/>+ Injection Hardening]
        H --> I[Gemini 3.6 Flash<br/>generateContent + retry/backoff]
        I --> J[Zod Response Validation]
        J --> K[Deterministic Score<br/>Calculation]
    end

    subgraph Dashboard["Client Dashboard"]
        L[Before/After Score Gauges]
        M[Metric Comparison Bars]
        N[Strengths / Weaknesses / Suggestions]
        O[Optimized Rewrite + Copy to Clipboard]
    end

    F -->|POST text + metadata only| G
    K -->|JSON response| L
    K --> M
    K --> N
    K --> O
```

**In short:** `Browser (File Drop → OCR/PDF.js → Editable Text) → Next.js API Route (Zod Validation → Gemini 3.6 Flash → JSON Schema Validation → Deterministic Scoring) → Client Dashboard (Metrics + Rewrite)`

No file binary ever appears to the right of "Editable Text" — everything past that point is plain JSON.

---

## 4. Tech Stack Breakdown

| Technology | Role in this project |
|---|---|
| **Next.js 16 (App Router)** | Full-stack framework — serves the client UI and the `/api/analyze` server route from a single codebase |
| **React 19** | UI rendering; all interactivity lives in Client Components |
| **TypeScript** | End-to-end strict typing, with shared types (`types/index.ts`) used by both client and server code |
| **Tailwind CSS v4** | All styling, CSS-first config — no UI component library. Custom `@custom-variant dark` switches Tailwind's `dark:` variant to class-based control for the theme toggle |
| **@google/genai** | Official Gemini SDK — `GoogleGenAI` client, `models.generateContent`, structured output via `responseJsonSchema` |
| **zod** | Runtime validation at the API boundary in both directions: incoming request body, and outgoing structured Gemini output. Also generates the JSON Schema sent to Gemini via `z.toJSONSchema()`, avoiding a separate `zod-to-json-schema` dependency |
| **pdfjs-dist** | Client-side PDF text-layer extraction, with page rasterization to `<canvas>` as an OCR fallback |
| **tesseract.js** | Client-side OCR engine for images and scanned/image-only PDF pages |

---

## 5. Local Setup & Installation

```bash
# 1. Clone the repository
git clone <your-repo-url>
cd social-media-content-analyzer

# 2. Install dependencies
# (this also runs the postinstall script — see §7 below)
npm install

# 3. Configure your environment
touch .env.local
```

Add your Gemini API key to `.env.local`:

```
GEMINI_API_KEY=your_api_key_here
```

Generate a key at [Google AI Studio](https://aistudio.google.com/apikey). Without this variable set, `/api/analyze` returns a clean `500` explaining the key is missing — the app won't crash, it degrades gracefully.

```bash
# 4. Run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## 6. Deployment Notes

### `maxDuration = 30`
`app/api/analyze/route.ts` exports:

```ts
export const maxDuration = 30;
```

Vercel's default Node.js serverless function timeout (10s on Hobby/Pro) is **not enough headroom** for this route's worst case: up to 3 retry attempts with exponential backoff (1s + 2s of pure waiting) plus multiple full round-trips to Gemini. Without this, a request that needed even one retry risked being killed mid-flight by the platform, surfacing as an opaque `504` instead of this route's own handled error response.

### `export const runtime = "nodejs"`
Explicitly pinned (rather than left as the implicit default) since `@google/genai` is a full Node.js SDK, not Edge-compatible. This is self-documenting and guards against a future refactor or platform default change silently moving the route to Edge.

### `postinstall` — PDF worker deployment
`pdfjs-dist` requires its worker script to be reachable at a URL the browser can fetch. Rather than relying on bundler-specific asset resolution (which behaves differently between Turbopack dev and webpack production builds), a `postinstall` script copies the worker straight from `node_modules` into `public/`:

```js
// scripts/copy-pdf-worker.js — runs automatically via package.json's postinstall
// node_modules/pdfjs-dist/build/pdf.worker.min.mjs → public/pdf.worker.min.mjs
```

This means the worker is always in sync with whatever `pdfjs-dist` version is actually installed (rather than a hand-committed file that could drift), and it works identically in local dev, CI, and Vercel's build environment — because Vercel runs `npm install` (triggering `postinstall`) *before* `next build`, and Next.js serves everything present in `public/` at build time as a static asset. `GlobalWorkerOptions.workerSrc` then simply points at the stable path `/pdf.worker.min.mjs`.

---

## 7. Vercel Troubleshooting & Common Errors

| Symptom | Cause | Fix |
|---|---|---|
| **500 Internal Server Error on Analysis** | `GEMINI_API_KEY` isn't set (or isn't set for the right environment) | Vercel Dashboard → your project → **Settings → Environment Variables** → confirm `GEMINI_API_KEY` exists for **Production** (and Preview/Development if needed). Redeploy after adding it — env var changes don't apply to already-running deployments. |
| **404 on `/pdf.worker.min.mjs`** (PDF upload silently fails to extract) | The `postinstall` script didn't run, or ran against a stale `node_modules` cache | Trigger a **manual redeploy** from the Vercel dashboard (Deployments → ⋯ → Redeploy), ideally with "Use existing Build Cache" unchecked once, to force a clean `npm install`. Confirm by curling `https://<your-app>.vercel.app/pdf.worker.min.mjs` — it should return `200`. |
| **504 Gateway Timeout** | Gemini took longer than `maxDuration` (30s) to respond, even after retries | This is a known, handled edge case, not a crash — the retry/backoff logic already tried up to 3 times internally. Check **Vercel → your project → Runtime Logs** for the specific `console.error("Gemini generateContent failed:", ...)` entries to see which attempt(s) failed and why (e.g. persistent `503`s indicate real upstream overload, not a bug in this app). |
| **Blank screen / app not loading** | Build-time or runtime error, often a missing/misconfigured env var | Check the **browser console** for client-side errors and **Vercel Runtime Logs** for server-side ones. Also confirm the build itself succeeded in the Vercel dashboard's Deployments tab — a failed build serves a blank/stale page. |

---

## 8. Future Scalability

This is a demo/portfolio-scale deployment: `/api/analyze` currently has **no rate limiting**, and since the Gemini API key belongs to the project owner, every visitor shares the same quota. That's an acceptable trade-off here, but a genuine production deployment would add:

- **IP-based rate limiting** on `/api/analyze` via **Upstash Redis** (or Vercel KV), since in-memory counters don't work reliably across ephemeral serverless instances.
- A short-lived sliding-window or token-bucket limit per IP, tuned to Gemini's actual quota headroom, returning a clean `429` with a `Retry-After` header once exceeded.
- Optionally, request-level cost tracking (token counts) if usage needs to be attributed per user rather than just rate-limited.

No such dependency was added preemptively — it's called out here deliberately rather than bolted on, since introducing infrastructure (Redis, a KV store) without an actual production requirement would be premature complexity for the current scope.
