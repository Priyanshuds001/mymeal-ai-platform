/**
 * Plain sentences for a refused plan change or a failed plan, shared by the web and the native apps (spec 006, spec 012).
 * The customer never sees a database code or message; an unknown code gets a safe sentence that says nothing was changed.
 */
const WORDS: Record<string, string> = {
  after_cutoff: "It is too late for this change. Skipping and portion changes close at 6 pm the evening before.",
  too_late_to_swap: "It is too late to swap this dish. A dish can be swapped until your cook's visit starts.",
  already_skipped: "This meal is already skipped.",
  not_skipped: "This meal is not one you skipped, so there is nothing to undo.",
  service_paused: "Service is paused on that day, so this meal stays off.",
  service_ended: "Your service has ended, so this meal stays off. Please contact support to start again.",
  needs_check: "This meal needs a new safety check first, so it stays skipped. Please contact support.",
  breaks_fast: "Someone is fasting that day and this dish does not fit the fast, so it stays skipped.",
  plan_closed: "This plan was closed by our team.",
  waiting_for_review: "Our team is still checking this plan, so meals cannot be changed yet.",
  confirm_first: "Our team has approved this plan. Confirm your week first, then you can change meals. A change means a new check by our team.",
  plan_outdated: "Someone's health details changed after this plan was made, so it can no longer be used. Please make a new plan.",
  plan_started: "This plan has started. Please contact support to change it.",
  no_such_meal: "We could not find that meal.",
  no_such_plan: "We could not find that plan.",
  no_consent: "Consent to use health data is needed before this meal can change.",
  search_failed: "We could not look for other dishes just now. Please try again in a minute.",
  meal_skipped: "This meal is skipped.",
  no_such_option: "That choice is no longer available. Please look again.",
  option_mismatch: "That choice is no longer available. Please look again.",
  unsafe_option: "That choice is not safe for everyone eating it, so it was not used.",
  not_an_eater: "That person is not eating this meal.",
  health_changed: "Someone's health details changed, so this plan needs a fresh check before it can be confirmed.",
  save_failed: "We could not save that. Nothing was changed. Please try again.",
  bad_date: "Please give both dates.",
  end_before_start: "The last day cannot be before the first day.",
  start_in_past: "A pause cannot start in the past.",
  too_long: "A pause can last at most 30 days.",
  overlaps: "This overlaps a pause you already have.",
  no_such_pause: "We could not find that pause.",
  weeks_overlap: "You already confirmed a plan for some of these days, so this one cannot be confirmed as well.",
  cannot_confirm: "This plan cannot be confirmed yet.",
};

const MAKE: Record<string, string> = {
  bad_dates: "Please choose a start date in the next 30 days, and a last date that is not before it.",
  switched_off: "Making new weekly plans is paused by our team just now. Please try again later.",
  needs_input: "We need a few more details about your household first. Please finish your household steps.",
  needs_answers: "Our dietitian needs a few answers first. Please open the MyMeal app to answer them.",
  already_running: "Your plan is already being made. Please check again in a minute.",
  engine_unavailable: "We could not make your plan just now. Please try again in a few minutes.",
  save_failed: "We could not save your plan. Nothing was changed. Please try again.",
};

export const planWords = (code: string): string => (Object.hasOwn(WORDS, code) ? WORDS[code] : "Something went wrong. Nothing was changed.");
/** The answer to a tap already says what the page says, so the page should not say it twice. */
export const sameWords = (onPage: string | null, answer: { text: string } | null): boolean => onPage !== null && answer?.text === onPage;
export const makePlanWords = (status: string): string => (Object.hasOwn(MAKE, status) ? MAKE[status] : MAKE.save_failed);
