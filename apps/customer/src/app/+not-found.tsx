import { useRouter } from "expo-router";
import { Button, Notice, Screen } from "../components";

/** An address the app does not have, such as an old link. Without this, Expo shows its own page for developers. */
export default function NotFound() {
  const router = useRouter();
  return (
    <Screen title="Page not found" header="bar">
      <Notice kind="notice" text="We could not find that page." />
      <Button label="Go to Home" onPress={() => router.replace("/")} />
    </Screen>
  );
}
