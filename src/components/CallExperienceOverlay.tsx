import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Lock,
  ShieldAlert,
  Send,
  CheckCircle2,
  BellRing,
  WifiOff,
  RotateCcw,
  X,
} from "lucide-react";
import type {
  ActiveCallConfig,
  CallPhase,
  EscalationStage,
  TranscriptEntry,
  WakeupSessionRecord,
} from "../types";
import { PERSONA_OPTIONS } from "../data/presets";
import {
  CallToneSynthesizer,
  GaplessPcmPlayer,
  computeRms,
  downsampleTo16kHz,
  float32ToBase64Pcm16,
  isMeaningfulTranscript,
} from "../utils/audioEngine";
import { formatDuration, formatTimeHHMMSS } from "../utils/scheduleUtils";

interface CallExperienceOverlayProps {
  phase: CallPhase;
  config: ActiveCallConfig | null;
  countdownSeconds: number;
  onPhaseChange: (next: CallPhase) => void;
  onTriggerCallback: (nextAttempt: number) => void;
  onCompleteSession: (record: WakeupSessionRecord) => void;
  onDismiss: () => void;
  onTestCompleted?: () => void;
}

interface CompletionPayload {
  coherenceSummary: string;
  confirmedTasks: string[];
  wakefulnessScore?: number;
}

export function CallExperienceOverlay({
  phase,
  config,
  countdownSeconds,
  onPhaseChange,
  onTriggerCallback,
  onCompleteSession,
  onDismiss,
  onTestCompleted,
}: CallExperienceOverlayProps) {
  const [callElapsed, setCallElapsed] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(false);
  const [micAvailable, setMicAvailable] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [textInput, setTextInput] = useState("");
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [audioLevels, setAudioLevels] = useState<number[]>(
    Array.from({ length: 14 }, () => 0.12)
  );

  // Escalation state
  const [silenceSeconds, setSilenceSeconds] = useState(0);
  const [escalationStage, setEscalationStage] =
    useState<EscalationStage>("none");
  const [failedMumbles, setFailedMumbles] = useState(0);
  const [vadPauseRemaining, setVadPauseRemaining] = useState(0);
  const [callbackWaitSeconds, setCallbackWaitSeconds] = useState(2);

  // Offline Fail-Safe math challenge
  const [offlineChallenge, setOfflineChallenge] = useState(() => {
    const a = 17 + Math.floor(Math.random() * 19);
    const b = 14 + Math.floor(Math.random() * 18);
    return { a, b, answer: a + b };
  });
  const [offlineInput, setOfflineInput] = useState("");
  const [offlineError, setOfflineError] = useState(false);

  // Emergency hold-to-end state
  const [holdProgress, setHoldProgress] = useState(0);
  const holdTimerRef = useRef<number | null>(null);

  // Wake-up completion payload
  const [completion, setCompletion] = useState<CompletionPayload | null>(null);

  // Refs for audio & live session (avoid stale closures in audio callbacks)
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<GaplessPcmPlayer | null>(null);
  const tonesRef = useRef<CallToneSynthesizer | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micMutedRef = useRef(false);
  const micRmsRef = useRef(0);
  const escalationStageRef = useRef<EscalationStage>("none");
  const maxEscalationRef = useRef<"none" | "level1" | "level2" | "failsafe">(
    "none"
  );
  const silenceSecRef = useRef(0);
  const failedMumblesRef = useRef(0);
  const vadPauseTimerRef = useRef<number | null>(null);
  const sessionStartRef = useRef<Date>(new Date());
  const transcriptRef = useRef<TranscriptEntry[]>([]);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const pendingAiEndRef = useRef<CompletionPayload | null>(null);
  const aiHasSpokenOnceRef = useRef(false);

  // Sync refs with state
  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    escalationStageRef.current = escalationStage;
  }, [escalationStage]);

  useEffect(() => {
    transcriptRef.current = transcript;
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  const appendTranscript = useCallback(
    (speaker: "ai" | "user" | "system", text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const nowStr = formatTimeHHMMSS(new Date());

      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        // Merge streaming incremental chunks from the same speaker
        if (last && last.speaker === speaker && speaker !== "system") {
          const needsSpace =
            !last.text.endsWith(" ") &&
            !clean.startsWith(" ") &&
            !/^[.,!?;:]/.test(clean);
          const merged = `${last.text}${needsSpace ? " " : ""}${clean}`;
          return [...prev.slice(0, -1), { ...last, text: merged }];
        }
        return [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            speaker,
            text: clean,
            timestamp: nowStr,
          },
        ];
      });
    },
    []
  );

  const cleanupLiveCall = useCallback(() => {
    if (vadPauseTimerRef.current !== null) {
      window.clearTimeout(vadPauseTimerRef.current);
      vadPauseTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "stop" }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.close();
      playerRef.current = null;
    }
    tonesRef.current?.stopInCallAlarm();
    tonesRef.current?.stopRingtone();
  }, []);

  // Ensure tones synthesizer exists while overlay is open
  useEffect(() => {
    if (!tonesRef.current) {
      tonesRef.current = new CallToneSynthesizer();
    }
    return () => {
      cleanupLiveCall();
      tonesRef.current?.dispose();
      tonesRef.current = null;
    };
  }, [cleanupLiveCall]);

  // Handle ringtone / offline fail-safe alarm per phase
  useEffect(() => {
    if (phase === "incoming") {
      tonesRef.current?.stopInCallAlarm();
      tonesRef.current?.startRingtone();
    } else if (phase === "offline_failsafe") {
      tonesRef.current?.stopRingtone();
      tonesRef.current?.startInCallAlarm();
      maxEscalationRef.current = "failsafe";
      sessionStartRef.current = new Date();
      const a = 16 + Math.floor(Math.random() * 21);
      const b = 13 + Math.floor(Math.random() * 19);
      setOfflineChallenge({ a, b, answer: a + b });
      setOfflineInput("");
      setOfflineError(false);
    } else {
      tonesRef.current?.stopRingtone();
      if (phase !== "active") {
        tonesRef.current?.stopInCallAlarm();
      }
    }
  }, [phase]);

  // Reset escalation when user confirms meaningful speech
  const handleMeaningfulSpeechConfirmed = useCallback(() => {
    silenceSecRef.current = 0;
    setSilenceSeconds(0);
    failedMumblesRef.current = 0;
    setFailedMumbles(0);
    if (vadPauseTimerRef.current !== null) {
      window.clearTimeout(vadPauseTimerRef.current);
      vadPauseTimerRef.current = null;
    }
    setVadPauseRemaining(0);
    if (
      escalationStageRef.current === "level1_alarm" ||
      escalationStageRef.current === "level1_paused_vad"
    ) {
      tonesRef.current?.stopInCallAlarm();
      setEscalationStage("none");
      appendTranscript(
        "system",
        "Smislen govor potvrđen — In-Call alarm ugašen."
      );
    }
  }, [appendTranscript]);

  // Trigger Level 2 Callback Loop (close call + 2s wait + re-ring VoIP)
  const triggerLevel2Callback = useCallback(() => {
    if (!config) return;
    maxEscalationRef.current = "level2";
    tonesRef.current?.stopInCallAlarm();
    tonesRef.current?.playHangupChime();
    cleanupLiveCall();
    setEscalationStage("level2_callback");
    setCallbackWaitSeconds(2);
    onPhaseChange("callback_wait");
  }, [cleanupLiveCall, config, onPhaseChange]);

  // Callback 2-second wait countdown
  useEffect(() => {
    if (phase !== "callback_wait" || !config) return;
    setCallbackWaitSeconds(2);
    const t1 = window.setTimeout(() => setCallbackWaitSeconds(1), 1000);
    const t2 = window.setTimeout(() => {
      onTriggerCallback(config.callbackAttempt + 1);
    }, 2000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [phase, config, onTriggerCallback]);

  // Finalize call and record session
  const finalizeCallToSummary = useCallback(
    (payload: CompletionPayload, verifiedAwake: boolean) => {
      tonesRef.current?.stopInCallAlarm();
      tonesRef.current?.playHangupChime();
      cleanupLiveCall();
      setCompletion(payload);
      onPhaseChange("completed");
      onTestCompleted?.();

      if (config) {
        const now = new Date();
        const dur = Math.max(
          1,
          Math.round((now.getTime() - sessionStartRef.current.getTime()) / 1000)
        );
        const record: WakeupSessionRecord = {
          id: `sess-${Date.now()}`,
          startedAt: sessionStartRef.current.toISOString(),
          endedAt: now.toISOString(),
          durationSeconds: dur,
          callType: config.mode,
          scheduleLabel: config.scheduleLabel,
          persona: config.persona,
          voice: config.voice,
          maxEscalation: maxEscalationRef.current,
          verifiedAwake,
          coherenceSummary: payload.coherenceSummary,
          confirmedTasks: payload.confirmedTasks,
          wakefulnessScore: payload.wakefulnessScore,
          transcript: transcriptRef.current,
        };
        onCompleteSession(record);
      }
    },
    [cleanupLiveCall, config, onCompleteSession, onPhaseChange, onTestCompleted]
  );

  // Start real-time Gemini Live voice call
  const startLiveSession = useCallback(async () => {
    if (!config) return;

    setErrorMessage(null);
    setTranscript([]);
    setCallElapsed(0);
    setSilenceSeconds(0);
    silenceSecRef.current = 0;
    setEscalationStage("none");
    setFailedMumbles(0);
    failedMumblesRef.current = 0;
    setVadPauseRemaining(0);
    setCompletion(null);
    pendingAiEndRef.current = null;
    aiHasSpokenOnceRef.current = false;
    if (config.callbackAttempt === 0) {
      maxEscalationRef.current = "none";
    }
    sessionStartRef.current = new Date();

    tonesRef.current?.stopRingtone();
    tonesRef.current?.playAnswerChime();
    onPhaseChange("connecting");

    // Initialize 24kHz gapless output player
    const player = new GaplessPcmPlayer();
    player.init();
    player.setSpeakerMode(false);
    playerRef.current = player;

    // Simulate iOS 0.4s speaker override delay: overrideOutputAudioPort(.speaker)
    window.setTimeout(() => {
      setSpeakerOn(true);
      playerRef.current?.setSpeakerMode(true);
    }, 400);

    // Connect WebSocket bridge to Express server -> Gemini Live API
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-call`);
    wsRef.current = ws;

    ws.onopen = async () => {
      ws.send(JSON.stringify({ type: "start", config }));

      // Request microphone with Acoustic Echo Cancellation
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
        mediaStreamRef.current = stream;
        setMicAvailable(true);

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        inputCtxRef.current = inputCtx;

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        // Keep ScriptProcessor alive without feeding mic back to speakers
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (event) => {
          if (micMutedRef.current) {
            micRmsRef.current = 0;
            return;
          }
          const rawData = event.inputBuffer.getChannelData(0);
          const rms = computeRms(rawData);
          micRmsRef.current = rms;

          // VAD reaction when Level 1 In-Call alarm is active: pause alarm for 3s to await STT verification
          if (
            rms > 0.032 &&
            escalationStageRef.current === "level1_alarm"
          ) {
            tonesRef.current?.setAlarmPaused(true);
            setEscalationStage("level1_paused_vad");
            setVadPauseRemaining(3);

            if (vadPauseTimerRef.current !== null) {
              window.clearTimeout(vadPauseTimerRef.current);
            }
            vadPauseTimerRef.current = window.setTimeout(() => {
              // If STT did not confirm meaningful speech within 3s, treat as mumble & resume alarm
              if (escalationStageRef.current === "level1_paused_vad") {
                const nextFails = failedMumblesRef.current + 1;
                failedMumblesRef.current = nextFails;
                setFailedMumbles(nextFails);
                setVadPauseRemaining(0);

                if (nextFails >= 3) {
                  triggerLevel2Callback();
                } else {
                  tonesRef.current?.setAlarmPaused(false);
                  setEscalationStage("level1_alarm");
                  appendTranscript(
                    "system",
                    `Nerazgovijetan zvuk (${nextFails}/3) — alarm nastavlja dok ne izgovoriš smislenu rečenicu.`
                  );
                }
              }
            }, 3000);
          }

          if (wsRef.current?.readyState === WebSocket.OPEN) {
            const downsampled = downsampleTo16kHz(
              rawData,
              inputCtx.sampleRate
            );
            const base64 = float32ToBase64Pcm16(downsampled);
            wsRef.current.send(JSON.stringify({ type: "audio", data: base64 }));
          }
        };
      } catch {
        setMicAvailable(false);
        appendTranscript(
          "system",
          "Mikrofon nije dostupan — možeš slušati AI glas i odgovarati tipkanjem ispod."
        );
      }
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "ready") {
        onPhaseChange("active");
        appendTranscript(
          "system",
          config.mode === "on_demand"
            ? "Dvosmjerni Gemini Live glasovni kanal aktivan · Zvučnik uključen"
            : "VoIP audio kanal povezan · Kognitivna provjera budnosti aktivna"
        );
      } else if (msg.type === "audio" && typeof msg.data === "string") {
        aiHasSpokenOnceRef.current = true;
        playerRef.current?.enqueueBase64Pcm24k(msg.data);
        setAiSpeaking(true);
      } else if (msg.type === "interrupted") {
        playerRef.current?.interrupt();
        setAiSpeaking(false);
      } else if (msg.type === "turn_complete") {
        if (pendingAiEndRef.current) {
          const payload = pendingAiEndRef.current;
          pendingAiEndRef.current = null;
          // Give buffered farewell speech a brief moment to finish cleanly
          window.setTimeout(() => {
            finalizeCallToSummary(payload, true);
          }, 1800);
        }
      } else if (
        msg.type === "output_transcript" &&
        typeof msg.text === "string"
      ) {
        appendTranscript("ai", msg.text);
      } else if (
        msg.type === "input_transcript" &&
        typeof msg.text === "string"
      ) {
        appendTranscript("user", msg.text);
        if (isMeaningfulTranscript(msg.text)) {
          handleMeaningfulSpeechConfirmed();
        }
      } else if (msg.type === "end_wakeup_call" && msg.args) {
        const args = msg.args as CompletionPayload;
        appendTranscript(
          "system",
          "AI pozvao alat end_wakeup_call() — budnost potvrđena!"
        );
        pendingAiEndRef.current = args;
        // Fallback timeout in case no further audio turn follows
        window.setTimeout(() => {
          if (pendingAiEndRef.current) {
            const p = pendingAiEndRef.current;
            pendingAiEndRef.current = null;
            finalizeCallToSummary(p, true);
          }
        }, 4200);
      } else if (msg.type === "error" && typeof msg.message === "string") {
        setErrorMessage(msg.message);
        tonesRef.current?.stopInCallAlarm();
        onPhaseChange("active");
      } else if (msg.type === "session_closed") {
        if (pendingAiEndRef.current) {
          const p = pendingAiEndRef.current;
          pendingAiEndRef.current = null;
          finalizeCallToSummary(p, true);
        }
      }
    };

    ws.onerror = () => {
      setErrorMessage(
        "Veza s glasovnim poslužiteljem nije uspjela. Provjerite mrežnu vezu i pokušajte ponovno."
      );
      onPhaseChange("active");
    };
  }, [
    appendTranscript,
    config,
    finalizeCallToSummary,
    handleMeaningfulSpeechConfirmed,
    onPhaseChange,
    triggerLevel2Callback,
  ]);

  // Auto-start Live session immediately when phase is 'connecting' from On-Demand call
  useEffect(() => {
    if (phase === "connecting" && !wsRef.current && config) {
      void startLiveSession();
    }
  }, [phase, config, startLiveSession]);

  // Call duration timer, waveform animation, and Dual Escalation silence monitor
  useEffect(() => {
    if (phase !== "active") return;

    const animId = window.setInterval(() => {
      const playing = playerRef.current?.isPlaying() ?? false;
      setAiSpeaking(playing);
      const outLvl = playerRef.current?.getOutputLevel() ?? 0;
      const inLvl = Math.min(1, micRmsRef.current * 6.5);
      const primary = Math.max(outLvl, inLvl, 0.08);
      setAudioLevels((prev) =>
        prev.map((_, idx) => {
          const centerWeight = 1 - Math.abs(idx - 6.5) / 8;
          const jitter = 0.65 + Math.random() * 0.55;
          return Math.max(0.08, Math.min(1, primary * centerWeight * jitter));
        })
      );
    }, 90);

    const secId = window.setInterval(() => {
      setCallElapsed((e) => e + 1);

      // Monitor silence for Dual Escalation ONLY during wake-up calls (not On-Demand)
      if (
        config?.mode !== "on_demand" &&
        !errorMessage &&
        aiHasSpokenOnceRef.current &&
        !pendingAiEndRef.current
      ) {
        const playing = playerRef.current?.isPlaying() ?? false;
        const userSpeakingNow = micRmsRef.current > 0.032;

        if (!playing && !userSpeakingNow) {
          const nextSec = silenceSecRef.current + 1;
          silenceSecRef.current = nextSec;
          setSilenceSeconds(nextSec);

          // Level 1: 8 seconds of silence -> In-Call Alarm
          if (nextSec === 8 && escalationStageRef.current === "none") {
            if (maxEscalationRef.current === "none") {
              maxEscalationRef.current = "level1";
            }
            setEscalationStage("level1_alarm");
            tonesRef.current?.startInCallAlarm();
            appendTranscript(
              "system",
              "Razina 1: 8 s tišine — aktiviran In-Call zvučni alarm."
            );
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({ type: "escalation_notice", level: 1 })
              );
            }
          }

          // Level 2: 15 seconds of silence -> Hang up & Callback Loop after 2s
          if (nextSec >= 15) {
            triggerLevel2Callback();
          }
        } else if (playing) {
          // Reset pre-alarm silence counter while AI is asking a question
          if (escalationStageRef.current === "none") {
            silenceSecRef.current = 0;
            setSilenceSeconds(0);
          }
        }
      }
    }, 1000);

    return () => {
      window.clearInterval(animId);
      window.clearInterval(secId);
    };
  }, [appendTranscript, config, errorMessage, phase, triggerLevel2Callback]);

  // VAD pause 3s countdown display
  useEffect(() => {
    if (vadPauseRemaining <= 0) return;
    const t = window.setTimeout(
      () => setVadPauseRemaining((v) => Math.max(0, v - 1)),
      1000
    );
    return () => window.clearTimeout(t);
  }, [vadPauseRemaining]);

  const handleSendTextReply = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textInput.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return;
    }
    appendTranscript("user", clean);
    wsRef.current.send(JSON.stringify({ type: "text", text: clean }));
    setTextInput("");
    if (isMeaningfulTranscript(clean)) {
      handleMeaningfulSpeechConfirmed();
    }
  };

  const handleSimulateSilence = () => {
    if (escalationStage === "none") {
      silenceSecRef.current = 8;
      setSilenceSeconds(8);
      if (maxEscalationRef.current === "none") {
        maxEscalationRef.current = "level1";
      }
      setEscalationStage("level1_alarm");
      tonesRef.current?.startInCallAlarm();
      appendTranscript(
        "system",
        "Razina 1 (simulacija tišine): In-Call alarm aktivan. Izgovori smislenu rečenicu za gašenje."
      );
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: "escalation_notice", level: 1 })
        );
      }
    } else {
      triggerLevel2Callback();
    }
  };

  const handleEmergencyHoldStart = () => {
    if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
    const start = Date.now();
    holdTimerRef.current = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / 1800) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        if (holdTimerRef.current) window.clearInterval(holdTimerRef.current);
        setHoldProgress(0);
        finalizeCallToSummary(
          {
            coherenceSummary:
              "Poziv je ručno prekinut hitnim premoštenjem prije automatske AI potvrde budnosti.",
            confirmedTasks: [],
          },
          false
        );
      }
    }, 40);
  };

  const handleEmergencyHoldEnd = () => {
    if (holdTimerRef.current) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldProgress(0);
  };

  const handleOfflineVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (Number(offlineInput.trim()) === offlineChallenge.answer) {
      tonesRef.current?.stopInCallAlarm();
      tonesRef.current?.playAnswerChime();
      const now = new Date();
      const record: WakeupSessionRecord = {
        id: `offline-${Date.now()}`,
        startedAt: sessionStartRef.current.toISOString(),
        endedAt: now.toISOString(),
        durationSeconds: Math.max(
          1,
          Math.round((now.getTime() - sessionStartRef.current.getTime()) / 1000)
        ),
        callType: "offline_failsafe",
        scheduleLabel: config?.scheduleLabel ?? "Offline Fail-Safe (+45 s)",
        persona: config?.persona ?? "coach",
        voice: config?.voice ?? "Zephyr",
        maxEscalation: "failsafe",
        verifiedAwake: true,
        coherenceSummary: `Lokalna Offline rezerva (+45 s) ugašena točnim izračunom (${offlineChallenge.a} + ${offlineChallenge.b} = ${offlineChallenge.answer}).`,
        confirmedTasks: ["Offline rezerva uspješno testirana"],
        transcript: [],
      };
      onCompleteSession(record);
      setCompletion({
        coherenceSummary: record.coherenceSummary,
        confirmedTasks: record.confirmedTasks,
      });
      onPhaseChange("completed");
    } else {
      setOfflineError(true);
    }
  };

  if (phase === "idle" || !config) return null;

  const personaMeta =
    PERSONA_OPTIONS.find((p) => p.id === config.persona) ?? PERSONA_OPTIONS[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0F17] text-white flex flex-col items-center justify-between overflow-y-auto px-5 py-8 sm:py-10"
      role="dialog"
      aria-modal="true"
      aria-label="Zora AI Glasovni Poziv"
    >
      {/* Subtle dawn radial ambient wash (compositor safe, restrained) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-35"
        style={{
          background:
            escalationStage === "level1_alarm" || phase === "offline_failsafe"
              ? "radial-gradient(circle at 50% 20%, rgba(220, 38, 38, 0.35), transparent 60%)"
              : "radial-gradient(circle at 50% 18%, rgba(217, 93, 36, 0.28), transparent 60%)",
        }}
      />

      {/* PHASE 1: 10-SECOND LOCK SCREEN SIMULATION COUNTDOWN */}
      {phase === "countdown" && (
        <div className="relative z-10 w-full max-w-md my-auto flex flex-col items-center text-center">
          <p className="text-sm text-slate-400 tracking-wide">
            Zaključani Android ekran · AlarmManager.setAlarmClock()
          </p>
          <div className="mt-6 font-mono text-7xl sm:text-8xl font-semibold tracking-tight tabular-nums text-white">
            00:{String(countdownSeconds).padStart(2, "0")}
          </div>
          <h2 className="mt-5 text-xl font-semibold text-white">
            {config.scheduleLabel}
          </h2>
          <p className="mt-2 text-sm text-slate-400 max-w-sm">
            {personaMeta.name} · Glas {config.voice} · Lokalna offline rezerva spremna
          </p>

          <div className="mt-10 w-full border-t border-white/10 pt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onPhaseChange("incoming")}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#D95D24] hover:bg-[#C24F1B] text-white text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
            >
              Odmah aktiviraj zvono
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
            >
              Odustani
            </button>
          </div>
        </div>
      )}

      {/* PHASE 2: INCOMING ANDROID FULL-SCREEN INTENT CALL */}
      {phase === "incoming" && (
        <div className="relative z-10 w-full max-w-md flex-1 flex flex-col items-center justify-between py-4 text-center">
          <div className="space-y-2 mt-4">
            <p className="text-xs text-slate-400 tracking-wide">
              {config.callbackAttempt > 0
                ? `Ponovljeni AI poziv (Razina 2 · Pokušaj #${config.callbackAttempt})`
                : "Dolazni Android Full-Screen poziv · Zora AI"}
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              Zora Asistent
            </h2>
            <p className="text-sm text-slate-300">
              {config.scheduleLabel} · {personaMeta.name}
            </p>
            <p className="text-xs text-emerald-400/90 pt-2">
              AlarmManager aktiviran — Gemini Live kanal spreman
            </p>
          </div>

          {/* Pulsing Ring Emblem */}
          <div className="relative my-10 flex items-center justify-center">
            <span className="absolute h-36 w-36 rounded-full border border-[#D95D24]/50 animate-ring-ripple" />
            <span
              className="absolute h-36 w-36 rounded-full border border-[#D95D24]/30 animate-ring-ripple"
              style={{ animationDelay: "0.7s" }}
            />
            <div className="relative h-28 w-28 rounded-full bg-[#151C28] border border-white/15 flex items-center justify-center">
              <Phone className="h-11 w-11 text-[#F97316]" />
            </div>
          </div>

          <div className="w-full space-y-6 mb-4">
            <div className="grid grid-cols-2 gap-6 max-w-xs mx-auto items-start">
              {/* Locked Decline button */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="h-16 w-16 rounded-full bg-white/8 border border-white/10 text-slate-500 flex items-center justify-center cursor-not-allowed"
                  title="Prekid nije dopušten bez provjere budnosti"
                >
                  <Lock className="h-6 w-6" />
                </button>
                <span className="text-xs text-slate-500">
                  Odbijanje zaključano
                </span>
              </div>

              {/* Primary Accept button */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => void startLiveSession()}
                  className="h-16 w-16 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white flex items-center justify-center transition-all shadow-lg shadow-emerald-950/50 cursor-pointer"
                >
                  <Phone className="h-7 w-7" />
                </button>
                <span className="text-xs text-white font-medium">
                  Javi se
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                tonesRef.current?.stopRingtone();
                onDismiss();
              }}
              className="text-xs text-slate-500 hover:text-slate-300 underline underline-offset-4 transition-colors py-2 px-3"
            >
              Prekini testnu simulaciju
            </button>
          </div>
        </div>
      )}

      {/* PHASE 3: LEVEL 2 CALLBACK 2-SECOND RE-DIAL WAIT */}
      {phase === "callback_wait" && (
        <div className="relative z-10 w-full max-w-md my-auto text-center space-y-5">
          <div className="mx-auto h-16 w-16 rounded-full bg-red-500/15 border border-red-500/35 flex items-center justify-center">
            <RotateCcw className="h-7 w-7 text-red-400" />
          </div>
          <h2 className="text-2xl font-semibold text-white">
            Razina 2: Ponovni poziv buđenja
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Zbog tišine trenutni poziv je zatvoren. Android Foreground Service ponovno pokreće Full-Screen zvono za{" "}
            <span className="font-mono font-semibold text-white tabular-nums">
              {callbackWaitSeconds} s
            </span>
            .
          </p>
        </div>
      )}

      {/* PHASE 4: OFFLINE FAIL-SAFE LOCAL ALARM */}
      {phase === "offline_failsafe" && (
        <div className="relative z-10 w-full max-w-md my-auto text-center space-y-6">
          <div className="mx-auto h-16 w-16 rounded-full bg-red-500/20 border border-red-500/40 flex items-center justify-center">
            <WifiOff className="h-7 w-7 text-red-400" />
          </div>
          <div>
            <p className="text-xs text-red-400 font-medium">
              Offline rezerva · Lokalni Android AlarmManager
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold text-white">
              Nema mreže za AI poziv
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Uređaj je offline — lokalni Android alarm odmah je preuzeo buđenje. Riješi zadatak za gašenje.
            </p>
          </div>

          <form
            onSubmit={handleOfflineVerify}
            className="bg-[#131925] border border-white/10 rounded-2xl p-6 space-y-4"
          >
            <p className="text-xs text-slate-400">Lokalna provjera budnosti</p>
            <div className="font-mono text-4xl font-semibold tabular-nums text-white">
              {offlineChallenge.a} + {offlineChallenge.b} = ?
            </div>
            <input
              type="number"
              inputMode="numeric"
              value={offlineInput}
              onChange={(e) => {
                setOfflineInput(e.target.value);
                setOfflineError(false);
              }}
              placeholder="Upiši točan zbroj"
              className="w-full px-4 py-3 rounded-xl bg-[#0B0F17] border border-white/15 text-center font-mono text-lg text-white focus:outline-none focus:border-[#D95D24]"
              autoFocus
            />
            {offlineError && (
              <p className="text-xs text-red-400">
                Netočan rezultat — pokušaj ponovno da ugasiš rezervni alarm.
              </p>
            )}
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#D95D24] hover:bg-[#C24F1B] text-white text-sm font-medium transition-colors min-h-[44px]"
            >
              Potvrdi i ugasi alarm
            </button>
          </form>
        </div>
      )}

      {/* PHASE 5: CONNECTING OR ACTIVE REAL-TIME GEMINI LIVE VOICE CALL */}
      {(phase === "connecting" || phase === "active") && (
        <div className="relative z-10 w-full max-w-2xl flex-1 flex flex-col justify-between gap-5">
          {/* Top Call Header */}
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs text-slate-400">
                {config.mode === "on_demand"
                  ? "Poziv na zahtjev · Dnevni plan"
                  : `Jutarnje buđenje · ${personaMeta.name}`}
              </p>
              <h2 className="text-xl sm:text-2xl font-semibold text-white mt-0.5">
                Zora AI ({config.voice})
              </h2>
              <p className="text-xs text-slate-400 mt-1 tabular-nums font-mono">
                {phase === "connecting"
                  ? "Povezivanje s Gemini Live audio kanalom..."
                  : `${formatDuration(callElapsed)} · ${
                      speakerOn ? "Zvučnik aktivan" : "Usmjeravanje na zvučnik..."
                    } · AEC uključen`}
              </p>
            </div>

            {config.mode !== "on_demand" && phase === "active" && (
              <button
                type="button"
                onClick={handleSimulateSilence}
                className="px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-xs text-slate-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                {escalationStage === "none"
                  ? "Testiraj tišinu (8 s)"
                  : "Testiraj Callback (15 s)"}
              </button>
            )}
          </div>

          {/* Escalation Alert Strip (Only shown when silence > 4s or Level 1 active) */}
          {config.mode !== "on_demand" &&
            (escalationStage !== "none" || silenceSeconds >= 4) && (
              <div
                className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-4 ${
                  escalationStage === "level1_alarm"
                    ? "bg-red-500/15 border-red-500/40 text-red-100"
                    : escalationStage === "level1_paused_vad"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-100"
                      : "bg-white/5 border-white/10 text-slate-200"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {escalationStage === "level1_alarm" ? (
                    <BellRing className="h-5 w-5 text-red-400 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0" />
                  )}
                  <div className="text-xs sm:text-sm leading-snug">
                    {escalationStage === "level1_alarm" && (
                      <span>
                        <strong>Razina 1: In-Call alarm aktivan.</strong> Izgovori punu, smislenu rečenicu (neuspjeli pokušaji: {failedMumbles}/3).
                      </span>
                    )}
                    {escalationStage === "level1_paused_vad" && (
                      <span>
                        <strong>Glas detektiran (VAD)</strong> — alarm pauziran {vadPauseRemaining} s dok STT potvrdi smislen govor.
                      </span>
                    )}
                    {escalationStage === "none" && (
                      <span>
                        Tišina detektirana — In-Call alarm aktivira se za{" "}
                        <span className="font-mono tabular-nums font-semibold">
                          {Math.max(0, 8 - silenceSeconds)} s
                        </span>
                        .
                      </span>
                    )}
                  </div>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-300 shrink-0">
                  {silenceSeconds}s / 15s
                </span>
              </div>
            )}

          {/* API Error Banner */}
          {errorMessage && (
            <div className="rounded-xl bg-red-500/15 border border-red-500/35 px-4 py-3 text-sm text-red-100 flex items-start justify-between gap-3">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => {
                  cleanupLiveCall();
                  onDismiss();
                }}
                className="text-xs underline underline-offset-2 shrink-0"
              >
                Zatvori
              </button>
            </div>
          )}

          {/* Central Acoustic Waveform + Status */}
          <div className="flex flex-col items-center justify-center py-3">
            <div
              className="flex items-center justify-center gap-1.5 h-20"
              aria-hidden="true"
            >
              {audioLevels.map((lvl, i) => (
                <div
                  key={i}
                  className={`w-1.5 rounded-full transition-all duration-100 ${
                    escalationStage === "level1_alarm"
                      ? "bg-red-400"
                      : aiSpeaking
                        ? "bg-[#F97316]"
                        : "bg-emerald-400"
                  }`}
                  style={{ height: `${Math.round(lvl * 72)}px` }}
                />
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {phase === "connecting"
                ? "Otvaranje dvosmjernog audio kanala..."
                : aiSpeaking
                  ? "Zora govori..."
                  : micAvailable && !micMuted
                    ? "Slušam tvoj odgovor (govori jasno u mikrofon)"
                    : "Mikrofon utišan — odgovori porukom ispod"}
            </p>
          </div>

          {/* Live Scrolling Transcript */}
          <div className="flex-1 min-h-[180px] max-h-[290px] overflow-y-auto rounded-2xl bg-[#121824] border border-white/10 p-4 space-y-3">
            {transcript.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                Transkript razgovora u stvarnom vremenu pojavit će se čim Zora započne poziv...
              </p>
            ) : (
              transcript.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-col ${
                    item.speaker === "user"
                      ? "items-end"
                      : item.speaker === "system"
                        ? "items-center"
                        : "items-start"
                  }`}
                >
                  {item.speaker === "system" ? (
                    <span className="text-[11px] text-slate-400 text-center py-0.5">
                      {item.text}
                    </span>
                  ) : (
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        item.speaker === "user"
                          ? "bg-[#D95D24] text-white"
                          : "bg-white/8 text-slate-100"
                      }`}
                    >
                      <div className="text-[11px] opacity-70 mb-0.5 flex items-center gap-1.5">
                        <span>{item.speaker === "user" ? "Ti" : "Zora AI"}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {item.timestamp}
                        </span>
                      </div>
                      <p>{item.text}</p>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Backup Text Input (works seamlessly alongside voice) */}
          <form onSubmit={handleSendTextReply} className="flex items-center gap-2">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Ili utipkaj svoj odgovor ovdje..."
              disabled={phase !== "active"}
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#121824] border border-white/12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D95D24] min-h-[44px]"
            />
            <button
              type="submit"
              disabled={phase !== "active" || !textInput.trim()}
              aria-label="Pošalji tekstualni odgovor"
              className="px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 disabled:opacity-40 text-white transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>

          {/* Bottom Call Controls */}
          <div className="pt-2 border-t border-white/10 flex flex-col items-center gap-3">
            <div className="flex items-center justify-center gap-6">
              {/* Mute */}
              <button
                type="button"
                onClick={() => setMicMuted((m) => !m)}
                disabled={!micAvailable}
                className={`flex flex-col items-center gap-1.5 min-w-[64px] ${
                  !micAvailable ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                }`}
              >
                <span
                  className={`h-12 w-12 rounded-full flex items-center justify-center transition-colors ${
                    micMuted
                      ? "bg-white text-[#0B0F17]"
                      : "bg-white/10 hover:bg-white/15 text-white"
                  }`}
                >
                  {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </span>
                <span className="text-[11px] text-slate-300">
                  {micMuted ? "Utišano" : "Mikrofon"}
                </span>
              </button>

              {/* End Call: Unlocked for On-Demand, Hold-to-Override Locked for Morning Accountability */}
              {config.mode === "on_demand" ? (
                <button
                  type="button"
                  onClick={() =>
                    finalizeCallToSummary(
                      {
                        coherenceSummary:
                          "On-Demand razgovor za dnevni fokus uspješno završen.",
                        confirmedTasks: [],
                      },
                      true
                    )
                  }
                  className="flex flex-col items-center gap-1.5 min-w-[72px] cursor-pointer"
                >
                  <span className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center transition-colors">
                    <PhoneOff className="h-6 w-6" />
                  </span>
                  <span className="text-[11px] text-slate-300">Završi</span>
                </button>
              ) : (
                <button
                  type="button"
                  onPointerDown={handleEmergencyHoldStart}
                  onPointerUp={handleEmergencyHoldEnd}
                  onPointerLeave={handleEmergencyHoldEnd}
                  className="flex flex-col items-center gap-1.5 min-w-[96px] cursor-pointer select-none"
                  title="AI završava poziv putem end_wakeup_call(). Drži 2 s samo za hitni prekid."
                >
                  <span className="relative h-14 w-14 rounded-full bg-white/8 border border-white/15 text-slate-300 flex items-center justify-center overflow-hidden">
                    {holdProgress > 0 && (
                      <span
                        className="absolute inset-0 bg-red-600/70 transition-all"
                        style={{
                          transform: `scaleY(${holdProgress / 100})`,
                          transformOrigin: "bottom",
                        }}
                      />
                    )}
                    <Lock className="relative z-10 h-5 w-5" />
                  </span>
                  <span className="text-[11px] text-slate-400 text-center">
                    {holdProgress > 0
                      ? "Drži za prekid..."
                      : "Zaključano (AI kraj)"}
                  </span>
                </button>
              )}

              {/* Speaker Toggle */}
              <button
                type="button"
                onClick={() => {
                  const next = !speakerOn;
                  setSpeakerOn(next);
                  playerRef.current?.setSpeakerMode(next);
                }}
                className="flex flex-col items-center gap-1.5 min-w-[64px] cursor-pointer"
              >
                <span
                  className={`h-12 w-12 rounded-full flex items-center justify-center transition-colors ${
                    speakerOn
                      ? "bg-white text-[#0B0F17]"
                      : "bg-white/10 hover:bg-white/15 text-white"
                  }`}
                >
                  {speakerOn ? (
                    <Volume2 className="h-5 w-5" />
                  ) : (
                    <VolumeX className="h-5 w-5" />
                  )}
                </span>
                <span className="text-[11px] text-slate-300">Zvučnik</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PHASE 6: WAKE-UP VERIFIED SUMMARY */}
      {phase === "completed" && completion && (
        <div className="relative z-10 w-full max-w-lg my-auto bg-[#131A26] border border-white/12 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              </div>
              <div>
                <p className="text-xs text-emerald-400">
                  end_wakeup_call() izvršen · Sesija spremljena
                </p>
                <h2 className="text-xl font-semibold text-white">
                  Dobro jutro — budnost potvrđena
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Zatvori sažetak"
              className="p-2 text-slate-400 hover:text-white rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <p className="text-sm text-slate-200 leading-relaxed">
            {completion.coherenceSummary}
          </p>

          {completion.confirmedTasks.length > 0 && (
            <div className="border-t border-white/10 pt-4 space-y-2">
              <h3 className="text-xs font-medium text-slate-400">
                Potvrđeni jutarnji prioriteti
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-100">
                {completion.confirmedTasks.map((task, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="font-mono text-xs text-[#F97316] mt-0.5 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <span>{task}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-400 border-t border-white/10 pt-4">
            <span className="font-mono tabular-nums">
              Trajanje: {formatDuration(callElapsed)}
            </span>
            {typeof completion.wakefulnessScore === "number" && (
              <span className="font-mono tabular-nums">
                Procjena budnosti: {completion.wakefulnessScore}/10
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="w-full py-3 rounded-xl bg-[#D95D24] hover:bg-[#C24F1B] text-white text-sm font-medium transition-colors min-h-[44px]"
          >
            Povratak na raspored
          </button>
        </div>
      )}
    </div>
  );
}
