"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { isFirebaseConfigured } from "@/lib/firebase/config";
import { signInAsGuest, subscribeToAuth } from "@/lib/services/auth-service";

const AuthContext = createContext(null);

/** Stand-in account used only while Firebase credentials have not been added. */
const PREVIEW_USER = {
  uid: "preview",
  email: null,
  displayName: "Preview User",
  photoURL: null,
  emailVerified: false,
  providers: [],
  createdAt: null,
  lastSignInAt: null,
  isPreview: true,
};

/**
 * LOGIN DISABLED FOR NOW: there is no login screen. Each browser is signed in
 * automatically as a Firebase guest (anonymous) user, so scans are saved to
 * Firestore under that guest's uid. Set this to false to bring login back.
 */
export const LOGIN_DISABLED = true;
const authEnabled = isFirebaseConfigured;

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(authEnabled);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    if (!authEnabled) return undefined;
    return subscribeToAuth((nextUser) => {
      if (!nextUser && LOGIN_DISABLED) {
        // No session yet: start a guest session. The listener fires again once it exists.
        signInAsGuest().catch((error) => {
          console.error("Guest sign-in failed:", error?.code || error?.message);
          setAuthError(error?.code || "guest-sign-in-failed");
          setLoading(false);
        });
        return;
      }
      setUser(nextUser);
      setLoading(false);
    });
  }, []);

  const value = useMemo(
    () => ({
      /** The signed-in Firebase user, or null. */
      user,
      /** The account the app area should render for: the real user, or the preview user. */
      account: user || (authEnabled ? null : PREVIEW_USER),
      loading,
      configured: authEnabled,
      preview: !authEnabled,
      /** True while the login screens are switched off (guest accounts only). */
      loginDisabled: LOGIN_DISABLED,
      /** Set when the automatic guest sign-in failed. */
      authError,
      /** Called after profile edits so the UI reflects them immediately. */
      refreshUser: setUser,
    }),
    [user, loading, authError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>");
  return context;
}
