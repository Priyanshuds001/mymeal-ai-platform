import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AREAS, CUISINES, LANGUAGES, PARTS, SKILLS, missingFor, toggle, toggleSlot, type DocumentKind } from "@core/cook/application";
import { Button, Caps, Card, Chips, Field, Message, Page, StepBar, Stepper, Title } from "../../components";
import { useDraft } from "../../draft";
import { readFiles, readMe, sendApplication, type CookFile } from "../../cook-data";
import { sendPhoto } from "../../files";
import { Icon } from "../../icons";
import { Text } from "../../ui";
import { colors } from "../../theme";

const DOCUMENTS: { kind: DocumentKind; title: string; note: string }[] = [
  { kind: "photo_id", title: "Photo ID", note: "Government ID" },
  { kind: "address_proof", title: "Address proof", note: "Recent bill or rental agreement" },
  { kind: "hygiene", title: "Hygiene or food-handling certificate", note: "If you have one" },
  { kind: "experience", title: "Experience letter or reference", note: "From a previous employer or household" },
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PART_NAMES = { morning: "Morning", afternoon: "Afternoon", evening: "Evening" };

/** Boards 37 to 39, the three steps of the application (AC-COOK-05). */
export default function Apply() {
  const step = (Number(useLocalSearchParams<{ step: string }>().step) || 1) as 1 | 2 | 3;
  const router = useRouter();
  const [a, set] = useDraft();
  const [note, setNote] = useState<string | null>(null);
  // documents need a signed-in person: a cook adds to their record, an applicant adds to their application
  const [files, setFiles] = useState<CookFile[] | null>(null);
  const [cook, setCook] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let live = true;
    void readFiles().then((r) => { if (live && r.ok) setFiles(r.data); });
    void readMe().then((r) => { if (live && r.ok) setCook(true); });
    return () => { live = false; };
  }, []);
  const stored = (kind: DocumentKind) => (kind === "experience" ? "reference" : kind);
  const upload = async (kind: DocumentKind, from: "camera" | "library") => {
    if (!files) return setNote("Sign in with your mobile number to upload documents.");
    if (sending) return;
    setSending(true);
    setNote("Sending…");
    const r = await sendPhoto(stored(kind), from);
    setSending(false);
    setNote(r.ok ? "Uploaded." : r.message);
    if (r.ok) setFiles([...files, { kind: stored(kind), mealId: null }]);
  };

  const uploaded = (["photo_id", "address_proof", "hygiene", "experience"] as DocumentKind[]).filter((k) => files?.some((f) => f.kind === stored(k)));
  const next = async () => {
    if (step === 2 && cook) return router.back();
    // not signed in: the form can be looked through, but nothing can be uploaded or sent
    const answers = { ...a, documents: files ? uploaded : (["photo_id", "address_proof"] as DocumentKind[]) };
    const missing = missingFor(step, answers);
    if (missing.length) return setNote(`Please add ${missing.join(", ")}.`);
    setNote(null);
    if (step < 3) return router.push(`/apply/${step + 1}`);
    if (!files) return setNote("Sign in with your mobile number to send your application. Nothing was sent.");
    const all = ([1, 2] as const).flatMap((s) => missingFor(s, answers));
    if (all.length) return setNote(`Please add ${all.join(", ")}.`);
    if (sending) return;
    setSending(true);
    const r = await sendApplication(answers);
    setSending(false);
    if (!r.ok) return setNote(r.message);
    router.replace("/application");
  };

  return (
    <Page footer={<><Message text={note} /><Button label={step === 3 ? "Submit application" : step === 2 && cook ? "Done" : "Next"} onPress={() => void next()} /></>}>
      <StepBar step={step} of={3} />
      {step === 1 ? (
        <>
          <Title title="About you" note="Tell us how you cook." />
          <Field label="Full name" value={a.name} onChange={(name) => set({ name })} placeholder="Your name" />
          <Field label="Home area" value={a.homeArea} onChange={(homeArea) => set({ homeArea })} placeholder="For example: Baner" />
          <Caps>Areas you can travel to</Caps>
          <Chips items={AREAS} chosen={a.travelAreas} onPress={(v) => set({ travelAreas: toggle(a.travelAreas, v) })} />
          <Stepper title="Years of cooking" note="Home or professional" value={a.years} min={0} max={60} onChange={(years) => set({ years })} />
          <Caps>Languages</Caps>
          <Chips items={LANGUAGES} chosen={a.languages} onPress={(v) => set({ languages: toggle(a.languages, v) })} />
          <Caps>Cuisines</Caps>
          <Chips items={CUISINES} chosen={a.cuisines} onPress={(v) => set({ cuisines: toggle(a.cuisines, v) })} />
          <Caps>Special skills</Caps>
          <Chips items={SKILLS} chosen={a.skills} onPress={(v) => set({ skills: toggle(a.skills, v) })} />
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Our team uses these to choose households. Verified skills only.</Text>
        </>
      ) : step === 2 ? (
        <>
          <Title title="Documents" note="We verify every cook before assigning homes." />
          {DOCUMENTS.map((d) => {
            const up = files ? files.some((f) => f.kind === stored(d.kind)) : a.documents.includes(d.kind);
            return (
              <Card key={d.kind}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="plan" size={20} color={colors.limeDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.text }}>{d.title}</Text>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{d.note}</Text>
                  </View>
                  <View style={{ borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: up ? colors.limeTint : "#FFF0CF" }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: up ? colors.limeDark : "#8A5A00" }}>{up ? "Uploaded" : "Needed"}</Text>
                  </View>
                </View>
                {up ? null : (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                    {["Take photo", "Upload"].map((label) => (
                      <Pressable key={label} accessibilityRole="button" accessibilityLabel={`${label}: ${d.title}`} onPress={() => void upload(d.kind, label === "Take photo" ? "camera" : "library")}
                        style={{ height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: "center" }}>
                        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.text }}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </Card>
            );
          })}
          {cook ? <Text style={{ fontSize: 12, color: colors.muted, marginTop: 8 }}>Only our admins see your documents.</Text> : (
          <Pressable accessibilityRole="switch" aria-checked={a.backgroundCheck} accessibilityState={{ checked: a.backgroundCheck }} onPress={() => set({ backgroundCheck: !a.backgroundCheck })}>
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Text style={{ flex: 1, fontSize: 12, color: colors.muted }}>
                  <Text style={{ fontWeight: "700", color: colors.text }}>I agree to a background check. </Text>Only our admins see your documents.
                </Text>
                <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: a.backgroundCheck ? colors.lime : colors.borderStrong, alignItems: a.backgroundCheck ? "flex-end" : "flex-start" }}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff" }} />
                </View>
              </View>
            </Card>
          </Pressable>
          )}
        </>
      ) : (
        <>
          <Title title="When can you work" note="You can change this any time." />
          <Card>
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase", marginBottom: 6 }}>Weekly availability</Text>
            {DAYS.map((day, i) => (
              <View key={day} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
                <Text style={{ width: 32, fontSize: 12, fontWeight: "700", color: colors.text }}>{day}</Text>
                {PARTS.map((p) => {
                  const on = a.slots.includes(`${i}-${p}`);
                  return (
                    <Pressable key={p} accessibilityRole="button" accessibilityLabel={`${day} ${PART_NAMES[p]}`} accessibilityState={{ selected: on }} onPress={() => set({ slots: toggleSlot(a.slots, i, p) })}
                      style={{ flex: 1, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.ink : colors.card, borderWidth: 1, borderColor: on ? colors.ink : colors.borderStrong }}>
                      <Text style={{ fontSize: 12, fontWeight: "600", color: on ? "#fff" : colors.text }}>{PART_NAMES[p]}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
            <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>Morning 7 to 11 · Afternoon 11 to 4 · Evening 4 to 8</Text>
          </Card>
          <Stepper title="Most homes in a day" note="How many you are happy to cover" value={a.homesPerDay} min={1} max={6} onChange={(homesPerDay) => set({ homesPerDay })} />
          <Text style={{ fontSize: 11, color: colors.muted, marginTop: 8 }}>After you apply, our team reviews your documents and tells you the result.</Text>
        </>
      )}
    </Page>
  );
}
