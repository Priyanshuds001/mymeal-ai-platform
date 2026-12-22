import { useEffect } from "react";
import { useRouter } from "expo-router";
import { onboardingFrom } from "@core/onboarding/context-from-client";
import { Loading, Notice, Screen } from "../../../components";
import { supabase } from "../../../supabase";
import { useLoad } from "../../../useLoad";
import { fresh } from "../../../fresh";

/** Opens the first step that is not finished, or the household when all four are (AC-ONB-33). */
function OnboardingStart() {
  const router = useRouter();
  const { data, error } = useLoad(async () => {
    const ctx = await onboardingFrom(supabase);
    return ctx.submit.resume(ctx.householdId);
  });
  useEffect(() => {
    if (data !== undefined) router.replace(data === null ? "/household" : `/onboarding/${data}`);
  }, [data, router]);
  return (
    <Screen title="Your details">
      {error ? <Notice kind="error" text={error} /> : <Loading />}
    </Screen>
  );
}

export default fresh(OnboardingStart);
