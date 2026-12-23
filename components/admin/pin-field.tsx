"use client";

import { useState } from "react";
import { validatePin } from "@/lib/auth/pin";
import { button, input } from "./ui";

function makePin(): string {
  for (;;) {
    const pin = String(crypto.getRandomValues(new Uint16Array(1))[0] % 10000).padStart(4, "0");
    if (validatePin(pin).ok) return pin;
  }
}

/** The 4-digit PIN box with "Make one". A made PIN is shown so the admin can pass it on; a typed one stays hidden. */
export function PinField() {
  const [pin, setPin] = useState("");
  const [shown, setShown] = useState(false);
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <input name="pin" aria-label="4-digit PIN" type={shown ? "text" : "password"} inputMode="numeric" autoComplete="new-password" maxLength={4} pattern="[0-9]{4}" required value={pin}
        onChange={(e) => { setPin(e.target.value.replace(/\D/g, "")); setShown(false); }} style={{ ...input, flex: 1, fontSize: 20, letterSpacing: 6 }} />
      <button type="button" onClick={() => { setPin(makePin()); setShown(true); }} className="plain" style={{ ...button.plain, height: 46 }}>Make one</button>
    </div>
  );
}
