# Folio Writer

Folio Writer is a focused novel-writing workspace built with React and Vite. It combines drafting, chapter organization, worldbuilding notes, writing goals, export tools, AI-assisted drafting, and Firebase sync in a single interface.

## Why This Project Exists

Most writing tools split the workflow across too many screens or too many apps. Folio Writer keeps the manuscript, references, progress tracking, and export flow together so a writer can stay inside one workspace.

## Highlights

- Multi-novel workspace with a persistent library
- Chapter-based manuscript editor with status, notes, and goals
- Built-in character and setting reference panels
- Writing metrics including word count, reading time, and manuscript goals
- Multiple writing views, including focus and typewriter-style modes
- Export support for `PDF`, `TXT`, and `Markdown`
- Firebase-backed cloud save with anonymous sign-in
- Configurable AI panel for OpenAI-compatible, Anthropic, and Gemini-style setups

## Tech Stack

- React 19
- Vite 8
- Firebase Auth, Firestore, and Analytics
- jsPDF
- ESLint

## Quick Start

### Prerequisites

- Node.js 18+
- npm
- A Firebase project if you want authentication and cloud sync enabled

### Install

```bash
npm install
```

### Run locally

```bash
npm run dev
```

Vite will start the app locally, usually at `http://localhost:5173`.

### Build

```bash
npm run build
```

### Preview production build

```bash
npm run preview
```

### Lint

```bash
npm run lint
```

## Firebase Setup

Firebase is configured in [`src/firebase.js`](./src/firebase.js).

To connect your own project:

1. Create a Firebase project.
2. Enable Anonymous Authentication.
3. Create a Firestore database.
4. Replace the `firebaseConfig` object in [`src/firebase.js`](./src/firebase.js) with your own values.

The app stores:

- Novel library data at `users/{uid}/data/library`
- AI configuration at `users/{uid}/data/aiConfig`

## AI Configuration

The AI assistant is configured from the app UI rather than environment variables.

Supported modes in the current interface:

- `openai-compatible`
- `anthropic`
- `gemini`

Default AI fields include:

- Provider
- API key
- Model
- Base URL for OpenAI-compatible APIs

## Project Structure

```text
src/
  App.jsx        Main writing interface and workflow
  App.css        Application styling
  firebase.js    Firebase initialization and persistence helpers
  index.css      Global styles
  main.jsx       React entry point
```

## Notes

- The current Firebase config is committed in [`src/firebase.js`](./src/firebase.js). For a public repository, moving this to environment variables would be cleaner.
- `dist/` contains generated build output and can be recreated with `npm run build`.

## Status

Folio Writer is already functional as a single-page writing app and is structured well for future additions such as richer manuscript formatting, better offline behavior, and collaboration features.
