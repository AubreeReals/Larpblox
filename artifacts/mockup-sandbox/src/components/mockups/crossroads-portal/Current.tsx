import { useState } from "react";
import { PortalPages } from "./ExtractedPortalPages";
import type {
  AuthUser,
  PlayerProfile,
  PortalPage,
} from "./ExtractedPortalPages";

const user: AuthUser = {
  id: "mock-player",
  email: "player@example.test",
  username: "blockbuilder14",
  firstName: "Block",
  lastName: "Builder",
  profileImageUrl: null,
};

const profile: PlayerProfile = {
  username: "blockbuilder14",
  displayName: "Block Builder",
  appearance: {
    femaleBody: false,
    headColor: "#F5CD30",
    torsoColor: "#0D69AC",
    leftArmColor: "#F5CD30",
    rightArmColor: "#F5CD30",
    leftLegColor: "#287F47",
    rightLegColor: "#287F47",
  },
};

export function Current() {
  const [page, setPage] = useState<PortalPage>("home");

  return (
    <PortalPages
      page={page}
      user={user}
      profile={profile}
      profileLoading={false}
      profileSaving={false}
      onNavigate={setPage}
      onStartGame={() => undefined}
      onContinueAsGuest={() => undefined}
      onSignIn={() => undefined}
      onSignOut={() => undefined}
      onSaveProfile={() => undefined}
    />
  );
}
