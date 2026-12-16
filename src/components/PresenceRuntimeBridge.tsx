import { useAuth } from "../context/AuthContext";
import { useConvexAuth } from "convex/react";
import { usePresenceHeartbeat } from "../hooks/usePresenceHeartbeat";

export default function PresenceRuntimeBridge() {
  const { user, loading } = useAuth();
  const { isAuthenticated, isLoading: convexAuthLoading } = useConvexAuth();
  usePresenceHeartbeat(
    Boolean(user?._id) && !loading && !convexAuthLoading && isAuthenticated,
  );
  return null;
}
