import { useState } from "react";
import { useRouter } from "expo-router";
import { AREAS, CUISINES, LANGUAGES, SKILLS, toggle } from "@core/cook/application";
import { Button, Caps, Chips, Message, Page, Stepper } from "../components";
import { readMe, saveProfile, useCook } from "../cook-data";
import { Header } from "../visit-ui";
import { Text } from "../ui";
import { colors } from "../theme";

type Draft = { area: string; years: number; languages: string[]; cuisines: string[]; skills: string[] };

/** The details a cook may change themselves. The name is what they sign in with, so the admin team changes it. */
export default function EditProfile() {
  const router = useRouter();
  const { data: me, error, loading } = useCook(readMe);
  const [edited, setEdited] = useState<Partial<Draft>>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const draft: Draft = { area: me?.area ?? "", years: me?.experienceYears ?? 0, languages: me?.languages ?? [], cuisines: me?.cuisines ?? [], skills: me?.skills ?? [], ...edited };
  const set = (change: Partial<Draft>) => { setNote(null); setEdited((e) => ({ ...e, ...change })); };
  // a value saved earlier stays selectable even if the list no longer offers it
  const options = (list: string[], mine: string[]) => [...new Set([...list, ...mine])];
  const save = async () => {
    if (!me || busy) return;
    setBusy(true);
    const r = await saveProfile(draft);
    setBusy(false);
    if (!r.ok) return setNote(r.message);
    router.back();
  };
  return (
    <Page footer={<><Message text={note} /><Button label={busy ? "Saving…" : "Save"} onPress={() => void save()} /></>}>
      <Header title="Edit profile" />
      <Message text={error ?? (loading ? "Loading your profile…" : null)} />
      {me ? <>
        <Text style={{ fontSize: 12, color: colors.muted }}>{me.name} · to change your name or phone number, ask the admin team.</Text>
        <Caps>Area</Caps>
        <Chips items={options(AREAS, draft.area ? [draft.area] : [])} chosen={[draft.area]} onPress={(area) => set({ area })} />
        <Stepper title="Experience" note="Years of cooking" value={draft.years} min={0} max={60} onChange={(years) => set({ years })} />
        <Caps>Languages</Caps>
        <Chips items={options(LANGUAGES, draft.languages)} chosen={draft.languages} onPress={(v) => set({ languages: toggle(draft.languages, v) })} />
        <Caps>Cuisines</Caps>
        <Chips items={options(CUISINES, draft.cuisines)} chosen={draft.cuisines} onPress={(v) => set({ cuisines: toggle(draft.cuisines, v) })} />
        <Caps>Skills</Caps>
        <Chips items={options(SKILLS, draft.skills)} chosen={draft.skills} onPress={(v) => set({ skills: toggle(draft.skills, v) })} />
      </> : null}
    </Page>
  );
}
