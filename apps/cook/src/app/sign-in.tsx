import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import Svg, { Circle, Rect } from "react-native-svg";
import { RESEND_SECONDS, resendLabel } from "@core/auth/code-entry";
import { Button, Label, Message, Page, Wordmark } from "../components";
import { Text, TextInput } from "../ui";
import { readMe, sendCode, verifyCode } from "../cook-data";
import { colors } from "../theme";

/** Board 36, Cook App: Sign in. The code field appears after a code is sent (AC-CKR-13). */
export default function SignIn() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  const again = async () => {
    if (busy || left > 0) return;
    setBusy(true);
    const r = await sendCode(phone);
    setBusy(false);
    if (r.ok) { setCode(""); setLeft(RESEND_SECONDS); }
    setNote(r.ok ? "We sent a new code to your phone." : r.message);
  };
  const submit = async () => {
    if (busy) return;
    if (phone.length !== 10) return setNote("Enter your 10-digit mobile number.");
    setBusy(true);
    const r = sent ? await verifyCode(phone, code) : await sendCode(phone);
    // an approved cook goes to work; everyone else to their application
    const cook = sent && r.ok ? (await readMe()).ok : false;
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    if (!sent) {
      setSent(true);
      setLeft(RESEND_SECONDS);
      return setNote("We sent a code to your phone.");
    }
    router.replace(cook ? "/today" : "/application");
  };
  return (
    <Page>
      <Wordmark />
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: 150, borderRadius: 32, overflow: "hidden", marginTop: 14 }}>
        <Svg width="100%" height="100%" viewBox="0 0 350 150" preserveAspectRatio="xMidYMid slice">
          <Rect width="350" height="150" fill={colors.limeTint} />
          {[[88, 37], [175, 52], [262, 37]].map(([x, r]) => <Circle key={x} cx={x} cy={75} r={r} fill="#fff" stroke={colors.border} strokeWidth={2} />)}
          <Circle cx="80" cy="73" r="19" fill="#F2B63A" />
          <Circle cx="80" cy="73" r="9" fill="#3F8F4E" />
          <Circle cx="166" cy="80" r="24" fill="#F0A24A" />
          <Circle cx="192" cy="58" r="17" fill="#D9B066" />
          <Circle cx="192" cy="97" r="12" fill="#5FA21A" />
          <Circle cx="257" cy="70" r="22" fill="#D9B45A" />
          <Circle cx="278" cy="88" r="7" fill="#437B0C" />
        </Svg>
      </View>
      <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "800", color: colors.text, letterSpacing: -0.8, marginTop: 10 }}>Cook in homes near you</Text>
      <Text style={{ fontSize: 14, color: colors.muted, marginTop: 8 }}>Our team matches you with households and sends you the recipes. You set your hours.</Text>
      <Label>Mobile number</Label>
      <View style={{ flexDirection: "row", alignItems: "center", height: 54, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, overflow: "hidden", marginBottom: 10 }}>
        <View style={{ width: 52, height: "100%", alignItems: "center", justifyContent: "center", borderRightWidth: 1, borderRightColor: colors.border }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: colors.text }}>+91</Text>
        </View>
        <TextInput accessibilityLabel="Mobile number, 10 digits after +91" value={phone} onChangeText={(t) => { setPhone(t.replace(/\D/g, "").slice(0, 10)); setSent(false); setCode(""); }}
          keyboardType="phone-pad" placeholder="Enter your number" placeholderTextColor="#686D84" style={{ flex: 1, height: "100%", paddingHorizontal: 14, fontSize: 15, color: colors.text }} />
      </View>
      {sent ? (
        <TextInput accessibilityLabel="Code from the text message" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" autoComplete="sms-otp"
          placeholder="Enter the code" placeholderTextColor="#686D84" style={{ height: 54, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 14, marginBottom: 10, fontSize: 15, color: colors.text }} />
      ) : null}
      <Message text={note} />
      <Button tone="green" label={busy ? "Please wait…" : sent ? "Verify code" : "Send code"} onPress={() => void submit()} />
      {sent ? (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || left > 0 }} disabled={busy || left > 0} onPress={() => void again()} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: left > 0 ? "#686D84" : "#3F7A0A" }}>{resendLabel(left) ?? "Send a new code"}</Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 8 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Text style={{ fontSize: 12, color: colors.muted }}>new to MyMeal AI?</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>
      <Button tone="white" label="Apply to join" onPress={() => router.push("/apply/1")} />
      <Pressable accessibilityRole="link" onPress={() => router.push("/pin")} style={{ minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: "800", color: "#3F7A0A" }}>Sign in with PIN</Text>
      </Pressable>
      <Text style={{ fontSize: 11, color: colors.muted, textAlign: "center", marginTop: 8 }}>Jobs are assigned by our team. You accept or decline each one.</Text>
    </Page>
  );
}
