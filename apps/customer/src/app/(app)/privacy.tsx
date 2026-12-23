import { useCallback, useRef, useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { DELETE_CONFIRM, DELETE_UNDONE, EXPORT_DONE, EXPORT_NOTE, PRIVACY_CHOICES, STORED_TEXT, deleteDateLine, type ChoiceKey } from "@core/support/support";
import { AI_CONSENT_TEXT, AI_CONSENT_TITLE } from "@core/ai/model/consent";
import { cancelDelete, requestDelete, requestExport, setAiPlanning, setHealthData, setPhotosOrNotes, loadSupport, downloadExport, saveCookNote } from "../../support-data";
import { saveFile } from "../../save-file";
import { Loading, Notice, Screen } from "../../components";
import { Icon } from "../../icons";
import { useLoad } from "../../useLoad";
import { colors } from "../../theme";
import { Text, TextInput } from "../../ui";
import { fresh } from "../../fresh";

/** The design's "Privacy and data" board (spec 013 AC-ACC-24 to 30): the consent switches (spec 020 adds AI planning), what is stored, export, and delete with a second step. */
const ROWS: { key: ChoiceKey | "ai_planning"; title: string; note: string }[] = [...PRIVACY_CHOICES, { key: "ai_planning", title: AI_CONSENT_TITLE, note: AI_CONSENT_TEXT }];

function Privacy() {
  const { data, error, loading, reload } = useLoad(loadSupport);
  // reload when the screen is shown again, not on the first show (useLoad already loaded it)
  const first = useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) { first.current = false; return; } void reload(); }, [reload]));
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const inFlight = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ kind: "notice" | "error"; text: string } | null>(null);

  // null until the customer types, so a reload shows what is saved
  const [draft, setDraft] = useState<string | null>(null);
  const note = draft ?? data?.cookNote ?? "";

  const value = (k: ChoiceKey | "ai_planning") => (!data ? false : k === "ai_planning" ? data.aiPlanning : k === "health_data" ? data.healthData : k === "meal_photos" ? data.photos : data.notes);
  const del = data?.requests.find((r) => r.kind === "delete");
  const exp = data?.requests.find((r) => r.kind === "export");

  // one change at a time; the screen shows what the server now says, never a guess
  async function run(work: () => Promise<{ ok: true } | { ok: false; text: string }>, done: string | null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const r = await work();
      if (!r.ok) return setMessage({ kind: "error", text: r.text });
      await reload();
      if (done) setMessage({ kind: "notice", text: done });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const toggle = (k: ChoiceKey | "ai_planning", on: boolean) => {
    if (!data?.householdId) return;
    const hh = data.householdId;
    void run(() => (k === "ai_planning" ? setAiPlanning(hh, on) : k === "health_data" ? setHealthData(data, on) : setPhotosOrNotes(hh, k, on)),
      k === "health_data" && !on ? "Your meals will not be planned while this is off. Your details are kept until you delete them." : null);
  };

  return (
    <Screen title="Privacy and data" header="bar" back={{ href: "/profile", label: "Profile" }}>
      {loading && !data ? <Loading /> : null}
      {error ? <Notice kind="error" text={error} /> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingVertical: 12, marginTop: 12 }}>
            <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>YOUR CONSENT</Text>
            {ROWS.map((c, i) => (
              <View key={c.key}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, marginTop: i ? 0 : 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: colors.text }}>{c.title}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{c.note}</Text>
                </View>
                <Switch accessibilityLabel={c.title} accessibilityHint={c.note} value={value(c.key)} disabled={busy || !data.householdId} onValueChange={(on) => toggle(c.key, on)}
                  trackColor={{ false: "#CFD3E0", true: colors.limeDark }} thumbColor="#fff" />
              </View>
              {c.key === "share_notes" && value(c.key) && data.householdId ? (
                <View style={{ paddingBottom: 10, gap: 8 }}>
                  <TextInput accessibilityLabel="Note for your cook" value={note} onChangeText={setDraft} maxLength={200} multiline placeholder="A note for your cook, for example: less chilli please" placeholderTextColor={colors.muted}
                    style={{ minHeight: 64, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 12, fontSize: 13, color: colors.text, textAlignVertical: "top" }} />
                  {draft !== null && draft !== data.cookNote ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Save note" disabled={busy}
                      onPress={() => void run(async () => { const r = await saveCookNote(data.householdId!, draft); if (r.ok) setDraft(null); return r; }, "Note saved.")}
                      style={{ minHeight: 44, borderRadius: 22, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>Save note</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              </View>
            ))}
          </View>

          {data.aiPlanning ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Diet questions" onPress={() => router.push("/diet-questions")}
              style={{ marginTop: 10, minHeight: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Diet questions</Text>
            </Pressable>
          ) : null}

          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 10 }}>
            <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>WHAT WE STORE</Text>
            <Text style={{ fontSize: 13, color: colors.text, marginTop: 8, lineHeight: 19 }}>{STORED_TEXT}</Text>
          </View>

          <View style={{ backgroundColor: colors.card, borderRadius: 28, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 10 }}>
            <Text accessibilityRole="header" style={{ fontSize: 12, fontWeight: "700", color: colors.muted, letterSpacing: 0.5 }}>YOUR DATA</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={exp ? "Download my data" : "Export my data"} accessibilityState={{ disabled: busy }} disabled={busy || !data.householdId}
              onPress={() => data.householdId && void (exp ? run(async () => { const r = await downloadExport(data.householdId!); if (r.ok) await saveFile("my-mymeal-data.json", r.json); return r; }, null)
                : run(() => requestExport(data.householdId!), EXPORT_DONE))}
              style={{ marginTop: 10, minHeight: 48, borderRadius: 24, borderWidth: 1.5, borderColor: colors.borderStrong, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: busy ? 0.55 : 1 }}>
              <Icon name="download" size={18} />
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>{exp ? "Download my data" : "Export my data"}</Text>
            </Pressable>
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>{exp ? EXPORT_DONE : EXPORT_NOTE}</Text>

            {del ? (
              <View style={{ marginTop: 14, backgroundColor: "#FDE8E8", borderRadius: 16, padding: 12, gap: 10 }}>
                <Text accessibilityRole="alert" style={{ fontSize: 13, fontWeight: "700", color: colors.errorText }}>{del.runAfter ? deleteDateLine(del.runAfter) : "Your delete request is in."}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Keep my account, cancel deletion" disabled={busy} onPress={() => data.householdId && void run(() => cancelDelete(data.householdId!), "Your delete request is cancelled. Your account stays as it is.")}
                  style={{ minHeight: 48, borderRadius: 24, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>Keep my account</Text>
                </Pressable>
              </View>
            ) : confirming ? (
              <View style={{ marginTop: 14, backgroundColor: "#FDE8E8", borderRadius: 16, padding: 12, gap: 10 }}>
                <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "800", color: colors.errorText }}>Delete your data and account?</Text>
                <Text style={{ fontSize: 13, color: colors.errorText }}>{DELETE_CONFIRM}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Yes, delete my data and account" disabled={busy}
                  onPress={() => data.householdId && void run(async () => { const r = await requestDelete(data.householdId!); if (r.ok) setConfirming(false); return r; }, null)}
                  style={{ minHeight: 48, borderRadius: 24, backgroundColor: "#C0261C", alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : 1 }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: "#fff" }}>{busy ? "Please wait…" : "Yes, delete"}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="No, keep my account" disabled={busy} onPress={() => setConfirming(false)}
                  style={{ minHeight: 48, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }}>Keep my account</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Delete my data and account" disabled={busy || !data.householdId} onPress={() => setConfirming(true)}
                  style={{ marginTop: 14, minHeight: 48, borderRadius: 24, backgroundColor: "#FDE8E8", borderWidth: 1, borderColor: "#F3C4C4", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
                  <Icon name="trash" size={18} color={colors.errorText} />
                  <Text style={{ fontSize: 14, fontWeight: "800", color: colors.errorText }}>Delete my data and account</Text>
                </Pressable>
                <Text style={{ fontSize: 11, color: colors.muted, marginTop: 6 }}>{DELETE_UNDONE}</Text>
              </>
            )}
            {message ? <View style={{ marginTop: 10 }}><Notice kind={message.kind} text={message.text} /></View> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

export default fresh(Privacy);
