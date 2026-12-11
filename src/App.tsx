import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Phone,
  BellRing,
  Plus,
  Pencil,
  Trash2,
  Clock,
  History,
  ShieldCheck,
  Smartphone,
  WifiOff,
  Play,
} from "lucide-react";
import type {
  ActiveCallConfig,
  AlarmSchedule,
  CallPhase,
  DayCode,
  PersonaId,
  AndroidPermissionsState,
  UserProfileId,
  VoiceName,
  WakeupSessionRecord,
} from "./types";
import {
  DIFFICULTY_OPTIONS,
  INITIAL_HISTORY,
  INITIAL_SCHEDULES,
  PERSONA_OPTIONS,
  VOICE_OPTIONS,
} from "./data/presets";
import {
  USER_PROFILE_OPTIONS,
  getQuestionsForProfile,
  getTodayQuestions,
  selectQuestionsForCall,
  selectTodayQuestionsForCall,
} from "./data/questionBank";
import {
  formatDaysSummary,
  formatTimeHHMM,
  formatTimeHHMMSS,
  getFailSafeTimeLabel,
  getNextScheduledAlarm,
} from "./utils/scheduleUtils";
import { ScheduleModal } from "./components/ScheduleModal";
import { CallExperienceOverlay } from "./components/CallExperienceOverlay";
import { HistoryView } from "./components/HistoryView";
import { AndroidPermissionsView } from "./components/AndroidPermissionsView";
import { AndroidPlanView } from "./components/AndroidPlanView";

type ActiveTab = "schedule" | "history" | "permissions" | "android_plan";

const STORAGE_KEYS = {
  schedules: "zora_schedules_v1",
  history: "zora_history_v1",
  checklist: "zora_android_perms_v1",
  customQuestions: "zora_custom_questions_v1",
  customTodayQuestions: "zora_custom_today_questions_v1",
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("schedule");
  const [now, setNow] = useState<Date>(() => new Date());

  const [schedules, setSchedules] = useState<AlarmSchedule[]>(() =>
    loadJson(STORAGE_KEYS.schedules, INITIAL_SCHEDULES)
  );
  const [history, setHistory] = useState<WakeupSessionRecord[]>(() =>
    loadJson(STORAGE_KEYS.history, INITIAL_HISTORY)
  );
  const [checklist, setChecklist] = useState<AndroidPermissionsState>(() =>
    loadJson(STORAGE_KEYS.checklist, {
      exactAlarmGranted: false,
      fullScreenIntentGranted: false,
      batteryUnrestricted: false,
      microphoneGranted: false,
      testCallCompleted: false,
    })
  );
  const [customQuestions, setCustomQuestions] = useState<string[]>(() =>
    loadJson(STORAGE_KEYS.customQuestions, [])
  );
  const [customTodayQuestions, setCustomTodayQuestions] = useState<string[]>(
    () => loadJson(STORAGE_KEYS.customTodayQuestions, [])
  );
  const [questionBankTab, setQuestionBankTab] = useState<"yesterday" | "today">(
    "yesterday"
  );
  const [newQuestionInput, setNewQuestionInput] = useState("");
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  // Schedule modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<AlarmSchedule | null>(
    null
  );

  // Call overlay state
  const [callPhase, setCallPhase] = useState<CallPhase>("idle");
  const [activeCallConfig, setActiveCallConfig] =
    useState<ActiveCallConfig | null>(null);
  const [countdownSeconds, setCountdownSeconds] = useState(10);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.schedules, JSON.stringify(schedules));
    } catch {
      // ignore quota
    }
  }, [schedules]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history));
    } catch {
      // ignore quota
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.checklist, JSON.stringify(checklist));
    } catch {
      // ignore quota
    }
  }, [checklist]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.customQuestions,
        JSON.stringify(customQuestions)
      );
    } catch {
      // ignore quota
    }
  }, [customQuestions]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.customTodayQuestions,
        JSON.stringify(customTodayQuestions)
      );
    } catch {
      // ignore quota
    }
  }, [customTodayQuestions]);

  // Primary active schedule used as default profile for quick-edit & instant tests
  const primarySchedule = useMemo(() => {
    return schedules.find((s) => s.enabled) ?? schedules[0] ?? null;
  }, [schedules]);

  const nextAlarm = useMemo(
    () => getNextScheduledAlarm(schedules, now),
    [schedules, now]
  );

  // Live 1-second clock + real scheduled VoIP alarm trigger
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = new Date();
      setNow(current);

      if (callPhase !== "idle") return;

      const hhmm = formatTimeHHMM(current);
      const dayCode = current.getDay() as DayCode;
      const triggerKey = `${current.toDateString()} ${hhmm}`;

      const match = schedules.find((s) => {
        if (!s.enabled) return false;
        if (s.time !== hhmm) return false;
        if (s.lastTriggeredKey === triggerKey) return false;
        return s.days.length === 0 || s.days.includes(dayCode);
      });

      if (match) {
        setSchedules((prev) =>
          prev.map((s) =>
            s.id === match.id
              ? {
                  ...s,
                  lastTriggeredKey: triggerKey,
                  enabled: s.days.length === 0 ? false : s.enabled,
                }
              : s
          )
        );
        const matchProfile: UserProfileId = match.userProfile ?? "employed";
        setActiveCallConfig({
          mode: "scheduled",
          scheduleId: match.id,
          scheduleLabel: match.label,
          persona: match.persona,
          voice: match.voice,
          difficulty: match.difficulty,
          userProfile: matchProfile,
          yesterdayQuestions: selectQuestionsForCall(
            matchProfile,
            customQuestions
          ),
          todayQuestions: selectTodayQuestionsForCall(customTodayQuestions),
          morningContext: match.morningContext,
          callbackAttempt: 0,
        });
        setCallPhase("incoming");
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [callPhase, customQuestions, customTodayQuestions, schedules]);

  // 10-second simulated call countdown
  useEffect(() => {
    if (callPhase !== "countdown") return;
    if (countdownSeconds <= 0) {
      setCallPhase("incoming");
      return;
    }
    const id = window.setTimeout(
      () => setCountdownSeconds((c) => c - 1),
      1000
    );
    return () => window.clearTimeout(id);
  }, [callPhase, countdownSeconds]);

  const startOnDemandCall = useCallback(() => {
    const source = primarySchedule;
    const profile: UserProfileId = source?.userProfile ?? "employed";
    setActiveCallConfig({
      mode: "on_demand",
      scheduleId: source?.id,
      scheduleLabel: "Poziv na zahtjev — Dnevni plan",
      persona: source?.persona ?? "coach",
      voice: source?.voice ?? "Zephyr",
      difficulty: source?.difficulty ?? "easy",
      userProfile: profile,
      yesterdayQuestions: selectQuestionsForCall(profile, customQuestions),
      todayQuestions: selectTodayQuestionsForCall(customTodayQuestions),
      morningContext:
        source?.morningContext ??
        "Pregled ključnih prioriteta i fokusa za današnji dan.",
      callbackAttempt: 0,
    });
    setCallPhase("connecting");
  }, [customQuestions, customTodayQuestions, primarySchedule]);

  const startSimulatedMorningCall = useCallback(
    (schedule?: AlarmSchedule | null) => {
      const source = schedule ?? primarySchedule;
      const profile: UserProfileId = source?.userProfile ?? "employed";
      setActiveCallConfig({
        mode: "simulated",
        scheduleId: source?.id,
        scheduleLabel: source?.label ?? "Testno jutarnje buđenje",
        persona: source?.persona ?? "coach",
        voice: source?.voice ?? "Zephyr",
        difficulty: source?.difficulty ?? "medium",
        userProfile: profile,
        yesterdayQuestions: selectQuestionsForCall(profile, customQuestions),
        todayQuestions: selectTodayQuestionsForCall(customTodayQuestions),
        morningContext:
          source?.morningContext ??
          "Provjeri zbog koje se obveze budim ili s kime se trebam naći.",
        callbackAttempt: 0,
      });
      setCountdownSeconds(10);
      setCallPhase("countdown");
    },
    [customQuestions, customTodayQuestions, primarySchedule]
  );

  const startOfflineFailSafeTest = useCallback(() => {
    const source = primarySchedule;
    const profile: UserProfileId = source?.userProfile ?? "employed";
    setActiveCallConfig({
      mode: "simulated",
      scheduleId: source?.id,
      scheduleLabel: source?.label ?? "Offline rezerva (+45 s)",
      persona: source?.persona ?? "coach",
      voice: source?.voice ?? "Zephyr",
      difficulty: source?.difficulty ?? "medium",
      userProfile: profile,
      yesterdayQuestions: selectQuestionsForCall(profile, customQuestions),
      todayQuestions: selectTodayQuestionsForCall(customTodayQuestions),
      morningContext: source?.morningContext ?? "",
      callbackAttempt: 0,
    });
    setCallPhase("offline_failsafe");
  }, [customQuestions, customTodayQuestions, primarySchedule]);

  const handleTriggerCallback = useCallback((nextAttempt: number) => {
    setActiveCallConfig((prev) =>
      prev ? { ...prev, callbackAttempt: nextAttempt } : prev
    );
    setCallPhase("incoming");
  }, []);

  const handleSaveSchedule = (saved: AlarmSchedule) => {
    setSchedules((prev) => {
      const exists = prev.some((s) => s.id === saved.id);
      const updated = exists
        ? prev.map((s) => (s.id === saved.id ? saved : s))
        : [...prev, saved];
      return updated.sort((a, b) => a.time.localeCompare(b.time));
    });
    setModalOpen(false);
    setEditingSchedule(null);
  };

  const handleToggleSchedule = (id: string) => {
    setSchedules((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
    );
  };

  const handleDeleteSchedule = (id: string) => {
    setSchedules((prev) => prev.filter((s) => s.id !== id));
  };

  const handleQuickUpdatePrimary = (
    patch: Partial<
      Pick<
        AlarmSchedule,
        "persona" | "voice" | "morningContext" | "userProfile"
      >
    >
  ) => {
    if (!primarySchedule) return;
    setSchedules((prev) =>
      prev.map((s) => (s.id === primarySchedule.id ? { ...s, ...patch } : s))
    );
  };

  const handleAddCustomQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newQuestionInput.trim();
    if (!cleaned) return;
    if (questionBankTab === "today") {
      setCustomTodayQuestions((prev) => [cleaned, ...prev]);
    } else {
      setCustomQuestions((prev) => [cleaned, ...prev]);
    }
    setNewQuestionInput("");
  };

  const handleRemoveCustomQuestion = (idx: number) => {
    if (questionBankTab === "today") {
      setCustomTodayQuestions((prev) => prev.filter((_, i) => i !== idx));
    } else {
      setCustomQuestions((prev) => prev.filter((_, i) => i !== idx));
    }
  };

  const handleCompleteSession = useCallback((record: WakeupSessionRecord) => {
    setHistory((prev) => [record, ...prev]);
  }, []);

  const handleTestCompleted = useCallback(() => {
    setChecklist((prev) =>
      prev.testCallCompleted ? prev : { ...prev, testCallCompleted: true }
    );
  }, []);

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: "schedule", label: "Raspored", icon: <Clock className="h-5 w-5" /> },
    { id: "history", label: "Povijest", icon: <History className="h-5 w-5" /> },
    {
      id: "permissions",
      label: "Dozvole",
      icon: <ShieldCheck className="h-5 w-5" />,
    },
    {
      id: "android_plan",
      label: "Android Plan",
      icon: <Smartphone className="h-5 w-5" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 pb-24 md:pb-12">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("schedule")}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Zora
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav
            aria-label="Glavna navigacija"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? "text-slate-900 border-[#D95D24]"
                      : "text-slate-500 border-transparent hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <button
            type="button"
            onClick={startOnDemandCall}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>Nazovi odmah</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-6xl mx-auto px-5 sm:px-6 py-7 sm:py-10">
        {activeTab === "schedule" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT PRIMARY COLUMN (7 cols) */}
            <div className="lg:col-span-7 space-y-8">
              {/* Dominant Focal Anchor: Next Wake-Up & Instant VoIP Triggers */}
              <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-slate-200 pb-5">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      AI Partner za jutarnju odgovornost
                    </p>
                    <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
                      {nextAlarm
                        ? `Sljedeći poziv u ${nextAlarm.schedule.time}`
                        : "Nema aktivnog rasporeda"}
                    </h1>
                  </div>
                  <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900">
                    {formatTimeHHMMSS(now)}
                  </div>
                </div>

                {nextAlarm ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-slate-600">
                      <span className="font-medium text-slate-900">
                        {nextAlarm.dayLabel} ({nextAlarm.countdownText})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{nextAlarm.schedule.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        Offline rezerva u {nextAlarm.failSafeTime}
                      </span>
                    </div>
                    {nextAlarm.schedule.morningContext && (
                      <p className="text-sm text-slate-700 leading-relaxed">
                        „{nextAlarm.schedule.morningContext}”
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-slate-600">
                    Uključi postojeći raspored ili dodaj novo jutarnje vrijeme kako bi Zora zakazala VoIP poziv i lokalnu rezervu.
                  </p>
                )}

                {/* Primary Functional VoIP CTAs */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => startSimulatedMorningCall(nextAlarm?.schedule)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#D95D24] hover:bg-[#C24F1B] text-white text-sm font-medium transition-colors whitespace-nowrap min-h-[46px] cursor-pointer"
                  >
                    <BellRing className="h-4 w-4" />
                    <span>Simuliraj jutarnji poziv za 10 s</span>
                  </button>

                  <button
                    type="button"
                    onClick={startOnDemandCall}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors whitespace-nowrap min-h-[46px] cursor-pointer"
                  >
                    <Phone className="h-4 w-4" />
                    <span>Nazovi AI asistenta odmah</span>
                  </button>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 border-t border-slate-100">
                  <span>
                    Dolazni Full-Screen poziv zaključan je dok AI ne pozove{" "}
                    <code className="font-mono text-slate-700">
                      end_wakeup_call()
                    </code>
                  </span>
                  <button
                    type="button"
                    onClick={startOfflineFailSafeTest}
                    className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-950 font-medium underline underline-offset-4 cursor-pointer py-1"
                  >
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>Testiraj Offline rezervu (+45 s)</span>
                  </button>
                </div>
              </section>

              {/* Alarm Schedules List */}
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Rasporedi buđenja
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSchedule(null);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-900 transition-colors whitespace-nowrap min-h-[40px] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Novi raspored</span>
                  </button>
                </div>

                {schedules.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                    <p className="text-sm text-slate-600">
                      Još nemaš dodanih termina za jutarnji VoIP poziv.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSchedule(null);
                        setModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium min-h-[40px]"
                    >
                      Dodaj prvi raspored
                    </button>
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
                    {schedules.map((sched) => {
                      const personaName =
                        PERSONA_OPTIONS.find((p) => p.id === sched.persona)
                          ?.name ?? sched.persona;
                      const diffLabel =
                        DIFFICULTY_OPTIONS.find((d) => d.id === sched.difficulty)
                          ?.label ?? sched.difficulty;

                      return (
                        <div
                          key={sched.id}
                          className={`p-5 sm:p-6 transition-opacity ${
                            sched.enabled ? "opacity-100" : "opacity-60"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex items-baseline gap-3">
                                <span className="font-mono text-3xl font-semibold tabular-nums text-slate-900">
                                  {sched.time}
                                </span>
                                <span className="text-sm font-semibold text-slate-800 truncate">
                                  {sched.label}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                                <span>{formatDaysSummary(sched.days)}</span>
                                <span aria-hidden="true">·</span>
                                <span>{personaName}</span>
                                <span aria-hidden="true">·</span>
                                <span>Glas {sched.voice}</span>
                                <span aria-hidden="true">·</span>
                                <span>Provjera: {diffLabel}</span>
                              </div>
                              {sched.morningContext && (
                                <p className="text-xs text-slate-600 line-clamp-2 pt-0.5 max-w-xl">
                                  {sched.morningContext}
                                </p>
                              )}
                            </div>

                            {/* Toggle Switch */}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={sched.enabled}
                              aria-label={`Uključi ili isključi raspored ${sched.label}`}
                              onClick={() => handleToggleSchedule(sched.id)}
                              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                sched.enabled ? "bg-[#D95D24]" : "bg-slate-300"
                              }`}
                            >
                              <span
                                className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                                  sched.enabled
                                    ? "translate-x-6"
                                    : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>

                          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-slate-400 tabular-nums">
                              Fail-Safe:{" "}
                              {getFailSafeTimeLabel(
                                sched.time,
                                sched.failSafeSeconds
                              )}{" "}
                              (+{sched.failSafeSeconds} s)
                            </span>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startSimulatedMorningCall(sched)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-[#D95D24] hover:bg-slate-50 transition-colors cursor-pointer"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>Testiraj</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSchedule(sched);
                                  setModalOpen(true);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Uredi</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSchedule(sched.id)}
                                aria-label={`Obriši raspored ${sched.label}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Obriši</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT COMPANION COLUMN (5 cols) */}
            <aside className="lg:col-span-5 space-y-6">
              {/* Quick Morning Context & Persona Card */}
              {primarySchedule && (
                <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Brza personalizacija asistenta
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Primjenjuje se na „{primarySchedule.label}” i pozive na zahtjev.
                    </p>
                  </div>

                  {/* Persona Selector */}
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-600">
                      Ton razgovora
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {PERSONA_OPTIONS.map((p) => {
                        const active = primarySchedule.persona === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              handleQuickUpdatePrimary({
                                persona: p.id as PersonaId,
                                voice: p.recommendedVoice,
                              })
                            }
                            className={`text-left px-3 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer min-h-[44px] ${
                              active
                                ? "border-[#D95D24] bg-[#D95D24]/6 text-slate-900 font-semibold"
                                : "border-slate-200 text-slate-600 hover:border-slate-300"
                            }`}
                          >
                            {p.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Voice Picker */}
                  <div className="space-y-2">
                    <label
                      htmlFor="quick-voice"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Gemini Live glas
                    </label>
                    <select
                      id="quick-voice"
                      value={primarySchedule.voice}
                      onChange={(e) =>
                        handleQuickUpdatePrimary({
                          voice: e.target.value as VoiceName,
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] min-h-[44px]"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} — {v.character}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* User Profile Selector */}
                  <div className="space-y-2">
                    <label
                      htmlFor="quick-profile"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Profil korisnika (baza pitanja o jučer)
                    </label>
                    <select
                      id="quick-profile"
                      value={primarySchedule.userProfile ?? "employed"}
                      onChange={(e) =>
                        handleQuickUpdatePrimary({
                          userProfile: e.target.value as UserProfileId,
                        })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] min-h-[44px]"
                    >
                      {USER_PROFILE_OPTIONS.map((prof) => (
                        <option key={prof.id} value={prof.id}>
                          {prof.label} — {prof.description}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Morning Context Quick Edit */}
                  <div className="space-y-2">
                    <label
                      htmlFor="quick-context"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Današnje obveze, lokacije i susreti
                    </label>
                    <textarea
                      id="quick-context"
                      rows={3}
                      value={primarySchedule.morningContext}
                      onChange={(e) =>
                        handleQuickUpdatePrimary({
                          morningContext: e.target.value,
                        })
                      }
                      placeholder="Što te danas čeka, gdje moraš biti i s kim se vidiš..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] resize-none"
                    />
                  </div>
                </section>
              )}

              {/* Question Bank Preview & Custom Additions (Yesterday + Current Day) */}
              <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Baza pitanja za buđenje
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {questionBankTab === "yesterday" ? (
                        <>
                          Profil:{" "}
                          <span className="font-medium text-slate-800">
                            {USER_PROFILE_OPTIONS.find(
                              (p) =>
                                p.id ===
                                (primarySchedule?.userProfile ?? "employed")
                            )?.label ?? "Zaposlen"}
                          </span>
                        </>
                      ) : (
                        "Samo obveza buđenja i s kime se nalaziš"
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setQuestionBankTab("yesterday");
                        setShowAllQuestions(false);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        questionBankTab === "yesterday"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Jučer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuestionBankTab("today");
                        setShowAllQuestions(false);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        questionBankTab === "today"
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Tekući dan
                    </button>
                  </div>
                </div>

                {(() => {
                  const activeProfile: UserProfileId =
                    primarySchedule?.userProfile ?? "employed";
                  const fullPool =
                    questionBankTab === "today"
                      ? getTodayQuestions(customTodayQuestions)
                      : getQuestionsForProfile(activeProfile, customQuestions);
                  const customCount =
                    questionBankTab === "today"
                      ? customTodayQuestions.length
                      : customQuestions.length;
                  const visiblePool = showAllQuestions
                    ? fullPool
                    : fullPool.slice(0, 5);
                  return (
                    <div className="space-y-2.5">
                      <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {visiblePool.map((q, idx) => {
                          const isCustom = idx < customCount;
                          return (
                            <li
                              key={`${questionBankTab}-${idx}-${q.slice(0, 20)}`}
                              className="py-2 text-xs text-slate-700 leading-relaxed flex items-start justify-between gap-2"
                            >
                              <span>{q}</span>
                              {isCustom && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveCustomQuestion(idx)
                                  }
                                  className="text-[11px] text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                                >
                                  Ukloni
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>

                      {fullPool.length > 5 && (
                        <button
                          type="button"
                          onClick={() => setShowAllQuestions((v) => !v)}
                          className="text-xs font-medium text-[#D95D24] hover:text-[#B44A18] transition-colors cursor-pointer"
                        >
                          {showAllQuestions
                            ? "Prikaži manje"
                            : `Prikaži sva pitanja (${fullPool.length})`}
                        </button>
                      )}
                    </div>
                  );
                })()}

                <form
                  onSubmit={handleAddCustomQuestion}
                  className="pt-2 border-t border-slate-100 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newQuestionInput}
                    onChange={(e) => setNewQuestionInput(e.target.value)}
                    placeholder={
                      questionBankTab === "today"
                        ? "Dodaj pitanje o obvezi ili susretu danas..."
                        : "Dodaj vlastito pitanje o jučer..."
                    }
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-[#D95D24] min-h-[40px]"
                  />
                  <button
                    type="submit"
                    disabled={!newQuestionInput.trim()}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap min-h-[40px] cursor-pointer"
                  >
                    Dodaj
                  </button>
                </form>
              </section>

              {/* Active Escalation Protocol Summary */}
              <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-slate-900">
                  Sigurnosna eskalacija buđenja
                </h2>
                <ol className="space-y-3.5 text-sm text-slate-600">
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-xs font-semibold text-[#D95D24] mt-0.5 tabular-nums">
                      01.
                    </span>
                    <div>
                      <p className="font-medium text-slate-900">
                        Kognitivna aktivacija i provjera
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Poziv ostaje zaključan dok kroz prisjećanje jučerašnjeg dana i pregled današnjih obveza Zora ne potvrdi budnost alatom{" "}
                        <code className="font-mono">end_wakeup_call()</code>.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-xs font-semibold text-[#D95D24] mt-0.5 tabular-nums">
                      02.
                    </span>
                    <div>
                      <p className="font-medium text-slate-900">
                        Razina 1 — In-Call alarm (8 s tišine)
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Ubacuje glasan alarm u poziv. Detekcija glasa (VAD) pauzira zvuk na 3 s, a trajno ga gasi tek potvrda smislenog govora.
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="font-mono text-xs font-semibold text-[#D95D24] mt-0.5 tabular-nums">
                      03.
                    </span>
                    <div>
                      <p className="font-medium text-slate-900">
                        Razina 2 — Callback petlja (15 s ili 3 pokušaja)
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Zatvara poziv i za 2 sekunde pokreće novi Android Full-Screen poziv punom glasnoćom zvona.
                      </p>
                    </div>
                  </li>
                </ol>
              </section>
            </aside>
          </div>
        )}

        {activeTab === "history" && (
          <HistoryView
            records={history}
            onClearHistory={() => setHistory([])}
            onStartQuickCall={startOnDemandCall}
          />
        )}

        {activeTab === "permissions" && (
          <AndroidPermissionsView
            checklist={checklist}
            onUpdateChecklist={setChecklist}
            onRunSimulatedCall={() => startSimulatedMorningCall()}
            onRunOfflineFailSafe={startOfflineFailSafeTest}
          />
        )}

        {activeTab === "android_plan" && <AndroidPlanView />}
      </main>

      {/* Fixed Mobile Bottom Navigation Bar (Thumb Zone, compact height < 15%) */}
      <nav
        aria-label="Mobilna navigacija"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  active ? "text-[#D95D24]" : "text-slate-500"
                }`}
              >
                {item.icon}
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Schedule Create/Edit Modal */}
      {modalOpen && (
        <ScheduleModal
          initialSchedule={editingSchedule}
          onSave={handleSaveSchedule}
          onClose={() => {
            setModalOpen(false);
            setEditingSchedule(null);
          }}
        />
      )}

      {/* Full-Screen VoIP / Gemini Live Call Overlay */}
      <CallExperienceOverlay
        phase={callPhase}
        config={activeCallConfig}
        countdownSeconds={countdownSeconds}
        onPhaseChange={setCallPhase}
        onTriggerCallback={handleTriggerCallback}
        onCompleteSession={handleCompleteSession}
        onTestCompleted={handleTestCompleted}
        onDismiss={() => {
          setCallPhase("idle");
          setActiveCallConfig(null);
        }}
      />
    </div>
  );
}
