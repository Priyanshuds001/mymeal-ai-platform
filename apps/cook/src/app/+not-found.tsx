import { useRouter } from "expo-router";
import { Button, Message, Page } from "../components";

/** An address the app does not have, such as an old link. Without this, Expo shows its own page for developers. */
export default function NotFound() {
  const router = useRouter();
  return (
    <Page footer={<Button label="Go to Today" onPress={() => router.replace("/")} />}>
      <Message text="We could not find that page." />
    </Page>
  );
}
