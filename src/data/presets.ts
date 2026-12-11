import type {
  AlarmSchedule,
  DayCode,
  DifficultyLevel,
  PersonaId,
  VoiceName,
  WakeupSessionRecord,
} from "../types";

export const DAY_LABELS: { code: DayCode; short: string; full: string }[] = [
  { code: 1, short: "Pon", full: "Ponedjeljak" },
  { code: 2, short: "Uto", full: "Utorak" },
  { code: 3, short: "Sri", full: "Srijeda" },
  { code: 4, short: "Čet", full: "Četvrtak" },
  { code: 5, short: "Pet", full: "Petak" },
  { code: 6, short: "Sub", full: "Subota" },
  { code: 0, short: "Ned", full: "Nedjelja" },
];

export const PERSONA_OPTIONS: {
  id: PersonaId;
  name: string;
  tagline: string;
  description: string;
  recommendedVoice: VoiceName;
}[] = [
  {
    id: "coach",
    name: "Podržavajući trener",
    tagline: "Topao i dosljedan",
    description: "Pomaže ti fokusirati se na prvi korak bez nepotrebnog stresa, ali ne dopušta povratak u krevet.",
    recommendedVoice: "Zephyr",
  },
  {
    id: "strict",
    name: "Strogi instruktor",
    tagline: "Bez izgovora",
    description: "Kratke, izravne upute i čvrsta provjera budnosti. Idealno za teška jutra.",
    recommendedVoice: "Fenrir",
  },
  {
    id: "calm",
    name: "Mirni strateg",
    tagline: "Staložen i jasan",
    description: "Smiren jutarnji brifing za bistru glavu i jasan redoslijed prioriteta.",
    recommendedVoice: "Charon",
  },
  {
    id: "energetic",
    name: "Energični motivator",
    tagline: "Dinamičan start",
    description: "Podiže energiju odmah nakon javljanja uz vedar, brz i konkretan dijalog.",
    recommendedVoice: "Puck",
  },
];

export const VOICE_OPTIONS: {
  id: VoiceName;
  label: string;
  character: string;
}[] = [
  { id: "Zephyr", label: "Zephyr", character: "Svjež i razgovoran" },
  { id: "Kore", label: "Kore", character: "Jasan i smiren" },
  { id: "Fenrir", label: "Fenrir", character: "Dubok i autoritativan" },
  { id: "Puck", label: "Puck", character: "Živahan i vedar" },
  { id: "Charon", label: "Charon", character: "Staložen i topao" },
  { id: "Aoede", label: "Aoede", character: "Mekan i artikuliran" },
];

export const DIFFICULTY_OPTIONS: {
  id: DifficultyLevel;
  label: string;
  detail: string;
}[] = [
  {
    id: "easy",
    label: "Lagana",
    detail: "Prisjećanje jučerašnjeg dana + glavna obveza danas",
  },
  {
    id: "medium",
    label: "Srednja",
    detail: "Detalji od jučer + gdje moraš biti i s kim se vidiš danas",
  },
  {
    id: "hard",
    label: "Zahtjevna",
    detail: "Dublje prisjećanje na jučer + precizan plan susreta i rokova",
  },
];

export const INITIAL_SCHEDULES: AlarmSchedule[] = [
  {
    id: "sched-workday",
    label: "Radni dan — Sastanci i fokus",
    time: "06:30",
    days: [1, 2, 3, 4, 5],
    enabled: true,
    persona: "coach",
    voice: "Zephyr",
    difficulty: "medium",
    morningContext:
      "U 09:30 sastanak s timom u uredu oko prezentacije za klijenta, u 13:00 ručak s Markom i predaja izvještaja do 16:00.",
    failSafeSeconds: 45,
  },
  {
    id: "sched-weekend",
    label: "Subotnji dogovori",
    time: "08:00",
    days: [6],
    enabled: true,
    persona: "energetic",
    voice: "Puck",
    difficulty: "easy",
    morningContext:
      "U 10:00 kava s Ivanom u centru grada, a u 12:30 obiteljski ručak kod roditelja.",
    failSafeSeconds: 45,
  },
  {
    id: "sched-strict",
    label: "Rani let / Putovanje",
    time: "05:15",
    days: [],
    enabled: false,
    persona: "strict",
    voice: "Fenrir",
    difficulty: "hard",
    morningContext:
      "Moram biti na zračnoj luci najkasnije u 06:15 i naći se s kolegicom Anom kod ulaza za prijavu.",
    failSafeSeconds: 45,
  },
];

export const INITIAL_HISTORY: WakeupSessionRecord[] = [
  {
    id: "hist-1",
    startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    endedAt: new Date(Date.now() - 24 * 60 * 60 * 1000 + 58 * 1000).toISOString(),
    durationSeconds: 58,
    callType: "scheduled",
    scheduleLabel: "Radni dan — Sastanci i fokus",
    persona: "coach",
    voice: "Zephyr",
    maxEscalation: "none",
    verifiedAwake: true,
    coherenceSummary:
      "Korisnik se jasno prisjetio jučerašnjeg popodneva te precizno naveo današnji sastanak, lokaciju i dogovor s Markom.",
    confirmedTasks: [
      "Sastanak s timom u uredu u 09:30",
      "Ručak s Markom u 13:00 i predaja izvještaja do 16:00",
    ],
    wakefulnessScore: 9,
    transcript: [
      {
        id: "t1",
        speaker: "ai",
        text: "Dobro jutro! Za početak da pokrenemo pamćenje — čega se sjećaš da si zadnje radio jučer navečer i s kim si se čuo?",
        timestamp: "06:30:04",
      },
      {
        id: "t2",
        speaker: "user",
        text: "Dobro jutro, jučer navečer sam dovršavao slajdove za klijenta i čuo sam se s Markom da potvrdimo današnji ručak.",
        timestamp: "06:30:19",
      },
      {
        id: "t3",
        speaker: "ai",
        text: "Odlično, bistro razmišljaš! A recite mi još što te danas čeka — u koliko sati moraš biti u uredu i do kad predaješ izvještaj?",
        timestamp: "06:30:27",
      },
      {
        id: "t4",
        speaker: "user",
        text: "U devet i trideset imam sastanak s timom u uredu, u jedan se vidim s Markom, a izvještaj šaljem do šesnaest sati.",
        timestamp: "06:30:41",
      },
      {
        id: "t5",
        speaker: "ai",
        text: "Sve jasno i posloženo. Budnost je potvrđena — zaključujem poziv i želim ti sjajan dan!",
        timestamp: "06:30:51",
      },
    ],
  },
];

export const ANDROID_MANIFEST_SNIPPET = `<!-- AndroidManifest.xml — Obavezne Android ovlasti za Zoru -->
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
<uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_PHONE_CALL" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />`;

export const KOTLIN_POC_SNIPPET = `// ZoraWakeupScheduler.kt — Nativni Android AlarmManager + Full-Screen Intent + AudioManager PoC
package hr.zora.wakeup

import android.app.*
import android.content.*
import android.media.AudioManager
import android.media.audiofx.AcousticEchoCanceler
import android.os.Build
import androidx.core.app.NotificationCompat

object ZoraWakeupScheduler {
    fun scheduleExactWakeup(context: Context, triggerAtMillis: Long, scheduleId: String) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(context, ZoraAlarmReceiver::class.java).apply {
            putExtra("schedule_id", scheduleId)
        }
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            scheduleId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        // setAlarmClock() budi Android pouzdano i u Doze načinu uštede baterije
        val clockInfo = AlarmManager.AlarmClockInfo(triggerAtMillis, pendingIntent)
        alarmManager.setAlarmClock(clockInfo, pendingIntent)
    }
}

class ZoraAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val callIntent = Intent(context, FullScreenCallActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("schedule_id", intent.getStringExtra("schedule_id"))
        }
        val fullScreenPending = PendingIntent.getActivity(
            context, 1001, callIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Full-Screen Intent prikazuje dolazni AI poziv direktno preko zaključanog ekrana
        val notification = NotificationCompat.Builder(context, "zora_wakeup_calls")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Zora AI Asistent")
            .setContentText("Dolazni jutarnji poziv — provjera budnosti")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setFullScreenIntent(fullScreenPending, true)
            .setOngoing(true)
            .build()

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(42, notification)
    }
}

object ZoraAudioRouter {
    fun routeToSpeakerWithAEC(context: Context, audioSessionId: Int) {
        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        // Prebaci na vanjski zvučnik ako nisu spojene slušalice
        val hasHeadset = audioManager.isWiredHeadsetOn || audioManager.isBluetoothScoOn
        if (!hasHeadset) {
            audioManager.isSpeakerphoneOn = true
        }
        if (AcousticEchoCanceler.isAvailable()) {
            AcousticEchoCanceler.create(audioSessionId)?.enabled = true
        }
    }
}`;
