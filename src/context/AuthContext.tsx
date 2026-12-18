// src/context/AuthContext.tsx
import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { AppState } from "react-native";
import { useConvex, useConvexAuth } from "convex/react";
import { authClient, AuthUser, AuthSession } from "../lib/auth-client";
import { clearCachedAuthSession, loadCachedAuthSession, saveCachedAuthSession } from "../lib/authSessionCache";
import { api } from "../../convex/_generated/api";
import { Id, Doc } from "../../convex/_generated/dataModel";

const PROFILE_FETCH_RETRY_DELAYS_MS = [0, 350, 900] as const;
const AUTH_BOOTSTRAP_LOADING_TIMEOUT_MS = 15_000;
const PROFILE_AUTH_WAIT_TIMEOUT_MS = 12_000;
const PROFILE_FETCH_TIMEOUT_MS = 12_000;

export function shouldBlockProfileLoadingForAuthRefresh(
  currentAuthUserId: string | null | undefined,
  nextAuthUserId: string,
) {
  return !currentAuthUserId || currentAuthUserId !== nextAuthUserId;
}

async function queryUserProfileWithRetry(client: ReturnType<typeof useConvex>, authId: string) {
  let lastError: unknown = null;

  for (const delayMs of PROFILE_FETCH_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    try {
      return await client.query(api.users.getByAuthId, { authId });
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error("Timed out while loading the signed-in profile.")), timeoutMs);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timeout));
}

// User profile type from Convex
export type UserProfile = Doc<"users">;

type AuthContextType = {
  // Better Auth user (from auth session)
  authUser: AuthUser | null;
  // Convex user profile
  user: UserProfile | null;
  userId: Id<"users"> | null;
  // Loading state
  loading: boolean;
  // A Better Auth session exists while its authenticated Convex profile hydrates.
  profileLoading: boolean;
  // Session
  session: AuthSession | null;
  // Refresh user profile
  refreshUser: () => Promise<void>;
  // Refresh session (call after login/signup)
  refreshSession: () => Promise<boolean>;
};

const AuthContext = createContext<AuthContextType>({
  authUser: null,
  user: null,
  userId: null,
  loading: true,
  profileLoading: false,
  session: null,
  refreshUser: async () => { },
  refreshSession: async () => false,
});

export const useAuth = () => useContext(AuthContext);

export default function AuthProvider({ children }: { children: any }) {
  const convexClient = useConvex();
  const { isAuthenticated: convexAuthenticated } = useConvexAuth();
  const convexClientRef = useRef(convexClient);
  const convexAuthenticatedRef = useRef(convexAuthenticated);
  convexClientRef.current = convexClient;
  convexAuthenticatedRef.current = convexAuthenticated;
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [userId, setUserId] = useState<Id<"users"> | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const sessionRef = useRef<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const profileRequestIdRef = useRef(0);

  const applySessionState = useCallback(async (nextSession: AuthSession, persist = true, showProfileLoading = true) => {
    sessionRef.current = nextSession;
    setAuthUser(nextSession.user);
    setSession(nextSession);
    if (showProfileLoading) setProfileLoading(true);
    if (persist) {
      await saveCachedAuthSession(nextSession);
    }
  }, []);

  const clearAuthState = useCallback((clearCache = true) => {
    profileRequestIdRef.current += 1;
    sessionRef.current = null;
    setAuthUser(null);
    setSession(null);
    setUser(null);
    setUserId(null);
    setProfileLoading(false);
    if (clearCache) {
      void clearCachedAuthSession();
    }
  }, []);

  // Fetch user profile from Convex
  const fetchUserProfile = useCallback(async (authId: string, showProfileLoading = true) => {
    // The Convex query accepts public profile reads without an identity. Do not
    // let that privacy-safe projection seed AuthContext as the signed-in user's
    // profile: it omits account-scoped KYC and QA metadata. Wait for the
    // authenticated provider token, then fetch through this provider's client.
    if (!convexAuthenticatedRef.current) return;
    const requestId = ++profileRequestIdRef.current;
    if (showProfileLoading) setProfileLoading(true);
    try {
      const profile = await withTimeout(
        queryUserProfileWithRetry(convexClientRef.current, authId),
        PROFILE_FETCH_TIMEOUT_MS,
      );
      if (requestId !== profileRequestIdRef.current) return;
      if (profile) {
        // Account was deleted by admin — sign out immediately so the user is
        // not left on the dashboard with an anonymized "Deleted User" profile.
        if (profile.suspensionReason === "account_deletion_processed") {
          try { await authClient.signOut(); } catch {}
          clearAuthState(true);
          return;
        }
        setUser(profile);
        setUserId(profile._id);
      } else {
        setUser(null);
        setUserId(null);
      }
    } catch (error) {
      // Keep the last valid profile during temporary release-network failures.
      // Clearing it while authenticated leaves mounted dashboards without their
      // required user and can turn a recoverable refresh into a root render crash.
      console.warn("[AuthContext] Failed to fetch user profile after retries:", error);
    } finally {
      if (showProfileLoading && requestId === profileRequestIdRef.current) setProfileLoading(false);
    }
  }, [clearAuthState]);

  // Keep async auth work current without letting client/auth provider identity
  // changes replace callbacks consumed by focused screens.
  const applySessionStateRef = useRef(applySessionState);
  const clearAuthStateRef = useRef(clearAuthState);
  const fetchUserProfileRef = useRef(fetchUserProfile);
  applySessionStateRef.current = applySessionState;
  clearAuthStateRef.current = clearAuthState;
  fetchUserProfileRef.current = fetchUserProfile;

  useEffect(() => {
    if (!convexAuthenticated || !authUser?.id) return;
    void fetchUserProfile(authUser.id);
  }, [authUser?.id, convexAuthenticated, fetchUserProfile]);

  useEffect(() => {
    if (!authUser?.id || convexAuthenticated) return;
    const timeout = setTimeout(() => {
      // A stale/invalid Better Auth session must not hold the launch screen or
      // protected routes forever while Convex auth is unavailable.
      setProfileLoading(false);
    }, PROFILE_AUTH_WAIT_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [authUser?.id, convexAuthenticated]);

  const recheckBeforeClearing = useCallback(async () => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    try {
      const { data } = await authClient.getSession();
      const liveSession = (data as AuthSession | null) ?? null;
      if (liveSession?.user) {
        await applySessionStateRef.current(liveSession);
        await fetchUserProfileRef.current(liveSession.user.id);
        return;
      }

      const cachedSession = await loadCachedAuthSession();
      if (cachedSession?.user) {
        await applySessionState(cachedSession, false);
        void fetchUserProfile(cachedSession.user.id).catch(() => undefined);
        return;
      }

      clearAuthState(false);
    } catch (error) {
      // A failed session refresh is a connectivity failure, not proof that the
      // user signed out. Keep cached auth state and never leak a rejected
      // promise from the Better Auth store listener.
      console.warn("[AuthContext] Session recheck failed; preserving cached state:", error);
      const cachedSession = await loadCachedAuthSession().catch(() => null);
      if (cachedSession?.user) {
        await applySessionState(cachedSession, false).catch(() => undefined);
        void fetchUserProfile(cachedSession.user.id).catch(() => undefined);
      }
    }
  }, [applySessionState, clearAuthState, fetchUserProfile]);

  // Refresh user profile
  const refreshUser = useCallback(async () => {
    if (authUser?.id) {
      // Refreshing an already hydrated user's profile must not block the
      // protected route. In particular, the KYC dashboard refreshes this while
      // focused; raising profileLoading unmounts the dashboard, whose focus
      // effect immediately repeats the KYC refresh and creates a spinner loop.
      await fetchUserProfile(
        authUser.id,
        shouldBlockProfileLoadingForAuthRefresh(user?.authId, authUser.id),
      );
    }
  }, [authUser?.id, fetchUserProfile, user?.authId]);

  // Refresh session - call this after login/signup to ensure auth state is updated
  const refreshSession = useCallback(async (): Promise<boolean> => {
    // Keep this callback stable for focus effects. Depending on the session
    // object made every successful refresh replace the callback, which
    // re-triggered focused route refreshes and repeatedly tore down the stack.
    const existingSession = sessionRef.current;

    const getLiveSession = async () => {
      const { data } = await authClient.getSession();
      return (data as AuthSession | null) ?? null;
    };

    const retryableFetch = async () => {
      const first = await getLiveSession();
      if (first?.user) return first;

      if (!existingSession?.user) {
        return first;
      }

      for (let attempt = 0; attempt < 2; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        const retry = await getLiveSession();
        if (retry?.user) {
          return retry;
        }
      }

      return first;
    };

    try {
      const liveSession = await retryableFetch();
      if (liveSession?.user) {
        // Focus refreshes happen while protected screens are mounted. Do not
        // raise the layout's blocking profile-loading state for an already
        // signed-in identity: doing so unmounts the screen, blurs it, and
        // immediately triggers this focus refresh again.
        const sameSignedInUser = existingSession?.user.id === liveSession.user.id;
        await applySessionStateRef.current(liveSession, true, !sameSignedInUser);
        await fetchUserProfileRef.current(liveSession.user.id, !sameSignedInUser);
        return true;
      }

      // Don't clear if we already have a session -- network may just be slow
      if (existingSession?.user) {
        return true;
      }

      // Only clear if we're certain there's no session at all
      clearAuthStateRef.current();
      return false;
    } catch (error) {
      console.warn("[AuthContext] refreshSession failed:", error);
      // Never clear on error -- a network hiccup should never log the user out
      return existingSession?.user ? true : false;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const loadingDeadline = setTimeout(() => {
      if (!isMounted) return;
      console.warn("[AuthContext] Session bootstrap is taking too long; continuing while session state remains unresolved.");
      setLoading(false);
    }, AUTH_BOOTSTRAP_LOADING_TIMEOUT_MS);

    const bootstrap = async () => {
      try {
        const cachedSession = await loadCachedAuthSession();
        if (cachedSession?.user && isMounted) {
          await applySessionState(cachedSession, false);
          void fetchUserProfile(cachedSession.user.id);
        }

        const { data } = await authClient.getSession();
        if (!isMounted) return;

        if (data?.user) {
          await applySessionState(data as AuthSession);
          await fetchUserProfile(data.user.id);
        } else if (!cachedSession?.user) {
          clearAuthState();
        }
      } catch {
        if (isMounted) {
          const cachedSession = await loadCachedAuthSession();
          if (!cachedSession?.user) {
            clearAuthState(false);
          }
        }
      } finally {
        clearTimeout(loadingDeadline);
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void bootstrap();

    // Subscribe to session changes
    const store = authClient.$store as any;
    let unsubscribe: (() => void) | undefined;

    if (store?.listen) {
      unsubscribe = store.listen("session", (newSession: any) => {
        if (newSession?.user) {
          // Session refreshes can be emitted while a protected screen is
          // focused. Keep an already signed-in user's route mounted while
          // refreshing their session/profile; the blocking profile loader is
          // only needed when the identity itself changes or is first restored.
          const shouldBlockProfileLoading = shouldBlockProfileLoadingForAuthRefresh(
            sessionRef.current?.user.id,
            newSession.user.id,
          );
          void applySessionState(newSession as AuthSession, true, shouldBlockProfileLoading);
          void fetchUserProfile(newSession.user.id, shouldBlockProfileLoading);
          return;
        }

        void recheckBeforeClearing();
      });
    }

    return () => {
      isMounted = false;
      clearTimeout(loadingDeadline);
      if (unsubscribe) unsubscribe();
    };
  }, [applySessionState, clearAuthState, fetchUserProfile, recheckBeforeClearing]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;

      // Silently try to refresh -- never clear session on failure
      authClient.getSession()
        .then(({ data }) => {
          if (data?.user) {
            // Returning to the foreground is a silent refresh for the current
            // account. Blocking the player layout here unmounts its active tab,
            // which can repeatedly trigger focus/session refreshes in Expo Go.
            const shouldBlockProfileLoading = shouldBlockProfileLoadingForAuthRefresh(
              sessionRef.current?.user.id,
              data.user.id,
            );
            void applySessionState(data as AuthSession, true, shouldBlockProfileLoading);
            void fetchUserProfile(data.user.id, shouldBlockProfileLoading);
            return;
          }
        })
        .catch(() => {
          // Network error? Do nothing -- keep existing state
        });
    });
    return () => subscription.remove();
  }, [applySessionState, fetchUserProfile]);

  return (
    <AuthContext.Provider value={{ authUser, user, userId, loading, profileLoading, session, refreshUser, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}
