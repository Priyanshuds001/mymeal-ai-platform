import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";
import FamilyPage from "./family-page";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

/**
 * The family page (spec 011 AC-FAM-02 to 09): opened from a link with no sign-in. The link is the only credential, so the page is kept out of
 * search results and sends no referrer to anything it links to. The token stays in the address; the page sends it to `/api/family` in the body.
 */
export const metadata: Metadata = {
  title: "Your family's meals",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

async function Link({ params }: { params: PageProps<"/family/[token]">["params"] }) {
  const { token } = await params;
  return <FamilyPage token={token} />;
}

export default function Page({ params }: PageProps<"/family/[token]">) {
  return (
    <main className={jakarta.className} style={{ background: "#F0F1F5", color: "#12142A", minHeight: "100vh" }}>
      <Suspense fallback={<p role="status" style={{ textAlign: "center", paddingTop: 80, color: "#5E637A" }}>Loading your meals…</p>}>
        <Link params={params} />
      </Suspense>
    </main>
  );
}
