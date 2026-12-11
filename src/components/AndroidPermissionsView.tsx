import React, { useState } from "react";
import { Check, Mic, BellRing, WifiOff } from "lucide-react";
import type { AndroidPermissionsState } from "../types";

interface AndroidPermissionsViewProps {
  checklist: AndroidPermissionsState;
  onUpdateChecklist: (next: AndroidPermissionsState) => void;
  onRunSimulatedCall: () => void;
  onRunOfflineFailSafe: () => void;
}

export function AndroidPermissionsView({
  checklist,
  onUpdateChecklist,
  onRunSimulatedCall,
  onRunOfflineFailSafe,
}: AndroidPermissionsViewProps) {
  const [micStatusMessage, setMicStatusMessage] = useState<string | null>(null);

  const completedCount = Object.values(checklist).filter(Boolean).length;

  const handleRequestMic = async () => {
    setMicStatusMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      onUpdateChecklist({ ...checklist, microphoneGranted: true });
      setMicStatusMessage(
        "Pristup mikrofonu uspješno potvrđen — Acoustic Echo Canceler (AEC) spreman."
      );
    } catch {
      setMicStatusMessage(
        "Preglednik je odbio pristup mikrofonu. Dopusti mikrofon u traci adrese preglednika ili koristi tekstualni unos u pozivu."
      );
    }
  };

  const toggleItem = (key: keyof AndroidPermissionsState) => {
    onUpdateChecklist({ ...checklist, [key]: !checklist[key] });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            Android dozvole i baterija
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Kako bi Zora pouzdano probudila Android telefon u točnu sekundu preko zaključanog ekrana i u Doze modu, aplikacija pri prvom pokretanju provjerava ovih pet postavki.
          </p>
        </div>
        <div className="font-mono text-sm tabular-nums text-slate-600 shrink-0">
          Dovršeno: <strong className="text-slate-900">{completedCount}/5</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Interactive Android Onboarding Checklist */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
          {/* Step 1 */}
          <div className="p-6 flex items-start gap-4">
            <button
              type="button"
              onClick={() => toggleItem("exactAlarmGranted")}
              aria-pressed={checklist.exactAlarmGranted}
              className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                checklist.exactAlarmGranted
                  ? "bg-emerald-700 border-emerald-700 text-white"
                  : "border-slate-300 bg-white hover:border-slate-500"
              }`}
            >
              {checklist.exactAlarmGranted && <Check className="h-4 w-4" />}
            </button>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900">
                01. Dopusti točne alarme (SCHEDULE_EXACT_ALARM)
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Omogućuje korištenje{" "}
                <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  AlarmManager.setAlarmClock()
                </code>{" "}
                kako bi jutarnji poziv krenuo u točnu sekundu čak i kad telefon satima miruje u <em>Doze</em> načinu rada.
              </p>
            </div>
          </div>

          {/* Step 2 */}
          <div className="p-6 flex items-start gap-4">
            <button
              type="button"
              onClick={() => toggleItem("fullScreenIntentGranted")}
              aria-pressed={checklist.fullScreenIntentGranted}
              className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                checklist.fullScreenIntentGranted
                  ? "bg-emerald-700 border-emerald-700 text-white"
                  : "border-slate-300 bg-white hover:border-slate-500"
              }`}
            >
              {checklist.fullScreenIntentGranted && (
                <Check className="h-4 w-4" />
              )}
            </button>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900">
                02. Dopusti prikaz preko cijelog ekrana (USE_FULL_SCREEN_INTENT)
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Na Androidu 14+ korisnik potvrđuje prikaz dolaznog poziva preko zaključanog ekrana (<strong>Postavke → Aplikacije → Zora → Prikaz preko cijelog ekrana</strong>).
              </p>
            </div>
          </div>

          {/* Step 3 */}
          <div className="p-6 flex items-start gap-4">
            <button
              type="button"
              onClick={() => toggleItem("batteryUnrestricted")}
              aria-pressed={checklist.batteryUnrestricted}
              className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                checklist.batteryUnrestricted
                  ? "bg-emerald-700 border-emerald-700 text-white"
                  : "border-slate-300 bg-white hover:border-slate-500"
              }`}
            >
              {checklist.batteryUnrestricted && <Check className="h-4 w-4" />}
            </button>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900">
                03. Isključi agresivnu optimizaciju baterije (Neograničeno)
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Posebno važno na Samsung, Xiaomi i Honor uređajima: postavi bateriju za Zoru na <strong>Neograničeno</strong> kako sustav ne bi prekinuo <em>Foreground Service</em> tijekom razgovora.
              </p>
            </div>
          </div>

          {/* Step 4 */}
          <div className="p-6 flex items-start gap-4">
            <button
              type="button"
              onClick={() => toggleItem("microphoneGranted")}
              aria-pressed={checklist.microphoneGranted}
              className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                checklist.microphoneGranted
                  ? "bg-emerald-700 border-emerald-700 text-white"
                  : "border-slate-300 bg-white hover:border-slate-500"
              }`}
            >
              {checklist.microphoneGranted && <Check className="h-4 w-4" />}
            </button>
            <div className="space-y-2.5 flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                04. Provjeri mikrofon i poništavanje jeke (RECORD_AUDIO + AEC)
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Omogućuje dvosmjerni Gemini Live razgovor i lokalnu detekciju glasa (VAD) bez mikrofonije dok je uključen vanjski zvučnik.
              </p>
              <button
                type="button"
                onClick={() => void handleRequestMic()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors min-h-[40px] cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Testiraj mikrofon sada</span>
              </button>
              {micStatusMessage && (
                <p className="text-xs text-slate-700 pt-1">{micStatusMessage}</p>
              )}
            </div>
          </div>

          {/* Step 5 */}
          <div className="p-6 flex items-start gap-4">
            <button
              type="button"
              onClick={() => toggleItem("testCallCompleted")}
              aria-pressed={checklist.testCallCompleted}
              className={`mt-0.5 h-6 w-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                checklist.testCallCompleted
                  ? "bg-emerald-700 border-emerald-700 text-white"
                  : "border-slate-300 bg-white hover:border-slate-500"
              }`}
            >
              {checklist.testCallCompleted && <Check className="h-4 w-4" />}
            </button>
            <div className="space-y-2.5 flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                05. Izvrši 10-sekundni test dolaznog poziva
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Provjeri zvuk zvona, automatsko prebacivanje na zvučnik i završetak poziva putem AI alata{" "}
                <code className="font-mono text-xs">end_wakeup_call()</code>.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onRunSimulatedCall}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D95D24] hover:bg-[#C24F1B] text-white text-xs font-medium transition-colors min-h-[40px] cursor-pointer"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>Simuliraj poziv za 10 s</span>
                </button>
                <button
                  type="button"
                  onClick={onRunOfflineFailSafe}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors min-h-[40px] cursor-pointer"
                >
                  <WifiOff className="h-3.5 w-3.5" />
                  <span>Simuliraj Offline alarm</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side: Android System Configuration Summary */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Preporučene Android postavke
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Konfiguracija za 100% pouzdano buđenje bez Apple VoIP ograničenja.
            </p>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl text-sm">
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-slate-600">Okidač buđenja</span>
              <span className="font-medium text-slate-900 font-mono text-xs">
                setAlarmClock()
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-slate-600">Zaključani ekran</span>
              <span className="font-medium text-emerald-700">
                Full-Screen Intent
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-slate-600">Pozadinski zvuk</span>
              <span className="font-medium text-slate-900">
                Foreground Service
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-slate-600">Baterija</span>
              <span className="font-medium text-slate-900">
                Neograničeno (Bez Doze)
              </span>
            </div>
            <div className="px-4 py-3 flex items-center justify-between">
              <span className="text-slate-600">Izlaz zvuka</span>
              <span className="font-medium text-slate-900">
                Vanjski zvučnik + AEC
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Na Androidu <strong>AlarmManager</strong> radi lokalno i kad nema interneta: ako u trenutku buđenja nema mreže, aplikacija odmah pokreće lokalni alarm bez čekanja na server.
          </p>
        </div>
      </div>
    </div>
  );
}
