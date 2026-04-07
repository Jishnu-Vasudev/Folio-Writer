import { useState, useEffect, useRef, useCallback } from "react";
import { jsPDF } from "jspdf";
import "./App.css";
import {
  db, auth,
  signInUser, onAuthReady,
  saveLibrary, loadLibrary,
  saveAiConfig, loadAiConfig,
} from "./firebase";

// ─── Google Fonts ─────────────────────────────────────────────────────────────
const FontLoader = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400;1,600&family=Lora:ital,wght@0,400;0,500;1,400&family=Merriweather:ital,wght@0,400;0,700;1,400&family=JetBrains+Mono:wght@400;500&display=swap');
  `}</style>
);

// ─── Utilities ────────────────────────────────────────────────────────────────
const wordCount = (text) => text.trim().split(/\s+/).filter(Boolean).length;
const charCount = (text) => text.length;
const readingTime = (text) => Math.max(1, Math.round(wordCount(text) / 200));
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () =>
  new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const contrastText = (hex) => {
  if (!hex || typeof hex !== "string" || !hex.startsWith("#")) return "#0f172a";
  const clean =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.55 ? "#0f172a" : "#f8fbff";
};

const toRgb = (hex) => {
  if (!hex || typeof hex !== "string" || !hex.startsWith("#")) return null;
  const full =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  return {
    r: parseInt(full.slice(1, 3), 16),
    g: parseInt(full.slice(3, 5), 16),
    b: parseInt(full.slice(5, 7), 16),
  };
};

const relLum = (hex) => {
  const rgb = toRgb(hex);
  if (!rgb) return 0;
  const norm = [rgb.r, rgb.g, rgb.b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * norm[0] + 0.7152 * norm[1] + 0.0722 * norm[2];
};

const contrastRatio = (fg, bg) => {
  const l1 = relLum(fg);
  const l2 = relLum(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
};

const ensureReadableText = (fg, bg, fallback, minRatio = 4.5) => {
  if (contrastRatio(fg, bg) >= minRatio) return fg;
  if (contrastRatio(fallback, bg) >= minRatio) return fallback;
  return contrastText(bg);
};

// ─── Default Data ─────────────────────────────────────────────────────────────
const makeDefaultNovel = (title = "Untitled Novel") => ({
  id: uid(),
  title,
  author: "Your Name",
  genre: "Literary Fiction",
  synopsis: "",
  cover: null,
  createdAt: now(),
  chapters: [
    {
      id: uid(),
      title: "Chapter One",
      subtitle: "",
      content: "",
      notes: "",
      status: "draft",
      createdAt: now(),
      updatedAt: now(),
      wordGoal: 2000,
    },
  ],
  characters: [],
  settings: [],
  writingGoal: { daily: 500, total: 80000 },
  stats: { totalWords: 0, sessionsCount: 0, streak: 0, lastWritten: null },
  exportSettings: { trimSize: "6x9" },
  theme: {
    mode: "dark",
    accent: "#7c9ef8",
    headingFont: "'Playfair Display', serif",
    bodyFont: "'Lora', Georgia, serif",
    monoFont: "'JetBrains Mono', monospace",
  },
});

const DEFAULT_NOVEL = makeDefaultNovel();

const BOOK_SIZES = {
  "5x8": { width: 5, height: 8, label: "5 x 8 in (Pocket)" },
  "5.5x8.5": { width: 5.5, height: 8.5, label: "5.5 x 8.5 in (Digest)" },
  "6x9": { width: 6, height: 9, label: "6 x 9 in (Standard)" },
  "7x10": { width: 7, height: 10, label: "7 x 10 in (Workbook)" },
};

const DEFAULT_AI_CONFIG = {
  provider: "openai-compatible",
  apiKey: "",
  model: "gpt-4.1-mini",
  baseUrl: "https://api.openai.com/v1",
};

// ─── Icons (SVG) ──────────────────────────────────────────────────────────────
const Icon = ({ name, size = 18, className = "" }) => {
  const icons = {
    book: (
      <path
        d="M4 19.5A2.5 2.5 0 016.5 17H20"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ),
    plus: (
      <>
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </>
    ),
    trash: (
      <>
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6l-1 14H6L5 6" />
        <path d="M10 11v6M14 11v6" />
        <path d="M9 6V4h6v2" />
      </>
    ),
    edit: (
      <>
        <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
        <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
      </>
    ),
    save: (
      <>
        <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" />
        <polyline points="17 21 17 13 7 13 7 21" />
        <polyline points="7 3 7 8 15 8" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </>
    ),
    eye: (
      <>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    target: (
      <>
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
      </>
    ),
    user: (
      <>
        <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </>
    ),
    map: (
      <>
        <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
        <line x1="8" y1="2" x2="8" y2="18" />
        <line x1="16" y1="6" x2="16" y2="22" />
      </>
    ),
    star: (
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    ),
    bars: (
      <>
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="21" y2="18" />
      </>
    ),
    x: (
      <>
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </>
    ),
    chevronDown: <polyline points="6 9 12 15 18 9" />,
    chevronRight: <polyline points="9 18 15 12 9 6" />,
    search: (
      <>
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </>
    ),
    moon: <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />,
    sun: (
      <>
        <circle cx="12" cy="12" r="5" />
        <line x1="12" y1="1" x2="12" y2="3" />
        <line x1="12" y1="21" x2="12" y2="23" />
        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <line x1="1" y1="12" x2="3" y2="12" />
        <line x1="21" y1="12" x2="23" y2="12" />
        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </>
    ),
    maximize: (
      <>
        <path d="M8 3H5a2 2 0 00-2 2v3" />
        <path d="M21 8V5a2 2 0 00-2-2h-3" />
        <path d="M3 16v3a2 2 0 002 2h3" />
        <path d="M16 21h3a2 2 0 002-2v-3" />
      </>
    ),
    minimize: (
      <>
        <path d="M8 3v3a2 2 0 01-2 2H3" />
        <path d="M21 8h-3a2 2 0 01-2-2V3" />
        <path d="M3 16h3a2 2 0 012 2v3" />
        <path d="M16 21v-3a2 2 0 012-2h3" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </>
    ),
    bold: (
      <>
        <path d="M6 4h8a4 4 0 014 4 4 4 0 01-4 4H6z" />
        <path d="M6 12h9a4 4 0 014 4 4 4 0 01-4 4H6z" />
      </>
    ),
    italic: (
      <>
        <line x1="19" y1="4" x2="10" y2="4" />
        <line x1="14" y1="20" x2="5" y2="20" />
        <line x1="15" y1="4" x2="9" y2="20" />
      </>
    ),
    align: (
      <>
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="15" y2="18" />
      </>
    ),
    download: (
      <>
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </>
    ),
    copy: (
      <>
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
      </>
    ),
    note: (
      <>
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </>
    ),
    flash: <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />,
    lock: (
      <>
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0110 0v4" />
      </>
    ),
    check: <polyline points="20 6 9 17 4 12" />,
    arrowLeft: (
      <>
        <line x1="19" y1="12" x2="5" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </>
    ),
    cloud: (
      <>
        <path d="M18 10h-1.26A8 8 0 109 20h9a5 5 0 000-10z" />
      </>
    ),
    cloudOff: (
      <>
        <path d="M22.61 16.95A5 5 0 0018 10h-1.26a8 8 0 00-7.05-6M5 5a8 8 0 004 15h9a5 5 0 001.7-.3" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </>
    ),
    typewriter: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M7 15h2M11 15h2M15 15h2M7 11h2M11 11h2M15 11h2M7 11V9h10v2" />
      </>
    ),
  };
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
      style={{ flexShrink: 0 }}
    >
      {icons[name]}
    </svg>
  );
};

// ─── Status Badge ──────────────────────────────────────────────────────────────
const StatusBadge = ({ status }) => {
  const monoFont = "'JetBrains Mono', monospace";
  const map = {
    draft: { label: "Draft", color: "#8b7355" },
    "in-progress": { label: "Writing", color: "#3d8b5e" },
    revised: { label: "Revised", color: "#3a6ea5" },
    final: { label: "Final", color: "#7346a5" },
  };
  const s = map[status] || map.draft;
  return (
    <span
      style={{
        fontSize: 10,
        fontFamily: monoFont,
        letterSpacing: "0.08em",
        padding: "2px 7px",
        borderRadius: 4,
        background: s.color + "22",
        color: s.color,
        border: `1px solid ${s.color}55`,
        textTransform: "uppercase",
      }}
    >
      {s.label}
    </span>
  );
};

// ─── Progress Ring ─────────────────────────────────────────────────────────────
const ProgressRing = ({
  value,
  max,
  size = 44,
  color = "#7c9ef8",
  label,
  trackColor = "rgba(255,255,255,0.08)",
  labelColor = "rgba(255,255,255,0.4)",
}) => {
  const monoFont = "'JetBrains Mono', monospace";
  const pct = Math.min(1, value / Math.max(1, max));
  const r = (size - 6) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 2,
      }}
    >
      <svg width={size} height={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={3}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={3}
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - pct)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{
            transition: "stroke-dashoffset 0.6s cubic-bezier(.4,0,.2,1)",
          }}
        />
        <text
          x={size / 2}
          y={size / 2 + 4}
          textAnchor="middle"
          fill={color}
          style={{ fontSize: 9, fontFamily: monoFont, fontWeight: 500 }}
        >
          {Math.round(pct * 100)}%
        </text>
      </svg>
      {label && (
        <span
          style={{
            fontSize: 9,
            color: labelColor,
            fontFamily: monoFont,
            letterSpacing: "0.05em",
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
};

// ─── Main App ──────────────────────────────────────────────────────────────────
export default function NovelWriter() {
  // ── Firebase Auth ──────────────────────────────────────────────────────────
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState("connecting"); // connecting | synced | saving | error | offline

  // ── Library ────────────────────────────────────────────────────────────────
  const [library, setLibrary] = useState({
    novels: [DEFAULT_NOVEL],
    activeNovelId: DEFAULT_NOVEL.id,
  });
  const [activeNovelId, setActiveNovelId] = useState(DEFAULT_NOVEL.id);
  const novel =
    library.novels.find((n) => n.id === activeNovelId) ||
    library.novels[0] ||
    DEFAULT_NOVEL;

  const setNovel = useCallback(
    (updater) => {
      setLibrary((prev) => {
        const idx = prev.novels.findIndex((n) => n.id === activeNovelId);
        if (idx === -1) return prev;
        const current = prev.novels[idx];
        const updated =
          typeof updater === "function" ? updater(current) : updater;
        const novels = [...prev.novels];
        novels[idx] = updated;
        return { ...prev, novels };
      });
    },
    [activeNovelId]
  );

  const [activeChapterId, setActiveChapterId] = useState(
    () => novel.chapters[0]?.id
  );
  const [panel, setPanel] = useState("editor");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [darkMode, setDarkMode] = useState(
    () => (novel.theme?.mode || "dark") === "dark"
  );
  const [focusMode, setFocusMode] = useState(false);
  const [showToolbar, setShowToolbar] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [saveStatus, setSaveStatus] = useState("saved");
  const [aiSuggestion, setAiSuggestion] = useState("");
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiConfig, setAiConfig] = useState(DEFAULT_AI_CONFIG);
  const [notification, setNotification] = useState(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [typewriterMode, setTypewriterMode] = useState(false);
  const editorRef = useRef(null);
  const saveTimer = useRef(null);
  const sessionStart = useRef(Date.now());
  const sessionWords = useRef(0);
  const lastSavedRef = useRef(null);

  // ── Firebase Init ──────────────────────────────────────────────────────────
  useEffect(() => {
    const unsub = onAuthReady(async (user) => {
      if (user) {
        setFirebaseUser(user);
        try {
          const [remoteLib, remoteAi] = await Promise.all([
            loadLibrary(user.uid),
            loadAiConfig(user.uid),
          ]);
          if (remoteLib?.novels?.length) {
            const normalised = {
              ...remoteLib,
              novels: remoteLib.novels.map((n) => ({
                ...makeDefaultNovel(n.title || "Untitled Novel"),
                ...n,
                exportSettings: { trimSize: "6x9", ...(n.exportSettings || {}) },
                theme: { ...makeDefaultNovel().theme, ...(n.theme || {}) },
              })),
            };
            setLibrary(normalised);
            setActiveNovelId(
              normalised.activeNovelId || normalised.novels[0].id
            );
            setActiveChapterId(normalised.novels[0]?.chapters[0]?.id);
          } else {
            // No cloud data — seed from localStorage if available (migration)
            try {
              const ls = localStorage.getItem("novel-writer-data");
              if (ls) {
                const parsed = JSON.parse(ls);
                if (parsed?.novels?.length) {
                  setLibrary(parsed);
                  setActiveNovelId(
                    parsed.activeNovelId || parsed.novels[0].id
                  );
                  setActiveChapterId(parsed.novels[0]?.chapters[0]?.id);
                  await saveLibrary(user.uid, parsed);
                  notify("Local data migrated to cloud ☁️");
                }
              }
            } catch {}
          }
          if (remoteAi?.provider) {
            setAiConfig({ ...DEFAULT_AI_CONFIG, ...remoteAi });
          } else {
            try {
              const lsAi = localStorage.getItem("novel-writer-ai-config");
              if (lsAi) setAiConfig({ ...DEFAULT_AI_CONFIG, ...JSON.parse(lsAi) });
            } catch {}
          }
          setSyncStatus("synced");
        } catch {
          setSyncStatus("error");
        }
      } else {
        // Sign in anonymously – gives each browser a unique cloud slot
        try {
          await signInUser();
        } catch {
          setSyncStatus("offline");
        }
      }
      setFirebaseReady(true);
    });
    return unsub;
  }, []);

  // ── Sync library to Firebase ───────────────────────────────────────────────
  const saveToCloud = useCallback(
    (data) => {
      if (!firebaseUser) return;
      setSaveStatus("saving");
      setSyncStatus("saving");
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        try {
          // Avoid saving identical data
          const serialised = JSON.stringify(data);
          if (serialised === lastSavedRef.current) {
            setSaveStatus("saved");
            setSyncStatus("synced");
            return;
          }
          await saveLibrary(firebaseUser.uid, data);
          lastSavedRef.current = serialised;
          setSaveStatus("saved");
          setSyncStatus("synced");
        } catch {
          setSaveStatus("unsaved");
          setSyncStatus("error");
        }
      }, 1200);
    },
    [firebaseUser]
  );

  useEffect(() => {
    if (firebaseReady) saveToCloud(library);
  }, [library, firebaseReady, saveToCloud]);

  useEffect(() => {
    if (!firebaseUser) return;
    saveAiConfig(firebaseUser.uid, aiConfig).catch(() => {});
  }, [aiConfig, firebaseUser]);

  // ── Dark mode sync ─────────────────────────────────────────────────────────
  useEffect(() => {
    setLibrary((prev) => ({ ...prev, activeNovelId }));
  }, [activeNovelId]);

  useEffect(() => {
    setActiveChapterId(novel.chapters[0]?.id);
    setDarkMode((novel.theme?.mode || "dark") === "dark");
  }, [activeNovelId]); // eslint-disable-line

  useEffect(() => {
    const mode = darkMode ? "dark" : "light";
    if ((novel.theme?.mode || "dark") !== mode) {
      setNovel((n) => ({ ...n, theme: { ...(n.theme || {}), mode } }));
    }
  }, [darkMode, novel.theme?.mode, setNovel]);

  // ── Computed ───────────────────────────────────────────────────────────────
  const activeChapter = novel.chapters.find((c) => c.id === activeChapterId);
  const totalWords = novel.chapters.reduce(
    (s, c) => s + wordCount(c.content),
    0
  );
  const novelProgress = Math.min(
    100,
    Math.round((totalWords / novel.writingGoal.total) * 100)
  );

  // ── Notifications ──────────────────────────────────────────────────────────
  const notify = (msg, type = "info") => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 2800);
  };

  // ── Novel operations ───────────────────────────────────────────────────────
  const createNovel = () => {
    const created = makeDefaultNovel(
      `Untitled Novel ${library.novels.length + 1}`
    );
    setLibrary((prev) => ({
      ...prev,
      novels: [...prev.novels, created],
      activeNovelId: created.id,
    }));
    setActiveNovelId(created.id);
    setPanel("editor");
    notify("New novel created");
  };

  const removeNovel = (id) => {
    if (library.novels.length === 1) {
      notify("At least one novel is required", "error");
      return;
    }
    setLibrary((prev) => {
      const nextNovels = prev.novels.filter((n) => n.id !== id);
      const nextActiveId =
        prev.activeNovelId === id ? nextNovels[0].id : prev.activeNovelId;
      setActiveNovelId(nextActiveId);
      return { ...prev, novels: nextNovels, activeNovelId: nextActiveId };
    });
    notify("Novel removed");
  };

  const updateCoverFromFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setNovel((n) => ({ ...n, cover: reader.result }));
      notify("Cover updated");
    };
    reader.readAsDataURL(file);
  };

  // ── Chapter operations ─────────────────────────────────────────────────────
  const addChapter = () => {
    const ch = {
      id: uid(),
      title: `Chapter ${novel.chapters.length + 1}`,
      subtitle: "",
      content: "",
      notes: "",
      status: "draft",
      createdAt: now(),
      updatedAt: now(),
      wordGoal: 2000,
    };
    setNovel((n) => ({ ...n, chapters: [...n.chapters, ch] }));
    setActiveChapterId(ch.id);
    setPanel("editor");
    notify("New chapter added");
  };

  const updateChapter = (id, field, value) => {
    setNovel((n) => ({
      ...n,
      chapters: n.chapters.map((c) =>
        c.id === id ? { ...c, [field]: value, updatedAt: now() } : c
      ),
    }));
    setSaveStatus("unsaved");
  };

  const deleteChapter = (id) => {
    if (novel.chapters.length === 1) {
      notify("Cannot delete the last chapter", "error");
      return;
    }
    setNovel((n) => ({
      ...n,
      chapters: n.chapters.filter((c) => c.id !== id),
    }));
    if (activeChapterId === id)
      setActiveChapterId(novel.chapters.find((c) => c.id !== id)?.id);
    notify("Chapter deleted");
  };

  const duplicateChapter = (id) => {
    const src = novel.chapters.find((c) => c.id === id);
    const ch = {
      ...src,
      id: uid(),
      title: src.title + " (Copy)",
      createdAt: now(),
      updatedAt: now(),
    };
    setNovel((n) => ({ ...n, chapters: [...n.chapters, ch] }));
    notify("Chapter duplicated");
  };

  // ── Character operations ───────────────────────────────────────────────────
  const addCharacter = () => {
    const char = {
      id: uid(),
      name: "New Character",
      role: "Supporting",
      age: "",
      description: "",
      notes: "",
      traits: [],
    };
    setNovel((n) => ({ ...n, characters: [...n.characters, char] }));
    notify("Character added");
  };

  const updateCharacter = (id, field, value) => {
    setNovel((n) => ({
      ...n,
      characters: n.characters.map((c) =>
        c.id === id ? { ...c, [field]: value } : c
      ),
    }));
  };

  const deleteCharacter = (id) => {
    setNovel((n) => ({
      ...n,
      characters: n.characters.filter((c) => c.id !== id),
    }));
    notify("Character removed");
  };

  // ── Export ─────────────────────────────────────────────────────────────────
  const exportNovel = (format) => {
    if (format === "txt") {
      const text = novel.chapters
        .map((c) => `${c.title}\n${"-".repeat(40)}\n\n${c.content}\n\n`)
        .join("\n");
      const blob = new Blob([text], { type: "text/plain" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${novel.title}.txt`;
      a.click();
      notify("Exported as TXT");
    } else if (format === "md") {
      const md =
        `# ${novel.title}\n*by ${novel.author}*\n\n---\n\n` +
        novel.chapters
          .map((c) => `## ${c.title}\n\n${c.content}`)
          .join("\n\n---\n\n");
      const blob = new Blob([md], { type: "text/markdown" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${novel.title}.md`;
      a.click();
      notify("Exported as Markdown");
    } else if (format === "pdf") {
      const size =
        BOOK_SIZES[novel.exportSettings?.trimSize || "6x9"] ||
        BOOK_SIZES["6x9"];
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "in",
        format: [size.width, size.height],
      });
      const margin = 0.65;
      const contentWidth = size.width - margin * 2;
      let y = margin;
      const pageBottom = size.height - margin;
      const lineGap = 0.2;
      const ensureSpace = (h = 0.2) => {
        if (y + h > pageBottom) {
          pdf.addPage([size.width, size.height], "portrait");
          y = margin;
        }
      };
      const drawLines = (lines, font = "times", style = "normal", fs = 11) => {
        pdf.setFont(font, style);
        pdf.setFontSize(fs);
        lines.forEach((line) => {
          ensureSpace(lineGap);
          pdf.text(line, margin, y);
          y += lineGap;
        });
      };
      if (novel.cover) {
        try {
          const imageType = novel.cover.startsWith("data:image/png")
            ? "PNG"
            : "JPEG";
          pdf.addImage(novel.cover, imageType, 0, 0, size.width, size.height);
          pdf.addPage([size.width, size.height], "portrait");
          y = margin;
        } catch {}
      }
      drawLines([novel.title], "times", "bold", 18);
      y += 0.2;
      drawLines([`by ${novel.author}`], "times", "italic", 12);
      y += 0.3;
      novel.chapters.forEach((chapter, chapterIndex) => {
        if (chapterIndex > 0) {
          pdf.addPage([size.width, size.height], "portrait");
          y = margin;
        }
        drawLines(
          [chapter.title || `Chapter ${chapterIndex + 1}`],
          "times",
          "bold",
          14
        );
        y += 0.15;
        if (chapter.subtitle) {
          drawLines([chapter.subtitle], "times", "italic", 11);
          y += 0.12;
        }
        const paragraphs = (chapter.content || "")
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean);
        paragraphs.forEach((paragraph) => {
          const lines = pdf.splitTextToSize(paragraph, contentWidth);
          drawLines(lines, "times", "normal", 11);
          y += 0.12;
        });
      });
      pdf.save(`${novel.title}.pdf`);
      notify(`Exported PDF (${size.label})`);
    }
  };

  // ── AI Assistant ───────────────────────────────────────────────────────────
  const callAI = async (type) => {
    if (!activeChapter) return;
    if (!aiConfig.apiKey.trim()) {
      notify("Add an AI API key in Settings first", "error");
      setPanel("settings");
      return;
    }
    setAiLoading(true);
    const contextText =
      activeChapter.content.slice(-1500) || "(empty chapter)";
    const prompts = {
      continue: `You are a creative writing assistant. Continue the following novel excerpt with 2-3 paragraphs in the same style, voice, and tone. Be vivid, literary, and engaging. Do NOT add any meta-commentary, just continue the story.\n\nNovel: "${novel.title}" by ${novel.author}\nChapter: "${activeChapter.title}"\n\nExcerpt:\n${contextText}`,
      suggest: `You are a story development assistant. Based on this novel excerpt, suggest 3 compelling plot directions or scenes that could happen next. Keep each suggestion to 1-2 sentences. Format as a numbered list.\n\nNovel: "${novel.title}"\nExcerpt:\n${contextText}`,
      improve: `You are a literary editor. Review the following passage and rewrite it with improved prose quality - richer descriptions, more varied sentence rhythm, stronger verbs, and more vivid imagery. Return ONLY the improved version.\n\nPassage:\n${activeChapter.content.slice(-600) || contextText}`,
      custom: `You are a creative writing assistant helping with the novel "${novel.title}" by ${novel.author}.\nContext from the current chapter "${activeChapter.title}":\n${contextText}\n\nWriter's request: ${aiPrompt}`,
    };
    const prompt = prompts[type] || prompts.custom;
    const providerName =
      aiConfig.provider === "anthropic"
        ? "Anthropic"
        : aiConfig.provider === "gemini"
        ? "Gemini"
        : "OpenAI-compatible";
    try {
      let res, data, text = "";
      if (aiConfig.provider === "anthropic") {
        res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": aiConfig.apiKey.trim(),
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: aiConfig.model.trim() || "claude-sonnet-4-20250514",
            max_tokens: 1000,
            messages: [{ role: "user", content: prompt }],
          }),
        });
        data = await res.json();
        text = data.content?.map((b) => b.text || "").join("").trim();
      } else if (aiConfig.provider === "gemini") {
        const model = encodeURIComponent(
          aiConfig.model.trim() || "gemini-2.0-flash"
        );
        const key = encodeURIComponent(aiConfig.apiKey.trim());
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
            }),
          }
        );
        data = await res.json();
        text = data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim();
      } else {
        const baseUrl = (aiConfig.baseUrl || "").trim().replace(/\/+$/, "");
        const endpoint = `${
          baseUrl || "https://api.openai.com/v1"
        }/chat/completions`;
        res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${aiConfig.apiKey.trim()}`,
          },
          body: JSON.stringify({
            model: aiConfig.model.trim() || "gpt-4.1-mini",
            messages: [{ role: "user", content: prompt }],
            temperature: 0.8,
          }),
        });
        data = await res.json();
        text = data.choices?.[0]?.message?.content?.trim();
      }
      if (!res.ok) {
        const errMsg =
          data?.error?.message ||
          data?.message ||
          `Request failed (${res.status})`;
        throw new Error(errMsg);
      }
      setAiSuggestion(text || "No response received.");
    } catch (e) {
      const err =
        e?.message ||
        "Failed to connect to AI. Check your key, model, and endpoint.";
      setAiSuggestion(`${providerName} request failed: ${err}`);
    } finally {
      setAiLoading(false);
    }
  };

  const insertAiText = () => {
    if (!aiSuggestion || !activeChapter) return;
    const newContent =
      activeChapter.content +
      (activeChapter.content ? "\n\n" : "") +
      aiSuggestion;
    updateChapter(activeChapterId, "content", newContent);
    setAiSuggestion("");
    notify("AI text inserted into chapter");
  };

  // ── Search ─────────────────────────────────────────────────────────────────
  const searchResults =
    searchQuery.length > 2
      ? novel.chapters.flatMap((c) => {
          const hits = [];
          const text = c.content.toLowerCase();
          const q = searchQuery.toLowerCase();
          let idx = text.indexOf(q);
          while (idx !== -1 && hits.length < 3) {
            hits.push({
              chapterId: c.id,
              chapterTitle: c.title,
              excerpt: c.content.slice(Math.max(0, idx - 40), idx + 80),
            });
            idx = text.indexOf(q, idx + 1);
          }
          return hits;
        })
      : [];

  // ── Theme ──────────────────────────────────────────────────────────────────
  const headingFont =
    novel.theme?.headingFont || "'Playfair Display', serif";
  const bodyFont = novel.theme?.bodyFont || "'Lora', Georgia, serif";
  const monoFont =
    novel.theme?.monoFont || "'JetBrains Mono', monospace";
  const accentColor = novel.theme?.accent || "#7c9ef8";
  const accentTextColor = contrastText(accentColor);

  // Coherent dark/light palettes — no colour-disparities between modes
  const theme = darkMode
    ? {
        bg: "#0d1117",
        sidebar: "#161b22",
        card: "#1c2333",
        border: "rgba(139,163,205,0.18)",
        accent: accentColor,
        text: "#e6edf3",
        textMuted: "#8b949e",
        textFaint: "#444c56",
        surface: "#21262d",
        inputBg: "#0d1117",
        editorBg: "#0d1117",
      }
    : {
        bg: "#f6f8fa",
        sidebar: "#ffffff",
        card: "#ffffff",
        border: "rgba(31,52,80,0.12)",
        accent: accentColor,
        text: "#1f2937",
        textMuted: "#6b7280",
        textFaint: "#d1d5db",
        surface: "#f0f4f8",
        inputBg: "#ffffff",
        editorBg: "#ffffff",
      };

  const T = theme;
  const aiProviderLabel =
    aiConfig.provider === "anthropic"
      ? "Anthropic"
      : aiConfig.provider === "gemini"
      ? "Gemini"
      : "OpenAI-compatible";
  const aiReady = !!aiConfig.apiKey.trim();

  // ── Styles ─────────────────────────────────────────────────────────────────
  const styles = {
    root: {
      display: "flex",
      width: "100%",
      minHeight: "100dvh",
      height: "100dvh",
      overflow: "hidden",
      background: T.bg,
      color: T.text,
      fontFamily: bodyFont,
      fontSize: 15,
      lineHeight: 1.7,
    },
    sidebar: {
      width: sidebarOpen ? 264 : 0,
      minWidth: sidebarOpen ? 264 : 0,
      overflow: "hidden",
      background: T.sidebar,
      borderRight: `1px solid ${T.border}`,
      display: "flex",
      flexDirection: "column",
      transition:
        "width 0.28s cubic-bezier(.4,0,.2,1), min-width 0.28s cubic-bezier(.4,0,.2,1)",
      position: "relative",
      zIndex: 10,
    },
    main: {
      flex: 1,
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
      position: "relative",
    },
    topbar: {
      height: 52,
      display: "flex",
      alignItems: "center",
      gap: 10,
      padding: "0 16px",
      borderBottom: `1px solid ${T.border}`,
      background: T.bg,
      flexShrink: 0,
    },
    btn: (active) => ({
      display: "flex",
      alignItems: "center",
      gap: 7,
      padding: "6px 12px",
      borderRadius: 7,
      border: "none",
      cursor: "pointer",
      background: active ? T.accent + "1a" : "transparent",
      color: active ? T.accent : T.textMuted,
      fontFamily: bodyFont,
      fontSize: 13,
      transition: "all 0.15s",
      outline: "none",
    }),
    iconBtn: {
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: 32,
      height: 32,
      borderRadius: 7,
      border: "none",
      cursor: "pointer",
      background: "transparent",
      color: T.textMuted,
      transition: "all 0.15s",
      outline: "none",
    },
    accentBtn: {
      display: "flex",
      alignItems: "center",
      gap: 6,
      padding: "8px 16px",
      borderRadius: 7,
      border: "none",
      cursor: "pointer",
      background: T.accent,
      color: accentTextColor,
      fontFamily: bodyFont,
      fontSize: 13,
      fontWeight: 600,
      transition: "all 0.15s",
      outline: "none",
    },
    input: {
      background: T.inputBg,
      border: `1px solid ${T.border}`,
      color: T.text,
      borderRadius: 7,
      padding: "8px 12px",
      fontFamily: bodyFont,
      fontSize: 14,
      outline: "none",
      width: "100%",
      boxSizing: "border-box",
    },
    textarea: {
      background: "transparent",
      border: "none",
      color: T.text,
      fontFamily: "inherit",
      fontSize: "inherit",
      lineHeight: "inherit",
      outline: "none",
      resize: "none",
      width: "100%",
      padding: 0,
    },
    chapterItem: (active) => ({
      display: "flex",
      alignItems: "flex-start",
      gap: 8,
      padding: "10px 14px",
      cursor: "pointer",
      borderRadius: 7,
      margin: "1px 8px",
      background: active ? T.accent + "15" : "transparent",
      borderLeft: active ? `2px solid ${T.accent}` : "2px solid transparent",
      transition: "all 0.15s",
    }),
  };

  // ── Sync status badge color ────────────────────────────────────────────────
  const syncDot = {
    connecting: "#facc15",
    synced: "#22c55e",
    saving: T.accent,
    error: "#ef4444",
    offline: "#94a3b8",
  }[syncStatus];

  const syncLabel = {
    connecting: "Connecting…",
    synced: "Synced to cloud",
    saving: "Saving…",
    error: "Sync error",
    offline: "Offline",
  }[syncStatus];

  // ─── Loading screen ────────────────────────────────────────────────────────
  if (!firebaseReady) {
    return (
      <>
        <FontLoader />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: "100dvh",
            background: "#0d1117",
            gap: 16,
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              background: "#7c9ef8",
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="book" size={20} />
          </div>
          <span
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 12,
              color: "#8b949e",
            }}
          >
            Connecting to cloud…
          </span>
        </div>
      </>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      <FontLoader />
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${T.accent}55; border-radius: 4px; }
        ::selection { background: ${T.accent}33; }
        textarea, input { caret-color: ${T.text}; }
        .hover-accent:hover { color: ${T.accent} !important; background: ${T.accent}15 !important; }
        .hover-danger:hover { color: #ef4444 !important; background: #ef444415 !important; }
        .panel-fade { animation: fadeIn 0.2s ease; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideIn { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes spin { to { transform: rotate(360deg); } }
        .ai-typing { animation: typing 1s infinite; }
        @keyframes typing { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
        @media (max-width: 640px) {
          .hide-mobile { display: none !important; }
          .sidebar-mobile { position: fixed !important; z-index: 100 !important; height: 100% !important; }
        }
        select option { background: ${T.inputBg}; color: ${T.text}; }
      `}</style>

      {/* Toast notification */}
      {notification && (
        <div
          style={{
            position: "fixed",
            top: 20,
            right: 20,
            zIndex: 2000,
            background:
              notification.type === "error" ? "#ef4444" : T.accent,
            color: notification.type === "error" ? "#fff" : accentTextColor,
            padding: "10px 18px",
            borderRadius: 8,
            fontFamily: monoFont,
            fontSize: 12,
            fontWeight: 500,
            boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
            animation: "slideIn 0.25s ease",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {notification.type === "error" ? (
            <Icon name="x" size={13} />
          ) : (
            <Icon name="check" size={13} />
          )}
          {notification.msg}
        </div>
      )}

      <div
        style={styles.root}
        className={`writer-root ${darkMode ? "writer-root-dark" : "writer-root-light"}`}
      >
        {/* ── Sidebar ──────────────────────────────────────────── */}
        <div
          style={styles.sidebar}
          className="writer-sidebar sidebar-mobile"
        >
          {/* Header */}
          <div
            style={{
              padding: "16px 14px 12px",
              borderBottom: `1px solid ${T.border}`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 12,
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: 9 }}
              >
                <span
                  style={{
                    fontFamily: headingFont,
                    fontSize: 15,
                    fontWeight: 700,
                    color: T.text,
                    letterSpacing: "-0.01em",
                  }}
                >
                  Folio
                </span>
              </div>
              <button
                style={styles.iconBtn}
                className="hover-accent"
                onClick={() => setSidebarOpen(false)}
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            {/* Novel selector */}
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <select
                value={activeNovelId}
                onChange={(e) => setActiveNovelId(e.target.value)}
                style={{
                  ...styles.input,
                  fontSize: 12,
                  padding: "6px 8px",
                  flex: 1,
                  fontFamily: monoFont,
                }}
              >
                {library.novels.map((n, idx) => (
                  <option key={n.id} value={n.id}>
                    {String(idx + 1).padStart(2, "0")} — {n.title}
                  </option>
                ))}
              </select>
              <button
                style={{ ...styles.iconBtn, width: 30, height: 30 }}
                className="hover-accent"
                onClick={createNovel}
                title="New novel"
              >
                <Icon name="plus" size={14} />
              </button>
              <button
                style={{ ...styles.iconBtn, width: 30, height: 30 }}
                className="hover-danger"
                onClick={() => removeNovel(activeNovelId)}
                title="Delete novel"
              >
                <Icon name="trash" size={14} />
              </button>
            </div>

            {/* Novel title */}
            <div style={{ marginBottom: 8 }}>
              {editingTitle ? (
                <input
                  style={{ ...styles.input, fontSize: 13, padding: "5px 8px" }}
                  value={novel.title}
                  autoFocus
                  onChange={(e) =>
                    setNovel((n) => ({ ...n, title: e.target.value }))
                  }
                  onBlur={() => setEditingTitle(false)}
                  onKeyDown={(e) =>
                    e.key === "Enter" && setEditingTitle(false)
                  }
                />
              ) : (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    cursor: "pointer",
                  }}
                  onClick={() => setEditingTitle(true)}
                >
                  <span
                    style={{
                      fontFamily: headingFont,
                      fontSize: 15,
                      fontWeight: 700,
                      color: T.text,
                      flex: 1,
                      lineHeight: 1.3,
                    }}
                  >
                    {novel.title}
                  </span>
                  <Icon name="edit" size={12} />
                </div>
              )}
              <div
                style={{
                  fontSize: 11,
                  color: T.textMuted,
                  fontFamily: monoFont,
                  marginTop: 2,
                }}
              >
                by {novel.author}
              </div>
            </div>

            {/* Stats strip */}
            <div style={{ display: "flex", gap: 14, padding: "6px 0" }}>
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: monoFont,
                    fontSize: 14,
                    color: T.accent,
                    fontWeight: 600,
                  }}
                >
                  {totalWords.toLocaleString()}
                </div>
                <div
                  style={{
                    fontSize: 9,
                    color: T.textMuted,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  words
                </div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div
                  style={{
                    fontFamily: monoFont,
                    fontSize: 14,
                    color: T.accent,
                    fontWeight: 600,
                  }}
                >
                  {novel.chapters.length}
                </div>
                <div
                  style={{
                    fontSize: 9,
                    color: T.textMuted,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  chapters
                </div>
              </div>
              <ProgressRing
                value={totalWords}
                max={novel.writingGoal.total}
                size={40}
                color={T.accent}
                trackColor={T.border}
                labelColor={T.textMuted}
                label="goal"
              />
            </div>
          </div>

          {/* Nav */}
          <div
            style={{
              padding: "8px 6px",
              borderBottom: `1px solid ${T.border}`,
            }}
          >
            {[
              { id: "editor", icon: "edit", label: "Write" },
              { id: "dashboard", icon: "target", label: "Dashboard" },
              { id: "characters", icon: "user", label: "Characters" },
              { id: "notes", icon: "note", label: "Plot Notes" },
              { id: "settings", icon: "settings", label: "Settings" },
            ].map((nav) => (
              <button
                key={nav.id}
                style={{
                  ...styles.btn(panel === nav.id),
                  width: "100%",
                  justifyContent: "flex-start",
                  marginBottom: 2,
                }}
                className="hover-accent"
                onClick={() => setPanel(nav.id)}
              >
                <Icon name={nav.icon} size={15} />
                <span>{nav.label}</span>
              </button>
            ))}
          </div>

          {/* Chapter list */}
          <div style={{ flex: 1, overflow: "auto", padding: "8px 0" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "4px 14px 8px",
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  textTransform: "uppercase",
                  letterSpacing: "0.1em",
                  color: T.textMuted,
                  fontFamily: monoFont,
                }}
              >
                Chapters
              </span>
              <button
                style={{ ...styles.iconBtn, width: 22, height: 22 }}
                className="hover-accent"
                onClick={addChapter}
                title="Add chapter"
              >
                <Icon name="plus" size={14} />
              </button>
            </div>
            {novel.chapters
              .filter(
                (c) =>
                  !searchQuery ||
                  c.title.toLowerCase().includes(searchQuery.toLowerCase())
              )
              .map((ch, idx) => (
                <div
                  key={ch.id}
                  style={styles.chapterItem(ch.id === activeChapterId)}
                  onClick={() => {
                    setActiveChapterId(ch.id);
                    setPanel("editor");
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      color: T.textMuted,
                      fontFamily: monoFont,
                      minWidth: 16,
                      paddingTop: 2,
                    }}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13,
                        color: T.text,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        fontFamily: headingFont,
                      }}
                    >
                      {ch.title}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 3,
                      }}
                    >
                      <StatusBadge status={ch.status} />
                      <span
                        style={{
                          fontSize: 10,
                          color: T.textMuted,
                          fontFamily: monoFont,
                        }}
                      >
                        {wordCount(ch.content).toLocaleString()}w
                      </span>
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 1,
                      opacity: 0,
                      transition: "opacity 0.15s",
                    }}
                    onMouseEnter={(e) =>
                      (e.currentTarget.style.opacity = 1)
                    }
                    onMouseLeave={(e) =>
                      (e.currentTarget.style.opacity = 0)
                    }
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      style={{ ...styles.iconBtn, width: 22, height: 22 }}
                      className="hover-danger"
                      onClick={() => deleteChapter(ch.id)}
                      title="Delete"
                    >
                      <Icon name="trash" size={12} />
                    </button>
                  </div>
                </div>
              ))}
            <button
              onClick={addChapter}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                width: "calc(100% - 16px)",
                margin: "8px 8px 0",
                padding: "8px 14px",
                borderRadius: 7,
                border: `1px dashed ${T.border}`,
                background: "transparent",
                color: T.textMuted,
                cursor: "pointer",
                fontSize: 12,
                fontFamily: bodyFont,
                transition: "all 0.15s",
              }}
              className="hover-accent"
            >
              <Icon name="plus" size={14} /> Add Chapter
            </button>
          </div>

          {/* Sync status */}
          <div
            style={{
              padding: "10px 14px",
              borderTop: `1px solid ${T.border}`,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: syncDot,
                transition: "background 0.4s",
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontSize: 11,
                color: T.textMuted,
                fontFamily: monoFont,
              }}
            >
              {syncLabel}
            </span>
            <Icon name="cloud" size={11} style={{ color: T.textMuted }} />
          </div>
        </div>

        {/* ── Main Area ────────────────────────────────────────── */}
        <div style={styles.main} className="writer-main">
          {/* Topbar */}
          {!focusMode && (
            <div style={styles.topbar} className="writer-topbar">
              {!sidebarOpen && (
                <button
                  style={styles.iconBtn}
                  className="hover-accent"
                  onClick={() => setSidebarOpen(true)}
                >
                  <Icon name="bars" size={18} />
                </button>
              )}

              <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
                {activeChapter && panel === "editor" && (
                  <span
                    style={{
                      fontFamily: headingFont,
                      fontWeight: 600,
                      fontSize: 15,
                      color: T.text,
                    }}
                  >
                    {activeChapter.title}
                  </span>
                )}
              </div>

              <div
                style={{ display: "flex", alignItems: "center", gap: 4 }}
                className="hide-mobile"
              >
                <button
                  style={styles.iconBtn}
                  className="hover-accent"
                  onClick={() => setShowSearch(!showSearch)}
                  title="Search"
                >
                  <Icon name="search" size={16} />
                </button>
                <button
                  style={styles.iconBtn}
                  className="hover-accent"
                  onClick={() => setShowAiPanel(!showAiPanel)}
                  title="AI Assistant"
                >
                  <Icon name="flash" size={16} />
                </button>
                <button
                  style={styles.iconBtn}
                  className="hover-accent"
                  onClick={() => setTypewriterMode(!typewriterMode)}
                  title="Typewriter mode"
                >
                  <Icon name="typewriter" size={16} />
                </button>
                <button
                  style={styles.iconBtn}
                  className="hover-accent"
                  onClick={() => setFocusMode(true)}
                  title="Focus mode"
                >
                  <Icon name="maximize" size={16} />
                </button>
                <button
                  style={styles.iconBtn}
                  className="hover-accent"
                  onClick={() => setDarkMode(!darkMode)}
                  title="Toggle theme"
                >
                  <Icon name={darkMode ? "sun" : "moon"} size={16} />
                </button>
                <div
                  style={{
                    width: 1,
                    height: 20,
                    background: T.border,
                    margin: "0 4px",
                  }}
                />
                <button
                  style={{ ...styles.accentBtn, fontSize: 12, padding: "6px 12px" }}
                  onClick={() => exportNovel("pdf")}
                >
                  <Icon name="download" size={13} /> Export
                </button>
              </div>
            </div>
          )}

          {/* Search bar */}
          {showSearch && (
            <div
              style={{
                padding: "10px 16px",
                borderBottom: `1px solid ${T.border}`,
                background: T.surface,
              }}
            >
              <input
                autoFocus
                placeholder="Search chapters…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ ...styles.input, fontSize: 13 }}
              />
              {searchResults.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  {searchResults.map((r, i) => (
                    <div
                      key={i}
                      style={{
                        padding: "8px 10px",
                        borderRadius: 6,
                        cursor: "pointer",
                        marginBottom: 4,
                        background: T.card,
                        border: `1px solid ${T.border}`,
                      }}
                      className="hover-accent"
                      onClick={() => {
                        setActiveChapterId(r.chapterId);
                        setPanel("editor");
                        setShowSearch(false);
                        setSearchQuery("");
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11,
                          color: T.accent,
                          fontFamily: monoFont,
                          marginBottom: 2,
                        }}
                      >
                        {r.chapterTitle}
                      </div>
                      <div
                        style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.5 }}
                      >
                        …{r.excerpt}…
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Panels */}
          <div style={{ flex: 1, overflow: "auto", position: "relative" }}>
            {/* ── Editor ─────────────────────────────────────── */}
            {panel === "editor" && activeChapter && (
              <div
                className="panel-fade"
                style={{
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                }}
              >
                {/* Chapter header */}
                <div
                  style={{
                    padding: "20px 32px 0",
                    borderBottom: `1px solid ${T.border}`,
                  }}
                >
                  <input
                    value={activeChapter.title}
                    onChange={(e) =>
                      updateChapter(activeChapterId, "title", e.target.value)
                    }
                    placeholder="Chapter Title"
                    style={{
                      ...styles.input,
                      fontFamily: headingFont,
                      fontSize: 22,
                      fontWeight: 700,
                      border: "none",
                      padding: "0 0 6px",
                      background: "transparent",
                      color: T.text,
                      letterSpacing: "-0.01em",
                    }}
                  />
                  <input
                    value={activeChapter.subtitle}
                    onChange={(e) =>
                      updateChapter(
                        activeChapterId,
                        "subtitle",
                        e.target.value
                      )
                    }
                    placeholder="Subtitle (optional)"
                    style={{
                      ...styles.input,
                      fontFamily: headingFont,
                      fontSize: 14,
                      fontStyle: "italic",
                      border: "none",
                      padding: "0 0 12px",
                      background: "transparent",
                      color: T.textMuted,
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      paddingBottom: 12,
                    }}
                  >
                    <button
                      style={{
                        ...styles.iconBtn,
                        width: "auto",
                        height: 28,
                        padding: "0 10px",
                        gap: 6,
                        display: "flex",
                        alignItems: "center",
                        color: "#ef4444",
                      }}
                      className="hover-danger"
                      onClick={() => deleteChapter(activeChapterId)}
                      title="Delete chapter"
                    >
                      <Icon name="trash" size={12} />
                      Delete Chapter
                    </button>
                  </div>

                  {/* Toolbar */}
                  {showToolbar && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 0 8px",
                        flexWrap: "wrap",
                      }}
                    >
                      {[
                        { icon: "bold", title: "Bold" },
                        { icon: "italic", title: "Italic" },
                        { icon: "align", title: "Align" },
                      ].map((tb) => (
                        <button
                          key={tb.icon}
                          style={styles.iconBtn}
                          className="hover-accent"
                          title={tb.title}
                        >
                          <Icon name={tb.icon} size={14} />
                        </button>
                      ))}
                      <div
                        style={{
                          width: 1,
                          height: 16,
                          background: T.border,
                          margin: "0 4px",
                        }}
                      />
                      <select
                        value={activeChapter.status}
                        onChange={(e) =>
                          updateChapter(
                            activeChapterId,
                            "status",
                            e.target.value
                          )
                        }
                        style={{
                          ...styles.input,
                          width: "auto",
                          padding: "3px 8px",
                          fontSize: 11,
                          fontFamily: monoFont,
                          cursor: "pointer",
                        }}
                      >
                        <option value="draft">Draft</option>
                        <option value="in-progress">Writing</option>
                        <option value="revised">Revised</option>
                        <option value="final">Final</option>
                      </select>
                      <div
                        style={{
                          marginLeft: "auto",
                          display: "flex",
                          gap: 12,
                          alignItems: "center",
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            color: T.textMuted,
                            fontFamily: monoFont,
                          }}
                        >
                          {wordCount(activeChapter.content).toLocaleString()}w
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            color: T.textMuted,
                            fontFamily: monoFont,
                          }}
                        >
                          {readingTime(activeChapter.content)} min read
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Word goal bar */}
                {activeChapter.wordGoal > 0 && (
                  <div
                    style={{
                      padding: "0 32px",
                      paddingTop: 8,
                    }}
                  >
                    <div
                      style={{
                        height: 2,
                        background: T.border,
                        borderRadius: 2,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width: `${Math.min(
                            100,
                            (wordCount(activeChapter.content) /
                              activeChapter.wordGoal) *
                              100
                          )}%`,
                          background: T.accent,
                          transition: "width 0.4s ease",
                          borderRadius: 2,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Editor textarea */}
                <div
                  style={{
                    flex: 1,
                    overflow: "auto",
                    padding: typewriterMode
                      ? "20vh 32px 40vh"
                      : "24px 32px 60px",
                  }}
                >
                  <textarea
                    ref={editorRef}
                    value={activeChapter.content}
                    onChange={(e) =>
                      updateChapter(
                        activeChapterId,
                        "content",
                        e.target.value
                      )
                    }
                    placeholder="Begin your story…"
                    style={{
                      ...styles.textarea,
                      fontFamily: bodyFont,
                      fontSize: 16,
                      lineHeight: 1.85,
                      minHeight: "60vh",
                      color: T.text,
                    }}
                  />
                </div>
              </div>
            )}

            {/* ── Dashboard ──────────────────────────────────── */}
            {panel === "dashboard" && (
              <div
                className="panel-fade"
                style={{ padding: "28px 32px", maxWidth: 760 }}
              >
                <h2
                  style={{
                    fontFamily: headingFont,
                    fontSize: 22,
                    marginBottom: 4,
                    color: T.text,
                    fontWeight: 700,
                  }}
                >
                  {novel.title}
                </h2>
                <p
                  style={{
                    fontSize: 13,
                    color: T.textMuted,
                    marginBottom: 24,
                    fontFamily: monoFont,
                  }}
                >
                  by {novel.author} · {novel.genre}
                </p>

                {/* Stats cards */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                    gap: 14,
                    marginBottom: 28,
                  }}
                >
                  {[
                    {
                      label: "Total Words",
                      value: totalWords.toLocaleString(),
                      icon: "edit",
                    },
                    {
                      label: "Chapters",
                      value: novel.chapters.length,
                      icon: "book",
                    },
                    {
                      label: "Progress",
                      value: `${novelProgress}%`,
                      icon: "target",
                    },
                    {
                      label: "Avg/Chapter",
                      value: novel.chapters.length
                        ? Math.round(
                            totalWords / novel.chapters.length
                          ).toLocaleString()
                        : "—",
                      icon: "bars",
                    },
                    {
                      label: "Est. Read",
                      value: `${readingTime(
                        novel.chapters.map((c) => c.content).join(" ")
                      )} min`,
                      icon: "clock",
                    },
                    {
                      label: "Characters",
                      value: novel.characters.length,
                      icon: "user",
                    },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      style={{
                        background: T.card,
                        border: `1px solid ${T.border}`,
                        borderRadius: 10,
                        padding: "16px 18px",
                      }}
                    >
                      <div
                        style={{
                          color: T.accent,
                          marginBottom: 8,
                          opacity: 0.9,
                        }}
                      >
                        <Icon name={stat.icon} size={16} />
                      </div>
                      <div
                        style={{
                          fontFamily: monoFont,
                          fontSize: 22,
                          fontWeight: 700,
                          color: T.text,
                          lineHeight: 1,
                        }}
                      >
                        {stat.value}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: T.textMuted,
                          marginTop: 4,
                        }}
                      >
                        {stat.label}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Chapter breakdown */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    borderRadius: 10,
                    padding: "18px 20px",
                    marginBottom: 20,
                  }}
                >
                  <div
                    style={{
                      fontFamily: headingFont,
                      fontWeight: 600,
                      fontSize: 14,
                      marginBottom: 14,
                      color: T.text,
                    }}
                  >
                    Chapter Progress
                  </div>
                  {novel.chapters.map((ch) => {
                    const wc = wordCount(ch.content);
                    const pct = Math.min(
                      100,
                      Math.round((wc / Math.max(ch.wordGoal, 1)) * 100)
                    );
                    return (
                      <div key={ch.id} style={{ marginBottom: 12 }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 4,
                          }}
                        >
                          <span
                            style={{ fontSize: 13, color: T.text }}
                          >
                            {ch.title}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              color: T.textMuted,
                              fontFamily: monoFont,
                            }}
                          >
                            {wc.toLocaleString()} / {ch.wordGoal.toLocaleString()}w
                          </span>
                        </div>
                        <div
                          style={{
                            height: 4,
                            background: T.border,
                            borderRadius: 2,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              height: "100%",
                              width: `${pct}%`,
                              background: T.accent,
                              borderRadius: 2,
                              transition: "width 0.5s ease",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Writing goal */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    borderRadius: 10,
                    padding: "18px 20px",
                  }}
                >
                  <div
                    style={{
                      fontFamily: headingFont,
                      fontWeight: 600,
                      fontSize: 14,
                      marginBottom: 14,
                      color: T.text,
                    }}
                  >
                    Novel Goal
                  </div>
                  <div
                    style={{ display: "flex", gap: 16, alignItems: "center" }}
                  >
                    <ProgressRing
                      value={totalWords}
                      max={novel.writingGoal.total}
                      size={64}
                      color={T.accent}
                      trackColor={T.border}
                      labelColor={T.textMuted}
                    />
                    <div>
                      <div
                        style={{
                          fontFamily: monoFont,
                          fontSize: 18,
                          color: T.text,
                          fontWeight: 700,
                        }}
                      >
                        {totalWords.toLocaleString()} /{" "}
                        {novel.writingGoal.total.toLocaleString()}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: T.textMuted,
                          marginTop: 2,
                        }}
                      >
                        {(
                          novel.writingGoal.total - totalWords
                        ).toLocaleString()}{" "}
                        words remaining
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Characters ─────────────────────────────────── */}
            {panel === "characters" && (
              <div
                className="panel-fade"
                style={{ padding: "28px 32px", maxWidth: 760 }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 20,
                  }}
                >
                  <h2
                    style={{
                      fontFamily: headingFont,
                      fontSize: 20,
                      color: T.text,
                      fontWeight: 700,
                    }}
                  >
                    Characters
                  </h2>
                  <button
                    style={styles.accentBtn}
                    onClick={addCharacter}
                  >
                    <Icon name="plus" size={14} /> New Character
                  </button>
                </div>
                {novel.characters.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "48px 0",
                      color: T.textMuted,
                    }}
                  >
                    <Icon name="user" size={36} />
                    <p style={{ marginTop: 12, fontSize: 14 }}>
                      No characters yet. Add your first one!
                    </p>
                  </div>
                ) : (
                  novel.characters.map((char) => (
                    <div
                      key={char.id}
                      style={{
                        background: T.card,
                        border: `1px solid ${T.border}`,
                        borderRadius: 10,
                        padding: "18px 20px",
                        marginBottom: 14,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          gap: 12,
                          marginBottom: 12,
                        }}
                      >
                        <input
                          value={char.name}
                          onChange={(e) =>
                            updateCharacter(char.id, "name", e.target.value)
                          }
                          placeholder="Character Name"
                          style={{
                            ...styles.input,
                            fontFamily: headingFont,
                            fontSize: 15,
                            fontWeight: 600,
                          }}
                        />
                        <select
                          value={char.role}
                          onChange={(e) =>
                            updateCharacter(char.id, "role", e.target.value)
                          }
                          style={{
                            ...styles.input,
                            width: 130,
                            fontSize: 12,
                          }}
                        >
                          {[
                            "Protagonist",
                            "Antagonist",
                            "Supporting",
                            "Minor",
                          ].map((r) => (
                            <option key={r}>{r}</option>
                          ))}
                        </select>
                        <button
                          style={styles.iconBtn}
                          className="hover-danger"
                          onClick={() => deleteCharacter(char.id)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                      <textarea
                        value={char.description}
                        onChange={(e) =>
                          updateCharacter(
                            char.id,
                            "description",
                            e.target.value
                          )
                        }
                        placeholder="Physical description, personality…"
                        rows={2}
                        style={{
                          ...styles.input,
                          resize: "vertical",
                          marginBottom: 8,
                          lineHeight: 1.6,
                        }}
                      />
                      <textarea
                        value={char.notes}
                        onChange={(e) =>
                          updateCharacter(char.id, "notes", e.target.value)
                        }
                        placeholder="Backstory, motivations, arc…"
                        rows={2}
                        style={{
                          ...styles.input,
                          resize: "vertical",
                          lineHeight: 1.6,
                        }}
                      />
                    </div>
                  ))
                )}
              </div>
            )}

            {/* ── Plot Notes ────────────────────────────────── */}
            {panel === "notes" && (
              <div
                className="panel-fade"
                style={{ padding: "28px 32px", maxWidth: 760 }}
              >
                <h2
                  style={{
                    fontFamily: headingFont,
                    fontSize: 20,
                    marginBottom: 6,
                    color: T.text,
                    fontWeight: 700,
                  }}
                >
                  Plot Notes
                </h2>
                <p
                  style={{
                    fontSize: 13,
                    color: T.textMuted,
                    marginBottom: 18,
                  }}
                >
                  Brainstorm, outline, world-build. These notes are private to
                  this novel.
                </p>
                <textarea
                  value={novel.synopsis || ""}
                  onChange={(e) =>
                    setNovel((n) => ({ ...n, synopsis: e.target.value }))
                  }
                  placeholder="Story synopsis, themes, plot arcs, world rules…"
                  style={{
                    ...styles.input,
                    minHeight: 480,
                    resize: "vertical",
                    fontSize: 15,
                    lineHeight: 1.8,
                    padding: "16px",
                  }}
                />
              </div>
            )}

            {/* ── Settings ─────────────────────────────────── */}
            {panel === "settings" && (
              <div
                className="panel-fade"
                style={{ padding: "28px 32px", maxWidth: 620 }}
              >
                <h2
                  style={{
                    fontFamily: headingFont,
                    fontSize: 20,
                    marginBottom: 22,
                    color: T.text,
                    fontWeight: 700,
                  }}
                >
                  Settings
                </h2>

                {/* Novel info */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    borderRadius: 10,
                    padding: "20px",
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontFamily: headingFont,
                      fontWeight: 600,
                      marginBottom: 14,
                      color: T.text,
                    }}
                  >
                    Novel Info
                  </div>
                  {[
                    { label: "Title", field: "title" },
                    { label: "Author", field: "author" },
                    { label: "Genre", field: "genre" },
                  ].map(({ label, field }) => (
                    <div key={field} style={{ marginBottom: 10 }}>
                      <label
                        style={{
                          fontSize: 12,
                          color: T.textMuted,
                          display: "block",
                          marginBottom: 4,
                        }}
                      >
                        {label}
                      </label>
                      <input
                        value={novel[field] || ""}
                        onChange={(e) =>
                          setNovel((n) => ({ ...n, [field]: e.target.value }))
                        }
                        style={styles.input}
                      />
                    </div>
                  ))}
                  <div style={{ marginBottom: 10 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      Daily Word Goal
                    </label>
                    <input
                      type="number"
                      value={novel.writingGoal.daily}
                      onChange={(e) =>
                        setNovel((n) => ({
                          ...n,
                          writingGoal: {
                            ...n.writingGoal,
                            daily: +e.target.value,
                          },
                        }))
                      }
                      style={styles.input}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      Novel Word Goal
                    </label>
                    <input
                      type="number"
                      value={novel.writingGoal.total}
                      onChange={(e) =>
                        setNovel((n) => ({
                          ...n,
                          writingGoal: {
                            ...n.writingGoal,
                            total: +e.target.value,
                          },
                        }))
                      }
                      style={styles.input}
                    />
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 8,
                      }}
                    >
                      Coverpage Image
                    </label>
                    <label
                      style={{
                        ...styles.btn(true),
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        cursor: "pointer",
                      }}
                    >
                      <Icon name="edit" size={14} />
                      {novel.cover ? "Change Coverpage Image" : "Set Coverpage Image"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => updateCoverFromFile(e.target.files?.[0])}
                        style={{ display: "none" }}
                      />
                    </label>
                  </div>
                </div>

                {/* Export */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    borderRadius: 10,
                    padding: "20px",
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontFamily: headingFont,
                      fontWeight: 600,
                      marginBottom: 14,
                      color: T.text,
                    }}
                  >
                    Export
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      PDF Trim Size
                    </label>
                    <select
                      value={novel.exportSettings?.trimSize || "6x9"}
                      onChange={(e) =>
                        setNovel((n) => ({
                          ...n,
                          exportSettings: {
                            ...(n.exportSettings || {}),
                            trimSize: e.target.value,
                          },
                        }))
                      }
                      style={styles.input}
                    >
                      {Object.entries(BOOK_SIZES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {["pdf", "txt", "md"].map((fmt) => (
                      <button
                        key={fmt}
                        style={{ ...styles.accentBtn, fontSize: 12 }}
                        onClick={() => exportNovel(fmt)}
                      >
                        <Icon name="download" size={13} />{" "}
                        {fmt.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Appearance */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    borderRadius: 10,
                    padding: "20px",
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontFamily: headingFont,
                      fontWeight: 600,
                      marginBottom: 14,
                      color: T.text,
                    }}
                  >
                    Appearance
                  </div>
                  <div style={{ marginBottom: 12 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 6,
                      }}
                    >
                      Accent Color
                    </label>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {[
                        "#7c9ef8",
                        "#a78bfa",
                        "#34d399",
                        "#f59e0b",
                        "#f87171",
                        "#38bdf8",
                      ].map((c) => (
                        <div
                          key={c}
                          onClick={() =>
                            setNovel((n) => ({
                              ...n,
                              theme: { ...(n.theme || {}), accent: c },
                            }))
                          }
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: "50%",
                            background: c,
                            cursor: "pointer",
                            border:
                              accentColor === c
                                ? `3px solid ${T.text}`
                                : `2px solid transparent`,
                            transition: "border 0.15s",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                  {[
                    { label: "Dark Mode", value: darkMode, setter: setDarkMode },
                    {
                      label: "Show Toolbar",
                      value: showToolbar,
                      setter: setShowToolbar,
                    },
                    {
                      label: "Typewriter Mode",
                      value: typewriterMode,
                      setter: setTypewriterMode,
                    },
                  ].map((pref) => (
                    <div
                      key={pref.label}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 12,
                      }}
                    >
                      <span style={{ fontSize: 14, color: T.text }}>
                        {pref.label}
                      </span>
                      <div
                        onClick={() => pref.setter(!pref.value)}
                        style={{
                          width: 44,
                          height: 24,
                          borderRadius: 12,
                          background: pref.value ? T.accent : T.border,
                          cursor: "pointer",
                          position: "relative",
                          transition: "background 0.2s",
                          flexShrink: 0,
                        }}
                      >
                        <div
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: "50%",
                            background: "#fff",
                            position: "absolute",
                            top: 3,
                            left: pref.value ? 23 : 3,
                            transition: "left 0.2s",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* AI config */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    borderRadius: 10,
                    padding: "20px",
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontFamily: headingFont,
                      fontWeight: 600,
                      marginBottom: 14,
                      color: T.text,
                    }}
                  >
                    AI Assistant
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      Provider
                    </label>
                    <select
                      value={aiConfig.provider}
                      onChange={(e) =>
                        setAiConfig((c) => ({ ...c, provider: e.target.value }))
                      }
                      style={styles.input}
                    >
                      <option value="openai-compatible">
                        OpenAI / Compatible
                      </option>
                      <option value="anthropic">Anthropic</option>
                      <option value="gemini">Google Gemini</option>
                    </select>
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      API Key
                    </label>
                    <input
                      type="password"
                      value={aiConfig.apiKey}
                      onChange={(e) =>
                        setAiConfig((c) => ({ ...c, apiKey: e.target.value }))
                      }
                      placeholder="sk-… / key-… / AIza…"
                      style={styles.input}
                    />
                  </div>
                  <div style={{ marginBottom: 10 }}>
                    <label
                      style={{
                        fontSize: 12,
                        color: T.textMuted,
                        display: "block",
                        marginBottom: 4,
                      }}
                    >
                      Model
                    </label>
                    <input
                      value={aiConfig.model}
                      onChange={(e) =>
                        setAiConfig((c) => ({ ...c, model: e.target.value }))
                      }
                      placeholder="gpt-4.1-mini"
                      style={styles.input}
                    />
                  </div>
                  {aiConfig.provider === "openai-compatible" && (
                    <div style={{ marginBottom: 10 }}>
                      <label
                        style={{
                          fontSize: 12,
                          color: T.textMuted,
                          display: "block",
                          marginBottom: 4,
                        }}
                      >
                        Base URL
                      </label>
                      <input
                        value={aiConfig.baseUrl}
                        onChange={(e) =>
                          setAiConfig((c) => ({
                            ...c,
                            baseUrl: e.target.value,
                          }))
                        }
                        placeholder="https://api.openai.com/v1"
                        style={styles.input}
                      />
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: 11,
                      color: T.textMuted,
                      marginTop: 6,
                    }}
                  >
                    API keys are stored in your private cloud (Firebase) — not
                    shared.
                  </div>
                </div>

                {/* Danger zone */}
                <div
                  style={{
                    background: T.card,
                    border: `1px solid #ef444433`,
                    borderRadius: 10,
                    padding: "16px 20px",
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontFamily: headingFont,
                      fontWeight: 600,
                      marginBottom: 10,
                      color: "#ef4444",
                    }}
                  >
                    Danger Zone
                  </div>
                  <button
                    style={{
                      ...styles.btn(false),
                      color: "#ef4444",
                      fontSize: 13,
                      border: `1px solid #ef444433`,
                    }}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Reset this novel? This cannot be undone."
                        )
                      ) {
                        const reset = makeDefaultNovel(
                          novel.title || "Untitled Novel"
                        );
                        setNovel(reset);
                        setActiveChapterId(reset.chapters[0].id);
                        notify("Novel reset");
                      }
                    }}
                  >
                    <Icon name="trash" size={14} /> Reset Novel Data
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Focus mode exit */}
          {focusMode && (
            <button
              style={{
                position: "fixed",
                top: 16,
                right: 16,
                zIndex: 200,
                ...styles.iconBtn,
                background: T.card,
                border: `1px solid ${T.border}`,
              }}
              onClick={() => setFocusMode(false)}
              title="Exit focus mode"
            >
              <Icon name="minimize" size={16} />
            </button>
          )}
        </div>

        {/* ── AI Assistant Panel ────────────────────────────── */}
        {showAiPanel && (
          <div
            style={{
              position: "fixed",
              top: 52,
              right: 0,
              bottom: 0,
              width: 360,
              background: T.sidebar,
              borderLeft: `1px solid ${T.border}`,
              display: "flex",
              flexDirection: "column",
              zIndex: 40,
              animation: "slideIn 0.25s ease",
            }}
          >
            <div
              style={{
                padding: "16px 16px 12px",
                borderBottom: `1px solid ${T.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ color: T.accent }}>
                  <Icon name="flash" size={16} />
                </div>
                <span
                  style={{
                    fontFamily: headingFont,
                    fontWeight: 600,
                    fontSize: 15,
                    color: T.text,
                  }}
                >
                  AI Writing Assistant
                </span>
              </div>
              <button
                style={styles.iconBtn}
                className="hover-accent"
                onClick={() => setShowAiPanel(false)}
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
              <p
                style={{
                  fontSize: 12,
                  color: T.textMuted,
                  lineHeight: 1.6,
                  marginBottom: 16,
                }}
              >
                AI assistance via {aiProviderLabel}.{" "}
                {aiReady
                  ? "Works with your current chapter's content."
                  : "Add your API key in Settings to enable."}
              </p>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 8,
                  marginBottom: 16,
                }}
              >
                {[
                  {
                    type: "continue",
                    label: "Continue Story",
                    icon: "chevronRight",
                  },
                  { type: "suggest", label: "Plot Ideas", icon: "star" },
                  { type: "improve", label: "Improve Prose", icon: "edit" },
                ].map((a) => (
                  <button
                    key={a.type}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 6,
                      padding: "12px 8px",
                      borderRadius: 8,
                      border: `1px solid ${T.border}`,
                      background: T.card,
                      color: T.textMuted,
                      cursor: "pointer",
                      fontSize: 12,
                      fontFamily: bodyFont,
                      transition: "all 0.15s",
                      gridColumn:
                        a.type === "improve" ? "span 2" : "span 1",
                    }}
                    className="hover-accent"
                    onClick={() => callAI(a.type)}
                    disabled={aiLoading || !aiReady}
                  >
                    <Icon name={a.icon} size={16} />
                    {a.label}
                  </button>
                ))}
              </div>

              <div style={{ marginBottom: 16 }}>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Custom prompt…"
                  rows={3}
                  style={{
                    ...styles.input,
                    resize: "vertical",
                    fontSize: 13,
                    lineHeight: 1.6,
                  }}
                />
                <button
                  style={{
                    ...styles.accentBtn,
                    width: "100%",
                    justifyContent: "center",
                    marginTop: 8,
                  }}
                  onClick={() => callAI("custom")}
                  disabled={
                    aiLoading || !aiPrompt.trim() || !aiReady
                  }
                >
                  {aiLoading ? (
                    <span className="ai-typing">Generating…</span>
                  ) : (
                    <>
                      <Icon name="flash" size={14} /> Generate
                    </>
                  )}
                </button>
              </div>

              {aiSuggestion && !aiLoading && (
                <div
                  style={{
                    background: T.card,
                    border: `1px solid ${T.accent}44`,
                    borderRadius: 8,
                    padding: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: T.accent,
                      fontFamily: monoFont,
                      textTransform: "uppercase",
                      letterSpacing: "0.1em",
                      marginBottom: 10,
                    }}
                  >
                    AI Suggestion
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: T.text,
                      lineHeight: 1.7,
                      maxHeight: 300,
                      overflow: "auto",
                      whiteSpace: "pre-wrap",
                      fontFamily: bodyFont,
                    }}
                  >
                    {aiSuggestion}
                  </div>
                  <div
                    style={{ display: "flex", gap: 8, marginTop: 12 }}
                  >
                    <button
                      style={styles.accentBtn}
                      onClick={insertAiText}
                    >
                      <Icon name="plus" size={13} /> Insert
                    </button>
                    <button
                      style={{ ...styles.btn(false), fontSize: 12 }}
                      className="hover-accent"
                      onClick={() => {
                        navigator.clipboard.writeText(aiSuggestion);
                        notify("Copied to clipboard");
                      }}
                    >
                      <Icon name="copy" size={13} /> Copy
                    </button>
                    <button
                      style={{ ...styles.btn(false), fontSize: 12 }}
                      className="hover-danger"
                      onClick={() => setAiSuggestion("")}
                    >
                      <Icon name="x" size={13} /> Discard
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
