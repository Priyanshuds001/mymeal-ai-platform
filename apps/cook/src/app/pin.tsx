import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { signIn } from "../cook-data";
import { BackButton, Button, Chip, Label, Message, Page, Wordmark } from "../components";
import { Text, TextInput } from "../ui";
import { colors } from "../theme";

/** Board 70, Sign in with PIN. The Hindi and Marathi are drafts; a native speaker should check them (spec 008, Needs from you). */
const WORDS = {
  Hindi: { tab: "हिंदी", title: "रोज़ का रसोई लॉग", note: "अपने नाम और PIN से साइन इन करें।", name: "आपका नाम", pin: "4 अंकों का PIN", start: "शुरू करें", forgot: "PIN भूल गए? एडमिन टीम से पूछें। आप अपने फ़ोन नंबर से भी साइन इन कर सकते हैं।", missing: "अपना नाम और 4 अंक लिखें।" },
  English: { tab: "English", title: "Daily kitchen log", note: "Sign in with your name and PIN.", name: "Your name", pin: "4-digit PIN", start: "Start", forgot: "Forgot PIN? Ask the admin team. You can also sign in with your phone number.", missing: "Enter your name and all 4 digits." },
  Marathi: { tab: "मराठी", title: "रोजची स्वयंपाकघर नोंद", note: "तुमचे नाव आणि PIN टाकून साइन इन करा.", name: "तुमचे नाव", pin: "4 अंकी PIN", start: "सुरू करा", forgot: "PIN विसरलात? ॲडमिन टीमला विचारा. फोन नंबरनेही साइन इन करता येईल.", missing: "तुमचे नाव आणि 4 अंक लिहा." },
};
type Language = keyof typeof WORDS;

export default function PinSignIn() {
  const [language, setLanguage] = useState<Language>("English");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const w = WORDS[language];
  const go = async () => {
    if (busy) return;
    if (!name.trim() || pin.length !== 4) return setNote(w.missing);
    setBusy(true);
    const r = await signIn(name.trim(), pin);
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    setPin("");
    router.replace("/today");
  };
  const input = { height: 54, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 14, color: colors.text, backgroundColor: colors.card } as const;
  return (
    <Page footer={
      <>
        <Message text={note} />
        <Button label={busy ? "…" : w.start} onPress={() => void go()} />
        <Text style={{ fontSize: 12, color: colors.muted, textAlign: "center", marginTop: 8 }}>{w.forgot}</Text>
      </>
    }>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <BackButton />
        <View style={{ flex: 1 }} />
        {(Object.keys(WORDS) as Language[]).map((l) => <Chip key={l} label={WORDS[l].tab} on={l === language} onPress={() => setLanguage(l)} />)}
      </View>
      <View style={{ marginTop: 14 }}><Wordmark size={22} /></View>
      <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "800", color: colors.text, letterSpacing: -0.8, marginTop: 24 }}>{w.title}</Text>
      <Text style={{ fontSize: 14, color: colors.muted, marginTop: 6 }}>{w.note}</Text>
      <View style={{ marginTop: 6 }}>
        <Label>{w.name}</Label>
        <TextInput accessibilityLabel={w.name} value={name} onChangeText={setName} maxLength={60} style={[input, { fontSize: 15 }]} />
        <Label>{w.pin}</Label>
        <TextInput accessibilityLabel={w.pin} value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" secureTextEntry style={[input, { height: 56, fontSize: 22 }]} />
      </View>
    </Page>
  );
}
