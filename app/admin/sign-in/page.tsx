import { redirect } from "next/navigation";

/** Admins use the same sign-in page as everyone until spec 003 gives them their own. */
export default function Page() {
  redirect("/sign-in");
}
