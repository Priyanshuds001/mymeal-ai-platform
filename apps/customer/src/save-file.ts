import { Platform, Share } from "react-native";

/** Hands the person their file: a download in a browser, the share sheet on a phone (spec 022 AC-EXP-03: never stored by us). */
export async function saveFile(name: string, text: string): Promise<void> {
  if (Platform.OS !== "web") { await Share.share({ title: name, message: text }); return; }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
