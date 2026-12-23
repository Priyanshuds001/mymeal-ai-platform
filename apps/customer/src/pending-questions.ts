// What the start-date screen was doing when the dietitian had a question. Held in memory, not in the screen's address: the question
// names say something about health (spec 030), and the chosen dates must still be there on the way back.
let held: { ask: string[]; from: string; until: string | null } | null = null;

export const holdQuestions = (value: NonNullable<typeof held>) => void (held = value);
export const heldQuestions = () => held;
export const clearQuestions = () => void (held = null);
