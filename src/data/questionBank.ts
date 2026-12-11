import type { UserProfileId } from "../types";

export interface UserProfileOption {
  id: UserProfileId;
  label: string;
  description: string;
}

export const USER_PROFILE_OPTIONS: UserProfileOption[] = [
  {
    id: "employed",
    label: "Zaposlen",
    description: "Posao, sastanci, kolege i dnevni rokovi",
  },
  {
    id: "university",
    label: "Fakultet",
    description: "Predavanja, kolokviji, učenje i kolege",
  },
  {
    id: "high_school",
    label: "Srednjoškolac",
    description: "Nastava, predmeti, ispiti i društvo",
  },
  {
    id: "freelancer",
    label: "Poduzetnik",
    description: "Klijenti, projekti i vlastiti raspored",
  },
  {
    id: "general",
    label: "Općenito",
    description: "Svakodnevna pitanja bez specifičnog profila",
  },
];

/**
 * Core episodic-memory activation questions about yesterday (always included).
 */
export const GENERAL_YESTERDAY_QUESTIONS: string[] = [
  "Koji ti je bio najveći obrok jučer i što si točno jeo?",
  "Jesi li jučer jeo nešto slatko i što je to bilo?",
  "Tko je zadnja osoba s kojom si jučer razgovarao ili se dopisivao?",
  "Gdje si proveo većinu jučerašnjeg popodneva?",
  "Koja ti je stvar jučer najviše ostala u sjećanju?",
  "Što si zadnje gledao, čitao ili slušao prije nego što si sinoć zaspao?",
  "Koji je bio najkorisniji dio tvog jučerašnjeg dana?",
  "Jesi li jučer obavio nešto što si ranije odgađao?",
];

/**
 * Profile-specific yesterday-recall questions (expandable per user lifestyle).
 */
export const PROFILE_YESTERDAY_QUESTIONS: Record<UserProfileId, string[]> = {
  general: [],
  employed: [
    "Koji si zadatak jučer zadnje dovršio na poslu?",
    "S kojim si kolegom ili klijentom jučer imao najvažniji razgovor?",
    "Što ti je jučer na poslu uzelo najviše vremena?",
    "Je li ostalo nešto od jučerašnjeg posla što danas moraš nastaviti?",
  ],
  university: [
    "Na kojem si predavanju, seminaru ili vježbama jučer bio?",
    "Što si jučer učio ili ponavljao za fakultet?",
    "S kojim si kolegom s faksa jučer pričao ili bio na kavi?",
    "Jesi li jučer predao neki zadatak ili pripremao nešto za kolokvij?",
  ],
  high_school: [
    "Koji ti je sat u školi jučer bio najzanimljiviji, a koji najteži?",
    "S kim si jučer proveo najviše vremena pod odmorom ili poslije nastave?",
    "Jesi li jučer pisao kakvu zadaću ili učio za neki predmet?",
    "Što se zanimljivo dogodilo jučer u razredu ili nakon škole?",
  ],
  freelancer: [
    "Na kojem si projektu ili zadatku za klijenta jučer najviše radio?",
    "S kojim si klijentom ili suradnikom jučer komunicirao?",
    "Koja ti je jučerašnja odluka ili ideja bila najvažnija za posao?",
    "Jesi li jučer zatvorio neku ponudu, isporuku ili dogovor?",
  ],
};

/**
 * Questions about the current day (tekući dan):
 * Strictly limited to the obligation the user is waking up for
 * and who they need to meet after waking up.
 */
export const TODAY_QUESTIONS: string[] = [
  "Zbog koje se točno obveze danas budiš u ovo vrijeme?",
  "S kime se danas trebaš naći nakon što se probudiš?",
  "Koja je prva obveza zbog koje danas moraš biti budan na vrijeme?",
  "Gdje i s kime imaš prvi susret nakon buđenja?",
  "Koju bi konkretnu obvezu ili susret propustio ako bi sada nastavio spavati?",
];

export function getQuestionsForProfile(
  profile: UserProfileId,
  customQuestions: string[] = []
): string[] {
  const profilePool = PROFILE_YESTERDAY_QUESTIONS[profile] ?? [];
  const cleanedCustom = customQuestions
    .map((q) => q.trim())
    .filter(Boolean);
  return [...cleanedCustom, ...GENERAL_YESTERDAY_QUESTIONS, ...profilePool];
}

export function getTodayQuestions(customTodayQuestions: string[] = []): string[] {
  const cleanedCustom = customTodayQuestions
    .map((q) => q.trim())
    .filter(Boolean);
  return [...cleanedCustom, ...TODAY_QUESTIONS];
}

/**
 * Builds a varied, randomized subset of yesterday questions to send to Gemini Live
 * so every morning call feels fresh and tailored to the user's profile.
 */
export function selectQuestionsForCall(
  profile: UserProfileId,
  customQuestions: string[] = []
): string[] {
  const all = getQuestionsForProfile(profile, customQuestions);
  const shuffled = [...all].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(8, shuffled.length));
}

export function selectTodayQuestionsForCall(
  customTodayQuestions: string[] = []
): string[] {
  const all = getTodayQuestions(customTodayQuestions);
  const shuffled = [...all].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(5, shuffled.length));
}
