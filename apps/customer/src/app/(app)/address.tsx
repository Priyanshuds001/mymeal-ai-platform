import { useEffect, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { Button, Loading, Notice, Screen } from "../../components";
import { supabase } from "../../supabase";
import { useLoad } from "../../useLoad";
import { colors, ui } from "../../theme";
import { Text, TextInput } from "../../ui";
import { fresh } from "../../fresh";

async function loadAddress() {
  const { householdId } = await onboardingFrom(supabase);
  const r = await supabase.from("household_addresses").select("address_line,access_notes").eq("household_id", householdId).maybeSingle();
  if (r.error) throw new Error("address_unavailable");
  return { householdId, row: r.data as { address_line: string; access_notes: string | null } | null };
}

/** Where the cook comes (AC-GAP-06). Only the household owner can change it; a cook reads it only after accepting the household. */
function Address() {
  const router = useRouter();
  const { data, error, loading } = useLoad(loadAddress);
  const [line, setLine] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!data?.row) return;
    setLine(data.row.address_line);
    setNotes(data.row.access_notes ?? "");
  }, [data]);

  async function save() {
    if (!data) return;
    if (!line.trim()) return setProblem("Enter your address.");
    setBusy(true);
    setProblem(null);
    try {
      const r = await supabase.from("household_addresses").upsert({ household_id: data.householdId, address_line: line.trim(), access_notes: notes.trim() || null });
      if (!r.error) return router.replace("/profile");
    } catch {
      // the message below covers a lost connection too
    }
    setProblem("We could not save that. Nothing was changed. Please try again.");
    setBusy(false);
  }

  const box = (label: string, value: string, onChange: (t: string) => void, max: number) => (
    <View style={{ marginTop: 14 }}>
      <Text style={{ fontSize: 12, fontWeight: "600", color: colors.muted, marginBottom: 6 }}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={max} multiline style={[ui.input, { height: 84, paddingTop: 14, textAlignVertical: "top" }]} />
    </View>
  );

  return (
    <Screen title="Address" header="bar" back={{ href: "/profile", label: "Profile" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {problem ? <Notice kind="error" text={problem} /> : null}
      {data ? (
        <>
          {box("Address", line, setLine, 300)}
          {box("How to get in (optional)", notes, setNotes, 300)}
          <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>Your cook sees this only after accepting your household.</Text>
          <Button label={busy ? "Saving…" : "Save address"} disabled={busy} onPress={() => void save()} />
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Address);
