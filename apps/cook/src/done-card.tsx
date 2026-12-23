import { View } from "react-native";
import { amount, clock, homeColor } from "@core/cook/visit";
import { Card } from "./components";
import { readHomeStock, readVisit, useCook, type VisitRow } from "./cook-data";
import { colors } from "./theme";
import { Text } from "./ui";
import { Plate } from "./visit-ui";

/** The meal's ingredients, what was used today and what is left at the home. */
async function readUsed(mealId: string) {
  const [visit, stock] = await Promise.all([readVisit(mealId), readHomeStock(mealId)]);
  if (!visit.ok) return visit;
  if (!stock.ok) return stock;
  const of = new Map(stock.data.map((s) => [s.id, s]));
  return { ok: true as const, data: visit.data.ingredients.map((i) => ({ id: i.id, name: i.name, used: of.get(i.id)?.usedToday ?? 0, left: of.get(i.id)?.left ?? null })) };
}

/** A finished meal: what it was, and the ingredients used and left. Nothing to press. Amounts not recorded are said to be so. */
export function DoneCard({ visit, count, state, served }: { visit: VisitRow; count: string; state: string; served: boolean }) {
  const { data, error, loading } = useCook(() => readUsed(visit.mealId), visit.mealId);
  return (
    <Card accent={homeColor(visit.code)}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Plate size={44} dish={visit.dish} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 12, color: colors.muted }}>{clock(visit.visitStart)} · {visit.householdName} · <Text style={{ fontWeight: "800", color: homeColor(visit.code) }}>{visit.code}</Text> · {state}</Text>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{count}: {visit.dish}</Text>
        </View>
      </View>
      {data?.map((i) => (
        <View key={i.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingTop: 6 }}>
          <Text style={{ flex: 1, fontSize: 12, fontWeight: "700", color: colors.text }}>{i.name}</Text>
          <Text style={{ fontSize: 12, color: colors.muted }}>{i.used > 0 ? `used ${amount(i.used)}` : served ? "use not recorded" : "not used"}</Text>
          <Text style={{ fontSize: 12, fontWeight: "800", color: i.left === 0 ? "#C4281F" : colors.text }}>{i.left == null ? "left not known" : `${amount(i.left)} left`}</Text>
        </View>
      ))}
      {!data ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 6 }}>{loading ? "Loading ingredients…" : error}</Text> : null}
    </Card>
  );
}
