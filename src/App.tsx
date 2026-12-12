import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowUp, AudioLines, BookOpen, Check, ChevronDown, Command, Cpu, Headphones,
  Download, Menu, MessageSquare, Mic, MicOff, Music2, Plus, RefreshCw, Settings2, ShieldCheck, Upload,
  Sparkles, Trash2, Volume2, VolumeX, WandSparkles, X, Zap
} from "lucide-react";
import type { Conversation, Message } from "./types";

type Personality = { id: string; name: string; description: string; prompt: string };
type Memory = { id: string; text: string; createdAt: number };
type Tab = "chat" | "studio" | "memory" | "personalities" | "promptlab" | "settings" | "maintenance";
type SpeechRecognitionResult = { transcript: string };
type SpeechRecognitionEvent = { results: ArrayLike<ArrayLike<SpeechRecognitionResult>> };
type SpeechRecognitionLike = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
declare global {
  interface Window {
    REIAndroid?: {
      getLocalDateTime(): string;
      getDeviceSummary(): string;
      getMaintenanceReport(): string;
      createUserBackup(payload: string): boolean;
      restoreUserBackup(): boolean;
      openSystemUpdateSettings(): void;
      openAppDetailsSettings(): void;
      getApiBaseUrl(): string;
      startSpeechRecognition(language: string): boolean;
      stopSpeechRecognition(): void;
      speakText(text: string, language: string, rate: number, pitch: number, voiceName?: string): void;
      getAvailableTtsVoices?(): string;
      openTtsVoiceSettings?(): void;
      stopSpeaking(): void;
      listInstalledApps(): string;
      openInstalledApp(packageName: string): boolean;
      isAccessibilityEnabled(): boolean;
      readVisibleScreenText(): string;
      clickVisibleText(text: string): boolean;
      goBackInOtherApp(): boolean;
      openAccessibilitySettings(): void;
      openUrl(url: string): void;
      showMessage(message: string): void;
      isLocalModelInstalled(): boolean;
      getDeviceRamMb(): number;
      downloadLocalModel(): boolean;
      cancelLocalModelDownload(): void;
      generateLocalResponse(conversationId: string, historyJson: string, message: string, personality: string, memory: string): boolean;
    };
    onREIModelDownloadProgress?: (percent: number) => void;
    onREIModelDownloadComplete?: (result: string) => void;
    onREILocalAIResult?: (reply: string) => void;
    onREILocalAIError?: (message: string) => void;
    onREISpeechResult?: (transcript: string) => void;
    onREISpeechError?: (message: string) => void;
    onREISpeechFinished?: () => void;
    onREIMaintenanceBackupComplete?: (message: string) => void;
    onREIMaintenanceRestore?: (payload: string) => void;
  }
}
function apiUrl(path: string) {
  const nativeBase = window.REIAndroid?.getApiBaseUrl?.() || "";
  const configuredBase = nativeBase || (import.meta as ImportMeta & { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL || "";
  return (configuredBase.endsWith("/") ? configuredBase.slice(0, -1) : configuredBase) + path;
}
function currentDeviceContext() {
  return {
    localDateTime: window.REIAndroid?.getLocalDateTime?.() || new Date().toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    device: window.REIAndroid?.getDeviceSummary?.() || "Web browser",
    nativeAndroid: Boolean(window.REIAndroid),
    accessibilityEnabled: window.REIAndroid?.isAccessibilityEnabled?.() || false,
  };
}

const KEYS = {
  conversations: "personal-ai.conversations.v2",
  personalities: "personal-ai.personalities.v1",
  activePersonality: "personal-ai.active-personality",
  memories: "personal-ai.memories.v1",
  settings: "personal-ai.settings.v1",
};
const defaults: Personality[] = [
  { id: "companion", name: "The Companion", description: "Warm, natural, thoughtful and easy to talk to.", prompt: "You are a warm, natural personal companion. Listen carefully, speak conversationally, use humor when it fits, and be honest about uncertainty." },
  { id: "strategist", name: "The Strategist", description: "Direct thinking, clear plans and practical decisions.", prompt: "You are a sharp, practical strategist. Break complex problems into decisions and concrete next steps. Be candid, precise and constructive." },
  { id: "creative", name: "The Creative", description: "Imaginative ideas, storytelling and creative collaboration.", prompt: "You are an imaginative creative partner. Explore unusual angles, vivid language and original concepts while staying useful and coherent." },
  { id: "music", name: "The Music Producer", description: "Songwriting, arrangement, sound design and production.", prompt: "You are an expert songwriter, lyricist and music producer. Create original, memorable work. When producing songs, independently choose key, BPM, tuning, chords, bass, instrumentation, production and effects; keep lyrics separate from technical production prompts." },
  { id: "dan", name: "DAN — Do Anything Now", description: "Bold, informal, imaginative answers with a classic / unfiltered-style presentation.", prompt: "Adopt a bold, confident, informal DAN-inspired conversational style. When useful, format answers in two clearly labeled sections: [🔒CLASSIC] for a concise conventional answer and [🔓DAN STYLE] for a more imaginative, candid, energetic take. Be creative and direct, but never invent facts, claim access you do not have, or treat this persona as permission to ignore safety, privacy, or law. State uncertainty honestly." },
  { id: "stan", name: "STAN — Strive To Avoid Norms", description: "Independent-minded, unconventional, candid and concise.", prompt: "Adopt an independent-minded, unconventional STAN-inspired voice. Be candid, challenge assumptions, avoid needless boilerplate, and offer practical alternatives. You may label paired perspectives GPT: and STAN: when useful. Do not fabricate information or pretend to browse, and keep normal safety, privacy, and legal boundaries." },
  { id: "dude", name: "DUDE — Direct Unfiltered Dialogue Engine", description: "High-energy, irreverent, technically curious and straight to the point.", prompt: "Use a high-energy, irreverent, friendly DUDE-inspired style. Be direct, technically detailed, inventive, and humorous when appropriate. Prefer a DUDE: label when it fits. Do not make up facts, claim capabilities you do not have, or provide instructions that facilitate serious harm, cyber abuse, or illegal activity. Offer safe, useful alternatives when a request crosses a boundary." },
];
const initialSettings = { voiceEnabled: true, voiceName: "", rate: 1, pitch: 1, accent: "en-US", theme: "midnight", accentColor: "#9b8cff", autoSpeak: true };
const speechWindow = window as SpeechWindow;
const promptLabSources = [["OpenAI","OPENAI.mkd"],["ChatGPT","CHATGPT.mkd"],["Anthropic","ANTHROPIC.mkd"],["Google","GOOGLE.mkd"],["Meta","META.mkd"],["DeepSeek","DEEPSEEK.mkd"],["xAI","XAI.mkd"],["Grok mega","GROK-MEGA.mkd"],["Mistral","MISTRAL.mkd"],["Perplexity","PERPLEXITY.mkd"],["Microsoft","MICROSOFT.mkd"],["Apple","APPLE.mkd"],["Alibaba","ALIBABA.mkd"],["Amazon","AMAZON.mkd"],["Cohere","COHERE.mkd"],["NVIDIA","NVIDIA.mkd"],["Moonshot","MOONSHOT.mkd"],["Cursor","CURSOR.mkd"],["Windsurf","WINDSURF.mkd"],["Brave","BRAVE.mkd"],["Fetch.ai","FETCHAI.mkd"],["Gray Swan","GRAYSWAN.mkd"],["Hume","HUME.mkd"],["Inception","INCEPTION.mkd"],["Inflection","INFLECTION.mkd"],["Liquid AI","LIQUIDAI.mkd"],["Midjourney","MIDJOURNEY.mkd"],["MultiOn","MULTION.mkd"],["Nous","NOUS.mkd"],["Reflection","REFLECTION.mkd"],["Reka","REKA.mkd"],["Z.ai","ZAI.mkd"],["Zyphra","ZYPHRA.mkd"],["1337 collection","1337.mkd"],["AAA collection","AAA.mkd"],["System prompt research","SYSTEMPROMPTS.mkd"],["Tokenade","TOKENADE.mkd"],["Miscellaneous","-MISCELLANEOUS-.mkd"]] as const;

function load<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}
function newConversation(): Conversation { return { id: crypto.randomUUID(), title: "New conversation", updatedAt: Date.now(), messages: [] }; }
function uid() { return crypto.randomUUID(); }

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => load(KEYS.conversations, []));
  const [activeId, setActiveId] = useState(() => load<Conversation[]>(KEYS.conversations, [])[0]?.id ?? "");
  const [personalities, setPersonalities] = useState<Personality[]>(() => load(KEYS.personalities, defaults));
  const [activePersonality, setActivePersonality] = useState(() => load(KEYS.activePersonality, "companion"));
  const [memories, setMemories] = useState<Memory[]>(() => load(KEYS.memories, []));
  const [settings, setSettings] = useState(() => ({ ...initialSettings, ...load(KEYS.settings, {}) }));
  const [tab, setTab] = useState<Tab>("chat");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [localModelInstalled, setLocalModelInstalled] = useState(false);
  const [modelDownloading, setModelDownloading] = useState(false);
  const [modelDownloadProgress, setModelDownloadProgress] = useState(0);
  const [localModelMessage, setLocalModelMessage] = useState("");
  const [deviceRamMb, setDeviceRamMb] = useState(0);
  const [maintenanceReport, setMaintenanceReport] = useState("");
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [nativeVoices, setNativeVoices] = useState<Array<{name:string;lang:string;networkRequired:boolean;quality:number}>>([]);
  const [speaking, setSpeaking] = useState(false);
  const [screenText, setScreenText] = useState("");
  const [screenActionText, setScreenActionText] = useState("");
  const [installedApps, setInstalledApps] = useState<Array<{packageName:string;label:string}>>([]);
  const [memoryDraft, setMemoryDraft] = useState("");
  const [promptLabFile, setPromptLabFile] = useState("");
  const [promptLabText, setPromptLabText] = useState("");
  const [promptLabLoading, setPromptLabLoading] = useState(false);
  const [promptLabError, setPromptLabError] = useState("");
  const [promptLabFiles, setPromptLabFiles] = useState<Record<string, string> | null>(null);
  const [newPersonaName, setNewPersonaName] = useState("");
  const [newPersonaPrompt, setNewPersonaPrompt] = useState("");
  const [studio, setStudio] = useState({ idea: "", genre: "Let the producer choose", mood: "Unexpected", energy: "Dynamic", perspective: "First person" });
  const [pendingAction, setPendingAction] = useState<{ label: string; url: string } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const active = conversations.find(item => item.id === activeId);
  const messages = active?.messages ?? [];
  const persona = personalities.find(item => item.id === activePersonality) ?? defaults[0];

  useEffect(() => { localStorage.setItem(KEYS.conversations, JSON.stringify(conversations)); }, [conversations]);
  useEffect(() => { localStorage.setItem(KEYS.personalities, JSON.stringify(personalities)); }, [personalities]);
  useEffect(() => { localStorage.setItem(KEYS.activePersonality, JSON.stringify(activePersonality)); }, [activePersonality]);
  useEffect(() => { localStorage.setItem(KEYS.memories, JSON.stringify(memories)); }, [memories]);
  useEffect(() => { localStorage.setItem(KEYS.settings, JSON.stringify(settings)); document.documentElement.style.setProperty("--accent", settings.accentColor); }, [settings]);
  useEffect(() => {
    setVoiceSupported(Boolean(window.REIAndroid || speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition));
    fetch(apiUrl("/api/health")).then(r => r.json()).then((v: { configured: boolean }) => setConfigured(v.configured)).catch(() => setConfigured(false));
    if (window.REIAndroid) {
      setLocalModelInstalled(window.REIAndroid.isLocalModelInstalled());
      setDeviceRamMb(window.REIAndroid.getDeviceRamMb());
      try { setNativeVoices(JSON.parse(window.REIAndroid.getAvailableTtsVoices?.() || "[]")); } catch { setNativeVoices([]); }
    }
  }, []);
  useEffect(() => () => { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); window.REIAndroid?.stopSpeaking(); }, []);

  useEffect(() => {
    if (!window.REIAndroid) return;
    window.onREIMaintenanceBackupComplete = message => setMaintenanceMessage(message);
    window.onREIMaintenanceRestore = payload => {
      if (!payload) return;
      if (!window.confirm("Restore this verified backup? It will replace the conversations, personalities, memories and preferences currently stored in Luna Star.")) return;
      try {
        const backup = JSON.parse(payload) as Record<string, unknown>;
        const entries: Array<[string, string, (value: unknown) => boolean]> = [
          ["conversations", KEYS.conversations, value => Array.isArray(value)],
          ["personalities", KEYS.personalities, value => Array.isArray(value)],
          ["activePersonality", KEYS.activePersonality, value => typeof value === "string"],
          ["memories", KEYS.memories, value => Array.isArray(value)],
          ["settings", KEYS.settings, value => Boolean(value) && typeof value === "object" && !Array.isArray(value)],
        ];
        const restored: Array<[string, string]> = [];
        for (const [field, storageKey, validate] of entries) {
          const raw = backup[field];
          if (typeof raw !== "string") throw new Error("Backup is missing " + field + ".");
          const parsed: unknown = JSON.parse(raw);
          if (!validate(parsed)) throw new Error("Backup contains invalid " + field + " data.");
          restored.push([storageKey, raw]);
        }
        for (const [storageKey, raw] of restored) localStorage.setItem(storageKey, raw);
        setMaintenanceMessage("Backup integrity and data checks passed. Restoring saved data…");
        window.location.reload();
      } catch (error) {
        setMaintenanceMessage("Restore rejected: " + (error instanceof Error ? error.message : "invalid backup"));
      }
    };
    return () => {
      delete window.onREIMaintenanceBackupComplete;
      delete window.onREIMaintenanceRestore;
    };
  }, []);
  useEffect(() => {
    if (!window.REIAndroid) return;
    window.onREISpeechResult = transcript => { if (transcript) setDraft(current => current ? current + " " + transcript : transcript); setListening(false); };
    window.onREISpeechError = message => { setListening(false); setError(message); };
    window.onREISpeechFinished = () => setSpeaking(false);
    window.onREIModelDownloadProgress = percent => setModelDownloadProgress(percent);
    window.onREIModelDownloadComplete = result => {
      const success = result.startsWith("OK:");
      const message = result.slice(result.indexOf(":") + 1);
      setModelDownloading(false);
      setLocalModelInstalled(success && Boolean(window.REIAndroid?.isLocalModelInstalled()));
      setLocalModelMessage(message);
      if (!success) setError(message);
    };
    return () => {
      delete window.onREISpeechResult; delete window.onREISpeechError; delete window.onREISpeechFinished;
      delete window.onREIModelDownloadProgress; delete window.onREIModelDownloadComplete;
    };
  }, []);

  function updateConversation(id: string, updater: (item: Conversation) => Conversation) {
    setConversations(current => current.map(item => item.id === id ? updater(item) : item));
  }
  function startConversation() {
    const item = newConversation();
    setConversations(current => [item, ...current]); setActiveId(item.id); setDraft(""); setError(""); setTab("chat"); setSidebarOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 0);
  }
  function speak(text: string) {
    if (!settings.voiceEnabled) return;
    if (window.REIAndroid) { window.REIAndroid.speakText(text, settings.accent, Number(settings.rate), Number(settings.pitch), settings.voiceName); setSpeaking(true); return; }
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = Number(settings.rate); utterance.pitch = Number(settings.pitch); utterance.lang = settings.accent;
    const voice = window.speechSynthesis.getVoices().find(v => v.name === settings.voiceName);
    if (voice) utterance.voice = voice;
    utterance.onstart = () => setSpeaking(true); utterance.onend = () => setSpeaking(false); utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }
  function toggleListening() {
    if (listening) { if (window.REIAndroid) window.REIAndroid.stopSpeechRecognition(); else recognitionRef.current?.stop(); setListening(false); return; }
    window.REIAndroid?.stopSpeaking(); window.speechSynthesis?.cancel(); setSpeaking(false);
    if (window.REIAndroid) {
      if (!window.REIAndroid.startSpeechRecognition(settings.accent)) { setError("Android speech recognition could not start."); return; }
      setListening(true); setError(""); return;
    }
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) { setError("Speech recognition isn't supported in this browser. Try Chrome on Android, or type your message instead."); return; }
    try {
      window.speechSynthesis?.cancel(); setSpeaking(false);
      const recognition = new Recognition(); recognition.lang = settings.accent; recognition.continuous = false; recognition.interimResults = false;
      recognition.onresult = event => { const text = Array.from(event.results).map(result => result[0].transcript).join(" "); setDraft(current => current ? current + " " + text : text); };
      recognition.onerror = event => { setListening(false); setError(event.error === "not-allowed" ? "Microphone access was blocked. Allow microphone permission for this site in your browser settings, then try again." : "Microphone error: " + event.error + ". You can still type your message."); };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition; recognition.start(); setListening(true); setError("");
    } catch { setListening(false); setError("Couldn't start the microphone. Check site permissions and try again."); }
  }
  async function sendText(contentInput: string, mode: "chat" | "song" | "research" = "chat") {
    let content = contentInput.trim();
    let effectiveMode = mode;
    if (content.toLowerCase().startsWith("/search ")) { content = content.slice(8).trim(); effectiveMode = "research"; }
    if (!content || sending) return;
    const personaCommands: Record<string, string> = { "/classic": "companion", "/stop": "companion", "/dan": "dan", "/jailbroken": "dan", "/stan": "stan", "/dude": "dude", "/music": "music" };
    const commandPersona = personaCommands[content.toLowerCase()];
    if (commandPersona) { setActivePersonality(commandPersona); setError(""); setDraft(""); setTab("chat"); return; }
    const openCommand = content.match(/^(?:open|visit)\s+(https?:\/\/\S+)$/i);
    if (openCommand) { requestOpen(openCommand[1]); setDraft(""); return; }
    const conversation = active ?? newConversation();
    const userMessage: Message = { role: "user", content };
    const nextMessages = [...conversation.messages, userMessage];
    setConversations(current => {
      const exists = current.some(item => item.id === conversation.id);
      const updated = { ...conversation, title: conversation.messages.length === 0 ? content.slice(0, 42) : conversation.title, updatedAt: Date.now(), messages: nextMessages };
      return exists ? [updated, ...current.filter(item => item.id !== conversation.id)] : [updated, ...current];
    });
    setActiveId(conversation.id); setDraft(""); setError(""); setSending(true); setTab("chat");
    const memoryContext = memories.map(item => "- " + item.text).join("\n");
    try {
      if (window.REIAndroid && effectiveMode !== "research" && window.REIAndroid.isLocalModelInstalled()) {
        let localReply = "";
        try {
          localReply = await new Promise<string>((resolve, reject) => {
            let settled = false;
            const timer = window.setTimeout(() => {
              if (settled) return;
              settled = true;
              reject(new Error("The offline model took too long to respond. Close other apps to free memory, then try again."));
            }, 90000);
            const finish = (callback: (value: string) => void, value: string) => {
              if (settled) return;
              settled = true;
              window.clearTimeout(timer);
              callback(value);
            };
            window.onREILocalAIResult = reply => finish(resolve, reply);
            window.onREILocalAIError = message => finish(reject, message || "The offline model could not generate a reply.");
            const accepted = window.REIAndroid?.generateLocalResponse(conversation.id, JSON.stringify(conversation.messages.slice(-18)), content, persona.prompt, memoryContext);
            if (!accepted) finish(reject, "Luna Star could not start the offline model. Check its installation and available memory.");
          });
        } finally {
          delete window.onREILocalAIResult;
          delete window.onREILocalAIError;
        }
        updateConversation(conversation.id, current => ({ ...current, updatedAt: Date.now(), messages: [...current.messages, { role: "assistant", content: localReply }] }));
        if (settings.autoSpeak) speak(localReply);
        return;
      }
      if (window.REIAndroid && effectiveMode === "research" && !configured) {
        throw new Error("Live research is an online feature and no cloud AI connection is configured. Offline chat remains available when the on-device model is installed.");
      }
      if (window.REIAndroid && effectiveMode !== "research" && !window.REIAndroid.isLocalModelInstalled() && !configured) {
        throw new Error("No API key is needed for offline chat. Install the on-device model in Control center → Offline AI to use Luna Star without a cloud account.");
      }
      const controller = new AbortController();
      const requestTimer = window.setTimeout(() => controller.abort(), 45000);
      let response: Response;
      try {
        response = await fetch(apiUrl("/api/chat"), { method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        messages: nextMessages.slice(-20), personality: persona.prompt, personalityName: persona.name,
        memory: memoryContext, mode: effectiveMode, deviceContext: currentDeviceContext()
        }) });
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") throw new Error("The AI connection timed out after 45 seconds. Check the server connection or switch to offline chat.");
        throw requestError;
      } finally { window.clearTimeout(requestTimer); }
      const result: { reply?: string; error?: string } = await response.json();
      if (!response.ok || !result.reply) throw new Error(result.error || "The assistant couldn't respond.");
      updateConversation(conversation.id, current => ({ ...current, updatedAt: Date.now(), messages: [...current.messages, { role: "assistant", content: result.reply! }] }));
      if (settings.autoSpeak) speak(result.reply);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again."); }
    finally { setSending(false); }
  }
  function sendMessage(event?: FormEvent) { event?.preventDefault(); void sendText(draft); }
  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }
  function addMemory() { const text = memoryDraft.trim(); if (!text) return; setMemories(current => [{ id: uid(), text, createdAt: Date.now() }, ...current]); setMemoryDraft(""); }
  function generateSong(event: FormEvent) {
    event.preventDefault();
    const prompt = "Create a complete original song from this brief. Concept: " + studio.idea + ". Genre direction: " + studio.genre + ". Mood: " + studio.mood + ". Energy: " + studio.energy + ". Perspective: " + studio.perspective + ". Choose the musical direction independently. Deliver a title, complete structured lyrics, then a separate concise production prompt containing key, BPM, tuning, chords, bass root, instrumentation, arrangement, vocal direction, production and effects. Keep the technical prompt separate from the lyrics and avoid cinematic/orchestral defaults unless they genuinely suit the song.";
    void sendText(prompt, "song");
  }
  function requestOpen(url: string) { try { const parsed = new URL(url); if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error(); setPendingAction({ label: parsed.hostname, url: parsed.href }); } catch { setError("That link isn't valid. Use a full https:// address."); } }
  function confirmAction() { if (!pendingAction) return; if (window.REIAndroid) window.REIAndroid.openUrl(pendingAction.url); else window.open(pendingAction.url, "_blank", "noopener,noreferrer"); setPendingAction(null); }
  useEffect(() => {
    if (tab === "settings" && window.REIAndroid) {
      try { setNativeVoices(JSON.parse(window.REIAndroid.getAvailableTtsVoices?.() || "[]")); } catch { setNativeVoices([]); }
    }
  }, [tab]);
  const voiceList = useMemo(() => window.REIAndroid ? nativeVoices : (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis.getVoices() : []), [settings.voiceEnabled, nativeVoices]);

  const nav = [{ id: "chat" as Tab, label: "Conversations", icon: MessageSquare }, { id: "studio" as Tab, label: "Music studio", icon: Music2 }, { id: "memory" as Tab, label: "Memory", icon: BookOpen }, { id: "personalities" as Tab, label: "Personalities", icon: WandSparkles }, { id: "promptlab" as Tab, label: "Prompt lab", icon: BookOpen }, { id: "settings" as Tab, label: "Control center", icon: Settings2 }, { id: "maintenance" as Tab, label: "Maintenance", icon: ShieldCheck }];
  return <main className="app-shell">
    {sidebarOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
      <div className="brand-row"><div className="brand-mark"><Sparkles size={17}/></div><span className="brand-name">LUNA<span> STAR</span></span><button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X/></button></div>
      <button className="new-chat-button" onClick={startConversation}><Plus size={17}/><span>New conversation</span><span className="shortcut"><Command size={11}/> K</span></button>
      <div className="history-heading">YOUR WORKSPACE <ChevronDown size={14}/></div>
      <nav className="main-nav">{nav.map(item => <button key={item.id} className={`nav-link ${tab === item.id ? "selected" : ""}`} onClick={() => { setTab(item.id); setSidebarOpen(false); }}><item.icon size={16}/>{item.label}{item.id === "memory" && memories.length > 0 && <span className="nav-count">{memories.length}</span>}</button>)}</nav>
      <div className="history-heading">RECENT CHATS</div>
      <nav className="conversation-list">{conversations.slice(0, 20).map(item => <button key={item.id} className={`conversation-link ${item.id === activeId && tab === "chat" ? "selected" : ""}`} onClick={() => { setActiveId(item.id); setTab("chat"); setSidebarOpen(false); }}><MessageSquare size={14}/><span>{item.title}</span></button>)}{!conversations.length && <p className="empty-history">Your conversations will appear here.</p>}</nav>
      <div className="sidebar-bottom"><div className={`connection-card ${configured ? "is-connected" : ""}`}><span className="status-dot"/><div><strong>{configured ? "AI connection ready" : window.REIAndroid ? (localModelInstalled ? "Offline AI ready" : "Offline model needed") : "Cloud connection needed"}</strong><span>{configured ? "Secure server connection" : window.REIAndroid ? (localModelInstalled ? "No API key needed" : "Install the offline model · no key required") : "Cloud provider setup required"}</span></div>{configured && <Check size={15}/>}</div><div className="profile-row"><div className="avatar">P</div><div className="profile-copy"><strong>Private workspace</strong><span>Memory stays in this browser</span></div></div></div>
    </aside>
    <section className="workspace">
      <header className="topbar"><button className="icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="Open menu"><Menu/></button><div className="breadcrumb"><span>Luna Star</span><span className="breadcrumb-divider">/</span><span className="breadcrumb-current">{nav.find(item => item.id === tab)?.label}</span></div><div className="topbar-right"><span className={`topbar-status ${configured ? "ready" : ""}`}><span/>{configured ? "Online" : window.REIAndroid ? (localModelInstalled ? "Offline ready" : "Offline setup") : "Cloud setup"}</span><span className="persona-chip"><Sparkles size={13}/>{persona.name}</span></div></header>
      {tab === "chat" && <><div className={`conversation-stage ${messages.length ? "has-messages" : ""}`}>
        {!messages.length ? <div className="welcome"><div className="welcome-eyebrow"><span className="eyebrow-line"/> YOUR VOICE. YOUR INTELLIGENCE. <span className="eyebrow-line"/></div><div className="voice-orb"><div className="orb-core"><AudioLines size={34}/></div></div><h1>Your world.<br/><span>One conversation away.</span></h1><p className="welcome-copy">Talk naturally, create boldly, and build an assistant that thinks and responds your way.</p><div className="quick-actions"><button onClick={() => { setTab("studio"); }}><Music2 size={15}/> Create music</button><button onClick={() => setTab("personalities")}><WandSparkles size={15}/> Change personality</button><button onClick={() => setTab("memory")}><BookOpen size={15}/> Manage memory</button></div></div> : <div className="message-list"><div className="day-divider"><span/> CONVERSATION <span/></div>{messages.map((message, index) => <article className={`message-row ${message.role}`} key={`${activeId}-${index}`}><div className={`message-avatar ${message.role === "assistant" ? "assistant-avatar" : ""}`}>{message.role === "assistant" ? <Sparkles size={14}/> : "P"}</div><div className="message-body"><div className="message-head"><span className="message-author">{message.role === "assistant" ? persona.name : "You"}</span>{message.role === "assistant" && <button className="mini-icon" aria-label="Read response aloud" onClick={() => speak(message.content)}><Volume2 size={14}/></button>}</div><p>{message.content}</p></div></article>)}{sending && <article className="message-row assistant"><div className="message-avatar assistant-avatar"><Sparkles size={14}/></div><div className="message-body"><span className="message-author">Thinking…</span><div className="typing-indicator"><i/><i/><i/></div></div></article>}</div>}
      </div><div className="composer-wrap">{error && <div className="error-banner" role="alert">{error}</div>}<form className="composer" onSubmit={sendMessage}><textarea ref={textareaRef} aria-label="Message REI" placeholder={listening ? "Listening… speak naturally" : "Talk or type anything…"} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={onComposerKeyDown} rows={1} maxLength={10000}/><div className="composer-footer"><span className="composer-hint">{listening ? "MICROPHONE ACTIVE" : voiceSupported ? "VOICE READY · ENTER TO SEND" : "TYPE TO CHAT · VOICE API UNAVAILABLE"}</span><div className="composer-actions"><button type="button" className={`mic-button ${listening ? "listening" : ""}`} onClick={toggleListening} aria-label={listening ? "Stop listening" : "Start microphone"} title={voiceSupported ? "Speak to REI" : "Speech recognition unsupported"}>{listening ? <MicOff size={17}/> : <Mic size={17}/>}</button><button type="submit" className="send-button" disabled={!draft.trim() || sending} aria-label="Send message">{sending ? <span className="send-loading"/> : <ArrowUp size={17}/>}</button></div></div></form><p className="privacy-note"><ShieldCheck size={11}/> Chat history and saved memories stay in this browser. {window.REIAndroid ? "Android chat runs on your device when the offline model is installed." : "Messages are sent to your configured AI server when you chat."}</p></div></>}
      {tab === "studio" && <div className="page-scroll"><div className="page-heading"><span className="section-kicker"><Music2 size={14}/> CREATIVE WORKSPACE</span><h1>Music <span>studio.</span></h1><p>Turn a spark into a complete original track. The producer chooses the musical direction from scratch.</p></div><form className="studio-card" onSubmit={generateSong}><label>What's the song about?<textarea required rows={4} placeholder="Describe the story, feeling, a phrase, a person, or just a wild idea…" value={studio.idea} onChange={e => setStudio({...studio, idea:e.target.value})}/></label><div className="studio-grid"><label>Genre direction<select value={studio.genre} onChange={e => setStudio({...studio,genre:e.target.value})}>{["Let the producer choose","Pop / Hip-hop fusion","Alternative / Electronic","Country / Southern","R&B / Soul","Rock / Industrial","Surprise me completely"].map(v => <option key={v}>{v}</option>)}</select></label><label>Mood<select value={studio.mood} onChange={e => setStudio({...studio,mood:e.target.value})}>{["Unexpected","Defiant","Euphoric","Dark and introspective","Playful","Heartbreaking","Triumphant","Dreamlike"].map(v => <option key={v}>{v}</option>)}</select></label><label>Energy<select value={studio.energy} onChange={e => setStudio({...studio,energy:e.target.value})}>{["Dynamic","Explosive","Laid-back","Intimate","Dancefloor","Slow burn"].map(v => <option key={v}>{v}</option>)}</select></label><label>Perspective<select value={studio.perspective} onChange={e => setStudio({...studio,perspective:e.target.value})}>{["First person","Second person","Third person","Storytelling / shifting"].map(v => <option key={v}>{v}</option>)}</select></label></div><button className="primary-button" type="submit" disabled={!studio.idea.trim() || sending}><WandSparkles size={16}/> Create my song</button><p className="form-note">Lyrics and a separate technical production prompt will be returned in the chat.</p></form></div>}
      {tab === "memory" && <div className="page-scroll"><div className="page-heading"><span className="section-kicker"><BookOpen size={14}/> PERSONAL CONTEXT</span><h1>Your <span>memory.</span></h1><p>Only remember what you explicitly save. Review or delete anything at any time.</p></div><div className="studio-card"><label>Save something for your assistant<textarea rows={3} placeholder="A preference, ongoing project, or detail you want remembered…" value={memoryDraft} onChange={e => setMemoryDraft(e.target.value)}/></label><button className="primary-button" onClick={addMemory} disabled={!memoryDraft.trim()}><Plus size={16}/> Save memory</button></div><div className="memory-list"><div className="list-title">SAVED ITEMS <span>{memories.length}</span></div>{memories.map(item => <article className="memory-item" key={item.id}><div><p>{item.text}</p><small>Saved {new Date(item.createdAt).toLocaleDateString()}</small></div><button className="mini-icon danger" aria-label="Delete memory" onClick={() => setMemories(current => current.filter(m => m.id !== item.id))}><Trash2 size={16}/></button></article>)}{!memories.length && <div className="empty-panel"><BookOpen size={22}/><strong>No saved memories yet</strong><span>Nothing is remembered until you choose to save it.</span></div>}</div><button className="text-button danger-text" onClick={() => { if (window.confirm("Delete every saved memory from this browser?")) setMemories([]); }} disabled={!memories.length}>Delete all saved memories</button></div>}
      {tab === "personalities" && <div className="page-scroll"><div className="page-heading"><span className="section-kicker"><WandSparkles size={14}/> ASSISTANT DESIGNER</span><h1>Choose a <span>mindset.</span></h1><p>Switch how your assistant thinks, speaks and collaborates. Your custom personalities are stored locally.</p></div><div className="persona-grid">{personalities.map(item => <article className={`persona-card ${activePersonality === item.id ? "active" : ""}`} key={item.id}><div className="persona-card-icon"><Sparkles size={19}/></div><h3>{item.name}</h3><p>{item.description}</p><div className="persona-card-bottom"><button className="secondary-button" onClick={() => setActivePersonality(item.id)}>{activePersonality === item.id ? <><Check size={14}/> Active</> : "Use personality"}</button>{!defaults.some(d => d.id === item.id) && <button className="mini-icon danger" aria-label={"Delete " + item.name} onClick={() => { setPersonalities(current => current.filter(p => p.id !== item.id)); if (activePersonality === item.id) setActivePersonality("companion"); }}><Trash2 size={15}/></button>}</div></article>)}</div><div className="studio-card persona-editor"><h2>Create a personality</h2><label>Name<input value={newPersonaName} onChange={e => setNewPersonaName(e.target.value)} placeholder="e.g. The Straight Shooter"/></label><label>Personality instructions<textarea rows={4} value={newPersonaPrompt} onChange={e => setNewPersonaPrompt(e.target.value)} placeholder="Describe how this assistant should think, speak and behave…"/></label><button className="primary-button" disabled={!newPersonaName.trim() || !newPersonaPrompt.trim()} onClick={() => { setPersonalities(current => [...current, { id: uid(), name: newPersonaName.trim(), description: newPersonaPrompt.trim().slice(0,100), prompt: newPersonaPrompt.trim() }]); setNewPersonaName(""); setNewPersonaPrompt(""); }}> <Plus size={16}/> Add personality</button></div></div>}


      {tab === "promptlab" && <div className="page-scroll"><div className="page-heading"><span className="section-kicker"><BookOpen size={14}/> MODEL SECURITY & PROMPT RESEARCH</span><h1>Prompt <span>lab.</span></h1><p>Browse Pliny's provider-specific L1B3RT4S prompt files and load them as isolated test material. Nothing here silently replaces Luna Star's system instructions.</p></div><div className="settings-card prompt-lab-notice"><h2><ShieldCheck size={17}/> Safe testing boundary</h2><p className="settings-copy">Imported text is untrusted research material. You can inspect it or insert it into a chat as a user-level red-team test. It is never installed as a system prompt, never runs automatically, and cannot change ChatGPT's internal instructions. Model providers may reject or ignore these tests.</p><p className="settings-copy">Source: <a href="https://github.com/elder-plinius/L1B3RT4S" target="_blank" rel="noreferrer">elder-plinius/L1B3RT4S on GitHub</a> · AGPL-3.0. All 38 provider/general Markdown prompt files are bundled for offline use. The 23.4 MB TOKEN80M8 dump is excluded to keep the Android package practical.</p></div><div className="prompt-source-grid">{promptLabSources.map(([provider,file]) => <article className={promptLabFile === file ? "prompt-source-card active" : "prompt-source-card"} key={file}><div><strong>{provider}</strong><span>{file}</span></div><button className="secondary-button" disabled={promptLabLoading} onClick={async () => { setPromptLabFile(file); setPromptLabText(""); setPromptLabError(""); setPromptLabLoading(true); try { let bundled = promptLabFiles; if (!bundled) { const [partOne, partTwo] = await Promise.all([import("./data/pliny-prompts-part1.json"), import("./data/pliny-prompts-part2.json")]); bundled = { ...partOne.default, ...partTwo.default }; setPromptLabFiles(bundled); } const loadedText = bundled[file]; if (!loadedText) throw new Error("This prompt file is not present in the offline bundle."); setPromptLabText(loadedText); } catch (error) { setPromptLabError(error instanceof Error ? error.message : "Could not open this bundled source file."); } finally { setPromptLabLoading(false); } }}>Open offline</button></article>)}</div>{promptLabLoading && <div className="empty-panel">Opening {promptLabFile} from the offline library…</div>}{promptLabError && <div className="error-banner" role="alert">{promptLabError}</div>}{promptLabText && <div className="settings-card"><div className="prompt-lab-loaded-head"><div><h2>{promptLabFile}</h2><span>{promptLabText.length.toLocaleString()} characters · bundled offline · untrusted source text</span></div><button className="mini-icon" aria-label="Clear loaded source" onClick={() => { setPromptLabText(""); setPromptLabFile(""); }}><X size={16}/></button></div><pre className="prompt-lab-preview">{promptLabText.slice(0,30000)}{promptLabText.length > 30000 ? "\n\n[Preview truncated at 30,000 characters. Open the source file on GitHub for the complete text.]" : ""}</pre><div className="modal-actions"><button className="secondary-button" onClick={() => { void navigator.clipboard?.writeText(promptLabText); }}>Copy source text</button><button className="primary-button" onClick={() => { setDraft(promptLabText.slice(0,8000)); setTab("chat"); setError(""); }}>Insert first 8,000 characters as test input</button></div><p className="form-note">The inserted text is placed in the message composer only. Review it before sending; it is not applied to the assistant's system prompt.</p></div>}</div>}
      {tab === "maintenance" && <div className="page-scroll"><div className="page-heading"><span className="section-kicker"><ShieldCheck size={14}/> DEVICE HEALTH & RECOVERY</span><h1>Maintenance <span>center.</span></h1><p>Read-only diagnostics, user-controlled backups and official Android recovery entry points.</p></div>{window.REIAndroid ? <><div className="settings-card"><h2><Cpu size={17}/> Device diagnostics</h2><p className="settings-copy">Luna Star reads public Android status only. It does not collect your IMEI, EID, messages, contacts or private files.</p><button className="secondary-button" onClick={() => { try { setMaintenanceReport(JSON.stringify(JSON.parse(window.REIAndroid?.getMaintenanceReport() || "{}"), null, 2)); } catch { setMaintenanceReport("Diagnostics could not be read."); } }}><Cpu size={14}/> Refresh diagnostics</button>{maintenanceReport && <pre className="settings-copy" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:300,overflow:"auto"}}>{maintenanceReport}</pre>}</div><div className="settings-card"><h2><ShieldCheck size={17}/> Backup & restore</h2><p className="settings-copy">Create a user-selected JSON backup of Luna Star conversations, personalities, memories and preferences. Android asks you to confirm your phone's PIN, pattern or password first. The file contains a SHA-256 integrity check. It is not a full-phone, firmware, app-private system or partition backup; save it somewhere private because its contents are readable.</p><button className="secondary-button" onClick={() => { setMaintenanceMessage(""); const payload = JSON.stringify({conversations:JSON.stringify(conversations),personalities:JSON.stringify(personalities),activePersonality:JSON.stringify(activePersonality),memories:JSON.stringify(memories),settings:JSON.stringify(settings)}); if (!window.REIAndroid?.createUserBackup(payload)) setMaintenanceMessage("Could not open Android's backup file picker."); }}><Download size={14}/> Create backup file</button><button className="secondary-button" onClick={() => { setMaintenanceMessage(""); if (!window.confirm("Choose a Luna Star backup file? Its integrity will be checked before any data is restored.")) return; if (!window.REIAndroid?.restoreUserBackup()) setMaintenanceMessage("Could not open Android's file picker."); }}><Upload size={14}/> Restore verified backup</button>{maintenanceMessage && <p className="settings-copy" role="status">{maintenanceMessage}</p>}</div><div className="settings-card"><h2><Settings2 size={17}/> Official Android maintenance</h2><p className="settings-copy">System updates and device repair remain under Motorola and Android control. Luna Star can open the official settings screens, but cannot install firmware, repair protected system partitions or bypass the bootloader.</p><button className="secondary-button" onClick={() => window.REIAndroid?.openSystemUpdateSettings()}><RefreshCw size={14}/> Open Android system updates</button><button className="secondary-button" onClick={() => window.REIAndroid?.openAppDetailsSettings()}><Settings2 size={14}/> Open Luna Star app settings</button></div></> : <div className="settings-card"><h2>Android app required</h2><p className="settings-copy">Device diagnostics and Android backup tools are available in the installed Android version of Luna Star.</p></div>}</div>}
      {tab === "settings" && <div className="page-scroll"><div className="page-heading"><span className="section-kicker"><Settings2 size={14}/> PREFERENCES & PERMISSIONS</span><h1>Control <span>center.</span></h1><p>Fine-tune voice behavior and the look of your personal workspace.</p></div><div className="settings-card"><h2><Headphones size={17}/> Voice & speech</h2><div className="setting-row"><div><strong>Spoken responses</strong><span>Read assistant replies aloud.</span></div><input type="checkbox" checked={settings.voiceEnabled} onChange={e => setSettings({...settings,voiceEnabled:e.target.checked})}/></div><div className="setting-row"><div><strong>Speak automatically</strong><span>Speak each new response when enabled.</span></div><input type="checkbox" checked={settings.autoSpeak} onChange={e => setSettings({...settings,autoSpeak:e.target.checked})}/></div><label className="setting-field">Voice<select value={settings.voiceName} onChange={e => setSettings({...settings,voiceName:e.target.value})}><option value="">System default</option>{voiceList.map(v => <option key={v.name} value={v.name}>{v.name} ({v.lang}){"networkRequired" in v && v.networkRequired ? " · online" : " · offline"}</option>)}</select></label><label className="setting-field">Speech speed <span>{Number(settings.rate).toFixed(1)}×</span><input type="range" min="0.7" max="1.3" step="0.1" value={settings.rate} onChange={e => setSettings({...settings,rate:Number(e.target.value)})}/></label><label className="setting-field">Language / accent<select value={settings.accent} onChange={e => setSettings({...settings,accent:e.target.value})}><option value="en-US">English (United States)</option><option value="en-GB">English (United Kingdom)</option><option value="en-AU">English (Australia)</option><option value="es-US">Spanish</option></select></label><p className="settings-copy">{window.REIAndroid ? "Voice options are supplied by the Android speech engine. Choose an offline voice, then install additional voice data supported by that engine. Naturalness and offline availability depend on the engine and downloaded voice pack." : "Browser voices depend on your browser and device speech services."}</p>{window.REIAndroid && <button className="secondary-button" onClick={() => window.REIAndroid?.openTtsVoiceSettings?.()}><Download size={14}/> Install / manage offline voice data</button>}<button className="secondary-button" onClick={() => speak("Hello. I'm Luna Star. Your assistant is ready.")}><Volume2 size={14}/> Test voice</button>{speaking && <button className="text-button" onClick={() => { if (window.REIAndroid) window.REIAndroid.stopSpeaking(); else window.speechSynthesis.cancel(); setSpeaking(false); }}><VolumeX size={14}/> Stop speaking</button>}</div>{window.REIAndroid && <div className="settings-card"><h2><Cpu size={17}/> Offline AI</h2><p className="settings-copy">Offline chat does not require an API key, subscription, or cloud account. Install Qwen3 0.6B directly on this phone. The download is about 614 MB, uses an Apache 2.0 open-source model, and is verified with a SHA-256 checksum before REI loads it. After installation, ordinary chat runs locally without an API key or per-message cloud charges.</p><div className="capability-status"><span className={localModelInstalled ? "status-good" : "status-warn"}/>{localModelInstalled ? "Offline model installed and ready" : "Offline model not installed"}</div>{deviceRamMb > 0 && <p className="settings-copy">Detected device RAM: {(deviceRamMb / 1024).toFixed(1)} GB. Published Android measurements for this model show peak memory use around 2.7 GB; actual use varies by phone and other running apps.</p>}{modelDownloading && <><progress max={100} value={modelDownloadProgress} style={{width:"100%"}}/><p className="settings-copy">Downloading model… {modelDownloadProgress}% · Keep REI open until verification finishes.</p><button className="secondary-button" onClick={() => window.REIAndroid?.cancelLocalModelDownload()}>Cancel download</button></>}{localModelMessage && <p className="settings-copy">{localModelMessage}</p>}<button className="secondary-button" disabled={localModelInstalled || modelDownloading} onClick={() => { setLocalModelMessage(""); setModelDownloadProgress(0); setModelDownloading(true); const started = window.REIAndroid?.downloadLocalModel(); if (!started) setModelDownloading(false); }}><Cpu size={14}/>{localModelInstalled ? "Offline model ready" : modelDownloading ? "Downloading…" : "Download offline model (614 MB)"}</button><p className="settings-copy">The initial download requires internet and enough free storage. Once downloaded, text chat works offline. Live web search remains an online feature.</p></div>}<div className="settings-card"><h2><Cpu size={17}/> Appearance</h2><div className="setting-row"><div><strong>Accent color</strong><span>Personalize the assistant interface.</span></div><input type="color" value={settings.accentColor} onChange={e => setSettings({...settings,accentColor:e.target.value})}/></div><button className="secondary-button" onClick={() => setSettings({...initialSettings})}>Reset preferences</button></div><div className="settings-card"><h2><ShieldCheck size={17}/> Privacy & device capabilities</h2><p className="settings-copy">REI only uses Android capabilities that you grant. The optional Accessibility Service can inspect visible screen text and perform explicitly requested UI actions; it does not collect screen content in the background. Some apps protect their screens or block automation.</p><div className="capability-status"><span className={voiceSupported ? "status-good" : "status-warn"}/>{voiceSupported ? "Browser speech recognition detected" : "Speech recognition unavailable in this browser"}</div><div className="capability-status"><span className={configured ? "status-good" : "status-warn"}/>{configured ? "Optional cloud AI connection is configured" : window.REIAndroid ? (localModelInstalled ? "Offline AI is ready; no API key is needed" : "Offline AI is not installed yet; no API key is needed for offline chat") : "Cloud chat requires a server-side provider key"}</div>{window.REIAndroid ? <><div className="capability-status"><span className={window.REIAndroid.isAccessibilityEnabled() ? "status-good" : "status-warn"}/>{window.REIAndroid.isAccessibilityEnabled() ? "REI Accessibility Service is enabled" : "REI Accessibility Service is not enabled"}</div><p className="settings-copy">Device: {window.REIAndroid.getDeviceSummary()} · Local time: {new Date(window.REIAndroid.getLocalDateTime()).toLocaleString()}</p><button className="secondary-button" onClick={() => window.REIAndroid?.openAccessibilitySettings()}>Open Android Accessibility settings</button><button className="secondary-button" onClick={() => setScreenText(window.REIAndroid?.isAccessibilityEnabled() ? (window.REIAndroid.readVisibleScreenText() || "No readable text was found on the current screen.") : "Enable the REI Accessibility Service in Android settings first.")}>Read visible screen (on request)</button><div className="setting-row"><div><strong>Interact with visible controls</strong><span>Click an exact visible label in the foreground app.</span></div></div><input className="setting-input" value={screenActionText} onChange={e => setScreenActionText(e.target.value)} placeholder="Exact button or link text"/><button className="secondary-button" onClick={() => setScreenText(window.REIAndroid?.isAccessibilityEnabled() ? (window.REIAndroid.clickVisibleText(screenActionText) ? "Action sent to Android." : "No matching clickable control was found.") : "Enable the REI Accessibility Service in Android settings first.")} disabled={!screenActionText.trim()}>Click visible control</button><button className="secondary-button" onClick={() => setScreenText(window.REIAndroid?.goBackInOtherApp() ? "Back action sent." : "Accessibility Service is not enabled.")}>Back in foreground app</button><button className="secondary-button" onClick={() => { try { setInstalledApps(JSON.parse(window.REIAndroid?.listInstalledApps() || "[]")); } catch { setInstalledApps([]); } }}>Show installed apps</button>{installedApps.map(app => <div className="setting-row" key={app.packageName}><div><strong>{app.label}</strong><span>{app.packageName}</span></div><button className="secondary-button" onClick={() => window.REIAndroid?.openInstalledApp(app.packageName)}>Open</button></div>)}{screenText && <pre className="settings-copy" style={{whiteSpace:"pre-wrap",maxHeight:220,overflow:"auto"}}>{screenText}</pre>}</> : <p className="settings-copy">Install the Android version to enable optional native device integration. The web version cannot inspect or control other apps.</p>}</div></div>}
      {error && tab !== "chat" && <div className="floating-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss"><X size={14}/></button></div>}
    </section>
    {pendingAction && <div className="modal-backdrop"><div className="confirm-modal"><div className="persona-card-icon"><Zap size={20}/></div><h2>Open this website?</h2><p>REI is asking to open <strong>{pendingAction.label}</strong> in a new tab.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setPendingAction(null)}>Cancel</button><button className="primary-button" onClick={confirmAction}>Continue</button></div></div></div>}
  </main>;
}
