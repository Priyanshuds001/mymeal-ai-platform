import { useRef, useState, type ComponentRef } from "react";
import { Pressable, View, type TextInput as RNTextInput } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { TAGS } from "@core/cook/log";
import { toggle } from "@core/cook/application";
import { Button, Caps, Chips, Message, Page } from "../../components";
import { useLog } from "../../log-state";
import { Heading, LogHeader } from "../../log-ui";
import { useVisit } from "../../visit-state";
import { Icon } from "../../icons";
import { Text, TextInput } from "../../ui";
import { colors } from "../../theme";

/** Board 77, step 4: notes and quick tags (AC-COOK-31). Speaking uses the phone keyboard's microphone, so no audio is recorded (AC-CKR-12). */
export default function Notes() {
  const router = useRouter();
  const [log, set] = useLog();
  const [message, setMessage] = useState<string | null>(null);
  const box = useRef<ComponentRef<typeof RNTextInput>>(null);
  const [{ visit }] = useVisit();
  if (!visit) return <Redirect href="/today" />;
  return (
    <Page footer={
      <>
        <Button label="Save and review all →" onPress={() => router.push("/log/review")} />
        <Pressable accessibilityRole="button" onPress={() => { set((l) => ({ ...l, note: "", tags: [] })); router.push("/log/review"); }} style={{ minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 6 }}>
          <Text style={{ fontSize: 14, fontWeight: "800", color: "#3F7A0A" }}>Skip notes</Text>
        </Pressable>
      </>
    }>
      <LogHeader step={4} />
      <Message text={message} />
      <Heading small="4. Notes" title="Anything else to note?" />
      <View style={{ alignItems: "center", marginTop: 6 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tap and speak" onPress={() => { box.current?.focus(); setMessage("Tap the microphone on your keyboard and speak."); }}
          style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.limeDark, borderWidth: 8, borderColor: colors.limeTint, alignItems: "center", justifyContent: "center" }}>
          <Icon name="edit" size={26} color="#fff" />
        </Pressable>
        <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text, marginTop: 8 }}>Tap and speak</Text>
        <Text style={{ fontSize: 11, color: colors.muted }}>Hindi, Marathi or English</Text>
      </View>
      <Caps>Your note</Caps>
      <TextInput ref={box} accessibilityLabel="Note" value={log.note} onChangeText={(note) => set((l) => ({ ...l, note }))} multiline maxLength={500} placeholder="Type what happened" placeholderTextColor="#686D84"
        style={{ minHeight: 76, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 14, fontSize: 13, color: colors.text, backgroundColor: colors.card, textAlignVertical: "top" }} />
      <Caps>Quick tags</Caps>
      <Chips items={TAGS} chosen={log.tags} onPress={(tag) => set((l) => ({ ...l, tags: toggle(l.tags, tag) }))} />
      <Text style={{ fontSize: 11, color: colors.muted, marginTop: 10 }}>Someone unwell and Complaint reach our team when you submit. If it is urgent, call the admin team now.</Text>
    </Page>
  );
}
