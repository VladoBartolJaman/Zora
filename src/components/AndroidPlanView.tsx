import React, { useState } from "react";
import { Check, Copy, FileText, ExternalLink } from "lucide-react";
import {
  ANDROID_MANIFEST_SNIPPET,
  KOTLIN_POC_SNIPPET,
} from "../data/presets";

const ANDROID_MVP_PHASES = [
  {
    id: "phase1",
    title: "01. Android PoC na fizičkom uređaju (0 €)",
    detail:
      "Nativni Kotlin / Expo modul: AlarmManager.setAlarmClock(), Full-Screen Intent preko zaključanog ekrana i AudioManager vanjski zvučnik + AEC.",
  },
  {
    id: "phase2",
    title: "02. Povezivanje na postojeći Gemini Live backend",
    detail:
      "Spajanje Android Foreground Service audio streama (16 kHz PCM ulaz / 24 kHz izlaz) na ovaj Node.js WebSocket server s bazom pitanja i alatom end_wakeup_call().",
  },
  {
    id: "phase3",
    title: "03. Lokalni VAD, dvostruka eskalacija i Offline rezerva",
    detail:
      "On-Device detekcija glasa (bez VAD servera), In-Call alarm nakon 8 s tišine, ponovni Full-Screen poziv nakon 15 s i trenutni offline fallback kad nema mreže.",
  },
  {
    id: "phase4",
    title: "04. Google Play objava (25 $ jednokratno)",
    detail:
      "Zatvoreno testiranje s 12 testera tijekom 14 dana, integracija AdMob reklama u Free verziju (tekstualna provjera + Rewarded unlock) i Google Play Billing za Pro pretplatu.",
  },
];

export function AndroidPlanView() {
  const [completedPhases, setCompletedPhases] = useState<string[]>([
    "phase2",
    "phase3",
  ]);
  const [copiedBlock, setCopiedBlock] = useState<"manifest" | "kotlin" | null>(
    null
  );

  const togglePhase = (id: string) => {
    setCompletedPhases((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCopy = async (
    block: "manifest" | "kotlin",
    content: string
  ) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedBlock(block);
      window.setTimeout(() => setCopiedBlock(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Android arhitektura i razvojni plan
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Fokus razvoja prebačen je na <strong>Android</strong> (besplatno testiranje na fizičkom uređaju, 25 $ jednokratno za Google Play). Postojeći Node.js + Gemini Live backend izravno se spaja na Android klijent.
          </p>
        </div>

        <a
          href="/assets/aistudio/Tehni_ki_plan_razvoja_-_AI_Asistent_za_Bu_enje_0f95a5cf.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-medium text-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <FileText className="h-4 w-4 text-[#D95D24]" />
          <span>Izvorni koncept (PDF)</span>
          <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
        </a>
      </div>

      {/* Android MVP Phases */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
        {ANDROID_MVP_PHASES.map((phase) => {
          const done = completedPhases.includes(phase.id);
          return (
            <div key={phase.id} className="p-5 sm:p-6 flex items-start gap-4">
              <button
                type="button"
                onClick={() => togglePhase(phase.id)}
                aria-pressed={done}
                className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  done
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "border-slate-300 bg-white hover:border-slate-500"
                }`}
              >
                {done && <Check className="h-4 w-4" />}
              </button>
              <div className="space-y-1">
                <h2
                  className={`text-sm sm:text-base font-semibold ${
                    done ? "text-slate-500 line-through" : "text-slate-900"
                  }`}
                >
                  {phase.title}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {phase.detail}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* AndroidManifest.xml Permissions Block */}
      <div className="bg-[#0F141E] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">
              AndroidManifest.xml
            </h3>
            <p className="text-xs text-slate-400">
              Obavezne Android ovlasti za točan alarm, Full-Screen poziv i mikrofon u pozadini
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void handleCopy("manifest", ANDROID_MANIFEST_SNIPPET)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer"
          >
            {copiedBlock === "manifest" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Kopirano</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Kopiraj Manifest</span>
              </>
            )}
          </button>
        </div>
        <pre className="p-5 overflow-x-auto text-xs font-mono leading-relaxed text-slate-200">
          <code>{ANDROID_MANIFEST_SNIPPET}</code>
        </pre>
      </div>

      {/* Native Kotlin PoC Reference */}
      <div className="bg-[#0F141E] border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">
              ZoraWakeupScheduler.kt
            </h3>
            <p className="text-xs text-slate-400">
              Nativni Kotlin predložak za AlarmManager, Full-Screen Intent i vanjski zvučnik s AEC-om
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy("kotlin", KOTLIN_POC_SNIPPET)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer"
          >
            {copiedBlock === "kotlin" ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Kopirano</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Kopiraj Kotlin kod</span>
              </>
            )}
          </button>
        </div>
        <pre className="p-5 overflow-x-auto text-xs font-mono leading-relaxed text-slate-200">
          <code>{KOTLIN_POC_SNIPPET}</code>
        </pre>
      </div>
    </div>
  );
}
