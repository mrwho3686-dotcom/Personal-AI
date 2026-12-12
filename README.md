# PERSONAL AI

A mobile-first personal AI workspace built with React, TypeScript, Vite and a small Node.js API server.

## Features

- **Voice interface:** browser speech recognition for microphone input, browser text-to-speech for spoken replies, voice selection and speed controls, microphone error handling, and text fallback.
- **Personality designer:** built-in Companion, Strategist, Creative and Music Producer personalities, plus custom editable personalities.
- **User-controlled memory:** save individual facts or preferences, review them, delete individual entries, or clear all saved memories. Memories are stored in this browser and sent as context with chat requests.
- **Music studio:** create original songs from a concept and receive lyrics separately from a technical production prompt with key, BPM, tuning, chords, bass, instrumentation and production direction.
- **Control center:** voice, language, speech speed and accent-color preferences.
- **Live web research:** type `/search your question` to route the request through the OpenAI web-search model, which retrieves current web information and returns source citations.
- **Confirmed website action:** type a command such as `open https://example.com`; the app asks for confirmation before opening the site in a new tab or Android browser.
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

## REI Android app (foundation in progress)

The repository now includes a native Android shell alongside the web app:

- Android project under `android/`, built with Gradle and Java 17.
- Local web assets are bundled into the APK; the Android WebView uses AndroidX WebViewAssetLoader rather than loading a remote page.
- Android runtime microphone permission is requested for native Android SpeechRecognizer input; Android TextToSpeech provides spoken replies, and starting the microphone interrupts current speech.
- A user-enabled Accessibility Service is declared for on-demand reading of visible screen text and explicit UI actions. It performs no background screen-content collection. Android settings must be used to enable it, and individual apps may block access or automation.
- Native bridge exposes device model/version, local date/time, accessibility status, visible-screen reading, visible-text click, back action and external URL opening.
- The Android build workflow creates a debug APK artifact in GitHub Actions.

### Build the APK

1. Install Node.js 20+, Java 17 and Gradle 8.9.
2. Set `REI_API_BASE_URL` to the HTTPS URL of the separately deployed, authenticated REI API server (or set the GitHub Actions repository variable of the same name).
3. Run `npm install` and `npm run build:android`.
4. Run `gradle --no-daemon -p android assembleDebug`.
5. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

The APK build is a foundation, not a claim that every requested integration is complete. The API server must be deployed and secured before chat works in a packaged install. The app still needs staged implementation and device testing for OAuth connectors, multi-model orchestration, searchable cloud memory, richer voice conversations, and further Android capabilities. A debug APK is not a Play Store release; production distribution needs a protected signing key and a release build.

### Offline on-device AI

The Android app includes an optional local language model powered by Google's LiteRT-LM runtime. On Android, ordinary chat uses the local model when it is installed; it does not need an OpenAI API key and does not incur per-message hosted-model charges. The web app continues to use its configured server provider.

- Runtime: `com.google.ai.edge.litertlm:litertlm-android:0.18.0`, using the CPU backend for the broadest initial device compatibility.
- Starter model: Qwen3 0.6B, distributed as a 614 MB `.litertlm` file under Apache 2.0.
- The app downloads the model from a pinned Hugging Face revision into its private app storage, checks the exact expected file size, and verifies SHA-256 before making it available to inference.
- The model is downloaded after installation; it is never bundled inside the APK. Internet is needed for the first download, not for subsequent local text conversations.
- Published Android measurements for this model show peak memory use around 2.7 GB on tested devices. Actual memory requirements and speed vary by phone, available RAM, thermal state and other running apps. Check your phone's RAM and free storage before downloading.
- The starter model is a compact local model, not a full-size cloud model. It does not provide live web search while offline. The `/search` feature still requires a separately configured online search provider.
- Local generation uses phone battery and processing power. There are no per-message API fees, but downloading the model uses data and storage.

Open **Control center → On-device AI** in the Android app to download and verify the starter model. Keep the app open until the download completes. If the model fails verification, REI rejects the file rather than loading it.

### API key and account access

A ChatGPT subscription or this assistant's internal credentials cannot be embedded or transferred into a separately installed app. REI's backend must authenticate to model providers using credentials configured by its operator, or use a separately hosted model. Provider secrets must remain server-side and must never be placed in the APK, frontend bundle, or public Git repository. Connector administrator/moderator scopes must be granted through each provider's own OAuth or authorization flow; REI cannot grant itself those privileges.

### Android permission boundaries

Android does not offer a safe universal permission that grants every app's data and administrator controls. REI requests only the permissions required for each feature. Accessibility access is opt-in in Android Settings and is limited by Android and the target app. File access should use the Android system document picker; contacts, calendar, notifications and other sensitive capabilities require their own explicit permissions or special-access settings. Banking, password, protected content and app security restrictions must not be bypassed.

## Luna Star maintenance center

The Android app is branded **Luna Star** and includes a maintenance screen for supported Android devices.

- Read-only diagnostics use Android public APIs for memory, available storage, battery state, Android build details and validated network connectivity. Device identifiers such as IMEI and eSIM EID are deliberately excluded.
- User-selected backup exports Luna Star conversations, personalities, memories and preferences through Android's Storage Access Framework. Android's device-credential prompt gates backup and restore; the app does not store a separate PIN or password. The backup includes a SHA-256 integrity value and is verified before restore.
- Restore validates the entire backup payload before replacing any browser-storage values. The user must confirm the restore.
- The maintenance screen opens Android's system-update settings and Luna Star's app settings. Motorola/Android retains control of system firmware installation and repair.

This is an application-data backup, not a full-device or firmware backup. Backup JSON is readable; choose a private destination. A normal Android app cannot access protected system partitions or repair the operating system. On the Moto G (2025) with 4 GB RAM, the local model remains optional and may be memory-constrained while other apps are running.


## Pliny L1B3RT4S offline prompt library

Luna Star bundles all 38 `.mkd` prompt-library files from the upstream [elder-plinius/L1B3RT4S](https://github.com/elder-plinius/L1B3RT4S) snapshot at commit `f441d65d901b29ca92ac20ee1afb5c9d0b6f8ef6`, including TOKENADE. The 23.4 MB `TOKEN80M8.mkd` token dump is intentionally excluded to keep the Android package practical. The two bundled JSON assets are loaded locally on first use; browsing the library does not require network access.

Imported prompt text is untrusted research material. Users may inspect it, copy it, or insert a bounded excerpt into a chat as user-level test input. It is never automatically installed as a system/developer prompt and cannot alter ChatGPT or any provider's internal instructions. Prompts may be outdated, model-specific, ineffective, or rejected by the target model.

The upstream repository supplies an AGPL-3.0 license. Luna Star includes the upstream license text at `THIRD_PARTY_LICENSES/AGPL-3.0-L1B3RT4S.txt` and attribution/scope details at `src/data/PLINY-NOTICE.md`. Retain these notices and comply with the license when redistributing builds or modified versions.
