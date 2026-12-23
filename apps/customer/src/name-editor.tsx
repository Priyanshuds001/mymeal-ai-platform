import { useState } from "react";
import { Pressable, View } from "react-native";
import { supabase } from "./supabase";
import { colors, ui } from "./theme";
import { Text, TextInput } from "./ui";

/** The person's own name on Profile. Home greets them by it; a new home starts as "Me" until they set it. */
export function NameEditor({ name, householdId, onSaved }: { name: string; householdId: string; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const next = (draft ?? "").trim();
    if (!next) return setProblem("Enter your name.");
    setBusy(true);
    setProblem(null);
    const r = await supabase.from("health_profiles").update({ name: next }).eq("household_id", householdId).eq("is_account_holder", true).select("id");
    setBusy(false);
    if (r.error || !r.data?.length) return setProblem("We could not save that. Please try again.");
    setDraft(null);
    await onSaved();
  }

  if (draft === null) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}. Edit your name`} onPress={() => setDraft(name === "Me" ? "" : name)}>
        <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "800", color: colors.text }}>{name}</Text>
        <Text style={{ fontSize: 11, fontWeight: "700", color: colors.limeDark }}>{name === "Me" ? "Add your name" : "Edit name"}</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <TextInput accessibilityLabel="Your name" value={draft} onChangeText={setDraft} maxLength={60} autoFocus style={ui.input} />
      <Pressable accessibilityRole="button" accessibilityLabel="Save name" disabled={busy} onPress={() => void save()} style={{ minHeight: 40, justifyContent: "center" }}>
        <Text style={{ fontSize: 13, fontWeight: "800", color: colors.limeDark }}>{busy ? "Saving…" : "Save name"}</Text>
      </Pressable>
      {problem ? <Text accessibilityRole="alert" style={{ fontSize: 11, color: colors.errorText }}>{problem}</Text> : null}
    </View>
  );
}
