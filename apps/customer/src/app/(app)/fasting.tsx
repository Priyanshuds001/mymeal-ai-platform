import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { loadStep, runStep } from "@core/onboarding/step-flow";
import { loadPerson, runFasting } from "@core/onboarding/person-flow";
import type { Values } from "@core/onboarding/values";
import { fastingSummary, nextFastDate, upcomingFastDates } from "@core/account/fasting";
import { Calendar } from "../../calendar";
import { Button, Chip, Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { recheckOnServer } from "../../api";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text, TextInput } from "../../ui";
import { fresh } from "../../fresh";

const NEXT_FAST = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FOODS = [
  { value: "upvas_food", label: "Upvas food only", hint: "Fruits, sabudana, rock-salt dishes" },
  { value: "fruits_milk", label: "Fruits and milk only", hint: "Nothing cooked with grain" },
];

type Who = { id: string; name: string; holder: boolean };

async function loadWho() {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  if (!h) throw new Error("no_household");
  const people: Who[] = h.members.map((m) => ({ id: m.id, name: m.name, holder: m.isAccountHolder }));
  const today = ctx.today();
  // "Next upcoming date" takes the next festival day our team has put in the fasting calendar
  const cal = await supabase.from("fasting_calendar").select("on_date,festival").gte("on_date", today).order("on_date").limit(1);
  const upcoming = (cal.data?.[0] as { on_date: string; festival: string } | undefined) ?? null;
  return { people, upcoming, today, summaries: Object.fromEntries(h.members.map((m) => [m.id, m.fasting ?? []])) };
}

/** What one person's rules say, in a line, for the "Fasting days in your household" list. */
function lineFor(rules: { kind: string; weekday?: number; festival?: string; onDate?: string; type: string; atNight?: boolean }[]): string {
  const days = rules.filter((r) => r.kind === "weekday").map((r) => r.weekday ?? 0);
  const fests = rules.filter((r) => r.kind === "festival").map((r) => r.festival ?? "");
  if (!rules.length) return "Does not fast";
  const food = rules[0].type === "upvas_food" ? "upvas food only" : "fruits and milk only";
  const dates = rules.filter((r) => r.kind === "date").map((r) => NEXT_FAST.format(new Date(`${r.onDate}T00:00:00Z`)));
  const when = days.length ? fastingSummary("weekly", days) : fests.length ? `On ${fests.join(", ")}` : `On ${dates.join(", ")}`;
  return `${when} · ${food}${rules[0].atNight ? " · normal meal at night" : ""}`;
}

/**
 * The design's Fasting day board (FR-CUS-04): pick a person, turn fasting on, say when (every week or on festivals), which day and what they eat.
 * It reads and saves through the same steps as onboarding (step 2 for you, only the fasting days for others), so the safety checks are the same.
 */
function Fasting() {
  const { who: startWith } = useLocalSearchParams<{ who?: string }>();
  const { data, error, loading, reload } = useLoad(loadWho);
  const [picked, setPicked] = useState<string | null>(null);
  const [values, setValues] = useState<Values | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // the chosen person, else the one named in the link, else the first; if a reload drops them the form falls back to the first
  const current = data?.people.find((p) => p.id === (picked ?? startWith)) ?? data?.people[0] ?? null;
  const id = current?.id ?? null;

  useEffect(() => {
    if (!current) return;
    let live = true;
    setValues(null);
    setSaved(false);
    setErrors({});
    void (async () => {
      const ctx = await onboardingFrom(supabase);
      const loaded = current.holder ? await loadStep(ctx, 2) : await loadPerson(ctx, current.id);
      if (live) setValues(loaded.values);
    })().catch(() => { if (live) setErrors({ form: "We could not load that. Please try again." }); });
    return () => { live = false; };
    // reload makes a new `current` object with the same id; only a different person should refetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const first = (name: string) => values?.[name]?.[0] ?? "";
  const set = (name: string, v: string[]) => { setValues((x) => ({ ...(x ?? {}), [name]: v })); setSaved(false); };
  const mode = first("fastMode") || "none";
  const days = (values?.fastWeekdays ?? []).map(Number);
  const name = current?.name.split(" ")[0] ?? "";
  const picks = values?.fastDates ?? [];
  const upcoming = data?.upcoming ?? null;
  const next = data && mode === "weekly" ? nextFastDate(data.today, days) : mode === "date" ? [...picks].sort().find((d) => d >= (data?.today ?? "")) ?? null : null;
  const nextLabel = next ? NEXT_FAST.format(new Date(`${next}T00:00:00Z`)) : null;

  async function save() {
    if (!current || !values) return;
    setBusy(true);
    setErrors({});
    try {
      const ctx = await onboardingFrom(supabase);
      const r = current.holder ? await runStep(ctx, 2, values) : await runFasting(ctx, current.id, values);
      if (r.ok) { setSaved(true); void recheckOnServer(); void reload(); } else setErrors(r.errors);
    } catch {
      setErrors({ form: "We could not save that. Nothing was changed. Please try again." });
    }
    setBusy(false);
  }

  const label = (t: string) => <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5, marginTop: 20, marginBottom: 8 }}>{t}</Text>;

  return (
    <Screen title="Fasting day" header="bar" back={{ href: "/profile", label: "Profile" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.limeTint, borderRadius: 20, padding: 12, marginTop: 14 }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center" }}>
          <Icon name="moon" size={18} color="#fff" />
        </View>
        <Text style={{ flex: 1, fontSize: 13, color: colors.text }}>
          <Text style={{ fontWeight: "800" }}>Each person has their own fasting days. </Text>
          Pick a person, then set when and what they eat.
        </Text>
      </View>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {Object.entries(errors).map(([field, p]) => <Notice key={field} kind="error" text={p} />)}
      {saved ? <Notice kind="notice" text={`Saved. ${name}'s fasting days apply from your next plan.`} /> : null}
      {data ? (
        <>
          {label("FASTING FOR")}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {data.people.map((p) => <Chip key={p.id} label={p.holder ? `${p.name} (you)` : p.name} on={p.id === id} disabled={busy} onPress={() => setPicked(p.id)} />)}
          </View>
          {!values ? <Loading /> : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20, backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 16 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{name} fasts</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>Turn off if they do not fast</Text>
                </View>
                <Pressable accessibilityRole="switch" accessibilityLabel={`${name} fasts`} aria-checked={mode !== "none"} accessibilityState={{ checked: mode !== "none" }} hitSlop={8} onPress={() => set("fastMode", [mode === "none" ? "weekly" : "none"])}
                  style={{ width: 56, height: 32, borderRadius: 16, padding: 3, backgroundColor: mode !== "none" ? colors.limeDark : "#CFD3E0", alignItems: mode !== "none" ? "flex-end" : "flex-start", justifyContent: "center" }}>
                  <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: "#fff" }} />
                </Pressable>
              </View>

              {mode !== "none" ? (
                <>
                  {label(`WHEN DOES ${name.toUpperCase()} FAST`)}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Chip label="Pick a date" on={mode === "date"} onPress={() => set("fastMode", ["date"])} />
                    <Chip label="Next upcoming date" on={false} disabled={!upcoming}
                      accessibilityLabel={upcoming ? `Next upcoming date, ${upcoming.festival}` : "Next upcoming date, none in the fasting calendar yet"}
                      onPress={() => { if (!upcoming) return; set("fastDates", [upcoming.on_date]); set("fastMode", ["date"]); }} />
                    <Chip label="Every week" on={mode === "weekly"} onPress={() => set("fastMode", ["weekly"])} />
                    <Chip label="On festivals" on={mode === "festival"} onPress={() => set("fastMode", ["festival"])} />
                  </View>

                  {(mode === "weekly" || mode === "date") && data ? (
                    <Calendar start={next ?? data.today} range={{ start: "", end: "" }} min={data.today} today={data.today}
                      marked={mode === "date" ? picks : upcomingFastDates(data.today, days, 6)}
                      onPick={(d) => {
                        if (mode === "date") return set("fastDates", picks.includes(d) ? picks.filter((x) => x !== d) : [...picks, d].sort());
                        set("fastDates", [d]);
                        set("fastMode", ["date"]);
                      }} />
                  ) : null}
                  {mode === "date" ? (
                    <Text style={{ fontSize: 13, color: colors.muted, marginTop: 10 }}>
                      {nextLabel ? <>Next fast: <Text style={{ fontWeight: "800", color: colors.text }}>{nextLabel}</Text></> : "Tap the days to fast on."}
                    </Text>
                  ) : mode === "weekly" ? (
                    <>
                      {label("WHICH DAY")}
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                        {DAYS.map((d, i) => (
                          <Chip key={d} label={d} on={days.includes(i)} onPress={() => set("fastWeekdays", (days.includes(i) ? days.filter((x) => x !== i) : [...days, i]).sort((a, b) => a - b).map(String))} />
                        ))}
                      </View>
                      {nextLabel ? <Text style={{ fontSize: 13, color: colors.muted, marginTop: 10 }}>Next fast: <Text style={{ fontWeight: "800", color: colors.text }}>{nextLabel}</Text></Text> : null}
                    </>
                  ) : (
                    <>
                      {label("WHICH FESTIVALS")}
                      <TextInput accessibilityLabel="Which festivals" value={first("festivals")} onChangeText={(t) => set("festivals", [t])} placeholder="For example Ekadashi, Navratri"
                        style={{ height: 48, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 24, paddingHorizontal: 16, fontSize: 14, color: colors.text, backgroundColor: colors.card }} />
                    </>
                  )}

                  {label(`HOW LONG DOES ${name.toUpperCase()} FAST`)}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Chip label="All day" on={first("fastUntil") !== "night"} onPress={() => set("fastUntil", ["all_day"])} />
                    <Chip label="A normal meal at night" on={first("fastUntil") === "night"} onPress={() => set("fastUntil", ["night"])} />
                  </View>
                  <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>
                    {first("fastUntil") === "night" ? "Dinner is a usual meal. Meals earlier in the day are fasting food." : "Every meal that day is fasting food."}
                  </Text>

                  {label(`WHAT ${name.toUpperCase()} EATS WHILE FASTING`)}
                  {FOODS.map((f) => (
                    <View key={f.value} style={{ marginBottom: 8 }}>
                      <Chip label={f.label} on={first("fastType") === f.value} onPress={() => set("fastType", [f.value])} accessibilityLabel={`${f.label}. ${f.hint}`} />
                    </View>
                  ))}
                  <Chip label="Rock salt (sendha namak) only" on={values.rockSalt?.[0] === "on"} onPress={() => set("rockSalt", values.rockSalt?.[0] === "on" ? [] : ["on"])} />
                  <Text style={{ fontSize: 12, color: colors.muted, marginTop: 12 }}>
                    Allergies still apply. The AI checks a fasting plan with extra care for anyone with a medical condition, and for children.
                  </Text>
                </>
              ) : null}

              <View style={{ marginTop: 20 }}><Button label={busy ? "Saving…" : `Save fasting for ${name}`} disabled={busy} onPress={() => void save()} /></View>
            </>
          )}

          {label("FASTING DAYS IN YOUR HOUSEHOLD")}
          <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 }}>
            {data.people.map((p, i) => (
              <View key={p.id} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: i === data.people.length - 1 ? 0 : 1, borderBottomColor: colors.border }}>
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>{p.name.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{p.name}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{lineFor(data.summaries[p.id] ?? [])}</Text>
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Fasting);
