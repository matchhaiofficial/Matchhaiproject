import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
    ActivityIndicator,
    ScrollView,
    Text,
    Pressable,
    View,
} from "react-native";

import AppHeader from "../../../../src/components/AppHeader";
import { AppIcon } from "../../../../src/components/AppIcon";
import BottomActionBar from "../../../../src/components/BottomActionBar";
import { AppButton, AppCard, StatusPill } from "../../../../src/components/AppPrimitives";
import { DetailKeyValueRow, DetailSectionCard } from "../../../../src/components/DetailSurface";
import Screen from "../../../../src/components/Screen";
import { useAuth } from "../../../../src/context/AuthContext";
import { useToast } from "../../../../src/hooks/useToast";
import { convex } from "../../../../src/lib/convex";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import {
    BookingIntent,
    confirmBookingTransaction,
    getBookingIntent
} from "../../../../src/services/convex/bookingService";
import { COLORS } from "../../../../src/theme";
import Logger from "../../../../src/utils/logger";
import { PayFastDomainCheckoutPanel } from "../../../../src/features/payments/PayFastDomainCheckoutPanel";
import styles from "../../../../app-shared/matchrooms/book/pay/pay.styles";

export default function MockPaymentScreen() {
    const { intentId } = useLocalSearchParams() as { intentId: string };
    const router = useRouter();
    const { user } = useAuth();
    const { showToast } = useToast();
    const [intent, setIntent] = useState<BookingIntent | null>(null);
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [walletBalance, setWalletBalance] = useState(0);
    const paymentMethod = "wallet" as const;
    const [nowMs, setNowMs] = useState(Date.now());

    useEffect(() => {
        const fetchIntent = async () => {
            if (!intentId) return;
            try {
                const res = await getBookingIntent(intentId);
                if (res.ok && res.data) {
                    setIntent(res.data);
                } else {
                    showToast({ type: "error", title: "Error", message: "Booking request not found." });
                    router.back();
                }
            } catch (e) {
                Logger.error("MockPayment", "Fetch error", e);
            } finally {
                setLoading(false);
            }
        };
        fetchIntent();
    }, [intentId, router, showToast]);

    useEffect(() => {
        const loadWallet = async () => {
            if (!user?._id) return;
            try {
                const balance = await convex.query(api.wallet.getBalance, {
                    userId: user._id as Id<"users">,
                });
                setWalletBalance(Number(balance || 0));
            } catch {
                setWalletBalance(0);
            }
        };
        loadWallet();
    }, [user?._id]);

    useEffect(() => {
        if (!intent?.expiresAt) return;
        const timer = setInterval(() => setNowMs(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [intent?.expiresAt]);

    const handleMockPayment = async () => {
        if (!intentId || !user) return;
        if (intent?.expiresAt && intent.expiresAt <= Date.now()) {
            showToast({
                type: "warning",
                title: "Slot hold expired",
                message: "Please request the slot again to continue.",
            });
            return;
        }
        setProcessing(true);

        try {
            const res = await confirmBookingTransaction(intentId, user._id, paymentMethod);
            if (res.ok) {
                // Navigate to status screen
                router.replace({
                    pathname: "/matchrooms/book/status/[intentId]",
                    params: { intentId: intentId }
                } as any);
            } else {
                showToast({ type: "error", title: "Payment Failed", message: res.message });
                setProcessing(false);
            }
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e || "Payment could not be started.");
            Logger.warn("MockPayment", "Transaction unavailable", { message });
            showToast({ type: "error", title: "Payment unavailable", message });
            setProcessing(false);
        }
    };

    if (loading && !intent) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator color={COLORS.accent} size="large" />
            </View>
        );
    }

    if (!intent) return null;
    const currency = (intent.pricing as any)?.currency || "PKR";
    const seatCount = intent.selectedSlots.length;
    const pricePerSeat = Number(intent.pricing?.perPlayerCost || 0);
    const totalCost = Number(intent.pricing?.totalCost || 0);
    const hasEnoughWallet = walletBalance >= totalCost;
    const isPaymentWindowExpired = Boolean(intent.expiresAt && intent.expiresAt <= nowMs);
    const payDisabled = processing || !intent || isPaymentWindowExpired || !hasEnoughWallet;
    const paymentStateMessage = "Wallet funds reserve your seat now and are captured when the match starts or is confirmed.";

    return (
        <Screen
            style={styles.container}
            variant="stack"
            scroll={false}
            edges={["top", "bottom"]}
            contentStyle={styles.screenContent}
        >
            <AppHeader
                title="Review & Pay"
                onBack={() => router.back()}
                inlineTitle
            />

            <View style={styles.body}>
            <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.content}
            >
                <AppCard variant="elevated" style={styles.amountCard}>
                    <Text style={styles.amountLabel}>TOTAL DUE</Text>
                    <Text style={styles.amountValue}>
                        {currency} {totalCost}
                    </Text>
                    <Text style={styles.seatCount}>
                        Reserve {seatCount} seat{seatCount === 1 ? "" : "s"} after payment confirms
                    </Text>
                </AppCard>

                {/* Summary */}
                <DetailSectionCard title="Amount Breakdown" style={styles.sectionCardSpacing}>
                    <DetailKeyValueRow label="Lobby" value={intent.game} />
                    <DetailKeyValueRow label="Seats" value={seatCount} />
                    <DetailKeyValueRow
                        label="Price per seat"
                        value={`${currency} ${pricePerSeat}`}
                    />
                    <DetailKeyValueRow
                        label="Total due"
                        value={`${currency} ${totalCost}`}
                        valueTone="accent"
                        valueStyle={styles.totalAmount}
                        last
                    />
                </DetailSectionCard>

                {/* Payment Methods (Mock) */}
                <DetailSectionCard
                    title="Payment Method"
                    subtitle="Choose how to reserve your seat."
                    style={styles.sectionCardSpacing}
                >
                    <Pressable
                        style={[
                            styles.methodOption,
                            paymentMethod === "wallet" && styles.methodOptionActive,
                        ]}
                        accessibilityRole="summary"
                    >
                        <View style={styles.methodIcon}>
                            <AppIcon name="account-balance-wallet" size={24} color={COLORS.accent} />
                        </View>
                        <View style={styles.methodCopy}>
                            <Text style={styles.methodName}>MatchHai Wallet</Text>
                            <Text style={styles.methodDetail}>Balance: {currency} {Math.round(walletBalance)}</Text>
                        </View>
                        <StatusPill
                            tone={paymentMethod === "wallet" ? "info" : "neutral"}
                            label={paymentMethod === "wallet" ? "Selected" : "Available"}
                        />
                    </Pressable>
                    {!hasEnoughWallet ? (
                        <Text style={styles.walletWarning}>
                            Insufficient wallet balance. Please add funds from Wallet.
                        </Text>
                    ) : null}
                    {isPaymentWindowExpired ? (
                        <Text style={styles.expiredText}>
                            This slot hold expired. Please request the slot again to continue.
                        </Text>
                    ) : null}
                    {!isPaymentWindowExpired ? (
                        <View style={styles.paymentStateRow}>
                            <AppIcon name="security" size={18} color={COLORS.success} />
                            <Text style={styles.paymentStateText}>{paymentStateMessage}</Text>
                        </View>
                    ) : null}
                </DetailSectionCard>
                {intentId && !isPaymentWindowExpired ? <PayFastDomainCheckoutPanel
                    purpose={{ kind: "booking_intent", bookingIntentId: intentId as Id<"bookingIntents"> }}
                /> : null}
            </ScrollView>
            </View>

            <BottomActionBar contentStyle={styles.bottomActionContent}>
                <AppButton
                    size="lg"
                    onPress={handleMockPayment}
                    disabled={payDisabled}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={[styles.payBtn, payDisabled && styles.payBtnDisabled]}
                >
                    {processing ? (
                        <ActivityIndicator color="#FFF" />
                    ) : (
                        <>
                            <Text style={styles.payBtnText}>
                                {isPaymentWindowExpired
                                    ? "Slot Hold Expired"
                                    : "Reserve with Wallet"}
                            </Text>
                            {!isPaymentWindowExpired ? (
                                <AppIcon
                                    name="lock"
                                    size={18}
                                    color="#FFF"
                                />
                            ) : null}
                        </>
                    )}
                </AppButton>
            </BottomActionBar>

        </Screen>
    );
}
