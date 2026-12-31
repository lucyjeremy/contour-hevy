import { useCallback, useEffect, useRef, useState } from "react";
import { alone, loadLocal, sync, wipeLocal, type Log } from "@/lib/store";

export type User = { id: string; username: string };
type Me = { available: boolean; user: User | null };

const RETURN_MESSAGES: Record<string, string> = {
  declined: "Nothing was connected. You can keep looking around the sample map.",
  failed: "Hevy didn't finish connecting. Try the button again.",
  unavailable: "Connecting to Hevy isn't switched on for this copy of Contour yet. The sample map works.",
};
/** Set while connected, so the next visit can wait for the lifter's own map instead of flashing the sample. */
export const RETURNING = "contour-connected";
const NO_STORAGE = "This browser is blocking storage, so Contour can't keep your workouts here.";

/** Who is connected, their workouts in this browser, and what to tell them about loading. */
export function useAccount(onWipe: () => void) {
  const [checked, setChecked] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [log, setLog] = useState<Log | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);

  const disconnect = useCallback(
    async (message: string) => {
      running.current?.abort();
      setProgress(null);
      // Last in line, so a load that was still saving a new cookie can't undo it.
      const signedOut = await alone(async () => {
        await wipeLocal().catch(() => {});
        return fetch("/api/auth/logout", { method: "POST" }).then((r) => r.ok, () => false);
      });
      onWipe();
      setLog(null);
      if (signedOut) {
        setUser(null);
        localStorage.removeItem(RETURNING);
      }
      setNotice(
        signedOut
          ? message
          : "Your workouts were removed from this browser, but Contour couldn't finish signing out. Choose Disconnect again when you're online.",
      );
    },
    [onWipe],
  );

  const refresh = useCallback(
    async (id: string) => {
      running.current?.abort();
      const { signal } = (running.current = new AbortController());
      setNotice(null);
      setProgress("Checking Hevy for new workouts");
      const result = await sync(id, signal, (page, count) => {
        if (!signal.aborted) setProgress(`Loading page ${page} of ${count} from Hevy`);
      }).catch(() => "failed" as const);
      if (signal.aborted) return;
      if (result === "signed-out") {
        await disconnect("You're signed out of Contour in this browser, so your workouts were removed from it.");
        return;
      }
      if (result === "revoked") {
        await disconnect("Hevy says Contour is no longer connected, so your workouts were removed from this browser.");
        return;
      }
      const stored = await loadLocal(id).catch(() => undefined);
      if (signal.aborted) return;
      setProgress(null);
      if (stored === undefined) {
        setNotice(NO_STORAGE);
        return;
      }
      setLog(stored);
      if (result === "limited")
        setNotice("Hevy's request limit was reached before everything loaded. Choose Refresh in 5 minutes to get the rest.");
      if (result === "failed")
        setNotice(
          stored?.complete
            ? "Couldn't reach Hevy. You're seeing what was loaded last time."
            : "Couldn't load everything from Hevy. Choose Refresh to get the rest.",
        );
    },
    [disconnect],
  );

  useEffect(() => {
    let gone = false;
    (async () => {
      const result = new URLSearchParams(location.search).get("connect");
      if (result) history.replaceState(null, "", location.pathname);
      const me: Me | null = await fetch("/api/me").then((r) => (r.ok ? r.json() : null), () => null);
      if (gone) return;
      if (result && RETURN_MESSAGES[result]) setNotice(RETURN_MESSAGES[result]);
      if (!me?.user) {
        // The cookie ran out or was cleared, so nobody can press Disconnect for this data any more.
        if (me?.available) await wipeLocal().catch(() => {});
        if (gone) return;
        // This page can come back from the cache still holding someone's map.
        if (me?.available) {
          setUser(null);
          setLog(null);
          onWipe();
          localStorage.removeItem(RETURNING);
        }
        setProgress(null);
        setChecked(true);
        return;
      }
      const stored = await loadLocal(me.user.id).catch(() => null);
      if (gone) return;
      setUser(me.user);
      setLog(stored);
      setChecked(true);
      localStorage.setItem(RETURNING, "1");
      await refresh(me.user.id);
    })();
    return () => {
      gone = true;
      running.current?.abort();
    };
  }, [refresh, onWipe]);

  // After the commit that put the right map in place, not before it.
  useEffect(() => {
    if (checked) document.documentElement.removeAttribute("data-returning");
  }, [checked]);

  return { checked, user, log, progress, notice, refresh, disconnect };
}
