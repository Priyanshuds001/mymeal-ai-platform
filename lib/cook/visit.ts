/** A visit's checks (spec 008 B and C). Pure rules, no I/O. */
export function readyCount(items: string[], ticked: string[]) {
  const done = items.filter((i) => ticked.includes(i)).length;
  return { done, total: items.length, left: items.length - done };
}

const TO_SERVE: [string, string][] = [["served", "that the meal was served"], ["portions", "the portions"], ["kitchen", "the clean kitchen"]];

export const missingToServe = (ticked: string[]) => TO_SERVE.filter(([key]) => !ticked.includes(key)).map(([, what]) => what);
