// Spec 022. Not in the design file: built from the admin pages' own card and buttons, as approved.
import { ActionForm, type Action } from "./action-form";
import { button, C, card, CardHead, note, small } from "./ui";

export interface DataRequest { requestId: string; code: string; kind: "export" | "delete"; status: string; askedOn: string; dueOn: string | null; due: boolean; files: string[] }

export function DataRequests({ requests, canDelete, erase, removeFiles, day }: { requests: DataRequest[]; canDelete: boolean; erase: Action; removeFiles: Action; day: (iso: string) => string }) {
  if (requests.length === 0) return null;
  return (
    <div style={card}>
      <CardHead title="Data requests" />
      {requests.map((r) => (
        <div key={r.requestId} style={{ padding: "12px 0", borderBottom: `1px solid ${C.rule}`, fontSize: 14 }}>
          <b>#{r.code}</b> · {r.kind === "export" ? "Export" : "Delete"} · asked {day(r.askedOn)}
          {r.status === "done" ? " · erased, photos still to remove" : r.kind === "export" ? " · the customer downloads it in the app" : r.dueOn ? ` · due ${day(r.dueOn)}` : ""}
          {canDelete && r.due ? (
            <ActionForm action={erase} fields={{ requestId: r.requestId }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0", fontSize: 13 }}>
                <input type="checkbox" name="sure" required />Erase this home’s personal and health data. This cannot be undone.
              </label>
              <button type="submit" style={{ ...button.dark, ...small }}>Delete now</button>
            </ActionForm>
          ) : null}
          {canDelete && r.status === "done" ? (
            <ActionForm action={removeFiles} fields={{ requestId: r.requestId }}>
              <button type="submit" className="plain" style={{ ...button.plain, ...small, marginTop: 8 }}>Remove photos</button>
            </ActionForm>
          ) : null}
        </div>
      ))}
      <div style={note}>Nothing is deleted on a timer: a super admin does it here when it is due.</div>
    </div>
  );
}
