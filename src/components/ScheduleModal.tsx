import React, { useState } from "react";
import { X, Wand2, Loader2 } from "lucide-react";
import type {
  AlarmSchedule,
  DayCode,
  DifficultyLevel,
  PersonaId,
  UserProfileId,
  VoiceName,
} from "../types";
import {
  DAY_LABELS,
  DIFFICULTY_OPTIONS,
  PERSONA_OPTIONS,
  VOICE_OPTIONS,
} from "../data/presets";
import { USER_PROFILE_OPTIONS } from "../data/questionBank";

interface ScheduleModalProps {
  initialSchedule?: AlarmSchedule | null;
  onSave: (schedule: AlarmSchedule) => void;
  onClose: () => void;
}

export function ScheduleModal({
  initialSchedule,
  onSave,
  onClose,
}: ScheduleModalProps) {
  const [label, setLabel] = useState(
    initialSchedule?.label ?? "Jutarnji fokus"
  );
  const [time, setTime] = useState(initialSchedule?.time ?? "06:45");
  const [days, setDays] = useState<DayCode[]>(
    initialSchedule?.days ?? [1, 2, 3, 4, 5]
  );
  const [persona, setPersona] = useState<PersonaId>(
    initialSchedule?.persona ?? "coach"
  );
  const [voice, setVoice] = useState<VoiceName>(
    initialSchedule?.voice ?? "Zephyr"
  );
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(
    initialSchedule?.difficulty ?? "medium"
  );
  const [userProfile, setUserProfile] = useState<UserProfileId>(
    initialSchedule?.userProfile ?? "employed"
  );
  const [morningContext, setMorningContext] = useState(
    initialSchedule?.morningContext ?? ""
  );
  const [failSafeSeconds, setFailSafeSeconds] = useState(
    initialSchedule?.failSafeSeconds ?? 45
  );

  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);

  const toggleDay = (code: DayCode) => {
    setDays((prev) =>
      prev.includes(code) ? prev.filter((d) => d !== code) : [...prev, code]
    );
  };

  const handleFetchSuggestions = async () => {
    setLoadingSuggestions(true);
    setSuggestionError(null);
    try {
      const res = await fetch("/api/suggest-context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: morningContext || label,
          persona,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSuggestionError(data.error || "Nije moguće dohvatiti prijedloge.");
      } else {
        setSuggestions(data.suggestions ?? []);
      }
    } catch {
      setSuggestionError("Mrežna pogreška pri dohvatu prijedloga.");
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedLabel = label.trim() || "Jutarnje buđenje";
    onSave({
      id: initialSchedule?.id ?? `sched-${Date.now()}`,
      label: cleanedLabel,
      time,
      days,
      enabled: initialSchedule?.enabled ?? true,
      persona,
      voice,
      difficulty,
      userProfile,
      morningContext: morningContext.trim(),
      failSafeSeconds,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={initialSchedule ? "Uredi raspored" : "Novi raspored buđenja"}
    >
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            {initialSchedule ? "Uredi raspored buđenja" : "Novi raspored buđenja"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zatvori prozor"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Time + Label */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-5">
              <label
                htmlFor="alarm-time"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Vrijeme VoIP poziva
              </label>
              <input
                id="alarm-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 font-mono text-2xl font-semibold tabular-nums text-slate-900 focus:outline-none focus:border-[#D95D24]"
              />
            </div>

            <div className="sm:col-span-7">
              <label
                htmlFor="alarm-label"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Naziv rasporeda
              </label>
              <input
                id="alarm-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="npr. Radni dan — Fokus"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#D95D24]"
              />
            </div>
          </div>

          {/* Repeat Days */}
          <div>
            <span className="block text-xs font-medium text-slate-600 mb-2">
              Dani ponavljanja
            </span>
            <div className="grid grid-cols-7 gap-1.5">
              {DAY_LABELS.map((day) => {
                const active = days.includes(day.code);
                return (
                  <button
                    key={day.code}
                    type="button"
                    onClick={() => toggleDay(day.code)}
                    className={`py-2.5 rounded-lg text-xs font-medium transition-colors min-h-[40px] cursor-pointer ${
                      active
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI Persona */}
          <div>
            <span className="block text-xs font-medium text-slate-600 mb-2">
              Ton i osobnost AI asistenta
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PERSONA_OPTIONS.map((p) => {
                const active = persona === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPersona(p.id);
                      setVoice(p.recommendedVoice);
                    }}
                    className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? "border-[#D95D24] bg-[#D95D24]/5"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      {p.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {p.tagline}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice & Difficulty */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="alarm-voice"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Gemini Live glas
              </label>
              <select
                id="alarm-voice"
                value={voice}
                onChange={(e) => setVoice(e.target.value as VoiceName)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] min-h-[44px]"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.character}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="alarm-difficulty"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Kognitivna provjera budnosti
              </label>
              <select
                id="alarm-difficulty"
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as DifficultyLevel)
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] min-h-[44px]"
              >
                {DIFFICULTY_OPTIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label} — {d.detail}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* User Profile for Yesterday Question Bank */}
          <div>
            <label
              htmlFor="alarm-profile"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Profil korisnika (prilagođava bazu pitanja o jučerašnjem danu)
            </label>
            <select
              id="alarm-profile"
              value={userProfile}
              onChange={(e) => setUserProfile(e.target.value as UserProfileId)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] min-h-[44px]"
            >
              {USER_PROFILE_OPTIONS.map((prof) => (
                <option key={prof.id} value={prof.id}>
                  {prof.label} — {prof.description}
                </option>
              ))}
            </select>
          </div>

          {/* Morning Context + AI Suggestion */}
          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <label
                htmlFor="alarm-context"
                className="text-xs font-medium text-slate-600"
              >
                Današnji raspored (što te čeka, gdje moraš biti i s kim se vidiš)
              </label>
              <button
                type="button"
                onClick={handleFetchSuggestions}
                disabled={loadingSuggestions}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D95D24] hover:text-[#B44A18] transition-colors cursor-pointer"
              >
                {loadingSuggestions ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>AI prijedlozi</span>
              </button>
            </div>
            <textarea
              id="alarm-context"
              rows={3}
              value={morningContext}
              onChange={(e) => setMorningContext(e.target.value)}
              placeholder="npr. U 9:30 sastanak u uredu s klijentom, u 13:00 ručak s Markom i predaja izvještaja do 16:00..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:border-[#D95D24] resize-none"
            />

            {suggestionError && (
              <p className="mt-1.5 text-xs text-red-600">{suggestionError}</p>
            )}

            {suggestions.length > 0 && (
              <div className="mt-2.5 space-y-1.5">
                <p className="text-[11px] text-slate-500">
                  Klikni prijedlog za unos:
                </p>
                {suggestions.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setMorningContext(s)}
                    className="w-full text-left text-xs text-slate-700 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 transition-colors cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Fail-Safe Offset */}
          <div className="flex items-center justify-between border-t border-slate-200 pt-4">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Offline rezerva (lokalni Android alarm)
              </p>
              <p className="text-xs text-slate-500">
                Preuzima buđenje lokalno ako u trenutku poziva nema internetske veze za AI glas.
              </p>
            </div>
            <select
              aria-label="Odgoda offline rezerve"
              value={failSafeSeconds}
              onChange={(e) => setFailSafeSeconds(Number(e.target.value))}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs tabular-nums text-slate-900 min-h-[40px]"
            >
              <option value={30}>+30 s</option>
              <option value={45}>+45 s</option>
              <option value={60}>+60 s</option>
            </select>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors min-h-[44px]"
            >
              Odustani
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors min-h-[44px]"
            >
              Spremi raspored
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
