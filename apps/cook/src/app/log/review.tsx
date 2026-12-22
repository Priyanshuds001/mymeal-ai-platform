import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { review } from "@core/cook/log";
import { Button, Message, Page } from "../../components";
import { useLog } from "../../log-state";
import { Box, EXAMPLE, Heading, LogHeader } from "../../log-ui";
import { Text } from "../../ui";
import { colors } from "../../theme";

const STEPS = [["1 · Leftovers", "/log/leftovers"], ["2 · Made today (lunch)", "/log/dishes"], ["3 · Stock", "/log/stock"], ["4 · Notes", "/log/notes"]] as const;

/** Board 78, check everything (AC-COOK-33). */
export default function Review() {
  const router = useRouter();
  const [log] = useLog();
  const lines = review(log);
  return (
    <Page footer={<Button label="Confirm and submit" onPress={() => router.push("/log/saved")} />}>
      <LogHeader step={4} />
      <Message text={EXAMPLE} />
      <Heading title="Check everything" />
      {STEPS.map(([title, path], i) => (
        <Box key={title}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 11, fontWeight: "800", color: "#3F7A0A", textTransform: "uppercase" }}>{title}</Text>
            <Pressable accessibilityRole="link" accessibilityLabel={`Edit ${title}`} hitSlop={12} onPress={() => router.push(path)}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#3F7A0A" }}>Edit</Text>
            </Pressable>
          </View>
          <Text style={{ fontSize: 13, color: colors.text, marginTop: 4 }}>{lines[i]}</Text>
        </Box>
      ))}
    </Page>
  );
}
