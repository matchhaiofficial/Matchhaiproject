import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    ActivityIndicator,
    Dimensions,
    FlatList,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import AppHeader from "../../src/components/AppHeader";
import { AppIcon } from "../../src/components/AppIcon";
import {
    AppDrawer,
    AppDialog,
    AppModalBody,
    AppModalFooter,
    AppModalHeader,
} from "../../src/components/AppModalPrimitives";
import {
    AppButton,
    AppCard,
    StatusPill,
} from "../../src/components/AppPrimitives";
import Screen from "../../src/components/Screen";
import NativePaymentPanel from "../../src/features/payments/NativePaymentPanel";
import ChallengeRefundRecovery, { type ChallengeRefundRepairResult } from "../../src/features/payments/ChallengeRefundRecovery";
import AppErrorBoundary from "../../src/components/AppErrorBoundary";
import SegmentedTabs from "../../src/components/SegmentedTabs";
import { useAuth } from "../../src/context/AuthContext";
import { usePerfLoadingDeps } from "../../src/hooks/usePerfLoadingDeps";
import { useRouteLogger } from "../../src/hooks/useRouteLogger";
import { useToast } from "../../src/hooks/useToast";
import {
    getOffersForUser,
    getUserRequests,
} from "../../src/services/convex/bookingRequestService";
import { COLORS } from "../../src/theme";
import { formatVenueTimestamp } from "../../src/utils/matchroomTime";
import Logger from "../../src/utils/logger";
import {
    PAYMENT_VERIFICATION_SAFE_MESSAGE,
    RESERVED_WALLET_HELPER_TEXT,
    WALLET_BALANCE_HELPER_TEXT,
} from "../../src/utils/paymentUiCopy";
import { Perf } from "../../src/utils/perfInstrumentation";
import {
    formatPakistaniPhone,
    isValidPakistaniPhone,
    normalizePakistaniPhone,
} from "../../src/utils/phoneUtils";
import {
    getCheckoutStatusLabel,
    getPaymentStatusLabel
} from "../../src/utils/statusLabels";
import {
    cleanConvexErrorMessage,
    getUserFacingErrorMessage,
} from "../../src/utils/userFacingErrors";
import styles from "../../app-shared/(player)/wallet.styles";

type WalletTab = "overview" | "transactions";
type WalletFilterType =
  | "all"
  | "topup"
  | "booking_payment"
  | "hold"
  | "refund"
  | "release_capture"
  | "withdrawal"
  | "other";
type WalletFilterStatus =
  | "all"
  | "successful"
  | "pending"
  | "failed"
  | "expired"
  | "cancelled"
  | "refunded";
type WalletDateRange = "all" | "today" | "last_7_days" | "last_30_days";
type WalletAmountRange = "all" | "under_500" | "500_2000" | "2000_5000" | "above_5000";
type WalletFilters = {
  type: WalletFilterType;
  status: WalletFilterStatus;
  dateRange: WalletDateRange;
  amountRange: WalletAmountRange;
};

const DRAWER_WIDTH = Math.min(420, Math.round(Dimensions.get("window").width * 0.94));
const DEFAULT_WALLET_FILTERS: WalletFilters = {
  type: "all",
  status: "all",
  dateRange: "all",
  amountRange: "all",
};
const WALLET_HISTORY_PAGE_SIZE = 20;
const WALLET_SUMMARY_TIMEOUT_MS = 15_000;
const WALLET_READ_TIMEOUT_MS = 15_000;
const TYPE_FILTERS: { key: WalletFilterType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "topup", label: "Wallet Top-up" },
  { key: "booking_payment", label: "Booking Payment" },
  { key: "hold", label: "Reserved / Hold" },
  { key: "refund", label: "Refund" },
  { key: "release_capture", label: "Release / Capture" },
  { key: "withdrawal", label: "Withdrawal" },
  { key: "other", label: "Other" },
];

function withWalletReadTimeout<T>(work: () => Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), WALLET_READ_TIMEOUT_MS);
    Promise.resolve()
      .then(work)
      .then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
  });
}
const STATUS_FILTERS: { key: WalletFilterStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "successful", label: "Successful" },
  { key: "pending", label: "Pending" },
  { key: "failed", label: "Failed" },
  { key: "expired", label: "Expired" },
  { key: "cancelled", label: "Cancelled" },
  { key: "refunded", label: "Refunded" },
];
const DATE_FILTERS: { key: WalletDateRange; label: string }[] = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "last_7_days", label: "Last 7 Days" },
  { key: "last_30_days", label: "Last 30 Days" },
];
const AMOUNT_FILTERS: { key: WalletAmountRange; label: string }[] = [
  { key: "all", label: "All" },
  { key: "under_500", label: "Under Rs 500" },
  { key: "500_2000", label: "Rs 500 - Rs 2,000" },
  { key: "2000_5000", label: "Rs 2,000 - Rs 5,000" },
  { key: "above_5000", label: "Above Rs 5,000" },
];

const getMillis = (value: any) => {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return 0;
};

const formatCurrency = (value: number) => `Rs ${Math.round(value)}`;

const ACTIVE_CHECKOUT_STATUSES = new Set([
  "created",
  "redirected",
  "token_received",
  "pending",
]);

// Intent statuses that represent actionable (not yet resolved) pending payments.
// Excludes cancelled, expired, rejected, confirmed.
const ACTIONABLE_INTENT_STATUSES = new Set([
  "pending_approvals",
  "approved",
  "approved_pending_payment",
]);

const formatReferenceLabel = (value?: string | null) => {
  if (!value) return "N/A";
  return value
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const getPhoneSourceLabel = (source?: string | null) => {
  if (source === "checkout_override") return "entered here";
  if (source === "profile") return "profile";
  return null;
};

const normalizeValue = (value: unknown) =>
  String(value || "").trim().toLowerCase();

const getWalletTransactionType = (item: any): WalletFilterType => {
  const source = normalizeValue(item.source);
  const kind = normalizeValue(item.kind || item.type);
  const reference = normalizeValue(item.reference);
  const title = normalizeValue(item.title);

  if (kind === "booking_payment") return "booking_payment";
  if (kind === "hold") return "hold";
  if (kind === "refund" || reference.includes("refund") || title.includes("refund")) return "refund";
  if (kind === "hold_release" || kind === "hold_capture") return "release_capture";
  if (kind === "withdrawal") return "withdrawal";
  if (source === "payment" || kind.includes("topup") || kind.includes("top_up") || title.includes("top up")) {
    return "topup";
  }
  return "other";
};

const getWalletTransactionStatus = (item: any): WalletFilterStatus => {
  const status = normalizeValue(item.status);
  const kind = normalizeValue(item.kind || item.type);

  if (status.includes("refund") || kind === "refund") return "refunded";
  if (status === "paid" || status === "completed" || status === "success" || status === "succeeded" || status === "captured") {
    return "successful";
  }
  if (status === "pending" || status === "created" || status === "redirected" || status === "token_received" || status === "approved_pending_payment") {
    return "pending";
  }
  if (status === "failed" || status === "rejected" || status === "error") return "failed";
  if (status === "expired") return "expired";
  if (status === "cancelled" || status === "canceled") return "cancelled";
  return "all";
};

const isInDateRange = (item: any, filter: WalletDateRange) => {
  if (filter === "all") return true;
  const createdAt = getMillis(item.createdAt);
  if (!createdAt) return false;
  const now = new Date();
  const created = new Date(createdAt);

  if (filter === "today") {
    return (
      created.getFullYear() === now.getFullYear() &&
      created.getMonth() === now.getMonth() &&
      created.getDate() === now.getDate()
    );
  }

  const windowMs = filter === "last_7_days" ? 7 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000;
  return createdAt >= now.getTime() - windowMs && createdAt <= now.getTime();
};

const isInAmountRange = (item: any, filter: WalletAmountRange) => {
  if (filter === "all") return true;
  const amount = Math.abs(Number(item.amount || 0));
  if (filter === "under_500") return amount < 500;
  if (filter === "500_2000") return amount >= 500 && amount <= 2000;
  if (filter === "2000_5000") return amount > 2000 && amount <= 5000;
  return amount > 5000;
};

const getWalletTopupErrorMessage = (error: unknown) => {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  const fallback = "Could not start the Easypaisa top-up. Please try again.";
  const cleaned = cleanConvexErrorMessage(error, fallback);

  if (
    lower.includes("taking too long to respond") ||
    lower.includes("aborted due to timeout") ||
    lower.includes("timeout")
  ) {
    return "Easypaisa is taking too long to respond. Please try again in a moment.";
  }

  if (
    lower.includes("system error") ||
    cleaned.toLowerCase() === "system error"
  ) {
    return "Easypaisa did not complete the top-up. Please try again.";
  }

  if (lower.includes("unauthenticated") || lower.includes("please sign in")) {
    return "Please sign in to continue.";
  }

  return getUserFacingErrorMessage(error, fallback);
};

const WalletTransactionRow = React.memo(function WalletTransactionRow({
  item,
}: {
  item: any;
}) {
  const tone =
    item.status === "paid" || item.status === "completed"
      ? "success"
      : item.status === "pending" ||
          item.status === "created" ||
          item.status === "redirected" ||
          item.status === "token_received"
        ? "warning"
        : item.status === "failed" ||
            item.status === "expired" ||
            item.status === "cancelled"
          ? "danger"
          : "neutral";
  return (
    <AppCard style={styles.transactionCard}>
      <View style={styles.transactionTopRow}>
        <Text style={styles.transactionTitle} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={styles.transactionAmount}>
          {formatCurrency(Number(item.amount || 0))}
        </Text>
      </View>
      {item.subtitle ? (
        <Text style={styles.transactionMeta}>
          {item.subtitle}
        </Text>
      ) : null}
      <Text style={styles.transactionMeta}>
        Reference: {formatReferenceLabel(item.reference)}
      </Text>
      <Text style={styles.transactionMeta}>
        Created:{" "}
        {getMillis(item.createdAt)
          ? formatVenueTimestamp(getMillis(item.createdAt))
          : "Unknown"}
      </Text>
      {item.support?.orderRefNum ? (
        <Text style={styles.transactionMeta}>
          Order: {item.support.orderRefNum}
        </Text>
      ) : null}
      {item.support?.checkoutPhoneMasked ? (
        <Text style={styles.transactionMeta}>
          Phone: {item.support.checkoutPhoneMasked}
          {getPhoneSourceLabel(item.support.phoneSource)
            ? ` (${getPhoneSourceLabel(item.support.phoneSource)})`
            : ""}
        </Text>
      ) : null}
      {item.kind === "hold" ? (
        <Text style={styles.transactionMeta}>
          Funds are reserved for your seat and captured when the match starts or is confirmed.
        </Text>
      ) : item.kind === "hold_release" ? (
        <Text style={styles.transactionMeta}>
          The match was cancelled before capture, so funds returned to your MatchHai Wallet.
        </Text>
      ) : item.kind === "hold_capture" ? (
        <Text style={styles.transactionMeta}>
          Funds were captured for the match. Approved refunds return to your MatchHai Wallet.
        </Text>
      ) : item.kind === "refund" ? (
        <Text style={styles.transactionMeta}>
          Refund added back to your MatchHai Wallet.
        </Text>
      ) : null}
      <StatusPill
        tone={tone}
        label={
          item.source === "payment"
            ? getCheckoutStatusLabel(item.status)
            : item.kind === "booking_payment" ||
                item.kind === "withdrawal" ||
                item.kind === "hold" ||
                item.kind === "hold_release" ||
                item.kind === "hold_capture"
              ? getPaymentStatusLabel(item.status)
              : getCheckoutStatusLabel(item.status)
        }
      />
    </AppCard>
  );
});

function WalletFilterRow<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: { key: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <View style={styles.filterSection}>
      <Text style={styles.filterSectionLabel}>{label}</Text>
      <View style={styles.filterChipWrap}>
        {options.map((option) => (
          <Pressable
            key={option.key}
            onPress={() => onSelect(option.key)}
            style={[
              styles.filterChip,
              selected === option.key && styles.filterChipActive,
            ]}
          >
            <Text
              style={[
                styles.filterChipText,
                selected === option.key && styles.filterChipTextActive,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function WalletScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    gateway?: string;
    paymentStatus?: string;
    orderRefNum?: string;
  }>();
  const { user, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<WalletTab>("overview");
  const [requestsCount, setRequestsCount] = useState(0);
  const [offersCount, setOffersCount] = useState(0);
  const [serviceDataError, setServiceDataError] = useState(false);
  const [addAmount, setAddAmount] = useState("");
  const [addingFunds, setAddingFunds] = useState(false);
  const [phoneModalVisible, setPhoneModalVisible] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [transactionFilters, setTransactionFilters] = useState<WalletFilters>(DEFAULT_WALLET_FILTERS);
  const [checkoutPhone, setCheckoutPhone] = useState("");
  const [serviceLoading, setServiceLoading] = useState(true);
  const serviceRequestRef = useRef(0);
  const [activeOrderRef, setActiveOrderRef] = useState<string | null>(null);
  useRouteLogger("WalletScreen", { activeTab, userId: user?._id });
  const { showToast } = useToast();
  const convexClient = useConvex();

  const userId = user?._id as Id<"users"> | undefined;
  const currentWalletUserRef = useRef(userId);
  currentWalletUserRef.current = userId;
  const [refundRemainder, setRefundRemainder] = useState<{ ownerId: Id<"users">; hasMore: boolean } | null>(null);
  const [refundRepairErrorFor, setRefundRepairErrorFor] = useState<Id<"users"> | null>(null);
  const startCheckout = useAction((api as any).easypaisa.startCheckout);
  const repairRejectedRefunds = useMutation(api.teamChallenges.repairRejectedRefundsForCaptain);
  const handleRefundRepairResult = useCallback((ownerId: Id<"users">, result: ChallengeRefundRepairResult) => {
    if (currentWalletUserRef.current !== ownerId) return;
    setRefundRepairErrorFor(null);
    setRefundRemainder({ ownerId, hasMore: result.hasMore });
    if (result.creditedAmount > 0) showToast({
      type: "success", title: "Refund restored", message: `PKR ${result.creditedAmount} was returned to your wallet.`,
    });
  }, [showToast]);

  const walletSummary = useQuery(
    api.wallet.getSummary,
    userId ? { userId } : "skip",
  );
  const [walletSummaryTimedOutFor, setWalletSummaryTimedOutFor] = useState<string | null>(null);
  useEffect(() => {
    if (!userId || walletSummary !== undefined) {
      if (walletSummaryTimedOutFor !== null) setWalletSummaryTimedOutFor(null);
      return;
    }

    const ownerId = String(userId);
    if (walletSummaryTimedOutFor === ownerId) return;
    const timer = setTimeout(() => setWalletSummaryTimedOutFor(ownerId), WALLET_SUMMARY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [userId, walletSummary, walletSummaryTimedOutFor]);
  const walletSummaryPending = Boolean(
    userId && walletSummary === undefined && walletSummaryTimedOutFor !== String(userId),
  );
  const walletSummaryUnavailable = Boolean(
    userId && walletSummary === undefined && walletSummaryTimedOutFor === String(userId),
  );
  const walletBalance = walletSummary?.balance ?? 0;
  const walletHeldBalance = walletSummary?.heldBalance ?? 0;
  const [walletHistory, setWalletHistory] = useState<any[]>([]);
  const [walletHistoryCursor, setWalletHistoryCursor] = useState<string | null>(null);
  const [walletHistoryDone, setWalletHistoryDone] = useState(false);
  const [walletHistoryLoading, setWalletHistoryLoading] = useState(false);
  const [walletHistoryLoadingMore, setWalletHistoryLoadingMore] = useState(false);
  const historyScope = JSON.stringify([userId, transactionFilters]);
  const historyScopeRef = useRef(historyScope);
  historyScopeRef.current = historyScope;
  const [loadedHistoryScope, setLoadedHistoryScope] = useState(historyScope);
  const [walletHistoryError, setWalletHistoryError] = useState(false);
  const historyRequestRef = useRef(0);
  const historyBusyRef = useRef<string | null>(null);
  const historyMountedRef = useRef(true);
  useEffect(() => {
    historyMountedRef.current = true;
    return () => { historyMountedRef.current = false; historyRequestRef.current++; };
  }, []);

  const bookingIntents = useQuery(
    api.bookings.listIntentsByUser,
    userId ? { userId } : "skip",
  );

  const checkoutStatus = useQuery(
    api.easypaisa.getCheckoutStatus,
    userId && (activeOrderRef || params.orderRefNum)
      ? { userId, orderRefNum: String(activeOrderRef || params.orderRefNum) }
      : "skip",
  );
  const easypaisaCapability = useQuery(api.easypaisa.getCapability, {});
  const easypaisaAvailable = easypaisaCapability?.available === true;
  const syncCheckoutStatus = useAction(
    (api as any).easypaisa.syncTransactionStatus,
  );
  const lastAutoSyncKeyRef = useRef<string | null>(null);
  const lastCheckoutOutcomeKeyRef = useRef<string | null>(null);

  const autoSyncCheckoutStatus = useCallback(
    async (orderRefNum: string, reason: string) => {
      if (!userId || !orderRefNum) return;
      try {
        await Perf.measureAsync(
          "Wallet.SyncCheckoutStatus.Auto",
          () => syncCheckoutStatus({ orderRefNum, userId } as any),
          { meta: { reason, orderRefNum } },
        );
      } catch (error) {
        Logger.error("Wallet", "Auto sync Easypaisa status failed", error);
      }
    },
    [syncCheckoutStatus, userId],
  );

  const fetchServiceData = useCallback(async () => {
    if (!user?._id) {
      setRequestsCount(0);
      setOffersCount(0);
      setServiceDataError(false);
      setServiceLoading(false);
      return;
    }
    const ownerId = user._id;
    const requestId = ++serviceRequestRef.current;
    const isCurrentRequest = () =>
      serviceRequestRef.current === requestId && currentWalletUserRef.current === ownerId;
    setServiceLoading(true);
    setServiceDataError(false);
    try {
      const [requestsOutcome, offersOutcome] = await Perf.measureAsync(
        "Wallet.FetchServiceData",
        () => Promise.allSettled([
          withWalletReadTimeout(
            () => getUserRequests(ownerId),
            "Wallet booking requests timed out.",
          ),
          withWalletReadTimeout(
            () => getOffersForUser(ownerId),
            "Wallet booking offers timed out.",
          ),
        ]),
      );
      if (!isCurrentRequest()) return;
      const requestsResult = requestsOutcome.status === "fulfilled" ? requestsOutcome.value : null;
      const offersResult = offersOutcome.status === "fulfilled" ? offersOutcome.value : null;

      setRequestsCount(
        requestsResult?.ok && requestsResult.data
          ? requestsResult.data.length
          : 0,
      );
      setOffersCount(
        offersResult?.ok && offersResult.data ? offersResult.data.length : 0,
      );
      setServiceDataError(!requestsResult?.ok || !offersResult?.ok);
      Perf.metric("Wallet.FetchServiceData.Result", {
        requestsCount:
          requestsResult?.ok && requestsResult.data
            ? requestsResult.data.length
            : 0,
        offersCount: offersResult?.ok && offersResult.data ? offersResult.data.length : 0,
      });
    } catch (error) {
      if (isCurrentRequest()) {
        Logger.error("Wallet", "Failed to fetch service data", error);
        setRequestsCount(0);
        setOffersCount(0);
        setServiceDataError(true);
      }
    } finally {
      if (isCurrentRequest()) setServiceLoading(false);
    }
  }, [user?._id]);

  const mergeWalletHistory = useCallback((current: any[], next: any[]) => {
    const byId = new Map<string, any>();
    [...current, ...next].forEach((item) => byId.set(String(item.id), item));
    return Array.from(byId.values()).sort(
      (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0),
    );
  }, []);

  const fetchWalletHistoryPage = useCallback(async (options?: { append?: boolean }) => {
    const append = options?.append === true;
    if (!userId || (append && (historyBusyRef.current === historyScope || walletHistoryDone || loadedHistoryScope !== historyScope))) return;
    const requestId = ++historyRequestRef.current;
    historyBusyRef.current = historyScope;
    const current = () => historyMountedRef.current && historyScopeRef.current === historyScope && historyRequestRef.current === requestId;
    if (append) setWalletHistoryLoadingMore(true);
    else {
      setWalletHistory([]); setWalletHistoryCursor(null); setWalletHistoryDone(false);
      setLoadedHistoryScope(historyScope); setWalletHistoryLoading(true);
    }
    setWalletHistoryError(false);
    try {
      const result = await withWalletReadTimeout(
        () => convexClient.query(api.wallet.listCompleteHistoryPage, {
          userId, limit: WALLET_HISTORY_PAGE_SIZE, cursor: append ? walletHistoryCursor : null, filters: transactionFilters,
        }),
        "Wallet history request timed out.",
      );
      if (!current()) return;
      setWalletHistory(previous => append ? mergeWalletHistory(previous, result.page) : result.page);
      setWalletHistoryCursor(result.continueCursor);
      setWalletHistoryDone(result.isDone);
    } catch {
      if (current()) setWalletHistoryError(true);
    } finally {
      if (current()) {
        historyBusyRef.current = null;
        setWalletHistoryLoading(false); setWalletHistoryLoadingMore(false);
      }
    }
  }, [convexClient, historyScope, loadedHistoryScope, mergeWalletHistory, transactionFilters, userId, walletHistoryCursor, walletHistoryDone]);

  useFocusEffect(
    useCallback(() => {
      let focusActive = true;
      fetchServiceData();
      if (userId) {
        repairRejectedRefunds({ actorUid: userId })
          .then((result) => { if (focusActive) handleRefundRepairResult(userId, result); })
          .catch((error) => {
            if (focusActive && currentWalletUserRef.current === userId) {
              Logger.warn("Wallet", "Failed to repair rejected challenge refunds", error);
              setRefundRepairErrorFor(userId);
            }
          });
      }
      const orderRefNum = String(activeOrderRef || params.orderRefNum || "");
      const gateway = String(params.gateway || "");
      const paymentStatus = String(params.paymentStatus || "");
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      if (
        gateway === "easypaisa" &&
        orderRefNum &&
        (paymentStatus === "success" || paymentStatus === "pending")
      ) {
        const key = `${orderRefNum}:${paymentStatus}:focus`;
        if (lastAutoSyncKeyRef.current !== key) {
          lastAutoSyncKeyRef.current = key;
          autoSyncCheckoutStatus(orderRefNum, "wallet_focus");
          // One retry to reduce "stale balance" after returning from gateway.
          retryTimer = setTimeout(
            () => autoSyncCheckoutStatus(orderRefNum, "wallet_focus_retry"),
            4000,
          );
        }
      }
      return () => {
        focusActive = false;
        if (retryTimer) clearTimeout(retryTimer);
      };
    }, [
      activeOrderRef,
      autoSyncCheckoutStatus,
      fetchServiceData,
      params.gateway,
      params.orderRefNum,
      params.paymentStatus,
      repairRejectedRefunds,
      handleRefundRepairResult,
      showToast,
      userId,
    ]),
  );

  const intents = useMemo(() => {
    if (!bookingIntents) return [];
    return [...bookingIntents].sort(
      (a, b) => getMillis(b.createdAt) - getMillis(a.createdAt),
    );
  }, [bookingIntents]);

  const totals = useMemo(() => {
    const totalSpent = intents
      .filter((item) => item.paymentStatus === "paid")
      .reduce((acc, item) => acc + (item.pricing?.totalCost || 0), 0);
    const unpaidIntentMap = new Map<string, any>();
    for (const item of intents) {
      if (item.paymentStatus === "paid") continue;
      // Only include actionable (not yet cancelled/expired/rejected/confirmed) intents.
      const intentStatus = String(item.status || "");
      if (!ACTIONABLE_INTENT_STATUSES.has(intentStatus)) continue;
      const slotIds = Array.isArray(item.selectedSlotIds) && item.selectedSlotIds.length > 0
        ? [...item.selectedSlotIds].map(String).sort().join(",")
        : Array.isArray(item.selectedSlots)
          ? [...item.selectedSlots].map(String).sort().join(",")
          : "unknown";
      const key = `${String(item.matchroomId || "unknown")}:${slotIds}`;
      const existing = unpaidIntentMap.get(key);
      if (!existing || getMillis(item.createdAt) > getMillis(existing.createdAt)) {
        unpaidIntentMap.set(key, item);
      }
    }
    const unpaidIntents = [...unpaidIntentMap.values()];
    const pendingAmount = unpaidIntents
      .reduce((acc, item) => acc + (item.pricing?.totalCost || 0), 0);
    return {
      totalSpent,
      pendingAmount,
      pendingCount: unpaidIntents.length,
    };
  }, [intents]);

  const loading =
    authLoading ||
    serviceLoading ||
    walletSummaryPending ||
    (Boolean(userId) && walletHistoryLoading && walletHistory.length === 0);
  const quickAmounts = [500, 1000, 2000, 5000];
  const activeTransactionFilterCount =
    Number(transactionFilters.type !== DEFAULT_WALLET_FILTERS.type) +
    Number(transactionFilters.status !== DEFAULT_WALLET_FILTERS.status) +
    Number(transactionFilters.dateRange !== DEFAULT_WALLET_FILTERS.dateRange) +
    Number(transactionFilters.amountRange !== DEFAULT_WALLET_FILTERS.amountRange);
  const walletTransactions = loadedHistoryScope === historyScope ? walletHistory : [];
  const filteredWalletHistory = walletTransactions;
  const hasActiveCheckout = ACTIVE_CHECKOUT_STATUSES.has(
    String(checkoutStatus?.status || ""),
  );
  const loadingDeps = useMemo(
    () => ({
      authLoading,
      serviceLoading,
      bookingIntentsPending: Boolean(userId) && bookingIntents === undefined,
      checkoutStatusPending:
        Boolean(userId && (activeOrderRef || params.orderRefNum)) &&
        checkoutStatus === undefined,
    }),
    [
      activeOrderRef,
      authLoading,
      bookingIntents,
      checkoutStatus,
      params.orderRefNum,
      serviceLoading,
      userId,
    ],
  );

  usePerfLoadingDeps("Load.Wallet", loadingDeps, {
    routeKey: "/(player)/wallet",
    meta: {
      activeTab,
      hasUserId: Boolean(userId),
      orderRefNum: activeOrderRef || params.orderRefNum || null,
    },
  });

  useEffect(() => {
    if (activeTab === "transactions") fetchWalletHistoryPage({ append: false });
  }, [activeTab, userId, transactionFilters]);

  useEffect(() => {
    if (params.orderRefNum) {
      setActiveOrderRef(String(params.orderRefNum));
    }
  }, [params.orderRefNum]);

  useEffect(() => {
    if (!phoneModalVisible) {
      const formatted = user?.phone
        ? formatPakistaniPhone(String(user.phone))
        : "";
      setCheckoutPhone(formatted);
    }
  }, [phoneModalVisible, user?.phone]);

  useEffect(() => {
    const orderRefNum = String(activeOrderRef || params.orderRefNum || "");
    if (!userId || !orderRefNum || !checkoutStatus) {
      return;
    }
    if (
      !["created", "redirected", "token_received", "pending"].includes(
        String(checkoutStatus.status || ""),
      )
    ) {
      return;
    }

    const timer = setInterval(() => {
      syncCheckoutStatus({ orderRefNum, userId }).catch((error) => {
        Logger.error("Wallet", "Failed to sync Easypaisa status", error);
      });
    }, 5000);

    return () => clearInterval(timer);
  }, [
    activeOrderRef,
    checkoutStatus,
    params.orderRefNum,
    syncCheckoutStatus,
    userId,
  ]);

  useEffect(() => {
    if (!checkoutStatus) return;

    const status = String(checkoutStatus.status || "");
    if (ACTIVE_CHECKOUT_STATUSES.has(status)) return;

    const orderRefNum = String(
      checkoutStatus.orderRefNum || activeOrderRef || params.orderRefNum || "",
    );
    if (!orderRefNum) return;

    const outcomeKey = `${orderRefNum}:${status}:${checkoutStatus.processedAt || checkoutStatus.updatedAt || ""}`;
    if (lastCheckoutOutcomeKeyRef.current === outcomeKey) return;
    lastCheckoutOutcomeKeyRef.current = outcomeKey;

    fetchWalletHistoryPage({ append: false });
    const retryTimer = setTimeout(() => {
      fetchWalletHistoryPage({ append: false });
    }, 1500);

    const returnedStatus = String(params.paymentStatus || "");
    const routeAlreadyShowedTerminalToast =
      String(params.gateway || "") === "easypaisa" &&
      String(params.orderRefNum || "") === orderRefNum &&
      (
        (status === "paid" && returnedStatus === "success") ||
        (status === "failed" && returnedStatus === "failed") ||
        (status === "cancelled" && returnedStatus === "failed") ||
        (status === "expired" && returnedStatus === "expired")
      );

    if (status === "paid") {
      if (!routeAlreadyShowedTerminalToast) {
        showToast({
          type: "success",
          title: "Top-up successful",
          message: `${formatCurrency(Number(checkoutStatus.amount || 0))} was added to your wallet.`,
        });
      }
    } else if (status === "failed" || status === "cancelled") {
      if (routeAlreadyShowedTerminalToast) {
        return () => clearTimeout(retryTimer);
      }
      showToast({
        type: "error",
        title: "Top-up failed",
        message: "Easypaisa did not complete the top-up.",
      });
    } else if (status === "expired") {
      if (routeAlreadyShowedTerminalToast) {
        return () => clearTimeout(retryTimer);
      }
      showToast({
        type: "warning",
        title: "Top-up expired",
        message: "This Easypaisa payment session expired before completion.",
      });
    }

    return () => clearTimeout(retryTimer);
  }, [
    activeOrderRef,
    checkoutStatus,
    fetchWalletHistoryPage,
    params.gateway,
    params.orderRefNum,
    params.paymentStatus,
    showToast,
  ]);

  useEffect(() => {
    const gateway = String(params.gateway || "");
    const paymentStatus = String(params.paymentStatus || "");
    const orderRefNum = String(params.orderRefNum || "");
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    if (
      gateway === "easypaisa" &&
      orderRefNum &&
      (paymentStatus === "success" || paymentStatus === "pending")
    ) {
      const key = `${orderRefNum}:${paymentStatus}:return`;
      if (lastAutoSyncKeyRef.current !== key) {
        lastAutoSyncKeyRef.current = key;
        autoSyncCheckoutStatus(orderRefNum, "wallet_return");
        retryTimer = setTimeout(
          () => autoSyncCheckoutStatus(orderRefNum, "wallet_return_retry"),
          4000,
        );
      }
    }

    if (gateway === "easypaisa" && paymentStatus === "success") {
      showToast({
        type: "success",
        title: "Top-up successful",
        message:
          "Your Easypaisa payment was received. Wallet balance and transactions will refresh shortly.",
      });
    }
    if (gateway === "easypaisa" && paymentStatus === "pending") {
      showToast({
        type: "warning",
        title: "Top-up pending",
        message:
          "Approve the payment in Easypaisa. MatchHai will keep checking the status automatically.",
      });
    }
    if (gateway === "easypaisa" && paymentStatus === "expired") {
      showToast({
        type: "warning",
        title: "Top-up expired",
        message: "This Easypaisa payment session expired before completion.",
      });
    }
    if (gateway === "easypaisa" && paymentStatus === "failed") {
      showToast({
        type: "error",
        title: "Top-up failed",
        message: "Easypaisa did not complete the top-up.",
      });
    }

    return () => {
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [
    autoSyncCheckoutStatus,
    params.gateway,
    params.orderRefNum,
    params.paymentStatus,
    showToast,
  ]);

  const handleAddFunds = async () => {
    if (!userId || addingFunds) return;
    if (!easypaisaAvailable) {
      showToast({
        type: "warning",
        title: "Easypaisa unavailable",
        message: easypaisaCapability?.reason || "Easypaisa is unavailable for wallet top-ups in this environment.",
      });
      return;
    }
    const amount = Number(addAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast({
        type: "warning",
        title: "Invalid amount",
        message: "Enter a valid amount to add funds.",
      });
      return;
    }

    setPhoneModalVisible(true);
  };

  const handleConfirmTopup = async () => {
    if (!userId || addingFunds) return;
    const amount = Number(addAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast({
        type: "warning",
        title: "Invalid amount",
        message: "Enter a valid amount to add funds.",
      });
      return;
    }
    if (!isValidPakistaniPhone(checkoutPhone)) {
      showToast({
        type: "warning",
        title: "Invalid number",
        message: "Enter a valid Pakistani mobile number for Easypaisa.",
      });
      return;
    }

    setAddingFunds(true);
    try {
      const normalizedPhone = normalizePakistaniPhone(checkoutPhone);
      const checkout: any = await Perf.measureAsync(
        "Wallet.StartCheckout",
        () =>
          startCheckout({
            kind: "wallet_topup",
            amount,
            userId,
            phone: normalizedPhone.phoneE164 || checkoutPhone,
            transactionType: "MA",
          }),
      );
      setActiveOrderRef(String(checkout.orderRefNum));
      setAddAmount("");
      setPhoneModalVisible(false);
      const instruction =
        checkout.transactionType === "OTC"
          ? `Use token ${checkout.paymentToken || "generated by Easypaisa"} before it expires. MatchHai will keep checking the status.`
          : "Approve the payment in your Easypaisa app or mobile account flow. MatchHai will keep checking the status.";
      const attemptMessage = String(checkout.attemptMessage || "Starting a new payment attempt.");
      showToast({
        type: "info",
        title: "Payment started",
        message: `${attemptMessage} ${instruction}`,
      });
    } catch (error) {
      // Avoid triggering LogBox red-screen for expected gateway failures (e.g. user cancels in Easypaisa).
      Logger.warn("Wallet", "Failed to add funds", error);
      const message = getWalletTopupErrorMessage(error);
      showToast({ type: "error", title: "Failed to add funds", message });
    } finally {
      setAddingFunds(false);
    }
  };

  return (
    <Screen style={styles.screen} scroll={false} keyboardAvoiding routeKey="/(player)/wallet">
      <AppHeader title="Wallet" onBack={() => router.back()} inlineTitle />

      <SegmentedTabs
        items={[
          { key: "overview", label: "Overview" },
          {
            key: "transactions",
            label: `Transactions (${walletTransactions.length}${walletHistoryDone ? "" : "+"})`,
          },
        ]}
        value={activeTab}
        onChange={(value) => setActiveTab(value as WalletTab)}
        style={styles.tabs}
      />

      {loading ? (
        <View style={styles.loaderWrap}>
          <ActivityIndicator color={COLORS.accent} />
        </View>
      ) : activeTab === "transactions" ? (
        <FlatList
          data={walletTransactions.length > 0 ? filteredWalletHistory : []}
          keyExtractor={(item: any) => String(item.id)}
          renderItem={({ item }) => <WalletTransactionRow item={item} />}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View style={styles.transactionFilterBar}>
              <View style={styles.transactionFilterCopy}>
                <Text style={styles.transactionFilterSummary}>
                  {walletTransactions.length === 0 && activeTransactionFilterCount > 0
                    ? "No transactions match the active filters."
                    : `${filteredWalletHistory.length} of ${walletTransactions.length} transaction${walletTransactions.length === 1 ? "" : "s"}${walletHistoryDone ? " loaded" : " loaded; older records may remain"}`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Filter transactions"
                onPress={() => setFilterDrawerOpen(true)}
                style={({ pressed }) => [
                  styles.transactionFilterButton,
                  pressed && styles.transactionFilterButtonPressed,
                ]}
              >
                <AppIcon name="filters" size={20} color={COLORS.text} />
                {activeTransactionFilterCount > 0 ? (
                  <View style={styles.filterBadge}>
                    <Text style={styles.filterBadgeText}>
                      {activeTransactionFilterCount}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
          }
          ListEmptyComponent={
            walletTransactions.length > 0 ? (
              <AppCard variant="empty" style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No transactions match these filters.</Text>
                <Text style={styles.emptyText}>
                  Reset filters to view your full transaction history.
                </Text>
              </AppCard>
            ) : (
              <AppCard variant="empty" style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>{walletHistoryDone ? "No matching transactions" : "No matching transactions on this page"}</Text>
                <Text style={styles.emptyText}>
                  {walletHistoryDone ? "Your payment and booking transaction history will appear here." : "Load older transactions to continue checking your history."}
                </Text>
              </AppCard>
            )
          }
          removeClippedSubviews
          initialNumToRender={10}
          windowSize={11}
          ListFooterComponent={
            <View style={styles.loaderWrap}>
              {walletHistoryError && <Text style={styles.emptyText}>History is unavailable. Retry to continue.</Text>}
              {(walletHistoryLoadingMore || walletHistoryLoading) ? <ActivityIndicator color={COLORS.accent} />
                : (walletHistoryError || !walletHistoryDone) && <AppButton accessibilityRole="button" variant="secondary"
                  onPress={() => fetchWalletHistoryPage({ append: walletHistoryCursor !== null })}>
                  {walletHistoryError ? "Retry history" : "Load older transactions"}
                </AppButton>}
            </View>
          }
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {activeTab === "overview" ? (
            <>
              <AppCard style={styles.balanceCard}>
                <Text style={styles.balanceLabel}>Wallet Balance</Text>
                <Text style={styles.balanceValue}>
                  {walletSummaryUnavailable ? "Unavailable" : formatCurrency(walletBalance)}
                </Text>
                <Text style={styles.balanceHelperText}>
                  {walletSummaryUnavailable
                    ? "Your balance could not be loaded. Reconnect and return to Wallet to retry."
                    : WALLET_BALANCE_HELPER_TEXT}
                </Text>
              </AppCard>

              {userId && ((refundRemainder?.ownerId === userId && refundRemainder.hasMore) || refundRepairErrorFor === userId) ? <ChallengeRefundRecovery key={`refunds:${userId}`}
                actorUid={userId} initialError={refundRepairErrorFor === userId} onResult={(result) => handleRefundRepairResult(userId, result)} /> : null}

              {userId ? <AppErrorBoundary key={`payments:${userId}`} fallback={(reset) => (
                <AppCard>
                  <Text style={styles.addFundsSubtext}>Payment simulation status is unavailable. Retry to review it; no payment success has been assumed.</Text>
                  <AppButton accessibilityRole="button" variant="secondary" onPress={reset}>Retry payment status</AppButton>
                </AppCard>
              )}><NativePaymentPanel /></AppErrorBoundary> : null}

              <AppCard style={styles.addFundsCard}>
                <Text style={styles.addFundsTitle}>Add Funds</Text>
                <Text style={styles.addFundsSubtext}>
                  {easypaisaAvailable
                    ? "Choose a quick amount and start an Easypaisa payment without leaving MatchHai."
                    : easypaisaCapability?.reason || "Easypaisa is unavailable for wallet top-ups in this environment."}
                </Text>
                <View style={styles.quickAmountRow}>
                  {quickAmounts.map((amount) => (
                    <AppButton
                      key={amount}
                      onPress={() => setAddAmount(String(amount))}
                      variant={
                        Number(addAmount) === amount ? "primary" : "secondary"
                      }
                      size="sm"
                      style={[styles.quickAmountBtn]}
                    >
                      <Text style={styles.quickAmountText}>
                        {formatCurrency(amount)}
                      </Text>
                    </AppButton>
                  ))}
                </View>
                <View style={styles.addFundsRow}>
                  <TextInput
                    style={styles.amountInput}
                    keyboardType="numeric"
                    value={addAmount}
                    onChangeText={(text) =>
                      setAddAmount(text.replace(/[^0-9]/g, ""))
                    }
                    placeholder="Enter amount"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                  <AppButton
                    style={styles.addFundsBtn}
                    onPress={handleAddFunds}
                    disabled={!userId || addingFunds || !easypaisaAvailable}
                    loading={addingFunds}
                    perf={{
                      actionKey: "wallet_topup_start",
                      meta: {
                        source: "wallet",
                      },
                    }}
                  >
                    {!userId ? "Profile unavailable" : !easypaisaAvailable ? "Unavailable" : "Top up"}
                  </AppButton>
                </View>
              </AppCard>

              {checkoutStatus && hasActiveCheckout ? (
                <AppCard>
                  <Text style={styles.summaryTitle}>
                    Pending Easypaisa Payment
                  </Text>
                  <Text style={styles.summarySubText}>
                    Status: {getCheckoutStatusLabel(checkoutStatus.status)}
                  </Text>
                  <Text style={styles.summarySubText}>
                    Order: {checkoutStatus.orderRefNum}
                  </Text>
                  <Text style={styles.summarySubText}>
                    Amount: {formatCurrency(Number(checkoutStatus.amount || 0))}
                  </Text>
                  {checkoutStatus.actionRequired ? (
                    <Text style={[styles.summarySubText, { marginTop: 8 }]}>
                      Next step:{" "}
                      {checkoutStatus.actionRequired === "pay_with_token"
                        ? "Use the OTC token shown when this payment started"
                        : "Approve in Easypaisa"}
                    </Text>
                  ) : null}
                  {checkoutStatus.hasSyncIssue ? (
                    <Text
                      style={[
                        styles.summarySubText,
                        { marginTop: 8, color: COLORS.warning },
                      ]}
                    >
                      Last sync note: {PAYMENT_VERIFICATION_SAFE_MESSAGE}
                    </Text>
                  ) : null}
                  <AppButton
                    onPress={async () => {
                      try {
                        if (!userId) {
                          throw new Error("Profile unavailable.");
                        }
                        await Perf.measureAsync(
                          "Wallet.SyncCheckoutStatus",
                          () =>
                            syncCheckoutStatus({
                              orderRefNum: String(checkoutStatus.orderRefNum),
                              userId,
                            } as any),
                        );
                        showToast({
                          type: "info",
                          title: "Refreshing",
                          message:
                            "Asked MatchHai to sync the latest Easypaisa status.",
                        });
                      } catch (error) {
                        Logger.error(
                          "Wallet",
                          "Failed to refresh checkout",
                          error,
                        );
                        showToast({
                          type: "error",
                          title: "Refresh failed",
                          message: "Could not sync the Easypaisa status.",
                        });
                      }
                    }}
                    style={[styles.addFundsBtn, { marginTop: 16 }]}
                    perf={{
                      actionKey: "wallet_checkout_refresh",
                      meta: {
                        orderRefNum: checkoutStatus.orderRefNum,
                      },
                    }}
                  >
                    Refresh Easypaisa Status
                  </AppButton>
                </AppCard>
              ) : null}

              {bookingIntents === undefined ? (
                <AppCard>
                  <ActivityIndicator color={COLORS.accent} size="small" />
                  <Text style={styles.addFundsSubtext}>
                    Booking payment totals are loading. Wallet balance and activity remain available.
                  </Text>
                </AppCard>
              ) : (
                <AppCard>
                  <Text style={styles.summaryTitle}>Total Spent</Text>
                  <Text style={styles.summaryValue}>
                    {formatCurrency(totals.totalSpent)}
                  </Text>
                  <Text style={styles.summarySubText}>
                    Captured booking payments. Reserved funds appear in transactions.
                  </Text>
                </AppCard>
              )}

              <View style={styles.statsGrid}>
                {bookingIntents !== undefined && totals.pendingAmount > 0 ? (
                  <AppCard style={styles.statCard}>
                    <Text style={styles.statLabel}>Pending Payments</Text>
                    <Text style={styles.statValue}>
                      {formatCurrency(totals.pendingAmount)}
                    </Text>
                    <Text style={styles.statHelperText}>
                      {"Payments you started but haven't completed."}
                    </Text>
                  </AppCard>
                ) : null}
                <AppCard style={styles.statCard}>
                  <Text style={styles.statLabel}>Reserved</Text>
                  <Text style={styles.statValue}>
                    {walletSummaryUnavailable ? "Unavailable" : formatCurrency(walletHeldBalance)}
                  </Text>
                  <Text style={styles.statHelperText}>
                    {RESERVED_WALLET_HELPER_TEXT}
                  </Text>
                </AppCard>
                <AppCard style={styles.statCard}>
                  <Text style={styles.statLabel}>My Requests</Text>
                  <Text style={styles.statValue}>{requestsCount}</Text>
                </AppCard>
                <AppCard style={styles.statCard}>
                  <Text style={styles.statLabel}>Offers Received</Text>
                  <Text style={styles.statValue}>{offersCount}</Text>
                </AppCard>
              </View>
              {serviceDataError ? (
                <AppCard>
                  <Text style={styles.addFundsSubtext}>Wallet request and offer counts could not be refreshed.</Text>
                  <AppButton accessibilityRole="button" variant="secondary" onPress={fetchServiceData}>
                    Retry wallet activity
                  </AppButton>
                </AppCard>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}

      <AppDrawer
        visible={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        drawerStyle={[styles.filterDrawer, { width: DRAWER_WIDTH }]}
      >
        <View style={[styles.filterDrawerContent, { paddingTop: Math.max(insets.top, 16) }]}>
          <AppModalHeader
            title="Filters"
            subtitle={`${activeTransactionFilterCount} active transaction filters`}
            onClose={() => setFilterDrawerOpen(false)}
            compact
          />
          <AppModalBody scroll contentContainerStyle={styles.filterDrawerBody}>
            <WalletFilterRow
              label="Type"
              options={TYPE_FILTERS}
              selected={transactionFilters.type}
              onSelect={(type) => setTransactionFilters((current) => ({ ...current, type }))}
            />
            <WalletFilterRow
              label="Status"
              options={STATUS_FILTERS}
              selected={transactionFilters.status}
              onSelect={(status) => setTransactionFilters((current) => ({ ...current, status }))}
            />
            <WalletFilterRow
              label="Date Range"
              options={DATE_FILTERS}
              selected={transactionFilters.dateRange}
              onSelect={(dateRange) => setTransactionFilters((current) => ({ ...current, dateRange }))}
            />
            <WalletFilterRow
              label="Amount Range"
              options={AMOUNT_FILTERS}
              selected={transactionFilters.amountRange}
              onSelect={(amountRange) => setTransactionFilters((current) => ({ ...current, amountRange }))}
            />
          </AppModalBody>
          <AppModalFooter style={styles.filterDrawerFooter}>
            <View style={styles.filterDrawerFooterRow}>
              <AppButton
                variant="ghost"
                disabled={activeTransactionFilterCount === 0}
                style={styles.filterDrawerFooterButton}
                onPress={() => setTransactionFilters(DEFAULT_WALLET_FILTERS)}
              >
                Reset
              </AppButton>
              <AppButton
                style={styles.filterDrawerFooterButton}
                onPress={() => setFilterDrawerOpen(false)}
              >
                Done
              </AppButton>
            </View>
          </AppModalFooter>
        </View>
      </AppDrawer>

      <AppDialog
        visible={phoneModalVisible}
        onClose={() => !addingFunds && setPhoneModalVisible(false)}
        dismissDisabled={addingFunds}
        cardStyle={styles.phoneDialogCard}
        keyboardAware={true}
      >
        <AppModalHeader
          title="Confirm Easypaisa Number"
          subtitle="Use the number you want to pay with for this top-up."
          onClose={() => !addingFunds && setPhoneModalVisible(false)}
          closeDisabled={addingFunds}
        />
        <AppModalBody
          scroll
          style={styles.phoneDialogContent}
          contentContainerStyle={styles.phoneModalContent}
        >
          <Text style={styles.phoneAmountLabel}>
            Top-up amount: {formatCurrency(Number(addAmount || 0))}
          </Text>
          <Text style={styles.phoneSectionLabel}>Mobile Account Number</Text>
          <TextInput
            style={[styles.amountInput, styles.phoneInput]}
            keyboardType="phone-pad"
            value={checkoutPhone}
            onChangeText={(value) =>
              setCheckoutPhone(formatPakistaniPhone(value))
            }
            placeholder="03XX XXX XXXX"
            placeholderTextColor={COLORS.textSecondary}
            editable={!addingFunds}
          />
        </AppModalBody>
        <AppModalFooter style={styles.phoneFooter}>
          <View style={styles.phoneActionsRow}>
            <AppButton
              variant="secondary"
              style={styles.phoneActionBtn}
              onPress={() => setPhoneModalVisible(false)}
              disabled={addingFunds}
            >
              Cancel
            </AppButton>
            <AppButton
              style={styles.phoneActionBtn}
              onPress={handleConfirmTopup}
              loading={addingFunds}
              disabled={addingFunds}
              perf={{
                actionKey: "wallet_topup_confirm_phone",
                meta: {
                  source: "wallet",
                },
              }}
            >
              Continue to Pay
            </AppButton>
          </View>
        </AppModalFooter>
      </AppDialog>
    </Screen>
  );
}
