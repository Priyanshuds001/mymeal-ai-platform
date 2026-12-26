import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { ageParts, dayMonthYear, isoFromTyped, parseIsoDate } from "@core/onboarding/dates";
import { indiaToday } from "@core/plan-review/cutoff";
import { Calendar } from "./calendar";
import { Button, Chip } from "./components";
import { Icon } from "./icons";
import { Sheet } from "./sheet";
import { colors } from "./theme";
import { Text } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const pad = (n: number) => String(n).padStart(2, "0");
/** The saved form of the date in the box, or null while there is none that is real. */
const isoOf = (value: string) => { const iso = isoFromTyped(value); return parseIsoDate(iso) ? iso : null; };

/** AC-ONB-43: date of birth from a calendar: the year first, then the month, then the day, so nobody pages back through decades. */
export function BirthDateSelect({ value, onPick }: { value: string; onPick: (typed: string) => void }) {
  const today = indiaToday(new Date());
  const thisYear = Number(today.slice(0, 4)), thisMonth = Number(today.slice(5, 7));
  const iso = isoOf(value);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState<number | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const show = () => {
    setYear(iso ? Number(iso.slice(0, 4)) : null);
    setMonth(iso ? Number(iso.slice(5, 7)) : null);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const cell = { width: "23%" as const };
  return (
    <>
      <Text style={{ fontSize: 12, fontWeight: "600", color: colors.muted, marginBottom: 6 }}>Date of birth</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={iso ? `Date of birth ${LONG.format(new Date(`${iso}T00:00:00Z`))}. Change` : "Choose date of birth"} aria-expanded={open} onPress={show}
        style={{ minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 20, paddingHorizontal: 14 }}>
        <Text style={{ fontSize: 16, fontWeight: iso ? "800" : "600", color: iso ? colors.text : colors.muted }}>{iso ? LONG.format(new Date(`${iso}T00:00:00Z`)) : "Choose"}</Text>
        <Icon name="calendar" size={20} color={colors.limeDark} />
      </Pressable>
      <Sheet title={year === null ? "Year of birth" : month === null ? `Month in ${year}` : "Date of birth"} open={open} onClose={close}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28 }}>
          {year === null ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {Array.from({ length: 111 }, (_, i) => thisYear - i).map((y) => <View key={y} style={cell}><Chip label={String(y)} on={iso?.startsWith(String(y))} onPress={() => setYear(y)} /></View>)}
            </View>
          ) : month === null ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {MONTHS.map((m, i) => <View key={m} style={cell}><Chip label={m} disabled={year === thisYear && i + 1 > thisMonth} onPress={() => setMonth(i + 1)} /></View>)}
            </View>
          ) : (
            <Calendar key={`${year}-${month}`} start={`${year}-${pad(month)}-01`} range={{ start: iso, end: null }} max={today} today={today} onPick={(d) => { onPick(dayMonthYear(d)); close(); }} />
          )}
          {year !== null ? <Button label="Change year" secondary onPress={() => { setYear(null); setMonth(null); }} /> : null}
          {iso && year !== null ? <Button label="Clear date" secondary onPress={() => { onPick(""); close(); }} /> : null}
        </ScrollView>
      </Sheet>
    </>
  );
}

/** The Age card once there is a date of birth: worked out for today, so it is never typed and never goes out of date. Null without one. */
export function ageFromDate(value: string) {
  const iso = isoOf(value);
  const age = iso ? ageParts(iso, indiaToday(new Date())) : null;
  return age ? (
    <View accessible accessibilityLabel={`Age ${age.years} years ${age.months} months, from the date of birth`} style={{ width: "48.5%", backgroundColor: colors.limeTint, borderWidth: 1.5, borderColor: colors.border, borderRadius: 20, paddingVertical: 10, paddingHorizontal: 14 }}>
      <Text style={{ fontSize: 11, fontWeight: "600", color: colors.muted }}>Age today</Text>
      <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text, marginTop: 2 }}>
        {age.years}<Text style={{ fontSize: 13, fontWeight: "600", color: colors.muted }}>{` yr ${age.months} mo`}</Text>
      </Text>
    </View>
  ) : null;
}
