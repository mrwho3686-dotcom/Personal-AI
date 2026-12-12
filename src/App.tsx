import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Command,
  Menu,
  MessageSquare,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { Conversation, Message } from "./types";

const STORAGE_KEY = "personal-ai.conversations";
const suggestions = [
  { title: "Plan my week", detail: "Make room for what matters", icon: "01" },
  { title: "Untangle an idea", detail: "Think it through together", icon: "02" },
  { title: "Write something", detail: "Start with a rough draft", icon: "03" },
];

function createConversation(): Conversation {
  return {
    id: crypto.randomUUID(),
    title: "New conversation",
    updatedAt: Date.now(),
    messages: [],
  };
}

function readConversations(): Conversation[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [];
    const value: unknown = JSON.parse(stored);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is Conversation =>
        item &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.updatedAt === "number" &&
        Array.isArray(item.messages),
    );
  } catch {
    return [];
  }
}

function formatDay(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function isToday(timestamp: number): boolean {
  const date = new Date(timestamp);
  const today = new Date();
  return date.toDateString() === today.toDateString();
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(readConversations);
  const [activeId, setActiveId] = useState<string>(() => readConversations()[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const activeConversation = conversations.find((item) => item.id === activeId);
  const messages = activeConversation?.messages ?? [];

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  }, [conversations]);

  useEffect(() => {
    fetch("/api/health")
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to check assistant status.");
        const result: { configured: boolean } = await response.json();
        setConfigured(result.configured);
      })
      .catch(() => setConfigured(false));
  }, []);

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        startConversation();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function updateConversation(id: string, update: (conversation: Conversation) => Conversation) {
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id === id ? update(conversation) : conversation,
      ),
    );
  }

  function startConversation() {
    const conversation = createConversation();
    setConversations((current) => [conversation, ...current]);
    setActiveId(conversation.id);
    setDraft("");
    setError("");
    setSidebarOpen(false);
    textareaRef.current?.focus();
  }

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    const conversation = activeConversation ?? createConversation();
    const userMessage: Message = { role: "user", content };
    const nextMessages = [...conversation.messages, userMessage];
    setConversations((current) => {
      const exists = current.some((item) => item.id === conversation.id);
      const updated = {
        ...conversation,
        title:
          conversation.messages.length === 0
            ? content.slice(0, 42) + (content.length > 42 ? "…" : "")
            : conversation.title,
        updatedAt: Date.now(),
        messages: nextMessages,
      };
      return exists
        ? [updated, ...current.filter((item) => item.id !== conversation.id)]
        : [updated, ...current];
    });
    setActiveId(conversation.id);
    setDraft("");
    setError("");
    setSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages.slice(-20) }),
      });
      const result: { reply?: string; error?: string } = await response.json();
      if (!response.ok || !result.reply) {
        throw new Error(result.error || "The assistant couldn't respond. Please try again.");
      }
      updateConversation(conversation.id, (current) => ({
        ...current,
        updatedAt: Date.now(),
        messages: [...current.messages, { role: "assistant", content: result.reply! }],
      }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  const groupedConversations = conversations.reduce<Record<string, Conversation[]>>(
    (groups, conversation) => {
      const group = formatDay(conversation.updatedAt);
      (groups[group] ??= []).push(conversation);
      return groups;
    },
    {},
  );

  return (
    <main className="app-shell">
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark"><Sparkles size={16} strokeWidth={1.8} /></div>
          <span className="brand-name">personal<span>.</span></span>
          <button className="icon-button mobile-close" aria-label="Close menu" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>

        <button className="new-chat-button" onClick={startConversation}>
          <Plus size={17} />
          <span>New conversation</span>
          <span className="shortcut"><Command size={11} /> K</span>
        </button>

        <div className="history-heading">
          <span>Your space</span>
          <ChevronDown size={14} />
        </div>
        <nav className="conversation-list" aria-label="Conversation history">
          {Object.entries(groupedConversations).map(([group, items]) => (
            <section className="history-group" key={group}>
              <h2>{group}</h2>
              {items.map((conversation) => (
                <button
                  className={`conversation-link ${conversation.id === activeId ? "selected" : ""}`}
                  key={conversation.id}
                  onClick={() => {
                    setActiveId(conversation.id);
                    setSidebarOpen(false);
                    setError("");
                  }}
                  title={conversation.title}
                >
                  <MessageSquare size={15} />
                  <span>{conversation.title}</span>
                </button>
              ))}
            </section>
          ))}
          {conversations.length === 0 && <p className="empty-history">Your conversations will live here.</p>}
        </nav>

        <div className="sidebar-bottom">
          <div className={`connection-card ${configured ? "is-connected" : ""}`}>
            <span className="status-dot" />
            <div>
              <strong>{configured ? "Assistant ready" : "Connect your assistant"}</strong>
              <span>{configured ? "Provider connection ready" : "Add your API key to get started"}</span>
            </div>
            {configured && <Check size={15} className="connection-check" />}
          </div>
          <div className="profile-row">
            <div className="avatar">P</div>
            <div className="profile-copy"><strong>Your personal space</strong><span>Just for you</span></div>
          </div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <button className="icon-button menu-button" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Menu size={19} /></button>
          <div className="breadcrumb"><span>Personal AI</span><span className="breadcrumb-divider">/</span><span className="breadcrumb-current">{activeConversation?.title ?? "Your space"}</span></div>
          <div className="topbar-right">
            <span className={`topbar-status ${configured ? "ready" : ""}`}><span />{configured ? "Ready" : "Setup needed"}</span>
            <div className="topbar-avatar">P</div>
          </div>
        </header>

        <div className={`conversation-stage ${messages.length ? "has-messages" : ""}`}>
          {messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-eyebrow"><span className="eyebrow-line" /> A LITTLE SPACE TO THINK <span className="eyebrow-line" /></div>
              <h1>Good things start<br />with <span>a thought.</span></h1>
              <p className="welcome-copy">A calm place to work through ideas, make plans, and get a little help with whatever's on your mind.</p>
              <div className="suggestion-grid">
                {suggestions.map((suggestion) => (
                  <button className="suggestion-card" key={suggestion.title} onClick={() => {
                    setDraft(suggestion.title === "Plan my week" ? "Help me plan my week. " : suggestion.title === "Untangle an idea" ? "I have an idea I'd like to think through: " : "Help me write something about ");
                    textareaRef.current?.focus();
                  }}>
                    <span className="suggestion-number">{suggestion.icon}</span>
                    <span className="suggestion-title">{suggestion.title}</span>
                    <span className="suggestion-detail">{suggestion.detail}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="message-list" aria-live="polite">
              <div className="day-divider"><span /> {activeConversation && isToday(activeConversation.updatedAt) ? "TODAY" : "CONVERSATION"} <span /></div>
              {messages.map((message, index) => (
                <article className={`message-row ${message.role}`} key={`${activeId}-${index}`}>
                  <div className={`message-avatar ${message.role === "assistant" ? "assistant-avatar" : ""}`}>
                    {message.role === "assistant" ? <Sparkles size={14} /> : "P"}
                  </div>
                  <div className="message-body">
                    <span className="message-author">{message.role === "assistant" ? "Personal AI" : "You"}</span>
                    <p>{message.content}</p>
                  </div>
                </article>
              ))}
              {sending && (
                <article className="message-row assistant">
                  <div className="message-avatar assistant-avatar"><Sparkles size={14} /></div>
                  <div className="message-body"><span className="message-author">Personal AI</span><div className="typing-indicator"><i /><i /><i /></div></div>
                </article>
              )}
              <div className="message-end" />
            </div>
          )}
        </div>

        <div className="composer-wrap">
          {error && <div className="error-banner" role="alert">{error}</div>}
          <form className="composer" onSubmit={(event) => void sendMessage(event)}>
            <textarea
              ref={textareaRef}
              aria-label="Message Personal AI"
              placeholder="Ask anything, or just start thinking out loud..."
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onComposerKeyDown}
              rows={1}
              maxLength={10000}
            />
            <div className="composer-footer">
              <span className="composer-hint"><span className="hint-key">↵</span> to send <span className="hint-divider">·</span> <span className="hint-key">⇧ ↵</span> for a new line</span>
              <button className="send-button" type="submit" disabled={!draft.trim() || sending} aria-label="Send message">
                {sending ? <span className="send-loading" /> : <ArrowUp size={17} strokeWidth={2.2} />}
              </button>
            </div>
          </form>
          <p className="privacy-note"><span className="privacy-lock">◆</span> Your conversations are saved in this browser. Responses are powered by your configured AI provider.</p>
        </div>
      </section>
    </main>
  );
}
