// DEV ONLY. Makes (or removes) the demo admin used by the "Demo sign-in" button on this computer.
//   node db/dev/make-demo-admin.mjs            create
//   node db/dev/make-demo-admin.mjs --remove   delete it again
// The password and authenticator key are random, written to .env.local and never printed.
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const FILE = ".env.local";
const EMAIL = "demo-admin@mymeal.test";
const text = readFileSync(FILE, "utf8");
const read = (name) => text.match(new RegExp(`^${name}=(.*)$`, "m"))?.[1].trim().replace(/^["']|["']$/g, "");
const url = read("NEXT_PUBLIC_SUPABASE_URL");
const opts = { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: "mymeal" } };
const server = createClient(url, read("SUPABASE_SERVICE_ROLE_KEY"), opts);
const kept = text.split(/\r?\n/).filter((l) => !l.startsWith("DEMO_ADMIN_")).join("\n").trimEnd();

const check = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

async function existing() {
  for (let page = 1; ; page++) {
    const { users } = check(await server.auth.admin.listUsers({ page, perPage: 200 }), "list accounts");
    const found = users.find((u) => u.email === EMAIL);
    if (found || users.length < 200) return found;
  }
}

function totp(secret) {
  let bits = "";
  for (const c of secret) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, "0");
}

const old = await existing();
if (old) check(await server.auth.admin.deleteUser(old.id), "remove the old demo admin");

if (process.argv.includes("--remove")) {
  writeFileSync(FILE, kept + "\n");
  console.log(old ? "Demo admin removed." : "There was no demo admin.");
} else {
  const password = randomBytes(24).toString("base64url");
  const { user } = check(await server.auth.admin.createUser({ email: EMAIL, password, email_confirm: true }), "create the account");
  check(await server.from("users").update({ role: "admin", admin_role: "super_admin", full_name: "Demo Admin (test)" }).eq("id", user.id).select("id").single(), "give it the admin role");

  const person = createClient(url, read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), opts);
  check(await person.auth.signInWithPassword({ email: EMAIL, password }), "sign in");
  const factor = check(await person.auth.mfa.enroll({ factorType: "totp", friendlyName: "Demo" }), "set up the code");
  check(await person.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) }), "check the code");

  writeFileSync(FILE, `${kept}\nDEMO_ADMIN_EMAIL=${EMAIL}\nDEMO_ADMIN_PASSWORD=${password}\nDEMO_ADMIN_TOTP=${factor.totp.secret}\n`);
  console.log("Demo admin ready. Restart the web app, then open http://localhost:3001/admin/sign-in");
}
