/** AC-MSG-01 (spec 023): a screen says the cook knows only when a cook is assigned. */
export const withCookTold = (sentence: string, hasCook: boolean, told = "Your cook has been told."): string => (hasCook ? `${sentence} ${told}` : sentence);
