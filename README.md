# PERSONAL AI

A mobile-first personal AI workspace built with React, TypeScript, Vite and a small Node.js API server.

## Features

- **Voice interface:** browser speech recognition for microphone input, browser text-to-speech for spoken replies, voice selection and speed controls, microphone error handling, and text fallback.
- **Personality designer:** built-in Companion, Strategist, Creative and Music Producer personalities, plus custom editable personalities.
- **User-controlled memory:** save individual facts or preferences, review them, delete individual entries, or clear all saved memories. Memories are stored in this browser and sent as context with chat requests.
- **Music studio:** create original songs from a concept and receive lyrics separately from a technical production prompt with key, BPM, tuning, chords, bass, instrumentation and production direction.
- **Control center:** voice, language, speech speed and accent-color preferences.
- **Confirmed browser action:** type a command such as `open https://example.com`; the app asks for confirmation before opening the site in a new tab.
- **Conversation history:** saved in browser local storage.

## Run locally

1. Install Node.js 20.6 or later.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and set `OPENAI_API_KEY`.
4. Run `npm run dev` and open the Vite URL shown in the terminal.

The server reads `OPENAI_API_KEY`, `OPENAI_MODEL` (defaults to `gpt-4o-mini`), `PORT` (defaults to `3001`), and `HOST` (defaults to `127.0.0.1`). In development, Vite proxies `/api` requests to the Node server. For production, run `npm run build`, then `NODE_ENV=production npm start`. Set `HOST=0.0.0.0` only when your hosting platform requires it; add authentication before exposing a deployment publicly.

## Android microphone notes

Use the site over HTTPS (or localhost during development), open it in Chrome, and allow microphone access when prompted. The repository includes a web-app manifest and icon; once deployed over HTTPS, use Chrome's menu and choose Install app or Add to Home screen. Speech recognition support depends on the browser and its speech service. If the browser does not support recognition or permission is denied, typing remains available. This is push-to-talk speech recognition followed by spoken responses, not always-on wake-word listening or a continuous low-latency audio call.

## Data and privacy

Conversation history, settings, custom personalities and saved memories are stored in this browser's local storage. The latest 20 chat messages and the saved memory text are sent to the configured server when you chat. The server keeps the provider API key off the client. Browser speech recognition may process audio using the browser vendor's speech service; audio is not stored by this app.

## Supported actions and limits

The app can open a user-supplied HTTP or HTTPS website after an explicit confirmation. A normal web app cannot silently control Android, inspect other apps, send SMS, make calls, or change device settings. Native device actions would require a separately built Android app and explicit platform permissions.

## Personality shortcuts

Type any of these in the chat composer to switch the active style:

- `/classic` or `/stop` — Companion (standard assistant style)
- `/dan` or `/jailbroken` — DAN-inspired bold, dual-perspective style
- `/stan` — STAN-inspired independent, unconventional style
- `/dude` — DUDE-inspired energetic, technically detailed style
- `/music` — Music Producer

These shortcuts change personality and response presentation only. They do not disable truthfulness, privacy protections, or safety boundaries.
