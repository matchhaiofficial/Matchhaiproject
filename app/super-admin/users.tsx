import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";

import {
  AdminEmptyStateCard,
  AdminFilterDrawer,
  AdminInfoLine,
  AdminListCard,
  AdminPageHeader,
  AdminSearchFilterBar,
} from "../../src/components/AdminSurface";
import { AppButton, StatusPill } from "../../src/components/AppPrimitives";
import Screen from "../../src/components/Screen";
import SegmentedTabs from "../../src/components/SegmentedTabs";
import { DiscoverFilterRow } from "../../src/features/discover/components/DiscoverShared";
import { buildSuperAdminRoleOptions, getSuperAdminUserRole } from "../../src/features/superAdmin/userRoleFilter";
import { useAuth } from "../../src/context/AuthContext";
import { useTabBarClearance } from "../../src/hooks/useTabBarClearance";
import { useToast } from "../../src/hooks/useToast";
import {
  bootstrapPartnerSuperAdmins,
  deleteUserAccount,
  getUsersPage,
  setUserSuspension,
  type SuperAdminUser,
} from "../../src/services/convex/superAdminService";
import { COLORS, FONTS, SPACING } from "../../src/theme";
import { formatVenueTimestamp } from "../../src/utils/matchroomTime";

type UserTab = "all" | "player" | "zone";

function formatDate(value?: number | null) {
  if (!value) return "N/A";
  return formatVenueTimestamp(value);
}

function statusTone(status?: string | null) {
  return status === "suspended" ? "danger" as const : "success" as const;
}

function kycTone(status?: string | null) {
  if (status === "verified") return "success" as const;
  if (status === "rejected" || status === "expired") return "danger" as const;
  if (status === "pending" || status === "in_progress" || status === "in_review") return "warning" as const;
  return "neutral" as const;
}

function formatLabel(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

const ALL = "All";
const PAGE_SIZE = 50;

// Canonical KYC lifecycle order (matches users.kycVerificationStatus enum).
// Missing kycVerificationStatus is treated as "not_started".
const KYC_STATUS_ORDER = [
  "not_started",
  "pending",
  "in_progress",
  "in_review",
  "verified",
  "rejected",
  "expired",
] as const;

type DateRangeKey = "Any" | "Today" | "Last 7 Days" | "Last 30 Days";
const DATE_RANGE_OPTIONS: { key: DateRangeKey; label: string }[] = [
  { key: "Any", label: "Any" },
  { key: "Today", label: "Today" },
  { key: "Last 7 Days", label: "Last 7 Days" },
  { key: "Last 30 Days", label: "Last 30 Days" },
];

function matchesDateRange(timestamp: number | null | undefined, range: DateRangeKey) {
  if (range === "Any") return true;
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) return false;
  const now = Date.now();
  if (range === "Today") {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const startOfToday = start.getTime();
    return timestamp >= startOfToday && timestamp < startOfToday + 24 * 60 * 60 * 1000;
  }
  const days = range === "Last 7 Days" ? 7 : 30;
  return timestamp >= now - days * 24 * 60 * 60 * 1000 && timestamp <= now;
}

const UserRow = React.memo(function UserRow({
  user,
  busy,
  canManageSuperAdmins,
  onSuspend,
  onReactivate,
  onDelete,
}: {
  user: SuperAdminUser;
  busy: boolean;
  // True only when the viewer is the primary Super Admin (ovais@matchhai.com).
  // Gates suspend/reactivate/delete actions on other Super Admin rows.
  canManageSuperAdmins: boolean;
  onSuspend: (user: SuperAdminUser) => void;
  onReactivate: (user: SuperAdminUser) => void;
  onDelete: (user: SuperAdminUser) => void;
}) {
  const suspended = user.accountStatus === "suspended";
  const isDeleted = (user as any).suspensionReason === "account_deletion_processed";
  const deletionStatus = user.accountDeletionStatus;
  const deletionPending = deletionStatus === "queued" || deletionStatus === "running";
  const deletionStopped = deletionStatus === "blocked" || deletionStatus === "failed";
  const isSuperAdmin = user.role === "super_admin" || user.role === "super-admin";
  const kycStatus = user.kycVerificationStatus || "not_started";
  // A non-primary Super Admin cannot suspend/reactivate/delete another Super Admin.
  // The backend enforces this too; this just hides actions that would be rejected.
  const canAct = !isSuperAdmin || canManageSuperAdmins;
  return (
    <AdminListCard
      title={user.fullName || user.username || "Unknown user"}
      subtitle={user.email}
      statusLabel={isDeleted ? "Deleted" : deletionPending ? "Deletion Pending" : deletionStopped ? `Deletion ${formatLabel(deletionStatus!)}` : suspended ? "Suspended" : "Active"}
      statusTone={isDeleted || suspended || deletionStopped ? "danger" : deletionPending ? "warning" : "success"}
      actions={
        !canAct || deletionPending ? null : isDeleted ? (
          null
        ) : deletionStopped ? (
          <AppButton size="sm" variant="danger" loading={busy} onPress={() => onDelete(user)}>
            Retry Deletion
          </AppButton>
        ) : suspended ? (
          <AppButton size="sm" variant="success" loading={busy} onPress={() => onReactivate(user)}>
            Reactivate
          </AppButton>
        ) : (
          <View style={styles.actionStack}>
            <AppButton size="sm" variant="danger" loading={busy} onPress={() => onSuspend(user)}>
              Suspend
            </AppButton>
            {(!isSuperAdmin || canManageSuperAdmins) ? (
              <AppButton size="sm" variant="danger" loading={busy} onPress={() => onDelete(user)}>
                Delete Account
              </AppButton>
            ) : null}
          </View>
        )
      }
    >
      <View style={styles.infoStack}>
        <AdminInfoLine label="Username" value={user.username || "N/A"} />
        <AdminInfoLine label="Type" value={user.accountType === "zone" ? "Zone Admin" : "Player"} />
        <AdminInfoLine label="Role" value={user.role || "Standard"} />
        <View style={styles.kycRow}>
          <Text style={styles.kycLabel}>KYC</Text>
          <StatusPill tone={kycTone(kycStatus)} label={formatLabel(kycStatus)} />
        </View>
        <AdminInfoLine label="Created" value={formatDate(user.createdAt)} />
        {suspended ? <AdminInfoLine label="Reason" value={(user as any).suspensionReason || "No reason recorded"} /> : null}
        {deletionStatus ? <AdminInfoLine label="Deletion status" value={formatLabel(deletionStatus)} /> : null}
        {user.accountDeletionStage ? <AdminInfoLine label="Deletion stage" value={formatLabel(user.accountDeletionStage)} /> : null}
        {user.accountDeletionError ? <AdminInfoLine label="Deletion issue" value={user.accountDeletionError} /> : null}
      </View>
    </AdminListCard>
  );
});

const PRIMARY_SUPER_ADMIN_EMAIL = "ovais@matchhai.com";

export default function SuperAdminUsersScreen() {
  const router = useRouter();
  const { user: authedUser } = useAuth();
  const { showToast } = useToast();
  const bottomContentPadding = useTabBarClearance(SPACING.lg);
  // Only the primary Super Admin may manage (suspend/delete) other Super Admins.
  const canManageSuperAdmins =
    String(authedUser?.email || "").trim().toLowerCase() === PRIMARY_SUPER_ADMIN_EMAIL;
  const [tab, setTab] = useState<UserTab>("all");
  const [users, setUsers] = useState<SuperAdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const cursorRef = useRef<string | null>(null);
  const isDoneRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [bootstrappingAdmins, setBootstrappingAdmins] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [roleFilter, setRoleFilter] = useState<string>(ALL);
  const [kycFilter, setKycFilter] = useState<string>(ALL);
  const [dateFilter, setDateFilter] = useState<DateRangeKey>("Any");

  const mergeUsers = useCallback((current: SuperAdminUser[], next: SuperAdminUser[]) => {
    const seen = new Set(current.map((user) => user.id));
    return [...current, ...next.filter((user) => !seen.has(user.id))];
  }, []);

  const load = useCallback(async (mode: "initial" | "refresh" | "more" = "initial") => {
    if (mode === "more" && (loadingMoreRef.current || isDoneRef.current)) return;
    if (mode !== "more") {
      cursorRef.current = null;
      isDoneRef.current = false;
    }
    if (mode === "initial") setLoading(true);
    else if (mode === "refresh") setRefreshing(true);
    else {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }
    const result = await getUsersPage({
      accountType: tab === "all" ? undefined : tab,
      limit: PAGE_SIZE,
      cursor: mode === "more" ? cursorRef.current : null,
    });
    if (result.ok) {
      setUsers((previous) => mode === "more" ? mergeUsers(previous, result.data.page) : result.data.page);
      cursorRef.current = result.data.continueCursor;
      isDoneRef.current = result.data.isDone;
    } else {
      showToast({ type: "error", title: "Users failed", message: result.message });
    }
    if (mode === "initial") setLoading(false);
    else if (mode === "refresh") setRefreshing(false);
    else {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [mergeUsers, showToast, tab]);

  useFocusEffect(useCallback(() => {
    void load("initial");
  }, [load]));

  const statusOptions = useMemo(() => {
    const present = Array.from(new Set(users.map((u) => u.accountStatus || "active"))).sort();
    return [{ key: ALL, label: "All" }, ...present.map((s) => ({ key: s, label: formatLabel(s) }))];
  }, [users]);

  const roleOptions = useMemo(() => {
    return buildSuperAdminRoleOptions(users.map((user) => user.role));
  }, [users]);

  const kycOptions = useMemo(() => {
    const present = new Set(users.map((u) => u.kycVerificationStatus || "not_started"));
    const ordered = KYC_STATUS_ORDER.filter((s) => present.has(s));
    return [{ key: ALL, label: "All" }, ...ordered.map((s) => ({ key: s, label: formatLabel(s) }))];
  }, [users]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return users.filter((user) => {
      if (statusFilter !== ALL && (user.accountStatus || "active") !== statusFilter) return false;
      if (roleFilter !== ALL && getSuperAdminUserRole(user.role) !== roleFilter) return false;
      if (kycFilter !== ALL && (user.kycVerificationStatus || "not_started") !== kycFilter) return false;
      if (!matchesDateRange(user.createdAt, dateFilter)) return false;
      if (!needle) return true;
      return [
        user.fullName,
        user.username,
        user.email,
        user.accountType,
        user.role,
        user.accountStatus || "active",
      ].filter(Boolean).join(" ").toLowerCase().includes(needle);
    });
  }, [search, users, statusFilter, roleFilter, kycFilter, dateFilter]);

  const activeFilterCount =
    Number(statusFilter !== ALL) +
    Number(roleFilter !== ALL) +
    Number(kycFilter !== ALL) +
    Number(dateFilter !== "Any");

  const resetFilters = useCallback(() => {
    setStatusFilter(ALL);
    setRoleFilter(ALL);
    setKycFilter(ALL);
    setDateFilter("Any");
  }, []);

  const handleSuspension = useCallback(async (user: SuperAdminUser, status: "active" | "suspended") => {
    setBusyUserId(user.id);
    const result = await setUserSuspension(user.id, {
      status,
      reason: status === "suspended" ? "Suspended from Super Admin users screen." : undefined,
      suspendedUntil: null,
    });
    setBusyUserId(null);
    if (result.ok) {
      showToast({
        type: "success",
        title: status === "suspended" ? "User suspended" : "User reactivated",
        message: `${user.fullName || user.username} was updated.`,
      });
      await load("refresh");
    } else {
      showToast({ type: "error", title: "Update failed", message: result.message });
    }
  }, [load, showToast]);

  const handleSuspend = useCallback((user: SuperAdminUser) => handleSuspension(user, "suspended"), [handleSuspension]);
  const handleReactivate = useCallback((user: SuperAdminUser) => handleSuspension(user, "active"), [handleSuspension]);

  const handleDelete = useCallback((user: SuperAdminUser) => {
    Alert.alert(
      "Delete Account",
      (user as any).suspensionReason === "account_deletion_processed"
        ? `Re-run auth cleanup for ${user.username || user.email}. This will re-anonymize the Better Auth email and revoke any remaining sessions. Safe to run on already-deleted accounts.\n\nProceed?`
        : `This will permanently anonymize ${user.fullName || user.username || "this user"}'s name, email, and phone, and revoke all sessions. Financial and KYC records are kept for legal compliance. Cannot be undone.\n\nProceed?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: async () => {
            setBusyUserId(user.id);
            const result = await deleteUserAccount(user.id);
            setBusyUserId(null);
            if (result.ok) {
              showToast({ type: "success", title: "Deletion scheduled", message: result.message || "The account will be anonymized after safety checks complete." });
              await load("refresh");
            } else {
              showToast({ type: "error", title: "Deletion failed", message: result.message });
            }
          },
        },
      ],
    );
  }, [load, showToast]);

  const handleBootstrapPartnerAdmins = useCallback(() => {
    Alert.alert(
      "Create Partner Admin Accounts",
      "This creates any missing configured partner Super Admin accounts using the temporary password stored securely in the production Convex environment. Existing accounts will not be overwritten.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Create Accounts",
          onPress: async () => {
            setBootstrappingAdmins(true);
            const result = await bootstrapPartnerSuperAdmins({
              reason: "Provisioned from the Super Admin users screen.",
            });
            setBootstrappingAdmins(false);

            if (!result.ok) {
              showToast({ type: "error", title: "Provisioning failed", message: result.message });
              return;
            }

            const counts = result.data.results.reduce<Record<string, number>>((summary, entry) => {
              summary[entry.status] = (summary[entry.status] || 0) + 1;
              return summary;
            }, {});
            const summary = [
              counts.created ? `${counts.created} created` : null,
              counts.already_exists ? `${counts.already_exists} already existed` : null,
              counts.conflict_existing_player_account ? `${counts.conflict_existing_player_account} conflicts` : null,
              counts.failed ? `${counts.failed} failed` : null,
              counts.missing_temp_password_env ? `${counts.missing_temp_password_env} missing password configuration` : null,
            ].filter(Boolean).join(", ");

            if (counts.created) {
              await load("refresh");
            }

            Alert.alert(
              result.data.ok ? "Partner Admins Processed" : "Partner Admins Not Created",
              result.data.message || summary || "No account changes were required.",
            );
          },
        },
      ],
    );
  }, [load, showToast]);

  const renderUser = useCallback(
    ({ item }: { item: SuperAdminUser }) => (
      <UserRow
        user={item}
        busy={busyUserId === item.id}
        canManageSuperAdmins={canManageSuperAdmins}
        onSuspend={handleSuspend}
        onReactivate={handleReactivate}
        onDelete={handleDelete}
      />
    ),
    [busyUserId, canManageSuperAdmins, handleDelete, handleSuspend, handleReactivate],
  );

  const renderEmpty = useCallback(
    () =>
      users.length === 0 ? (
        <AdminEmptyStateCard title="No users found" description="Try another tab or search term." icon="players" />
      ) : (
        <AdminEmptyStateCard title="No users match these filters." description="Reset filters to view all users." icon="players" />
      ),
    [users.length],
  );

  return (
    <Screen style={styles.screen} contentStyle={styles.screenContent} scroll={false} edges={["top"]}>
      <AdminPageHeader title="Users" subtitle="Review accounts and manage suspensions." onBack={() => router.back()} inlineTitle />
       {/* {canManageSuperAdmins ? (
        <AppButton
          variant="secondary"
          leadingIcon="person-add"
          loading={bootstrappingAdmins}
          onPress={handleBootstrapPartnerAdmins}
          style={styles.bootstrapButton}
        >
          Create Partner Admin Accounts
        </AppButton>
      ) : null}  */}
      <AdminSearchFilterBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search users"
        onFilterPress={() => setDrawerOpen(true)}
        activeFilterCount={activeFilterCount}
        style={styles.searchBar}
      />
      <SegmentedTabs
        items={[
          { key: "all", label: "All" },
          { key: "player", label: "Players" },
          { key: "zone", label: "Zone Admins" },
        ]}
        value={tab}
        onChange={(value) => setTab(value as UserTab)}
        style={styles.tabs}
      />

      {loading ? (
        <View style={styles.loaderWrap}><ActivityIndicator color={COLORS.accent} /></View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(user) => user.id}
          renderItem={renderUser}
          ListEmptyComponent={renderEmpty}
          contentContainerStyle={[styles.content, { paddingBottom: bottomContentPadding }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load("refresh")} tintColor={COLORS.accent} />}
          onEndReached={() => load("more")}
          onEndReachedThreshold={0.4}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          initialNumToRender={10}
          windowSize={11}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}><ActivityIndicator color={COLORS.accent} /></View>
            ) : null
          }
        />
      )}

      <AdminFilterDrawer
        visible={drawerOpen}
        title="Filters"
        activeFilterCount={activeFilterCount}
        onClose={() => setDrawerOpen(false)}
        onReset={resetFilters}
        onDone={() => setDrawerOpen(false)}
        resetDisabled={!activeFilterCount}
      >
        <DiscoverFilterRow label="Account Status" options={statusOptions} selected={statusFilter} onSelect={setStatusFilter} />
        <DiscoverFilterRow label="Role" options={roleOptions} selected={roleFilter} onSelect={setRoleFilter} />
        <DiscoverFilterRow label="KYC Status" options={kycOptions} selected={kycFilter} onSelect={setKycFilter} />
        <DiscoverFilterRow label="Created Date" options={DATE_RANGE_OPTIONS} selected={dateFilter} onSelect={(value) => setDateFilter(value as DateRangeKey)} />
      </AdminFilterDrawer>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.backgroundDark },
  screenContent: { paddingTop: 0 },
  bootstrapButton: { marginBottom: SPACING.md },
  searchBar: { marginBottom: SPACING.md },
  tabs: { marginBottom: SPACING.md },
  loaderWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  footerLoader: { paddingVertical: SPACING.md, alignItems: "center" },
  content: { gap: SPACING.md },
  infoStack: { gap: SPACING.sm },
  kycRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm },
  kycLabel: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 13 },
  actionStack: { gap: SPACING.xs },
});
