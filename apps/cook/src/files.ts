import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { filePath, imageKind, uploadProblem } from "@core/cook/upload";
import { addFile, type CookFile } from "./cook-data";
import { supabase } from "./supabase";

export type Sent = { ok: true } | { ok: false; message: string | null };

/** Spec 016 AC-CKR-10: one photo, from the camera or the gallery, into the cook's private folder. `message: null` means cancelled. */
export async function sendPhoto(kind: CookFile["kind"], from: "camera" | "library", meal: string | null = null): Promise<Sent> {
  try {
    const cook = (await supabase.auth.getSession()).data.session?.user.id;
    if (!cook) return { ok: false, message: "Sign in to upload." };
    // asked first, so no photo leaves the phone for a home that has not allowed it
    if (meal) {
      const allowed = await supabase.rpc("meal_photo_allowed", { p_meal: meal });
      if (allowed.error) return { ok: false, message: "That did not upload. Check your connection and try again." };
      if (allowed.data !== true) return { ok: false, message: "This home has not allowed meal photos." };
    }
    // a browser has no camera screen of its own, so it picks a file
    const camera = from === "camera" && Platform.OS !== "web";
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return { ok: false, message: "Allow the camera in your phone's settings." };
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.5 };
    const picked = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled) return { ok: false, message: null };
    const asset = picked.assets[0];
    const bytes = await (await fetch(asset.uri)).arrayBuffer();
    const type = imageKind(asset.mimeType, asset.uri);
    const problem = uploadProblem(type?.mime ?? null, bytes.byteLength);
    if (!type || problem) return { ok: false, message: problem };
    const path = filePath(cook, kind, `${Date.now()}-${Math.floor(Math.random() * 1e9)}`, type.ext);
    const stored = await supabase.storage.from("cook-files").upload(path, bytes, { contentType: type.mime });
    if (stored.error) return { ok: false, message: "That did not upload. Check your connection and try again." };
    const added = await addFile(kind, path, meal);
    return added.ok ? { ok: true } : { ok: false, message: added.message };
  } catch {
    return { ok: false, message: "That did not upload. Please try again." };
  }
}
