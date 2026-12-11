import "dotenv/config";
import express from "express";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Dedicated module-scope Live API client (v1beta is required for BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Standard server-side client for text assistance endpoints
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_VOICES = new Set([
  "Zephyr",
  "Kore",
  "Fenrir",
  "Puck",
  "Charon",
  "Aoede",
]);

interface CallStartPayload {
  mode?: "scheduled" | "simulated" | "on_demand";
  scheduleLabel?: string;
  persona?: "coach" | "strict" | "calm" | "energetic";
  voice?: string;
  difficulty?: "easy" | "medium" | "hard";
  userProfile?: "general" | "employed" | "university" | "high_school" | "freelancer";
  yesterdayQuestions?: string[];
  todayQuestions?: string[];
  morningContext?: string;
  callbackAttempt?: number;
}

const endWakeupCallDeclaration: FunctionDeclaration = {
  name: "end_wakeup_call",
  description:
    "Završava jutarnji AI poziv buđenja na Androidu (gasi ForegroundService i zatvara Full-Screen poziv) tek nakon što je korisnik koherentno i smisleno potvrdio da je budan.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      coherenceSummary: {
        type: Type.STRING,
        description:
          "Kratak sažetak na hrvatskom jeziku kako je korisnik pokazao budnost i fokus.",
      },
      confirmedTasks: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          "Popis 1 do 3 jutarnja prioriteta ili koraka koje je korisnik izgovorio ili potvrdio.",
      },
      wakefulnessScore: {
        type: Type.NUMBER,
        description: "Procjena budnosti korisnika od 1 do 10.",
      },
    },
    required: ["coherenceSummary", "confirmedTasks", "wakefulnessScore"],
  },
};

function buildSystemInstruction(cfg: CallStartPayload): string {
  const personaMap: Record<string, string> = {
    coach:
      "Ti si Zora, topao ali dosljedan osobni partner za jutarnju odgovornost (accountability coach). Govoriš prirodno, ljudski i motivirajuće na hrvatskom jeziku.",
    strict:
      "Ti si Zora, odlučan, izravan i discipliniran trener bez izgovora. Govoriš kratko, autoritativno i energično na hrvatskom jeziku — ne prihvaćaš mrmljanje niti odgađanje.",
    calm:
      "Ti si Zora, miran, pribran i fokusiran jutarnji strateg. Govoriš smirenim, jasnim glasom na hrvatskom jeziku, pomažeš korisniku da razbistri misli i definira prvi korak.",
    energetic:
      "Ti si Zora, vedar, pun energije i entuzijastičan jutarnji partner. Govoriš dinamično i optimistično na hrvatskom jeziku kako bi odmah podigao raspoloženje.",
  };

  const profileMap: Record<string, string> = {
    employed: "Profil korisnika: zaposlen (posao, sastanci, kolege, radni rokovi).",
    university: "Profil korisnika: student na fakultetu (predavanja, vježbe, učenje, kolokviji, kolege).",
    high_school: "Profil korisnika: srednjoškolac (škola, predmeti, ispiti, razred i društvo).",
    freelancer: "Profil korisnika: poduzetnik / freelancer (klijenti, projekti, vlastiti raspored i rokovi).",
    general: "Profil korisnika: općeniti svakodnevni profil.",
  };

  const difficultyMap: Record<string, string> = {
    easy:
      "Kognitivna provjera (Lagana): Aktiviraj mozak s 1–2 konkretna pitanja — odaberi jedno pitanje iz baze o jučerašnjem danu i jedno pitanje iz baze o tekućem danu (isključivo zbog koje se obveze budi ili s kime se treba naći). Prihvati čim korisnik odgovori s barem 2 jasne, suvisle rečenice.",
    medium:
      "Kognitivna provjera (Srednja): Kombiniraj aktivaciju pamćenja (1–2 konkretna pitanja iz baze o jučerašnjem danu) i pitanje iz baze o tekućem danu (isključivo zbog koje se obveze budi ili s kime se treba naći nakon buđenja). Ne završavaj dok korisnik konkretno i suvislo ne odgovori na oba dijela.",
    hard:
      "Kognitivna provjera (Zahtjevna): Zahtijevaj barem 3 koherentne razmjene — postavi dva konkretna pitanja iz baze o jučerašnjem danu uz kratko potpitanje za detalj, a zatim iz baze o tekućem danu provjeri točno zbog koje se obveze budi i s kime se treba naći.",
  };

  const mode = cfg.mode ?? "simulated";
  const personaText = personaMap[cfg.persona ?? "coach"] ?? personaMap.coach;
  const profileText = profileMap[cfg.userProfile ?? "employed"] ?? profileMap.general;
  const difficultyText =
    difficultyMap[cfg.difficulty ?? "medium"] ?? difficultyMap.medium;
  const contextText = (cfg.morningContext ?? "").trim()
    ? `Korisnikove današnje obveze i susreti: "${cfg.morningContext!.trim()}".`
    : "Korisnik nije unio konkretan raspored; pitaj ga zbog koje se obveze budi ili s kime se treba naći nakon buđenja.";

  const defaultYesterdayBank = [
    "Koji ti je bio najveći obrok jučer i što si točno jeo?",
    "Jesi li jučer jeo nešto slatko i što je to bilo?",
    "Tko je zadnja osoba s kojom si jučer razgovarao?",
    "Gdje si proveo većinu jučerašnjeg popodneva?",
  ];
  const yesterdayPool =
    Array.isArray(cfg.yesterdayQuestions) && cfg.yesterdayQuestions.length > 0
      ? cfg.yesterdayQuestions.slice(0, 10)
      : defaultYesterdayBank;

  const defaultTodayBank = [
    "Zbog koje se točno obveze danas budiš u ovo vrijeme?",
    "S kime se danas trebaš naći nakon što se probudiš?",
    "Koja je prva obveza zbog koje danas moraš biti budan na vrijeme?",
    "Gdje i s kime imaš prvi susret nakon buđenja?",
  ];
  const todayPool =
    Array.isArray(cfg.todayQuestions) && cfg.todayQuestions.length > 0
      ? cfg.todayQuestions.slice(0, 6)
      : defaultTodayBank;

  const yesterdayBankText = `BAZA PITANJA O JUČERAŠNJEM DANU (odaberi 1–2 pitanja za aktivaciju pamćenja):\n${yesterdayPool
    .map((q) => `- ${q}`)
    .join("\n")}`;

  const todayBankText = `BAZA PITANJA O TEKUĆEM DANU (za tekući dan postavljaj ISKLJUČIVO pitanja iz ove teme — zbog koje se obveze korisnik budi ili s kime se treba naći nakon buđenja):\n${todayPool
    .map((q) => `- ${q}`)
    .join("\n")}`;

  const callbackText =
    (cfg.callbackAttempt ?? 0) > 0
      ? `VAŽNO: Ovo je ponovljeni VoIP callback poziv (pokušaj #${cfg.callbackAttempt}) jer je korisnik zašutio u prethodnom pozivu i postoji rizik da je ponovno zaspao! Odmah ga glasno i jasno prozovi na početku.`
      : "";

  if (mode === "on_demand") {
    return [
      personaText,
      profileText,
      "Ovo je korisnikov poziv na zahtjev (On-Demand) za brzi dogovor oko današnjih obveza i susreta.",
      contextText,
      todayBankText,
      "Govori isključivo na hrvatskom jeziku, kratkim i prirodnim telefonskim rečenicama (maksimalno 2–3 rečenice po odgovoru, bez nabrajanja s markdownom).",
      "Drži se pitanja oko toga koje obveze čekaju korisnika i s kime se treba naći. Kad korisnik kaže da je spreman završiti poziv, pozdravi se kratko i pozovi alat end_wakeup_call().",
    ].join("\n\n");
  }

  return [
    personaText,
    profileText,
    `Naziv rasporeda buđenja: "${cfg.scheduleLabel ?? "Jutarnje buđenje"}".`,
    contextText,
    yesterdayBankText,
    todayBankText,
    callbackText,
    difficultyText,
    "KLJUČNA PRAVILA ZA TELEFONSKI POZIV BUĐENJA:",
    "1. Govori isključivo na hrvatskom jeziku, kratko i razgovorno (1 do 3 rečenice po javljanju), kao u pravom telefonskom pozivu.",
    "2. FOKUS NA AKTIVACIJU MOZGA: Za jučerašnji dan biraj konkretna pitanja iz baze o jučer (npr. najveći obrok, slatko, aktivnosti prema profilu). Za tekući dan pitaj ISKLJUČIVO zbog koje se obveze budi ili s kime se treba naći nakon što se probudi.",
    "3. ZABRANJENE TEME: Nemoj pitati niti predlagati fizičke radnje nakon buđenja (npr. voda, kava, umivanje, istezanje, ustajanje iz kreveta) niti općenita pitanja o raspoloženju.",
    "4. NIKADA ne prihvaćaj jednosložno mrmljanje ('da', 'aha', 'dobro', 'jesam', 'hmm') kao dokaz budnosti. Ako korisnik samo promrmlja, traži jasan i konkretan odgovor punom rečenicom.",
    "5. Poziv je zaključan dok ti ne pozoveš alat end_wakeup_call(). Smiješ pozvati end_wakeup_call() TEK KADA si doista siguran da je korisnik kognitivno budan i prošao provjeru.",
    "6. Neposredno prije ili u trenutku kad pozoveš end_wakeup_call(), izgovori kratak i snažan jutarnji pozdrav za dobar početak dana.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || msg.includes("403")) {
    return "API ključ nije valjan ili nedostaje ovlast. Provjerite GEMINI_API_KEY u Settings > Secrets panelu.";
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
    return "Dosegnuto je ograničenje kvota za Gemini API. Pokušajte ponovno za nekoliko trenutaka ili provjerite API ključ u Settings > Secrets.";
  }
  return `Pogreška u povezivanju s Gemini Live glasovnim modelom: ${msg}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Health & API readiness route
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
      liveModel: "gemini-4-live",
      timestamp: new Date().toISOString(),
    });
  });

  // Helper endpoint to generate personalized morning accountability context prompts
  app.post("/api/suggest-context", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Nedostaje GEMINI_API_KEY u okruženju poslužitelja (Settings > Secrets).",
      });
      return;
    }

    const goal = typeof req.body?.goal === "string" ? req.body.goal.trim() : "";
    const persona = typeof req.body?.persona === "string" ? req.body.persona : "coach";

    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Generiraj 3 kratka, realistična prijedloga dnevnog konteksta (svaki po 1 rečenicu na hrvatskom jeziku, max 115 znakova) za AI asistenta za buđenje. Fokusiraj se isključivo na to što korisnika danas čeka za odraditi, gdje mora biti i s kim se mora vidjeti (BEZ fizičkih jutarnjih rutina poput čaše vode, kave ili istezanja). Ton asistenta: ${persona}. Korisnikova tema ili fokus: ${goal || "sastanci, ključni rokovi i dogovori s ljudima danas"}.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["suggestions"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 3) : [],
      });
    } catch (err) {
      res.status(502).json({ error: formatGeminiError(err) });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  // Only upgrade /api/live-call WebSockets so other dev routes remain untouched
  server.on("upgrade", (request, socket, head) => {
    const pathname = new URL(request.url ?? "/", `http://${request.headers.host}`).pathname;
    if (pathname === "/api/live-call") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    }
  });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosing = false;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeSession = () => {
      if (isClosing) return;
      isClosing = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    };

    clientWs.on("message", async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "start") {
        if (!process.env.GEMINI_API_KEY) {
          sendToClient({
            type: "error",
            message:
              "GEMINI_API_KEY nije konfiguriran. Dodajte ključ u Settings > Secrets panelu kako biste koristili Gemini Live glasovni poziv.",
          });
          return;
        }

        const config = (msg.config ?? {}) as CallStartPayload;
        const voiceName =
          typeof config.voice === "string" && ALLOWED_VOICES.has(config.voice)
            ? config.voice
            : "Zephyr";

        try {
          const systemInstruction = buildSystemInstruction(config);

          liveSession = await liveAi.live.connect({
            model: "gemini-4-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [{ functionDeclarations: [endWakeupCallDeclaration] }],
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                sendToClient({ type: "ready", voice: voiceName });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;

                if (content?.inputTranscription?.text) {
                  sendToClient({
                    type: "input_transcript",
                    text: content.inputTranscription.text,
                  });
                }

                if (content?.outputTranscription?.text) {
                  sendToClient({
                    type: "output_transcript",
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendToClient({
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content?.interrupted) {
                  sendToClient({ type: "interrupted" });
                }

                if (content?.turnComplete) {
                  sendToClient({ type: "turn_complete" });
                }

                if (message.toolCall?.functionCalls?.length) {
                  for (const call of message.toolCall.functionCalls) {
                    if (call.name === "end_wakeup_call") {
                      const args = (call.args ?? {}) as Record<string, unknown>;
                      sendToClient({
                        type: "end_wakeup_call",
                        args: {
                          coherenceSummary:
                            typeof args.coherenceSummary === "string"
                              ? args.coherenceSummary
                              : "Korisnik je koherentno potvrdio budnost.",
                          confirmedTasks: Array.isArray(args.confirmedTasks)
                            ? args.confirmedTasks.map(String)
                            : [],
                          wakefulnessScore:
                            typeof args.wakefulnessScore === "number"
                              ? args.wakefulnessScore
                              : 9,
                        },
                      });

                      try {
                        liveSession?.sendToolResponse({
                          functionResponses: [
                            {
                              id: call.id,
                              name: call.name,
                              response: {
                                status: "ok",
                                action: "android_end_call_dispatched",
                                message:
                                  "Poziv je uspješno zaključen. Reci kratko 'Dobar dan i sretno!' ako već nisi.",
                              },
                            },
                          ],
                        });
                      } catch {
                        // session may already be closing
                      }
                    }
                  }
                }
              },
              onerror: (event: ErrorEvent) => {
                sendToClient({
                  type: "error",
                  message: formatGeminiError(event.error ?? event.message ?? "WebSocket error"),
                });
              },
              onclose: (event: CloseEvent) => {
                if (!isClosing) {
                  sendToClient({
                    type: "session_closed",
                    code: event.code,
                    reason: event.reason || "Sesija je zatvorena.",
                  });
                }
              },
            },
          });

          // Trigger the AI to speak immediately upon call answer
          const openingPrompt =
            config.mode === "on_demand"
              ? "[Korisnik je upravo pokrenuo poziv na zahtjev. Odmah ga srdačno pozdravi i pitaj što ga danas čeka za odraditi, gdje mora biti ili s kim se vidi.]"
              : (config.callbackAttempt ?? 0) > 0
                ? `[Korisnik se javio na ponovljeni VoIP callback poziv #${config.callbackAttempt} nakon što je zašutio. Odmah ga energično prozovi i postavi konkretno pitanje za aktivaciju pamćenja o jučerašnjem danu.]`
                : "[Korisnik se upravo javio na dolazni jutarnji VoIP poziv buđenja. Odmah ga pozdravi u svom tonu i odmah postavi kratko, konkretno pitanje za aktivaciju mozga — da se prisjeti nečega što je radio jučer (ne pitaj o fizičkim radnjama poput vode ili ustajanja).]";

          liveSession.sendRealtimeInput({ text: openingPrompt });
        } catch (err) {
          sendToClient({
            type: "error",
            message: formatGeminiError(err),
          });
        }
        return;
      }

      if (msg.type === "audio" && typeof msg.data === "string" && liveSession) {
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {
          // ignore transient send errors while closing
        }
        return;
      }

      if (msg.type === "text" && typeof msg.text === "string" && liveSession) {
        const cleanText = msg.text.trim();
        if (cleanText) {
          try {
            liveSession.sendRealtimeInput({ text: cleanText });
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === "escalation_notice" && liveSession) {
        try {
          liveSession.sendRealtimeInput({
            text: "[SUSTAV: Korisnik šuti već 8 sekundi i aktiviran je In-Call zvučni alarm. Kratko i odlučno ga prozovi da odgovori punom rečenicom kako bi ugasio alarm.]",
          });
        } catch {
          // ignore
        }
        return;
      }

      if (msg.type === "stop") {
        closeSession();
      }
    });

    clientWs.on("close", () => {
      closeSession();
    });

    clientWs.on("error", () => {
      closeSession();
    });
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Zora server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
