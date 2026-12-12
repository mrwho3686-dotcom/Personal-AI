# PERSONAL AI

A standalone personal AI workspace built with React, TypeScript, and Vite. The browser app talks to a small Node server, which keeps the provider API key off the client.

## Current features

- Chat interface with browser-local conversation history.
- Node API server that securely calls the configured OpenAI model.
- Responsive Vite application.

## Run locally

1. Install Node.js 20.6 or later.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and set `OPENAI_API_KEY`.
4. Run `npm run dev` and open the Vite URL shown in the terminal.

The server reads `OPENAI_API_KEY`, `OPENAI_MODEL` (defaults to `gpt-4o-mini`), `PORT` (defaults to `3001`), and `HOST` (defaults to `127.0.0.1`). In development, Vite proxies `/api` requests to the Node server. For production, run `npm run build`, then `NODE_ENV=production npm start`. Set `HOST=0.0.0.0` only when your hosting platform requires it; add authentication before exposing a deployment publicly.

## Data and privacy

Conversation history is stored in the current browser's local storage. When you send a message, the latest 20 messages in that conversation are sent to the configured OpenAI API through the server. The API key is only read by the server and is never sent to the browser. Do not deploy with a real key in client-side environment variables.
