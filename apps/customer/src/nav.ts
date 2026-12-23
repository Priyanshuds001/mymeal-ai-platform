import { useCallback, useEffect } from "react";
import { BackHandler } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import { addVisit, backStep, previousVisit, type Visit } from "@core/account/nav-trail";

// one trail for the running app; cleared on sign out
let trail: Visit[] = [];
export const clearTrail = () => { trail = []; };

/** Goes back to the screen the person came from, else to `fallback`. */
export function useBack() {
  const router = useRouter();
  return useCallback((fallback: string) => {
    const step = backStep(trail, fallback);
    trail = [...step.trail];
    router.navigate({ pathname: step.to.path, params: step.to.params } as never);
  }, [router]);
}

/** Records each screen as it opens, and makes the phone's own back button follow the same trail as the arrow. */
export function useTrail() {
  const path = usePathname();
  const params = useGlobalSearchParams<Record<string, string>>();
  const back = useBack();
  const key = JSON.stringify(params);
  useEffect(() => {
    trail = addVisit(trail, { path, params: JSON.parse(key) as Record<string, string> });
  }, [path, key]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!previousVisit(trail)) return false;
      back("/");
      return true;
    });
    return () => sub.remove();
  }, [back]);
}
