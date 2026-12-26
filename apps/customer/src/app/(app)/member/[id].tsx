import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { buildPersonProfile } from "@core/account/person-profile";
import { REVIEW_NOTE } from "@core/account/profile";
import { BIRTH_DATE_ASK, BIRTH_DATE_WHY } from "@core/onboarding/household-view";
import { Button, Loading, Notice, Screen } from "../../../components";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { colors } from "../../../theme";
import { Text } from "../../../ui";
import { fresh } from "../../../fresh";

async function loadMember(id: string) {
  const ctx = await onboardingFrom(supabase);
  const h = await ctx.submit.answers(ctx.householdId);
  if (!h) throw new Error("no_household");
  const idx = h.members.findIndex((m) => m.id === id);
  const profile = buildPersonProfile(h, id, ctx.today());
  if (!profile) throw new Error("not_found");
  return { profile, idx, householdId: ctx.householdId, isHolder: h.members[idx]?.isAccountHolder === true, remove };
}

/** A new context for each press: one context makes one save, and nothing is written until `finish()`. */
async function remove(memberId: string) {
  const ctx = await onboardingFrom(supabase);
  const r = await ctx.submit.remove(ctx.householdId, memberId);
  const saved = await ctx.finish();
  return { ok: r.ok && saved.ok };
}

const TINTS = [{ bg: "#DDEBC9", fg: "#437B0C" }, { bg: "#DCE9F9", fg: "#2F6DB5" }, { bg: "#F7E3C7", fg: "#A35E00" }, { bg: "#F4D9E3", fg: "#A3365F" }];

function Section({ title, onEdit, editLabel, children }: { title: string; onEdit?: () => void; editLabel?: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>{title.toUpperCase()}</Text>
        {onEdit ? (
          <Pressable accessibilityRole="button" accessibilityLabel={editLabel ?? `Edit ${title}`} hitSlop={8} onPress={onEdit} style={{ minHeight: 32, justifyContent: "center" }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>Edit</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16 }}>{children}</View>
    </View>
  );
}

const Line = ({ label, value, last }: { label: string; value: string; last?: boolean }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.border }}>
    <Text style={{ fontSize: 14, color: colors.muted }}>{label}</Text>
    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text, flexShrink: 1, textAlign: "right" }}>{value}</Text>
  </View>
);

const Rows = ({ rows }: { rows: { label: string; value: string }[] }) => <>{rows.map((r, i) => <Line key={r.label} label={r.label} value={r.value} last={i === rows.length - 1} />)}</>;

/** The design's "Person profile" board (AC-NAT-07): one person's answers by section, an Edit link on each, and Remove from household. */
function Member() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading } = useLoad(() => loadMember(String(id)));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const p = data?.profile;
  const t = TINTS[Math.max(0, data?.idx ?? 0) % TINTS.length];
  // the account holder's own answers are edited in the onboarding steps; the person form refuses them
  const edit = (step: 1 | 2 | 3 | 4) => () => router.push(data?.isHolder ? `/onboarding/${step}` : { pathname: "/person/[id]", params: { id: String(id) } });

  async function remove() {
    if (!data || !p) return;
    setBusy(true);
    setFailed(null);
    try {
      const r = await data.remove(p.id);
      if (r.ok) return router.replace("/household");
      setFailed("We could not remove this person. Nothing was changed.");
    } catch {
      setFailed("We could not remove this person. Nothing was changed.");
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <Screen title={p?.name ?? "Person"} header="bar" back={{ href: "/household", label: "Household" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text="We could not open this person." /> : null}
      {failed ? <Notice kind="error" text={failed} /> : null}
      {p ? (
        <>
          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 14, flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 26, fontWeight: "800", color: t.fg }}>{p.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "800", color: colors.text }}>{p.name}</Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{p.subtitle}</Text>
              {p.checkNote ? (
                <View style={{ alignSelf: "flex-start", backgroundColor: "#FFF1D6", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, marginTop: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: "#A35E00" }}>{p.checkNote}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {p.needsBirthDate ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${BIRTH_DATE_ASK} for ${p.name}. ${BIRTH_DATE_WHY}`} onPress={edit(1)} style={{ minHeight: 48, backgroundColor: "#FFF1D6", borderRadius: 20, padding: 14, marginTop: 10 }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: "#A35E00" }}>{BIRTH_DATE_ASK}</Text>
              <Text style={{ fontSize: 12, color: colors.text, marginTop: 2 }}>{BIRTH_DATE_WHY}</Text>
            </Pressable>
          ) : null}

          <Section title="Body and goal" onEdit={edit(1)}><Rows rows={p.body} /></Section>
          <Section title="Food and health" onEdit={edit(3)}>
            <Rows rows={p.food} />
            {p.noPlan ? null : p.showsHealth ? <Text style={{ fontSize: 12, color: colors.muted, paddingBottom: 12 }}>We check this plan again before it is confirmed.</Text> : <Text style={{ fontSize: 12, color: colors.muted, paddingBottom: 12 }}>{REVIEW_NOTE}</Text>}
          </Section>
          <Section title="Tastes" onEdit={edit(4)}><Rows rows={p.tastes} /></Section>
          <Section title="Meals at home" onEdit={edit(2)}><Rows rows={p.meals} /></Section>
          {p.fasting ? (
            <Section title="Fasting" onEdit={() => router.push("/fasting")} editLabel="Edit fasting days">
              <Line label="Fasts" value={p.fasting.days} />
              <Line label="Eats that day" value={p.fasting.eats} />
              <Line label="Rock salt only" value={p.fasting.rockSalt} last={!p.fasting.next} />
              {p.fasting.next ? <Line label="Next fast" value={p.fasting.next} last /> : null}
            </Section>
          ) : null}

          <View style={{ marginTop: 16 }}>
            <Button label="Change fasting days" secondary onPress={() => router.push("/fasting")} />
          </View>

          {p.canRemove ? (
            confirming ? (
              <View accessibilityRole="alert" style={{ backgroundColor: "#FDECEA", borderRadius: 20, padding: 14, marginTop: 14 }}>
                <Text style={{ fontSize: 14, fontWeight: "800", color: "#B42318" }}>{`Remove ${p.name} from your household?`}</Text>
                <Text style={{ fontSize: 12, color: colors.text, marginTop: 4 }}>Their meals leave the next plan. You can add them again later.</Text>
                <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                  <View style={{ flex: 1 }}><Button label="Keep" secondary disabled={busy} onPress={() => setConfirming(false)} /></View>
                  <View style={{ flex: 1 }}><Button label={busy ? "Removing…" : "Remove"} disabled={busy} onPress={() => void remove()} /></View>
                </View>
              </View>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${p.name} from household`} onPress={() => setConfirming(true)} style={{ minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
                <Text style={{ fontSize: 15, fontWeight: "800", color: "#B42318" }}>Remove from household</Text>
              </Pressable>
            )
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Member);
