# Workday Job Aid Generator

AI-powered tool for Change Management consultants to generate branded, client-ready Workday training job aids.

## Deploy to Vercel

### Option A: One-Click (Recommended)

1. Push this folder to a GitHub repo
2. Go to [vercel.com/new](https://vercel.com/new)
3. Import the repo
4. Vercel auto-detects Vite — click **Deploy**
5. (Optional) Add `ANTHROPIC_API_KEY` in Vercel → Settings → Environment Variables to set a team-wide key

### Option B: Vercel CLI

```bash
npm install -g vercel
cd workday-job-aid-generator
vercel
```

Follow the prompts. It will deploy automatically.

## API Key Setup

The tool needs an Anthropic API key to generate content. Two options:

### Per-user key (entered in the UI)
Each user enters their own API key in the top bar. Keys are stored in `sessionStorage` only — they never leave the browser except when calling your `/api/generate` proxy.

### Team-wide key (environment variable)
Set `ANTHROPIC_API_KEY` in Vercel → Project → Settings → Environment Variables. This key is used server-side and never exposed to the browser.

## Local Development

```bash
npm install
npm run dev
```

Open http://localhost:5173

Note: For local dev, the `/api/generate` serverless function won't run. You can either:
- Use `vercel dev` instead of `npm run dev` to run the serverless functions locally
- Or create a `.env.local` with `ANTHROPIC_API_KEY=sk-ant-...` and use `vercel dev`

## Project Structure

```
├── api/
│   └── generate.js        # Vercel serverless function — proxies Anthropic API
├── src/
│   ├── App.jsx            # Main application component
│   └── main.jsx           # React entry point
├── index.html             # HTML entry
├── package.json
├── vite.config.js
├── vercel.json
└── README.md
```

## Features

- **New & Existing Engagement** workflows
- **Template upload** (.docx, .doc, .html) with structural parsing
- **BP Import** from Workday Excel exports
- **AI content generation** via Claude Sonnet 4
- **Branded exports** to Word-compatible .doc
- **Repository** for tracking job aid status across processes
- **Reference examples** to teach the AI your detail level
- **Template iteration** with client feedback loops
