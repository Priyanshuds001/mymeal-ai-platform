import { redirect } from "next/navigation";

/** The site opens on the admin panel. Anyone not signed in as staff is sent on to its sign-in page. */
export default function Home() {
  redirect("/admin");
}
