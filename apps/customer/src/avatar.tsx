import { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Icon } from "./icons";
import { supabase } from "./supabase";
import { colors } from "./theme";
import { Text } from "./ui";

/** Profile photos live in the private `avatars` bucket, one per person, in a folder only that person can reach (migration 0088). */
const BUCKET = "avatars";
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

let shown: string | null = null;
const watchers = new Set<(url: string | null) => void>();
const publish = (url: string | null) => { shown = url; watchers.forEach((w) => w(url)); };
export const clearAvatar = () => publish(null);

async function myPath() {
  const id = (await supabase.auth.getSession()).data.session?.user.id;
  return id ? `${id}/avatar` : null;
}

/** A short-lived link to the photo; null when there is none, and the initial or icon shows instead. */
async function refresh() {
  const path = await myPath();
  if (!path) return publish(null);
  // MYAI-033: asking for a link to a photo that is not there is an error, so look first
  const there = await supabase.storage.from(BUCKET).list(path.split("/")[0], { limit: 1, search: "avatar" });
  if (!there.data?.length) return publish(null);
  const link = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  publish(link.error ? null : link.data.signedUrl);
}

export function useAvatar() {
  const [url, setUrl] = useState(shown);
  useEffect(() => {
    watchers.add(setUrl);
    if (!shown) void refresh().catch(() => {});
    return () => { watchers.delete(setUrl); };
  }, []);
  return url;
}

/** Picks a photo and saves it. Returns a plain sentence when it could not, or null. */
async function choosePhoto(): Promise<string | null> {
  try {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.5, allowsEditing: true, aspect: [1, 1] });
    if (picked.canceled) return null;
    const asset = picked.assets[0];
    const bytes = await (await fetch(asset.uri)).arrayBuffer();
    const type = asset.mimeType ?? "image/jpeg";
    if (!TYPES.includes(type)) return "Choose a JPG, PNG or WebP picture.";
    if (bytes.byteLength > MAX_BYTES) return "That picture is larger than 2 MB. Choose a smaller one.";
    const path = await myPath();
    if (!path) return "Please sign in again.";
    const stored = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: true });
    if (stored.error) return "That did not upload. Please try again.";
    await refresh();
    return null;
  } catch {
    return "That did not upload. Please try again.";
  }
}

/** The small round picture in the bottom bar: the person's photo when they have one, else the outline of a person. */
export function AvatarIcon({ size, color, stroke }: { size: number; color: string; stroke: number }) {
  const url = useAvatar();
  return url ? <Image source={{ uri: url }} style={{ width: size, height: size, borderRadius: size / 2 }} /> : <Icon name="user" size={size} color={color} stroke={stroke} />;
}

/** The big picture on Profile: tap it to add or change the photo. */
export function AvatarPicker({ initial }: { initial: string }) {
  const url = useAvatar();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function pick() {
    setBusy(true);
    setProblem(null);
    setProblem(await choosePhoto());
    setBusy(false);
  }
  return (
    <View style={{ alignItems: "center", gap: 4, maxWidth: 96 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={url ? "Change your photo" : "Add your photo"} disabled={busy} onPress={() => void pick()}
        style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", overflow: "hidden", opacity: busy ? 0.5 : 1 }}>
        {url ? <Image source={{ uri: url }} style={{ width: 64, height: 64 }} /> : <Text style={{ fontSize: 26, fontWeight: "800", color: colors.lime }}>{initial}</Text>}
      </Pressable>
      <Text accessibilityRole={problem ? "alert" : undefined} style={{ fontSize: 11, fontWeight: "700", color: problem ? colors.errorText : colors.limeDark, textAlign: "center" }}>{problem ?? (busy ? "Saving…" : url ? "Change photo" : "Add photo")}</Text>
    </View>
  );
}
