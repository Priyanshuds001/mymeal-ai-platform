import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useRouter } from "expo-router";
import { homeHeadline, mealTimeOver, ringFraction, slotTime } from "@core/consumption/home";
import { homeColor, homeTag } from "@core/cook/visit";
import { remainingLine } from "@core/consumption/intake";
import { Button, Chip, Loading, Notice, card } from "../../components";
import { Icon } from "../../icons";
import { loadHome } from "../../home-data";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";
import { Text } from "../../ui";
import { fresh } from "../../fresh";
import { Bell } from "../../bell";
import { MealSuggest } from "../../meal-suggest";

const AMBER = "#F5A623";
const RED = "#E0382F";
const SOFT = "#686D84";
const KCAL = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const WEEKDAY = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long" });
const DATE = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long" });
const SLOT: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" };
const COOKING = ["preparing", "prepared"];
const EATEN = ["served", "confirmed_eaten", "partially_eaten", "unconfirmed"];

/** The big open ring: 270 degrees, from the bottom left round to the bottom right, filled as far as `fraction`. */
function Arc({ fraction }: { fraction: number }) {
  const cx = 95, cy = 95, r = 78;
  const at = (deg: number) => `${cx + r * Math.cos((deg * Math.PI) / 180)} ${cy + r * Math.sin((deg * Math.PI) / 180)}`;
  const sweep = 270 * Math.min(0.999, fraction);
  return (
    <Svg width={190} height={160} viewBox="0 0 190 160" style={{ position: "absolute" }}>
      <Path d={`M ${at(135)} A ${r} ${r} 0 1 1 ${at(405)}`} stroke={colors.track} strokeWidth={18} fill="none" strokeLinecap="round" />
      {fraction > 0 ? <Path d={`M ${at(135)} A ${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${at(135 + sweep)}`} stroke={colors.lime} strokeWidth={18} fill="none" strokeLinecap="round" /> : null}
    </Svg>
  );
}

/** One of the three small rings: grams confirmed so far, drawn from the top, clockwise. */
function Macro({ label, grams, goal, color, text }: { label: string; grams: number; goal: number; color: string; text: string }) {
  const r = 26, a = ringFraction(grams, goal) * 2 * Math.PI;
  const d = `M 30 ${30 - r} A ${r} ${r} 0 ${a > Math.PI ? 1 : 0} 1 ${30 + r * Math.sin(Math.min(a, 6.283))} ${30 - r * Math.cos(Math.min(a, 6.283))}`;
  return (
    <View style={{ alignItems: "center", gap: 4 }} accessible accessibilityLabel={`${label} ${Math.round(grams)} grams of ${goal}`}>
      <View style={{ width: 60, height: 60, alignItems: "center", justifyContent: "center" }}>
        <Svg width={60} height={60} viewBox="0 0 60 60" style={{ position: "absolute" }}>
          <Circle cx={30} cy={30} r={r} stroke={colors.track} strokeWidth={6} fill="none" />
          {a > 0 ? <Path d={d} stroke={color} strokeWidth={6} fill="none" strokeLinecap="round" /> : null}
        </Svg>
        <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text, lineHeight: 17 }}>{Math.round(grams)}</Text>
        <Text style={{ fontSize: 10, color: colors.muted, lineHeight: 11 }}>g</Text>
      </View>
      <Text style={{ fontSize: 12, fontWeight: "600", color: text }}>{label}</Text>
    </View>
  );
}

/** "6:30 pm" from "11:00 am and 6:30 pm": the next visit still to come today, else the first. */
function nextVisit(visits: string | null, now: Date): string | null {
  const times = visits?.match(/\d{1,2}:\d{2} [ap]m/gi) ?? [];
  if (!times.length) return null;
  const mins = (t: string) => { const [h, m] = t.split(" ")[0].split(":").map(Number); return ((h % 12) + (/pm/i.test(t) ? 12 : 0)) * 60 + m; };
  const ist = new Date(now.getTime() + 330 * 60000);
  const nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return times.find((t) => mins(t) >= nowMin) ?? times[0] ?? null;
}

/** Home: the date and bell, today's confirmed calories and macros, the next meal with Accept and Change, suggestions for the next open day, the cook and Pantry chips, and the Fasting strip. */
function Home() {
  const router = useRouter();
  const { data, error, loading, reload } = useLoad(loadHome, "home");
  const [keeping, setKeeping] = useState(false);
  const [keepError, setKeepError] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [mealNote, setMealNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const day = data?.day;
  const person = day?.people.find((p) => p.personId === who) ?? day?.people[0] ?? null;
  const loaded = day?.base.ctx.loaded ?? null;
  // the next meal is by the clock: skipped, eaten and past ones are passed over
  const next = day?.meals.find((m) => !m.card.skipped && !mealTimeOver(m.card.slot, now) && !EATEN.includes(m.status)) ?? null;
  const head = homeHeadline(person?.intake.eaten ?? 0);
  const left = person ? remainingLine(person.goalKcal, person.intake.kcal) : null;
  const nextEater = next?.eaters.find((e) => e.personId === person?.personId) ?? next?.eaters[0];
  const nextId = next && loaded ? loaded.mealIds[next.card.key] : undefined;
  const kept = !!nextId && !!data?.accepted.has(nextId);
  async function accept() {
    if (!nextId || keeping) return;
    setMealNote(null);
    setKeeping(true);
    setKeepError(null);
    const r = await supabase.rpc("accept_meal", { p_meal: nextId });
    if (r.error) setKeepError("We could not save that. Please try again.");
    else await reload();
    setKeeping(false);
  }
  const firstName = data?.cook?.name.split(" ")[0] ?? null;
  // "Me" is the placeholder a new home starts with, so it is not used as a name
  const myName = data?.myName?.trim().split(" ")[0];
  const greeting = myName && myName.toLowerCase() !== "me" ? `Hey, ${myName}` : "Hey there";
  const visit = data?.cook && day ? nextVisit(data.cook.visits, day.base.ctx.now()) : null;

  return (
    <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 110, flexGrow: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${WEEKDAY.format(now)}, ${DATE.format(now)}. Open your week`} onPress={() => router.push("/plan")}
          style={{ minHeight: 52, borderRadius: 26, backgroundColor: colors.limeTint, paddingLeft: 16, paddingRight: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="calendar" size={20} color={colors.limeDark} />
          <View>
            <Text style={{ fontSize: 12, color: colors.muted }}>{WEEKDAY.format(now)}</Text>
            <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{DATE.format(now)}</Text>
          </View>
          <Icon name="next" size={18} color={colors.limeDark} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Bell size={44} />
      </View>
      <Text style={{ fontSize: 15, fontWeight: "700", color: colors.text, marginTop: 16 }}>{greeting}</Text>

      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {keepError ? <Notice kind="error" text={keepError} /> : null}

      <Text accessibilityRole="header" style={[ui.title, { fontSize: 36, lineHeight: 40, marginTop: 4 }]}>{head.lead}</Text>
      <Text style={{ fontSize: 26, lineHeight: 33, fontWeight: "700", color: SOFT, letterSpacing: -0.5, marginTop: 2 }}>
        {head.before}
        {head.count ? <Text style={{ color: colors.text, textDecorationLine: "underline", textDecorationColor: AMBER }}> {head.count} </Text> : " "}
        {head.after}
      </Text>

      {data?.needsAddress && loaded ? (
        <View style={[card, { marginTop: 20 }]}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>Add your address</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>Your cook needs it to find your home. They see it only after they accept.</Text>
          <Button label="Add address" onPress={() => router.push("/address")} />
        </View>
      ) : null}

      {data?.planOffer && loaded ? (
        <View style={[card, { marginTop: 20 }]}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{data.planOffer.ended ? "Your plan has ended" : "Choose your plan"}</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>{data.planOffer.ended ? "Choose a plan to keep your meals coming." : "Start your free trial, or pick a daily, weekly or monthly plan."}</Text>
          <Button label="Choose a plan" onPress={() => router.push("/choose-plan")} />
        </View>
      ) : null}

      {data?.nextWeek ? (
        <View style={[card, { marginTop: 20 }]}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{data.nextWeek.ended ? "Your week is over" : "Your week is almost over"}</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>{data.nextWeek.todo === "make" ? "Make your next week so your cook can keep coming." : "Your next week is ready. Confirm it so your cook can keep coming."}</Text>
          <Button label={data.nextWeek.todo === "make" ? "Make next week" : "See next week"} onPress={() => (data.nextWeek?.todo === "make" ? router.push({ pathname: "/start-date", params: { from: data.nextWeek.from } }) : router.push("/plan"))} />
        </View>
      ) : null}

      {data && !loaded ? (
        <View style={[card, { marginTop: 20 }]}>
          <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{data.askDetails ? "Tell us about your household" : "Your plan is not ready yet"}</Text>
          <Text style={{ fontSize: 13, color: colors.muted, marginTop: 4 }}>{data.askDetails ? "Four short steps about you, your food and your meal times. Then we can make your plan." : "Make your plan and confirm the week, then today's meals appear here."}</Text>
          <Button label={data.askDetails ? "Start" : "Open your week"} onPress={() => router.push(data.askDetails ? "/onboarding" : "/plan")} />
        </View>
      ) : null}

      {day && day.people.length > 1 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel="Show figures for" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
          {day.people.map((p) => <Chip key={p.personId} radio label={p.name} on={p.personId === person?.personId} onPress={() => setWho(p.personId)} />)}
        </View>
      ) : null}

      {person ? (
        <View style={[card, { marginTop: 20, borderRadius: 28, paddingVertical: 18, alignItems: "center" }]}>
          <View style={{ width: 190, height: 150, alignItems: "center", justifyContent: "center" }}
            accessible accessibilityLabel={person.intake.nothingConfirmed ? `Nothing confirmed yet. Goal ${KCAL.format(person.goalKcal)} calories` : `${KCAL.format(person.intake.kcal)} calories confirmed, ${left?.over ? left.text : `${KCAL.format(left?.remaining ?? 0)} calories left`}`}>
            <Arc fraction={ringFraction(person.intake.kcal, person.goalKcal)} />
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3, marginTop: -4 }}>
              <Text style={{ fontSize: 42, fontWeight: "800", color: colors.text, letterSpacing: -1 }}>{person.intake.nothingConfirmed ? "0" : KCAL.format(person.intake.kcal)}</Text>
              <Text style={{ fontSize: 14, fontWeight: "600", color: colors.muted }}>cal</Text>
            </View>
            <Text style={{ fontSize: 13, color: colors.muted }}>{left?.over ? left.text : `${KCAL.format(left?.remaining ?? person.goalKcal)} cal left`}</Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignSelf: "stretch", paddingHorizontal: 24, marginTop: -8 }}>
            <Macro label="Carbs" grams={person.intake.carbsG} goal={person.goals.carbsG} color={colors.lime} text={colors.limeDark} />
            <Macro label="Fat" grams={person.intake.fatG} goal={person.goals.fatG} color={AMBER} text="#8A5A00" />
            <Macro label="Protein" grams={person.intake.proteinG} goal={person.goals.proteinG} color={RED} text="#B4231B" />
          </View>
        </View>
      ) : null}

      {day && day.meals.length > 0 && !next ? (
        <View style={[card, { marginTop: 12, borderRadius: 24, padding: 14 }]}>
          <Text style={{ fontSize: 13, color: colors.muted }}>No more meals today.</Text>
        </View>
      ) : null}

      {next ? (
        <View style={[card, { marginTop: 12, borderRadius: 24, padding: 14 }]}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.page, alignItems: "center", justifyContent: "center" }}>
              <Icon name="leaf" size={24} color={colors.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.limeDark, letterSpacing: 0.4 }}>NEXT MEAL · {(SLOT[next.card.slot] ?? next.card.slot).toUpperCase()}, {slotTime(next.card.slot).toUpperCase()}{day?.base.ctx.householdId ? <Text style={{ color: homeColor(homeTag(day.base.ctx.householdId)) }}> · {homeTag(day.base.ctx.householdId)}</Text> : null}</Text>
              <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text, marginTop: 2 }}>{next.card.name}</Text>
              {nextEater?.planned ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 1 }}>{KCAL.format(nextEater.planned.kcal)} kcal · {Math.round(nextEater.planned.proteinG)} g protein</Text> : null}
            </View>
          </View>
          {next.card.held ? (
            // AC-RCK-08: not shown as kept, and said plainly that it will not be cooked yet
            <View style={{ marginTop: 12 }}>
              <Text accessibilityRole="alert" style={{ fontSize: 12, fontWeight: "700", color: "#7A5200" }}>Waiting for a safety check. It will not be cooked yet.</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={next.card.canChange ? `Change ${next.card.name}` : "Contact support"}
                onPress={() => (next.card.canChange ? router.push({ pathname: "/meal/[key]", params: { key: next.card.key, plan: day?.base.ctx.planId ?? "" } }) : router.push("/help"))}
                style={{ marginTop: 10, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{next.card.canChange ? "Change" : "Contact support"}</Text>
              </Pressable>
            </View>
          ) : (<>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={kept ? `${next.card.name} is kept` : `Accept ${next.card.name}`} accessibilityState={{ selected: kept, disabled: kept }} disabled={kept}
              onPress={() => void accept()}
              style={{ flex: 1.1, height: 44, borderRadius: 22, backgroundColor: colors.limeDark, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}>
              {kept ? <Icon name="check" size={16} color="#fff" /> : null}
              <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>{kept ? "Kept" : "Accept"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Change ${next.card.name}`} 
              onPress={() => (next.card.canChange ? router.push({ pathname: "/meal/[key]", params: { key: next.card.key, plan: day?.base.ctx.planId ?? "" } }) : setMealNote(next.card.lockedReason ?? "This meal can no longer be changed."))}
              style={{ flex: 1, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.borderStrong, backgroundColor: colors.card, alignItems: "center", justifyContent: "center", opacity: next.card.canChange ? 1 : 0.4 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Change</Text>
            </Pressable>
          </View>
          {mealNote ? <Text accessibilityRole="alert" style={{ fontSize: 12, fontWeight: "700", color: colors.text, marginTop: 8 }}>{mealNote}</Text>
            : !next.card.canChange && next.card.lockedReason ? <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>{next.card.lockedReason}</Text> : null}
          </>)}
        </View>
      ) : null}

      {day && day.meals.length > 0 ? (
        <View style={[card, { marginTop: 12, borderRadius: 24, padding: 14 }]}>
          <Text accessibilityRole="header" style={{ fontSize: 11, fontWeight: "800", color: colors.muted, letterSpacing: 0.4 }}>TODAY'S MEAL TIMES</Text>
          {/* one row; the dish is read out, and a tap opens Today's meals where it is written */}
          <View style={{ flexDirection: "row", gap: 4, marginTop: 10 }}>
          {Object.entries(SLOT).map(([slot, label]) => {
            const meal = day.meals.find((m) => m.card.slot === slot);
            const state = !meal ? "" : meal.card.skipped ? "Skipped" : EATEN.includes(meal.status) ? "Done" : COOKING.includes(meal.status) ? "Being cooked" : meal.card.held ? "On hold" : meal === next ? "Next" : mealTimeOver(slot, now) ? "Time over" : "Later";
            return (
              <Pressable key={slot} accessibilityRole="button" accessibilityLabel={`${label}, ${slotTime(slot)}, ${meal ? `${meal.card.name}, ${state}` : "not planned today"}`} onPress={() => router.push("/today")}
                style={{ flex: 1, minHeight: 64, borderRadius: 16, paddingVertical: 8, alignItems: "center", justifyContent: "center", backgroundColor: state === "Next" ? colors.limeTint : "transparent" }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: meal ? colors.text : colors.muted }}>{label}</Text>
                <Text style={{ fontSize: 12, color: meal ? colors.text : colors.muted, marginTop: 1 }}>{slotTime(slot)}</Text>
                <Text style={{ fontSize: 11, fontWeight: "700", textAlign: "center", color: state === "Next" ? colors.limeDark : colors.muted, marginTop: 3 }}>{meal ? state : "Not planned"}</Text>
              </Pressable>
            );
          })}
          </View>
        </View>
      ) : null}

      {day ? <MealSuggest day={day} who={person?.personId ?? null} onSwapped={reload} /> : null}

      {data ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={data.cook ? `${firstName}${visit ? `, ${visit}` : ""}. Assigned by our team` : "Your cook. We are choosing one"} onPress={() => router.push("/my-plan")}
            style={{ flex: 1.05, minHeight: 62, borderRadius: 22, backgroundColor: colors.ink, padding: 10, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.lime, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 15, fontWeight: "800", color: "#fff" }}>{data.cook ? data.cook.name.slice(0, 1).toUpperCase() : "?"}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#fff" }}>{data.cook ? `${firstName}${visit ? `, ${visit}` : ""}` : "Your cook"}</Text>
              <Text style={{ fontSize: 11, color: "#C9CCDA" }}>{data.cook ? "Assigned by our team" : data.cookUnknown ? "Open to see" : "We are choosing one"}</Text>
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Pantry. ${data.pantryLine ?? "Open the pantry"}`} onPress={() => router.push("/pantry" as never)}
            style={{ flex: 1, minHeight: 62, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, padding: 10, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
              <Icon name="bag" size={18} color={colors.limeDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: colors.text }}>Pantry</Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{data.pantryLine ?? "Open the pantry"}</Text>
            </View>
          </Pressable>
        </View>
      ) : null}

      {data?.fasting ? (
        <View style={{ marginTop: 12, minHeight: 48, borderRadius: 18, backgroundColor: "#FFF1D6", paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="moon" size={18} color="#A35E00" />
          <Text style={{ flex: 1, fontSize: 13, color: "#A35E00" }}><Text style={{ fontWeight: "800", color: "#A35E00" }}>Fasting: </Text>{data.fasting}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit fasting days" hitSlop={8} onPress={() => router.push("/fasting")} style={{ minHeight: 44, justifyContent: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: "#A35E00" }}>Edit</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

export default fresh(Home);
