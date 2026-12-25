import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { DEFAULT_REGION_ID } from "@bw/shared";
import { useAuth } from "../stores/auth";
import { AuthScreen } from "../features/auth/AuthScreen";
import { GameCanvas } from "../game/GameCanvas";
import { HUD } from "../components/ui/HUD";
import { MainMenu } from "../components/ui/MainMenu";
import { PrayerPanel } from "../components/ui/PrayerPanel";
import { WorldMapPanel } from "../components/ui/WorldMapPanel";
import { MobileSettingsPanel } from "../components/ui/MobileSettingsPanel";
import { connect, disconnect } from "../game/multiplayer/socket";
import { setGameplayInputBlocked } from "../game/core/input";
import { WorldAudioManager } from "../game/audio/WorldAudioManager";
import { useSettings } from "../stores/settings";

type PlayerScreen = "menu" | "world";

export function App() {
  const { ready, user, init, logout } = useAuth();
  const [screen, setScreen] = useState<PlayerScreen>("menu");
  const [menuPrayerOpen, setMenuPrayerOpen] = useState(false);
  const [menuMapOpen, setMenuMapOpen] = useState(false);
  const [menuSettingsOpen, setMenuSettingsOpen] = useState(false);
  const audioVolume = useSettings((state) => state.audioVolume);
  const activateWorldAudio = useRef<(() => void) | null>(null);
  useEffect(() => { void init(); }, [init]);
  useEffect(() => {
    if (!user) { setScreen("menu"); return; }
    connect(DEFAULT_REGION_ID);
    return () => disconnect();
  }, [user]);
  useEffect(() => {
    setGameplayInputBlocked(Boolean(user) && screen !== "world", "app-shell");
    return () => setGameplayInputBlocked(false, "app-shell");
  }, [user, screen]);

  if (!ready) return <div className="boot">Đang mở cổng chùa…</div>;
  async function signOut() {
    setMenuPrayerOpen(false);
    setMenuMapOpen(false);
    setMenuSettingsOpen(false);
    disconnect();
    await logout();
    setScreen("menu");
  }

  return (
    <>
      <div className="bw-game-layer" aria-hidden={!user} inert={!user} style={{ visibility: user ? "visible" : "hidden", pointerEvents: user ? "auto" : "none" }}>
        <GameCanvas active={Boolean(user)} />
      </div>
      <div className="bw-auth-layer" aria-hidden={Boolean(user)} inert={Boolean(user)} style={{ visibility: user ? "hidden" : "visible", pointerEvents: user ? "none" : "auto" }}>
        <AuthScreen active={!user} />
      </div>
      {user && <WorldAudioManager enabled={screen === "world"} src="/assets/audio/Temple%20chanting%20interior.mp3" volume={audioVolume} onActivateReady={(activate) => { activateWorldAudio.current = activate; }} />}
      {user && screen === "world" && createPortal(<HUD onOpenMenu={() => setScreen("menu")} />, document.getElementById("bw-overlay-root")!)}
      <AnimatePresence mode="wait">
        {user && screen === "menu" && <MainMenu key="menu" displayName={user.displayName ?? user.username}
          onEnter={() => { activateWorldAudio.current?.(); setMenuPrayerOpen(false); setMenuMapOpen(false); setMenuSettingsOpen(false); setScreen("world"); }}
          onOpenMap={() => { setMenuPrayerOpen(false); setMenuSettingsOpen(false); setMenuMapOpen(true); }}
          onOpenPrayer={() => { setMenuMapOpen(false); setMenuSettingsOpen(false); setMenuPrayerOpen(true); }}
          onOpenSettings={() => { setMenuMapOpen(false); setMenuPrayerOpen(false); setMenuSettingsOpen(true); }}
          onLogout={() => void signOut()} />}
      </AnimatePresence>
      {user && screen === "menu" && menuMapOpen && <WorldMapPanel key="menu-map" onClose={() => setMenuMapOpen(false)} />}
      {user && screen === "menu" && menuPrayerOpen && <PrayerPanel onClose={() => setMenuPrayerOpen(false)} userId={user.id} />}
      {user && screen === "menu" && menuSettingsOpen && <MobileSettingsPanel onClose={() => setMenuSettingsOpen(false)} />}
    </>
  );
}
