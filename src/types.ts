export type PersonaId = 'coach' | 'strict' | 'calm' | 'energetic';

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type VoiceName = 'Zephyr' | 'Kore' | 'Fenrir' | 'Puck' | 'Charon' | 'Aoede';

export type UserProfileId = 'general' | 'employed' | 'university' | 'high_school' | 'freelancer';

export type DayCode = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Ned, 1 = Pon ... 6 = Sub

export interface AlarmSchedule {
  id: string;
  label: string;
  time: string; // "HH:MM" 24h format
  days: DayCode[]; // empty = jednokratno
  enabled: boolean;
  persona: PersonaId;
  voice: VoiceName;
  difficulty: DifficultyLevel;
  userProfile?: UserProfileId;
  morningContext: string;
  failSafeSeconds: number; // default 45s
  lastTriggeredKey?: string; // "YYYY-MM-DD HH:MM" to prevent duplicate firing in same minute
}

export interface TranscriptEntry {
  id: string;
  speaker: 'ai' | 'user' | 'system';
  text: string;
  timestamp: string;
}

export type EscalationStage = 'none' | 'level1_alarm' | 'level1_paused_vad' | 'level2_callback';

export interface WakeupSessionRecord {
  id: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  callType: 'scheduled' | 'simulated' | 'on_demand' | 'offline_failsafe';
  scheduleLabel: string;
  persona: PersonaId;
  voice: VoiceName;
  maxEscalation: 'none' | 'level1' | 'level2' | 'failsafe';
  verifiedAwake: boolean;
  coherenceSummary: string;
  confirmedTasks: string[];
  wakefulnessScore?: number;
  transcript: TranscriptEntry[];
}

export type CallMode = 'scheduled' | 'simulated' | 'on_demand';

export type CallPhase =
  | 'idle'
  | 'countdown'
  | 'incoming'
  | 'connecting'
  | 'active'
  | 'callback_wait'
  | 'offline_failsafe'
  | 'completed';

export interface ActiveCallConfig {
  mode: CallMode;
  scheduleId?: string;
  scheduleLabel: string;
  persona: PersonaId;
  voice: VoiceName;
  difficulty: DifficultyLevel;
  userProfile: UserProfileId;
  yesterdayQuestions: string[];
  todayQuestions: string[];
  morningContext: string;
  callbackAttempt: number;
}

export interface AndroidPermissionsState {
  exactAlarmGranted: boolean;
  fullScreenIntentGranted: boolean;
  batteryUnrestricted: boolean;
  microphoneGranted: boolean;
  testCallCompleted: boolean;
}
