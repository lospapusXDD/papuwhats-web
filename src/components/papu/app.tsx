import { useEffect, useState } from "react";
import { AuthScreen } from "@/components/papu/auth-screen";
import { Messenger } from "@/components/papu/messenger";
import { usePapu } from "@/lib/papu/store";
import { startLive } from "@/lib/papu/plus2-live";
import { startPlus3 } from "@/lib/papu/plus3-live";
import { startPlus4 } from "@/lib/papu/plus4-live";

export function PapuRoot() {
  const sessionUserId = usePapu((s) => s.sessionUserId);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const finish = () => setHydrated(true);
    const unsub = usePapu.persist.onFinishHydration(finish);
    void usePapu.persist.rehydrate();
    startLive();
    startPlus3();
    startPlus4();
    return unsub;
  }, []);

  if (!hydrated || !sessionUserId) return <AuthScreen />;
  return <Messenger />;
}