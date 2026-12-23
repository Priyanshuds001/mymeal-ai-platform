// Spec 021. Not in the design file: built from the flagged plans page's own card, buttons and picks, as approved.
import { ActionForm, type Action } from "./action-form";
import { button, C, card, CardHead, input, note, small, fieldLabel } from "./ui";

export interface WaitingAllergy { allergyId: string; code: string; name: string; words: string; severity: string }

const TAGS = [["peanut", "Peanuts"], ["milk", "Milk"], ["gluten", "Gluten"], ["shellfish", "Shellfish"], ["tree_nut", "Tree nuts"], ["egg", "Egg"], ["fish", "Fish"], ["soy", "Soy"], ["sesame", "Sesame"], ["mustard", "Mustard"]] as const;

export function TypedAllergies({ waiting, ingredients, match }: { waiting: WaitingAllergy[]; ingredients: { id: string; name: string }[]; match: Action }) {
  if (waiting.length === 0) return null;
  return (
    <div style={card}>
      <CardHead title="Typed allergies to match" />
      {waiting.map((w) => (
        <div key={w.allergyId} style={{ padding: "12px 0", borderBottom: `1px solid ${C.rule}` }}>
          <div style={{ fontSize: 14 }}><b>{w.words}</b> · {w.name}, #{w.code} · {w.severity}</div>
          <ActionForm action={match} fields={{ allergyId: w.allergyId }}>
            <span style={{ ...fieldLabel, marginTop: 10 }}>Allergen</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {TAGS.map(([v, l]) => <label key={v} className="pick plain" style={{ ...button.plain, ...small }}><input type="checkbox" name="allergen" value={v} />{l}</label>)}
            </div>
            <span style={{ ...fieldLabel, marginTop: 10 }}>Or single ingredients (hold Ctrl to choose more than one)</span>
            <select name="ingredient" multiple size={5} aria-label={`Ingredients for ${w.words}`} style={{ ...input, height: "auto" }}>
              {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <input name="reason" required aria-label={`Reason for ${w.words}`} placeholder="Reason" style={{ ...input, flex: "1 1 220px" }} />
              <button type="submit" style={button.primary}>Match</button>
            </div>
          </ActionForm>
        </div>
      ))}
      <div style={note}>A home gets no plan while an entry waits here. Every match is logged.</div>
    </div>
  );
}
