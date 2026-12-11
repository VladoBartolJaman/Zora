import React, { useState } from "react";
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import type { WakeupSessionRecord } from "../types";
import { PERSONA_OPTIONS } from "../data/presets";
import { formatDuration } from "../utils/scheduleUtils";

interface HistoryViewProps {
  records: WakeupSessionRecord[];
  onClearHistory: () => void;
  onStartQuickCall: () => void;
}

type HistoryFilter = "all" | "wakeup" | "on_demand" | "escalated";

export function HistoryView({
  records,
  onClearHistory,
  onStartQuickCall,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(
    records[0]?.id ?? null
  );

  const filtered = records.filter((r) => {
    if (filter === "wakeup") {
      return r.callType === "scheduled" || r.callType === "simulated";
    }
    if (filter === "on_demand") {
      return r.callType === "on_demand";
    }
    if (filter === "escalated") {
      return r.maxEscalation !== "none";
    }
    return true;
  });

  const verifiedCount = records.filter((r) => r.verifiedAwake).length;
  const avgDuration =
    records.length > 0
      ? Math.round(
          records.reduce((acc, r) => acc + r.durationSeconds, 0) / records.length
        )
      : 0;
  const escalatedCount = records.filter(
    (r) => r.maxEscalation !== "none"
  ).length;

  const callTypeLabel = (type: WakeupSessionRecord["callType"]) => {
    switch (type) {
      case "scheduled":
        return "Zakazani VoIP";
      case "simulated":
        return "Testni VoIP";
      case "on_demand":
        return "Poziv na zahtjev";
      case "offline_failsafe":
        return "Offline rezerva";
    }
  };

  const escalationLabel = (esc: WakeupSessionRecord["maxEscalation"]) => {
    switch (esc) {
      case "none":
        return "Bez eskalacije";
      case "level1":
        return "Razina 1 (In-Call alarm)";
      case "level2":
        return "Razina 2 (Callback petlja)";
      case "failsafe":
        return "Offline lokalna rezerva (+45 s)";
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("hr-HR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Povijest buđenja
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Zabilježeni VoIP pozivi, AI potvrde budnosti i transkripti razgovora.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
            {(
              [
                { id: "all", label: "Sve" },
                { id: "wakeup", label: "Buđenja" },
                { id: "on_demand", label: "Na zahtjev" },
                { id: "escalated", label: "Eskalacije" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap min-h-[36px] cursor-pointer ${
                  filter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Clean unboxed summary metrics strip */}
      <div className="bg-white border border-slate-200 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Ukupno poziva</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {records.length}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Potvrđena budnost</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {verifiedCount}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Prosječno trajanje</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatDuration(avgDuration)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-slate-500">Aktiviranih eskalacija</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {escalatedCount}
          </p>
        </div>
      </div>

      {/* History List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
          <p className="text-base font-medium text-slate-900">
            Nema zabilježenih poziva za ovaj filtar
          </p>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Pokreni testni jutarnji poziv ili nazovi AI asistenta odmah kako bi se ovdje prikazao sažetak i transkript razgovora.
          </p>
          <button
            type="button"
            onClick={onStartQuickCall}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium transition-colors min-h-[44px]"
          >
            Nazovi AI asistenta odmah
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
          {filtered.map((rec) => {
            const isOpen = expandedId === rec.id;
            const personaName =
              PERSONA_OPTIONS.find((p) => p.id === rec.persona)?.name ??
              rec.persona;

            return (
              <div key={rec.id}>
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : rec.id)}
                  className="w-full text-left px-6 py-5 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-semibold text-slate-900">
                      <span>{rec.scheduleLabel}</span>
                      <span
                        className={`text-xs font-medium ${
                          rec.verifiedAwake
                            ? "text-emerald-700"
                            : "text-amber-700"
                        }`}
                      >
                        ·{" "}
                        {rec.verifiedAwake
                          ? "Budnost potvrđena"
                          : "Ručno prekinuto"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        {formatDate(rec.startedAt)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{callTypeLabel(rec.callType)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{personaName}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          rec.maxEscalation !== "none"
                            ? "text-[#B44A18] font-medium"
                            : ""
                        }
                      >
                        {escalationLabel(rec.maxEscalation)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="font-mono text-sm tabular-nums text-slate-700">
                      {formatDuration(rec.durationSeconds)}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-6 pb-6 pt-2 bg-slate-50/70 border-t border-slate-100 space-y-4">
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-slate-500">
                        AI procjena budnosti
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed">
                        {rec.coherenceSummary}
                      </p>
                    </div>

                    {rec.confirmedTasks.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-slate-500">
                          Potvrđeni zadaci
                        </p>
                        <ul className="space-y-1 text-sm text-slate-800">
                          {rec.confirmedTasks.map((t, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="font-mono text-xs text-[#D95D24] mt-0.5 tabular-nums">
                                0{i + 1}.
                              </span>
                              <span>{t}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {rec.transcript.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <p className="text-xs font-medium text-slate-500">
                          Transkript razgovora
                        </p>
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {rec.transcript.map((entry) => (
                            <div
                              key={entry.id}
                              className="text-xs leading-relaxed text-slate-700"
                            >
                              <span className="font-mono text-slate-400 tabular-nums mr-2">
                                {entry.timestamp}
                              </span>
                              <span className="font-semibold text-slate-900 mr-1.5">
                                {entry.speaker === "ai"
                                  ? "Zora:"
                                  : entry.speaker === "user"
                                    ? "Ti:"
                                    : "Sustav:"}
                              </span>
                              <span>{entry.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {records.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-600 transition-colors py-2 px-3 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Očisti povijest</span>
          </button>
        </div>
      )}
    </div>
  );
}
