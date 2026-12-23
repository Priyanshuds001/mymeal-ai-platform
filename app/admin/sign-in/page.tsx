import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import { button, C, card } from "@/components/admin/ui";
import { demoStaffAllowed } from "@/lib/auth/demo-staff";
import { staffStep } from "@/lib/auth/staff-sign-in";
import { userClient } from "@/lib/supabase/server";
import { signOutStaff } from "./actions";
import { CodeForm, DemoForm, EmailForm, PasswordForm, SetupForm } from "./forms";
import "@/components/admin/admin.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

export const metadata = { title: "Staff sign-in" };

/** Spec 028. Which step to show is asked of the sign-in service and the database, never taken from the address. */
async function Step() {
  await connection();
  const db = await userClient();
  const { data: who } = await db.auth.getUser();
  const user = who.user;
  const factor = user?.factors?.find((f) => f.factor_type === "totp" && f.status === "verified");
  const { data: state } = user ? await db.rpc("my_staff_state") : { data: null };
  const { data: level } = user ? await db.auth.mfa.getAuthenticatorAssuranceLevel() : { data: null };
  const step = staffStep({
    signedIn: !!user,
    staff: (state as { staff?: boolean } | null)?.staff === true,
    expired: (state as { expired?: boolean } | null)?.expired === true,
    passed: level?.currentLevel === "aal2",
    hasFactor: !!factor,
  });
  if (step === "done") redirect("/admin");
  const demo = demoStaffAllowed(process.env, (await headers()).get("host"));

  return (
    <>
      {step === "expired" ? <p style={{ fontSize: 14, marginTop: 0 }}>Your session ended because it was not used for 12 hours. Sign in again.</p> : null}
      {step === "email" || step === "expired" ? <><PasswordForm /><EmailForm /></> : null}
      {step === "setup" ? <SetupForm /> : null}
      {step === "code" && factor ? <CodeForm factorId={factor.id} /> : null}
      {step === "not_staff" ? <p style={{ fontSize: 14, marginTop: 0 }}>This account is not a staff account.</p> : null}
      {demo ? <DemoForm /> : null}
      {user ? (
        <form action={signOutStaff} style={{ marginTop: 14, textAlign: "center" }}>
          <button type="submit" style={{ ...button.plain, height: 34 }}>Sign out</button>
        </form>
      ) : null}
    </>
  );
}

export default function Page() {
  return (
    <div className={`adm ${jakarta.variable}`} style={{ alignItems: "center", justifyContent: "center", padding: 16 }}>
      <main style={{ ...card, width: "100%", maxWidth: 380 }}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>MyMeal AI <span style={{ fontWeight: 500, color: C.muted }}>Admin</span></div>
        <h1 style={{ margin: "14px 0", fontSize: 24, fontWeight: 800 }}>Staff sign-in</h1>
        <Suspense fallback={<p style={{ fontSize: 14 }}>Loading…</p>}>
          <Step />
        </Suspense>
      </main>
    </div>
  );
}
