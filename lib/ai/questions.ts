// Spec 030. The only questions the dietitian may ask, and the only answers they take. The model picks a question by its id; it can
// never word its own, and the customer can never type an answer, so nothing typed reaches the model.
export interface QuestionPerson {
  conditions?: string[];
  pregnant?: boolean;
  breastfeeding?: boolean;
}

export interface Question {
  id: string;
  text: string;
  /** Asked before any plan is made, for the people it applies to. */
  required: boolean;
  /** More than one choice may be picked; stored comma separated. */
  multi?: boolean;
  /** An answer older than this many days no longer counts: it goes out of date, so it is asked again. */
  staleAfterDays?: number;
  choices: { value: string; label: string }[];
  applies(p: QuestionPerson): boolean;
}

const c = (value: string, label: string) => ({ value, label });
/** AC-DIE-08: a medical question can always be answered this way; the dietitian then checks. */
export const UNSURE = "unsure";
const unsure = c(UNSURE, "I don't know");
const has = (p: QuestionPerson, ...names: string[]) => names.some((n) => p.conditions?.includes(n));
const anyone = () => true;

export const QUESTIONS: Question[] = [
  { id: "pregnancy_stage", text: "How far along is the pregnancy?", required: true, staleAfterDays: 60, applies: (p) => p.pregnant === true,
    choices: [c("first", "First 3 months"), c("second", "4 to 6 months"), c("third", "7 months or more"), unsure] },
  { id: "breastfeeding_months", text: "How old is the baby being breastfed?", required: true, staleAfterDays: 60, applies: (p) => p.breastfeeding === true,
    choices: [c("under_6", "Under 6 months"), c("6_to_12", "6 to 12 months"), c("over_12", "Over a year"), unsure] },
  { id: "kidney_stage", text: "What did the doctor say about the kidneys?", required: true, applies: (p) => has(p, "kidney"),
    choices: [c("early", "Stage 1 or 2"), c("stage_3", "Stage 3"), c("late", "Stage 4 or 5"), c("dialysis", "On dialysis"), unsure] },
  { id: "diabetes_type", text: "Which kind of diabetes is it?", required: true, applies: (p) => has(p, "diabetes"),
    choices: [c("type_1", "Type 1"), c("type_2", "Type 2"), c("gestational", "During pregnancy"), c("prediabetes", "Borderline (prediabetes)"), unsure] },
  { id: "doctor_limit", text: "Has a doctor limited salt or water?", required: true, applies: (p) => has(p, "kidney", "hypertension", "heart"),
    choices: [c("none", "No limit"), c("salt", "Less salt"), c("fluid", "Less water and liquids"), c("both", "Both"), unsure] },
  { id: "meal_times", text: "When do you usually eat?", required: false, applies: anyone,
    choices: [c("early", "Early: dinner by 7"), c("usual", "Around 1 pm and 8 pm"), c("late", "Late: dinner after 9")] },
  { id: "dislikes", text: "Which of these would you rather not eat?", required: false, multi: true, applies: anyone,
    choices: [c("none", "I eat them all"), c("brinjal", "Brinjal"), c("okra", "Okra"), c("bottle_gourd", "Bottle gourd"), c("spinach", "Spinach"), c("cabbage", "Cabbage"), c("cauliflower", "Cauliflower"), c("pumpkin", "Pumpkin")] },
  { id: "appetite", text: "How is your appetite?", required: false, applies: anyone,
    choices: [c("small", "I eat small meals"), c("average", "Average"), c("large", "I eat a lot")] },
  { id: "work_activity", text: "What is your work day like?", required: false, applies: anyone,
    choices: [c("sitting", "Mostly sitting"), c("on_feet", "Mostly on my feet"), c("heavy", "Heavy physical work")] },
];

export const questionById = (id: string): Question | undefined => QUESTIONS.find((q) => q.id === id);

export const validAnswer = (questionId: string, answer: string): boolean => {
  const q = questionById(questionId);
  if (!q || !answer) return false;
  const parts = q.multi ? answer.split(",") : [answer];
  return parts.every((v) => q.choices.some((x) => x.value === v));
};

/** The required questions this person has not answered. */
export const missingRequired = (p: QuestionPerson, answered: Record<string, string> = {}): string[] =>
  QUESTIONS.filter((q) => q.required && q.applies(p) && !answered[q.id]).map((q) => q.id);

/** The stored answers that still count: the question still applies to this person and the answer is not out of date. */
export function currentAnswers(p: QuestionPerson, rows: { question_id: string; answer: string; updated_at?: string }[], now = new Date()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) {
    const q = questionById(r.question_id);
    if (!q?.applies(p)) continue;
    if (q.staleAfterDays && r.updated_at && now.getTime() - Date.parse(r.updated_at) > q.staleAfterDays * 86_400_000) continue;
    out[q.id] = r.answer;
  }
  return out;
}
