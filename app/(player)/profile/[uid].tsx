import { FontAwesome5 } from "@expo/vector-icons";
import { formatDistanceToNow } from "date-fns";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, Share, ScrollView, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { convex } from "../../../src/lib/convex";
import { api } from "../../../convex/_generated/api";
import AppHeader from "../../../src/components/AppHeader";
import { AppIcon } from "../../../src/components/AppIcon";
import { AppImage } from "../../../src/components/AppImage";
import { AppCard } from "../../../src/components/AppPrimitives";
import ReportIssueModal from "../../../src/components/ReportIssueModal";
import Screen from "../../../src/components/Screen";
import { useAuth } from "../../../src/context/AuthContext";
import { useToast } from "../../../src/hooks/useToast";
import { useEntrance } from "../../../src/motion/useEntrance";
import { usePressScale } from "../../../src/motion/usePressScale";
import { respondFriendRequestDecision, sendFriendRequestToUser } from "../../../src/services/convex/socialService";
import { submitUserReport } from "../../../src/services/convex/reportService";
import { getPublicUserProfile, isProfileGameEnabled, refreshUserStats, UserProfile } from "../../../src/services/userService";
import { getDisplaySkillScoreForGame } from "../../../src/services/skillRatingService";
import { formatChatPresenceLabel, isChatUserOnline, useRelativeNow } from "../../../src/features/chat/utils";
import { Id } from "../../../convex/_generated/dataModel";
import { normalizeValorantRole } from "../../../constants/profileOptions";
import { COLORS } from "../../../src/theme";
import Logger from "../../../src/utils/logger";
import { getCanonicalGameLabel } from "../../../src/utils/gameLabels";
import { formatPlayerProfileShare } from "../../../src/utils/shareContent";
import styles from "../../../app-shared/(player)/profile/profile.styles";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function MainButton({
    onPress,
    onPressIn,
    disabled,
    style,
    hitSlop,
    accessibilityLabel,
    children,
}: {
    onPress: () => void;
    onPressIn?: () => void;
    disabled?: boolean;
    style?: any;
    hitSlop?: { top: number; bottom: number; left: number; right: number };
    accessibilityLabel?: string;
    children: React.ReactNode;
}) {
    const { animatedStyle, onPressIn: motionPressIn, onPressOut } = usePressScale({ activeScale: 0.99 });

    return (
        <AnimatedPressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPressIn={() => {
                motionPressIn();
                onPressIn?.();
            }}
            onPressOut={onPressOut}
            disabled={disabled}
            hitSlop={hitSlop}
            style={[styles.mainButton, style, animatedStyle]}
        >
            {children}
        </AnimatedPressable>
    );
}

const GAMES = [
    { key: 'cs2', label: 'CS2' },
    { key: 'tekken8', label: 'Tekken 8' },
    { key: 'fc26', label: 'FC26' },
    // Physical sports are temporarily disabled.
    // { key: 'futsal', label: 'Futsal' },
    // { key: 'indoor_cricket', label: 'Cricket' },
    // { key: 'padel', label: 'Padel' },
    // { key: 'pickleball', label: 'Pickleball' },
];

const REPORT_REASONS = [
    "Toxic Behavior",
    "Cheating/Hacking",
    "Impersonation",
    "Inappropriate Name",
    "Spam/Harassment",
    "Other",
];

const getFaceitLevel = (elo: number): number => {
    if (elo < 801) return 1;
    if (elo < 951) return 2;
    if (elo < 1101) return 3;
    if (elo < 1251) return 4;
    if (elo < 1401) return 5;
    if (elo < 1551) return 6;
    if (elo < 1701) return 7;
    if (elo < 1851) return 8;
    if (elo < 2001) return 9;
    return 10;
};

const getPlayerGames = (profile: UserProfile): string[] => {
    const games: string[] = [];

    if (isProfileGameEnabled(profile, 'cs2')) games.push('cs2');
    if (isProfileGameEnabled(profile, 'cs16')) games.push('cs16');
    if (isProfileGameEnabled(profile, 'valorant')) games.push('valorant');
    if (isProfileGameEnabled(profile, 'tekken8')) games.push('tekken8');
    if (isProfileGameEnabled(profile, 'fc26')) games.push('fc26');
    if (isProfileGameEnabled(profile, 'futsal')) games.push('futsal');
    if (isProfileGameEnabled(profile, 'indoor_cricket')) games.push('indoor_cricket');
    if (isProfileGameEnabled(profile, 'padel')) games.push('padel');
    if (isProfileGameEnabled(profile, 'pickleball')) games.push('pickleball');

    return games;
};

export default function PlayerProfile() {
    const { uid } = useLocalSearchParams<{ uid: string }>();
    const router = useRouter();
    const { user } = useAuth();
    const { showToast } = useToast();

    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedGame, setSelectedGame] = useState<string | null>(null);
    const [isFriend, setIsFriend] = useState(false);
    const [isPending, setIsPending] = useState(false); // Outgoing request
    const [hasIncomingRequest, setHasIncomingRequest] = useState(false); // Incoming request
    const [incomingRequestId, setIncomingRequestId] = useState<string | null>(null);
    const [actionLoading, setActionLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [showReportModal, setShowReportModal] = useState(false);
    const [reportReason, setReportReason] = useState("");
    const [reportDescription, setReportDescription] = useState("");
    const [reporting, setReporting] = useState(false);
    const touchDebugEnabled = __DEV__ && process.env.EXPO_PUBLIC_TOUCH_DEBUG === '1';
    const { animatedStyle: entranceStyle } = useEntrance({
        axis: "y",
        distance: 10,
        initialScale: 0.995,
    });
    const nowMs = useRelativeNow(60_000);
    const isProfileOnline = useMemo(
        () => isChatUserOnline(profile?.lastActiveAt, profile?.isOnline, nowMs),
        [nowMs, profile?.isOnline, profile?.lastActiveAt],
    );
    const profilePresenceLabel = useMemo(
        () => formatChatPresenceLabel(profile?.lastActiveAt, profile?.isOnline, nowMs),
        [nowMs, profile?.isOnline, profile?.lastActiveAt],
    );

    // --- Derived Logic Helpers ---

    const { winRate, confidence, activityStatus, trend } = useMemo(() => {
        if (!profile || !selectedGame) return { winRate: 0, confidence: 'Low', activityStatus: 'No data', trend: 'Stable' };

        const skillData = getDisplaySkillScoreForGame(profile.skillScores as any, selectedGame);

        // 1. Win Rate
        const wins = skillData?.wins || 0;
        const totalMatches = skillData?.matchesPlayed || 0;
        const wr = totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0;

        // 2. Confidence
        let conf = 'Low';
        const isVerified = profile.steamId || profile.faceitId || profile.psnAccountId;
        if (totalMatches >= 10 || (isVerified && totalMatches >= 3)) conf = 'High';
        else if (totalMatches > 0 || isVerified) conf = 'Medium';

        // 3. Activity Status
        let status = 'Inactive';
        // Convex uses numbers for timestamps (lastUpdated is a number)
        const lastUpdated = (skillData as any)?.lastUpdated;
        if (lastUpdated && typeof lastUpdated === 'number') {
            const date = new Date(lastUpdated);
            status = `Played ${formatDistanceToNow(date)} ago`;
        } else if (isProfileOnline) {
            status = 'Online Now';
        } else if (profilePresenceLabel) {
            status = profilePresenceLabel;
        }

        // 4. Trend
        let tr = 'Stable';
        if (lastUpdated && typeof lastUpdated === 'number') {
            const updateDate = new Date(lastUpdated);
            const daysSinceUpdate = (new Date().getTime() - updateDate.getTime()) / (1000 * 3600 * 24);
            if (daysSinceUpdate < 7 && totalMatches > 0) tr = 'Increasing';
            else if (daysSinceUpdate > 14) tr = 'Decreasing';
        }

        return { winRate: wr, confidence: conf, activityStatus: status, trend: tr };
    }, [isProfileOnline, profile, profilePresenceLabel, selectedGame]);

    const mutualContext = useMemo(() => {
        if (!user || !profile) return [];
        const chips = [];

        // Shared Games
        const myGames = getPlayerGames(user as any); // useAuth user might not have full profile, but typically has some fields
        const sharedGames = getPlayerGames(profile).filter(g => myGames.includes(g));
        if (sharedGames.length > 0) {
            const matchedNames = GAMES.filter(g => sharedGames.includes(g.key)).map(g => g.label);
            chips.push(`Also plays ${matchedNames.join(', ')}`);
        }

        // Shared Areas
        if (!profile.hideAreasPublicly && user && (user as any).areasPreferred && profile.areasPreferred) {
            const sharedAreas = profile.areasPreferred.filter(a => (user as any).areasPreferred.includes(a));
            if (sharedAreas.length > 0) {
                chips.push(`Same areas: ${sharedAreas.slice(0, 2).join(', ')}`);
            }
        }

        return chips;
    }, [user, profile]);

    useEffect(() => {
        loadProfile();
        checkFriendStatus();
    }, [uid]);

    const loadProfile = async () => {
        if (!uid) return;
        try {
            const res = await getPublicUserProfile(
                uid as Id<"users">,
                user?._id as Id<"users"> | undefined
            );
            if (res.ok) {
                setProfile(res.data);
                const userGames = getPlayerGames(res.data);
                if (userGames.length > 0) {
                    setSelectedGame(userGames[0]);
                }
            } else {
                setProfile(null);
            }
        } catch (error) {
            Logger.error("PlayerProfile", "Error loading profile", error);
        } finally {
            setLoading(false);
        }
    };

    const checkFriendStatus = async () => {
        if (!user || !uid) return;
        try {
            // Check if already friends via Convex
            const areFriends = await convex.query(api.social.areFriends, {
                userId: user._id as Id<"users">,
                friendId: uid as Id<"users">,
            });
            setIsFriend(areFriends);

            if (!areFriends) {
                // Check for outgoing request (I sent to them)
                const outgoing = await convex.query(api.notifications.checkPendingFriendRequest, {
                    fromUid: user._id as Id<"users">,
                    toUid: uid as Id<"users">,
                });
                setIsPending(outgoing.exists);

                setHasIncomingRequest(false);
                setIncomingRequestId(null);
            }
        } catch (error) {
            Logger.error("PlayerProfile", "Error checking friend status", error);
        }
    };

    const handleAddFriend = async () => {
        if (!uid || actionLoading) return;
        setActionLoading(true);
        try {
            const res = await sendFriendRequestToUser({ toUid: uid });
            if (res.ok) {
                setIsPending(true);
            } else {
                alert(res.message);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setActionLoading(false);
        }
    };

    const handleSync = async () => {
        if (!uid || syncing) return;
        setSyncing(true);
        try {
            const res = await refreshUserStats(uid as Id<"users">, { force: true });
            if (res.ok) {
                showToast({ type: "success", title: "Synced", message: "Gaming stats updated successfully" });
                await loadProfile();
            }
        } catch (error) {
            console.error(error);
        } finally {
            setSyncing(false);
        }
    };

    const handleSubmitUserReport = async () => {
        if (!uid || !reportReason) return;
        setReporting(true);
        const result = await submitUserReport({
            reportedUserId: uid,
            reason: reportReason,
            description: reportDescription,
        });
        setReporting(false);

        if (!result.ok) {
            showToast({ type: "error", title: "Report failed", message: result.message });
            return;
        }

        showToast({
            type: "success",
            title: result.data.created ? "Report submitted" : "Report already exists",
            message: result.message || "Our moderation team will review it.",
        });
        setShowReportModal(false);
        setReportReason("");
        setReportDescription("");
    };

    const renderFriendActions = () => {
        if (!uid || user?._id === uid) return null;

        if (isFriend) {
            return (
                <View style={[styles.statusBadge, styles.friendBadge, styles.primaryActionSurface]}>
                    <AppIcon name="check-circle" size={18} color={COLORS.success} />
                    <Text style={[styles.statusBadgeText, { color: COLORS.success }]}>Connected</Text>
                </View>
            );
        }

        if (hasIncomingRequest) {
            return (
                <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
                    <MainButton
                        onPressIn={() => {
                            if (touchDebugEnabled) {
                                Logger.debug("TouchDebug", "pressIn", { tag: "profile_friend_accept", targetUid: uid });
                            }
                        }}
                        onPress={async () => {
                            if (!incomingRequestId) return;
                            setActionLoading(true);
                            try {
                                const res = await respondFriendRequestDecision({ notificationId: incomingRequestId, decision: 'accept' });
                                if (res.ok) {
                                    setIsFriend(true);
                                    setHasIncomingRequest(false);
                                } else {
                                    alert(res.message);
                                }
                            } catch (error) {
                                console.error(error);
                            } finally {
                                setActionLoading(false);
                            }
                        }}
                        disabled={actionLoading}
                        style={{ flex: 1, backgroundColor: COLORS.success }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                        {actionLoading ? (
                            <ActivityIndicator color="#FFF" size="small" />
                        ) : (
                            <>
                                <AppIcon name="check" size={18} color="#FFF" />
                                <Text style={styles.mainButtonText}>Accept</Text>
                            </>
                        )}
                    </MainButton>
                    <MainButton
                        onPressIn={() => {
                            if (touchDebugEnabled) {
                                Logger.debug("TouchDebug", "pressIn", { tag: "profile_friend_decline", targetUid: uid });
                            }
                        }}
                        onPress={async () => {
                            if (!incomingRequestId) return;
                            setActionLoading(true);
                            try {
                                const res = await respondFriendRequestDecision({ notificationId: incomingRequestId, decision: 'decline' });
                                if (res.ok) {
                                    setHasIncomingRequest(false);
                                    setIncomingRequestId(null);
                                } else {
                                    alert(res.message);
                                }
                            } catch (error) {
                                console.error(error);
                            } finally {
                                setActionLoading(false);
                            }
                        }}
                        disabled={actionLoading}
                        style={{ flex: 1, backgroundColor: COLORS.surfaceHighlight, borderWidth: 1, borderColor: COLORS.divider }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                        <AppIcon name="close" size={18} color={COLORS.text} />
                        <Text style={[styles.mainButtonText, { color: COLORS.text }]}>Decline</Text>
                    </MainButton>
                </View>
            );
        }

        if (isPending) {
            return (
                <View style={[styles.statusBadge, styles.pendingBadge, styles.primaryActionSurface]}>
                    <AppIcon name="schedule" size={18} color={COLORS.warning} />
                    <Text style={[styles.statusBadgeText, { color: COLORS.warning }]}>Pending</Text>
                </View>
            );
        }

        return (
            <MainButton
                onPressIn={() => {
                    if (!touchDebugEnabled) return;
                    Logger.debug("TouchDebug", "pressIn", { tag: "profile_add_friend", targetUid: uid });
                }}
                onPress={handleAddFriend}
                disabled={actionLoading}
                style={styles.primaryActionButton}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
                {actionLoading ? (
                    <ActivityIndicator color="#FFF" size="small" />
                ) : (
                    <>
                        <AppIcon name="person-add" size={18} color="#FFF" />
                        <Text style={styles.mainButtonText}>Add Friend</Text>
                    </>
                )}
            </MainButton>
        );
    };

    const renderReportIconButton = () => {
        if (user?._id === uid) return null;

        return (
            <MainButton
                onPress={() => setShowReportModal(true)}
                style={styles.reportIconButton}
                accessibilityLabel="Report player"
            >
                <AppIcon name="report-problem" size={20} color={COLORS.error} />
            </MainButton>
        );
    };

    const handleBlockPlayer = () => {
        if (!uid || actionLoading) return;
        Alert.alert(
            "Block this player?",
            "You will no longer discover each other's hosted matchrooms, and neither of you can newly join a matchroom containing the other. This player will be removed from your ordinary player discovery. Existing confirmed bookings and financial obligations are not automatically cancelled. You can unblock them from Profile Settings.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Block player",
                    style: "destructive",
                    onPress: async () => {
                        setActionLoading(true);
                        try {
                            await convex.mutation(api.social.blockUser, { blockedUserId: uid as Id<"users"> });
                            setProfile(null);
                            showToast({ type: "success", title: "Player blocked", message: "You can manage blocked players from Profile Settings." });
                        } catch {
                            showToast({ type: "error", title: "Could not block player", message: "Please try again." });
                        } finally {
                            setActionLoading(false);
                        }
                    },
                },
            ],
        );
    };

    const renderBlockIconButton = () => {
        if (user?._id === uid) return null;
        return (
            <MainButton
                onPress={handleBlockPlayer}
                disabled={actionLoading}
                style={styles.reportIconButton}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityLabel="Block player"
            >
                <AppIcon name="block" size={20} color={COLORS.error} />
            </MainButton>
        );
    };

    const renderSummary = () => {
        if (!profile) return null;
        const trustPercent = Math.round((profile.trustScore || 0.5) * 100);
        const trustLabel = trustPercent >= 80 ? 'High Trust' : trustPercent >= 60 ? 'Trusted' : 'Building Trust';
        const trustBadgeStyle =
            trustPercent >= 80
                ? styles.summaryBadgeSuccess
                : trustPercent >= 60
                    ? styles.summaryBadgeAccent
                    : styles.summaryBadgeNeutral;

        return (
            <AppCard variant="elevated" style={styles.profileCard}>
                <View style={styles.profileHeaderRow}>
                    <View style={styles.avatar}>
                        <AppImage source={{ uri: avatarUrl }} containerStyle={styles.avatarImage} />
                        {isProfileOnline && <View style={styles.onlineBadge} />}
                    </View>

                    <View style={styles.profileHeaderContent}>
                        <View style={styles.profileIdentityBlock}>
                            <Text style={styles.profileName} numberOfLines={1} ellipsizeMode="tail">
                                {profile.fullName || 'Player'}
                            </Text>
                            <Text style={styles.profileUsername} numberOfLines={1} ellipsizeMode="tail">
                                @{profile.username}
                            </Text>
                        </View>

                        <View style={styles.profileBadgeRow}>
                            <View style={[styles.summaryBadge, trustBadgeStyle]}>
                                <AppIcon name="verified-user" size={14} color={trustPercent >= 80 ? COLORS.success : trustPercent >= 60 ? COLORS.accent : COLORS.textSecondary} />
                                <Text style={styles.summaryBadgeText} numberOfLines={1}>
                                    {trustLabel}
                                </Text>
                            </View>
                            <View style={[styles.summaryBadge, isProfileOnline ? styles.summaryBadgeSuccess : styles.summaryBadgeNeutral]}>
                                <AppIcon name={isProfileOnline ? "radio-button-checked" : "access-time"} size={12} color={isProfileOnline ? COLORS.success : COLORS.textSecondary} />
                                <Text style={styles.summaryBadgeText} numberOfLines={1}>
                                    {isProfileOnline ? 'Online now' : 'Offline'}
                                </Text>
                            </View>
                        </View>
                    </View>
                </View>

                <View style={styles.summaryDivider} />

                <View style={styles.summaryMetricRow}>
                    {profile.city ? (
                        <View style={styles.summaryMetricCard}>
                            <Text style={styles.summaryMetricLabel}>Location</Text>
                            <View style={styles.summaryMetricInline}>
                                <AppIcon name="location-on" size={14} color={COLORS.textSecondary} />
                                <Text style={styles.summaryMetricValue} numberOfLines={1} ellipsizeMode="tail">
                                    {profile.city}
                                </Text>
                            </View>
                        </View>
                    ) : null}
                    <View style={styles.summaryMetricCard}>
                        <Text style={styles.summaryMetricLabel}>Trust</Text>
                        <View style={styles.summaryMetricInline}>
                            <AppIcon name="shield" size={14} color={COLORS.textSecondary} />
                            <Text style={styles.summaryMetricValue} numberOfLines={1}>
                                {trustPercent}%
                            </Text>
                        </View>
                    </View>
                    <View style={styles.summaryMetricCard}>
                        <Text style={styles.summaryMetricLabel}>Recent Activity</Text>
                        <View style={styles.summaryMetricInline}>
                            <AppIcon
                                name="access-time"
                                size={14}
                                color={activityStatus.includes('ago') || isProfileOnline ? COLORS.success : COLORS.muted}
                            />
                            <Text style={styles.summaryMetricValue} numberOfLines={1} ellipsizeMode="tail">
                                {activityStatus}
                            </Text>
                        </View>
                    </View>
                </View>

                {mutualContext.length > 0 && (
                    <View style={styles.mutualContextRow}>
                        {mutualContext.map((c, i) => (
                            <View key={i} style={styles.contextChip}>
                                <AppIcon name="groups" size={14} color={COLORS.accent} />
                                <Text style={styles.contextText} numberOfLines={1} ellipsizeMode="tail">{c}</Text>
                            </View>
                        ))}
                    </View>
                )}

                {user?._id !== uid && (
                    hasIncomingRequest ? (
                        <View style={styles.actionContainer}>
                            {renderFriendActions()}
                            <MainButton
                                onPress={() => setShowReportModal(true)}
                                style={styles.reportButton}
                            >
                                <AppIcon name="report-problem" size={18} color={COLORS.error} />
                                <Text style={[styles.mainButtonText, styles.reportButtonText]}>Report Player</Text>
                            </MainButton>
                        </View>
                    ) : (
                        <View style={styles.actionRow}>
                            <View style={styles.primaryActionSlot}>
                                {renderFriendActions()}
                            </View>
                            <View style={styles.secondaryActionSlot}>
                                {renderReportIconButton()}
                                {renderBlockIconButton()}
                            </View>
                        </View>
                    )
                )}
            </AppCard>
        );
    };

    const renderPrimarySkillCard = () => {
        if (!profile || !selectedGame) return null;
        const skillData = getDisplaySkillScoreForGame(profile.skillScores as any, selectedGame);
        if (!skillData) return null;

        const extendedSkillData = skillData as typeof skillData & { initialSource?: string };
        const sourceLabel = extendedSkillData.initialSource === 'faceit' ? 'FACEIT' :
            extendedSkillData.initialSource === 'psn' ? 'PSN' :
                extendedSkillData.initialSource === 'steam' ? 'Steam' : 'MatchHai';

        return (
            <View style={styles.primarySkillCard}>
                <View style={styles.skillTitleRow}>
                    <Text style={styles.statsHeaderTitle}>{selectedGame} PERFORMANCE</Text>
                    <Text style={styles.skillSource}>Verified via {sourceLabel}</Text>
                </View>

                <View style={styles.ratingMainRow}>
                    <View style={[styles.ratingCircle, { borderColor: trend === 'Increasing' ? COLORS.success : trend === 'Decreasing' ? COLORS.error : COLORS.accent }]}>
                        <Text style={styles.ratingValue}>{skillData.rating}</Text>
                    </View>
                    <View style={styles.ratingInfo}>
                        <Text style={styles.tierName}>{skillData.tier}</Text>
                        <View style={styles.confidenceRow}>
                            <AppIcon
                                name="verified"
                                size={14}
                                color={confidence === 'High' ? COLORS.success : confidence === 'Medium' ? COLORS.warning : COLORS.muted}
                            />
                            <Text style={styles.confidenceText}>Confidence: {confidence}</Text>

                            {/* Trend Icon */}
                            <AppIcon
                                name={trend === 'Increasing' ? "trending-up" : trend === 'Decreasing' ? "trending-down" : "trending-flat"}
                                size={16}
                                style={[
                                    styles.trendIcon,
                                    trend === 'Increasing' ? styles.trendUp : trend === 'Decreasing' ? styles.trendDown : styles.trendStable
                                ]}
                            />
                        </View>
                    </View>
                </View>

                <View style={styles.primaryStatsGrid}>
                    <View style={styles.primaryStatBox}>
                        <Text style={styles.primaryStatLabel}>Win Rate</Text>
                        <Text style={styles.primaryStatValue}>{winRate}%</Text>
                    </View>
                    <View style={styles.primaryStatBox}>
                        <Text style={styles.primaryStatLabel}>Matches</Text>
                        <Text style={styles.primaryStatValue}>{skillData.matchesPlayed}</Text>
                    </View>
                    <View style={styles.primaryStatBox}>
                        <Text style={styles.primaryStatLabel}>W / L</Text>
                        <Text style={styles.primaryStatValue}>{skillData.wins} / {skillData.losses}</Text>
                    </View>
                </View>
            </View>
        );
    };

    // `connected` is derived from any verified identifier/profile for the platform,
    // not just the display value — so a linked account never reads "Not connected".
    // `displayValue` is a safe public label; `linkUrl` is opened only when it is a
    // real, non-private URL.
    const renderPlatformCard = (
        name: string,
        connected: boolean,
        displayValue: string | null | undefined,
        icon: string,
        color: string,
        linkUrl?: string | null,
    ) => {
        const isOwnProfile = uid === user?._id;

        if (!connected || !profile) {
            return (
                <View style={[styles.platformCard, styles.notConnected]}>
                    <View style={[styles.platformIcon, { backgroundColor: color }]}>
                        <FontAwesome5 name={icon} size={18} color="#FFF" />
                    </View>
                    <View style={styles.platformInfo}>
                        <Text style={styles.platformName}>{name}</Text>
                        <Text style={styles.platformValue}>Not connected</Text>
                    </View>
                    {isOwnProfile && (
                        <Pressable onPress={() => router.push('/(player)/profile/edit' as any)}>
                            <AppIcon name="add-circle-outline" size={24} color={COLORS.muted} />
                        </Pressable>
                    )}
                </View>
            );
        }

        // Hide the raw identifier/URL from other viewers when the owner opted into
        // platform privacy; still show that the account is connected/verified.
        const platformsHidden = !!profile.hidePlatformsPublicly && !isOwnProfile;
        const safeValue = platformsHidden ? 'Verified Account' : (displayValue || 'Connected');
        const canOpenLink = !platformsHidden && !!linkUrl;

        return (
            <View style={styles.platformCard}>
                <View style={[styles.platformIcon, { backgroundColor: color }]}>
                    <FontAwesome5 name={icon} size={18} color="#FFF" />
                </View>
                <View style={styles.platformInfo}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={styles.platformName}>{name}</Text>
                        <View style={[styles.badge, styles.verifiedBadge]}>
                            <Text style={styles.verifiedBadgeText}>Verified</Text>
                        </View>
                    </View>
                    <Text style={styles.platformValue}>{safeValue}</Text>
                </View>
                {isOwnProfile && (
                    <Pressable
                        onPressIn={() => {
                            if (touchDebugEnabled) {
                                Logger.debug("TouchDebug", "pressIn", { tag: "profile_sync_stats", targetUid: uid });
                            }
                        }}
                        onPress={handleSync}
                        disabled={syncing}
                        style={styles.syncButton}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                        {syncing ? (
                            <ActivityIndicator size="small" color={COLORS.accent} />
                        ) : (
                            <AppIcon name="sync" size={20} color={COLORS.accent} />
                        )}
                    </Pressable>
                )}
                {canOpenLink && (
                    <Pressable onPress={() => Linking.openURL(linkUrl as string)}>
                        <AppIcon name="launch" size={20} color={COLORS.muted} style={{ marginLeft: 8 }} />
                    </Pressable>
                )}
            </View>
        );
    };

    const renderPlatforms = () => {
        if (!profile) return null;

        const steamConnected = !!(profile.steamId || profile.steamProfileUrl);
        const faceitConnected = !!(profile.faceitId || profile.faceitNickname || profile.faceitProfileUrl);
        const psnConnected = !!(
            profile.psnAccountId ||
            profile.psnOnlineId ||
            (profile as any).psnStats?.psnOnlineId
        );

        const faceitDisplay =
            profile.faceitNickname ||
            (typeof profile.faceitSkillLevel === 'number' ? `Level ${profile.faceitSkillLevel}` : null) ||
            (typeof profile.faceitElo === 'number' ? `ELO ${profile.faceitElo}` : null) ||
            profile.faceitProfileUrl;
        const psnDisplay = profile.psnOnlineId || (profile as any).psnStats?.psnOnlineId;

        return (
            <View style={styles.section}>
                <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Connected Platforms</Text>
                </View>
                <View style={styles.sectionPadding}>
                    {renderPlatformCard(
                        'Steam',
                        steamConnected,
                        profile.steamPersonaName || profile.steamProfileUrl,
                        'steam',
                        '#1b2838',
                        profile.steamProfileUrl,
                    )}
                    {renderPlatformCard(
                        'FACEIT',
                        faceitConnected,
                        faceitDisplay,
                        'foursquare',
                        '#ff5500',
                        profile.faceitProfileUrl,
                    )}
                    {renderPlatformCard(
                        'PlayStation',
                        psnConnected,
                        psnDisplay,
                        'playstation',
                        '#003791',
                        null,
                    )}
                </View>
            </View>
        );
    };

    const renderGameStats = () => {
        if (!profile || !selectedGame) return null;

        const skillData = getDisplaySkillScoreForGame(profile.skillScores as any, selectedGame);
        const tier = skillData?.tier || 'N/A';
        const rating = skillData?.rating !== undefined ? skillData.rating.toString() : 'Unranked';

        // MatchHai Stats
        const wins = skillData?.wins || 0;
        const losses = skillData?.losses || 0;
        const totalMatches = skillData?.matchesPlayed || 0;
        const winPercentage = totalMatches > 0 ? Math.round((wins / totalMatches) * 100) : 0;

        // Color coding for Win %
        let winRateColor = COLORS.muted;
        if (totalMatches > 0) {
            if (winPercentage >= 60) winRateColor = COLORS.success;
            else if (winPercentage >= 45) winRateColor = COLORS.warning;
            else winRateColor = COLORS.error;
        }

        return (
            <View style={styles.statsCard}>
                <View style={styles.statsHeader}>
                    <Text style={styles.statsHeaderTitle}>PERFORMANCE</Text>
                    <View style={styles.tierBadge}>
                        <Text style={styles.tierText}>{tier}</Text>
                    </View>
                </View>

                <StatRow icon="star" label="MatchHai Rating" value={rating} />
                <StatRow icon="trending-up" label="Skill Tier" value={tier} />

                <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                    <StatRow icon="assessment" label="Total Matches" value={totalMatches.toString()} />
                    <StatRow icon="check-circle" label="Wins" value={wins.toString()} />
                    <StatRow icon="cancel" label="Losses" value={losses.toString()} />
                    <StatRow
                        icon="pie-chart"
                        label="Win Rate"
                        value={`${winPercentage}%`}
                        valueStyle={{ color: winRateColor }}
                    />
                </View>

                {selectedGame === 'cs2' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="person" label="Role" value={profile.cs2Role || 'N/A'} />
                        {(
                            typeof profile.faceitSkillLevel === 'number' && profile.faceitSkillLevel > 0
                                ? profile.faceitSkillLevel
                                : typeof profile.faceitElo === 'number' && profile.faceitElo > 0
                                    ? getFaceitLevel(profile.faceitElo)
                                    : null
                        ) && (
                            <StatRow
                                icon="emoji-events"
                                label="Faceit Level"
                                value={`Level ${typeof profile.faceitSkillLevel === 'number' && profile.faceitSkillLevel > 0
                                    ? profile.faceitSkillLevel
                                    : getFaceitLevel(profile.faceitElo || 0)}`}
                            />
                        )}
                        {profile.steamCs2Hours && (
                            <StatRow icon="schedule" label="Playtime" value={`${profile.steamCs2Hours.toLocaleString()}h`} />
                        )}
                    </View>
                )}

                {selectedGame === 'valorant' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="person" label="Role" value={normalizeValorantRole((profile as any).valorantRole) || 'N/A'} />
                        <StatRow icon="emoji-events" label="Agent" value={(profile as any).valorantAgent || 'N/A'} />
                    </View>
                )}

                {selectedGame === 'tekken8' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="groups" label="Favorites" value={profile.tekkenFavorites?.slice(0, 3).join(', ') || 'N/A'} />
                        {typeof (profile as any).psnStats?.tekken8?.progress === 'number' && (
                            <StatRow icon="emoji-events" label="PSN Trophies" value={`${(profile as any).psnStats.tekken8.progress}%`} />
                        )}
                        {(profile as any).steamTekken8Hours && (
                            <StatRow icon="schedule" label="Playtime" value={`${Math.round((profile as any).steamTekken8Hours)}h`} />
                        )}
                    </View>
                )}

                {selectedGame === 'fc26' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="shield" label="Team" value={profile.fcTeam || 'N/A'} />
                        <StatRow icon="grid-view" label="Formation" value={profile.fcFormation || 'N/A'} />
                        {typeof (profile as any).psnStats?.fc?.progress === 'number' && (
                            <StatRow icon="emoji-events" label="PSN Trophies" value={`${(profile as any).psnStats.fc.progress}%`} />
                        )}
                        {(profile as any).steamFc26Hours && (
                            <StatRow icon="schedule" label="Playtime" value={`${(profile as any).steamFc26Hours.toLocaleString()}h`} />
                        )}
                    </View>
                )}

                {selectedGame === 'futsal' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="place" label="Position" value={profile.futsalPosition || 'N/A'} />
                    </View>
                )}

                {selectedGame === 'indoor_cricket' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="person" label="Role" value={profile.indoorCricketRole || 'N/A'} />
                        {profile.indoorCricketBattingStyle && <StatRow icon="sports-cricket" label="Batting" value={profile.indoorCricketBattingStyle} />}
                        {profile.indoorCricketBowlingStyle && <StatRow icon="sports-cricket" label="Bowling" value={profile.indoorCricketBowlingStyle} />}
                    </View>
                )}

                {selectedGame === 'padel' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="sports-tennis" label="Position" value={profile.padelRole || 'N/A'} />
                    </View>
                )}

                {selectedGame === 'pickleball' && (
                    <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.divider }}>
                        <StatRow icon="sports-tennis" label="Position" value={profile.pickleballRole || 'N/A'} />
                    </View>
                )}
            </View>
        );
    };

    const openLink = (url?: string) => {
        if (url) {
            Linking.openURL(url).catch(err => console.error('Failed to open URL:', err));
        }
    };

    if (loading) {
        return (
            <Screen style={styles.screen} scroll={false}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={COLORS.accent} />
                </View>
            </Screen>
        );
    }

    if (!profile) {
        return (
            <Screen style={styles.screen} scroll={false}>
                <View style={styles.notFoundContainer}>
                    <AppIcon name="person-off" size={64} color={COLORS.textSecondary} />
                    <Text style={styles.notFoundText}>Profile not found</Text>
                    <Pressable onPress={() => router.back()} style={styles.backButtonLarge}>
                        <Text style={styles.backButtonTextLarge}>Go Back</Text>
                    </Pressable>
                </View>
            </Screen>
        );
    }

    const playerGames = getPlayerGames(profile);
    const avatarUrl = `https://ui-avatars.com/api/?name=${profile.username || 'Player'}&background=42a5f5&color=fff&size=200`;

    const handleShareProfile = async () => {
        if (!profile) return;
        try {
            const gameLabels = getPlayerGames(profile).map((key) =>
                getCanonicalGameLabel(key),
            );
            const ratingSource = selectedGame
                ? getDisplaySkillScoreForGame(profile.skillScores as any, selectedGame)?.rating
                : undefined;
            const message = formatPlayerProfileShare({
                uid: String(uid),
                displayName: profile.fullName || profile.username,
                gameLabels,
                rating: typeof ratingSource === "number" ? ratingSource : null,
                faceitLevel:
                    typeof profile.faceitSkillLevel === "number" && profile.faceitSkillLevel > 0
                        ? profile.faceitSkillLevel
                        : typeof profile.faceitElo === "number" && profile.faceitElo > 0
                            ? getFaceitLevel(profile.faceitElo)
                            : null,
            });
            await Share.share({ message });
        } catch (error) {
            Logger.error("PlayerProfile", "Error sharing profile", error);
        }
    };

    return (
        <Screen style={styles.screen} scroll={false} contentStyle={styles.screenContent}>
            <AppHeader
                title="Player Profile"
                onBack={() => router.back()}
                inlineTitle
                rightAction={
                    <Pressable
                        onPress={() => void handleShareProfile()}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        accessibilityRole="button"
                        accessibilityLabel="Share profile"
                    >
                        <AppIcon name="share" size="lg" tone="accent" />
                    </Pressable>
                }
            />

            <Animated.View style={[styles.body, entranceStyle]}>
            <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
            >
                {renderSummary()}

                {/* Shared Games Section */}
                {playerGames.length > 0 && (
                    <View style={styles.section}>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Shared Games</Text>
                        </View>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.gamesScrollContainer}
                        >
                            <View style={styles.chipRow}>
                                {playerGames.map(gameKey => {
                                    const gameObj = GAMES.find(g => g.key === gameKey);
                                    const isSelected = selectedGame === gameKey;
                                    return (
                                        <Pressable
                                            key={gameKey}
                                            onPress={() => setSelectedGame(gameKey)}
                                            style={[styles.optionChip, isSelected && styles.optionChipActive]}
                                        >
                                            <Text style={[styles.optionChipText, isSelected && styles.optionChipTextActive]}>
                                                {gameObj?.label || gameKey}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </ScrollView>

                        {/* Game Stats Card */}
                        {selectedGame && renderPrimarySkillCard()}

                        <View style={styles.sectionPadding}>
                            {renderGameStats()}
                        </View>
                    </View>
                )}

                {renderPlatforms()}

                {/* Preferred Areas */}
                {profile?.areasPreferred && profile.areasPreferred.length > 0 && !profile.hideAreasPublicly && (
                    <View style={styles.section}>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Preferred Areas</Text>
                        </View>
                        <View style={styles.sectionPadding}>
                            <View style={styles.areaChipsRow}>
                                {profile.areasPreferred.map(area => (
                                    <View key={area} style={styles.areaChip}>
                                        <Text style={styles.areaChipText}>{area}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>
                    </View>
                )}

                {/* My Teams */}
                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>My Teams</Text>
                    </View>
                    <View style={styles.sectionPadding}>
                        <View style={styles.emptyState}>
                            <Text style={styles.emptyText}>No teams joined yet.</Text>
                        </View>
                    </View>
                </View>

                {/* Recent Matches */}
                <View style={styles.section}>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>Recent Matches</Text>
                    </View>
                    <View style={styles.sectionPadding}>
                        <View style={styles.emptyState}>
                            <Text style={styles.emptyText}>No matches played yet.</Text>
                        </View>
                    </View>
                </View>
            </ScrollView>
            </Animated.View>
            <ReportIssueModal
                visible={showReportModal}
                title="Report Player"
                subtitle="Flag behavior that violates MatchHai policies."
                reasons={REPORT_REASONS}
                reason={reportReason}
                description={reportDescription}
                onChangeReason={setReportReason}
                onChangeDescription={setReportDescription}
                onSubmit={handleSubmitUserReport}
                onClose={() => setShowReportModal(false)}
                loading={reporting}
                submitLabel="Submit Report"
            />
        </Screen>
    );
}

const StatRow = ({ icon, label, value, valueStyle }: { icon: string; label: string; value: string; valueStyle?: any }) => (
    <View style={styles.statRow}>
        <View style={styles.statLabelGroup}>
            <AppIcon name={icon as any} size={18} color={COLORS.accent} />
            <Text style={styles.statLabel}>{label}</Text>
        </View>
        <Text style={[styles.statValue, valueStyle]}>{value}</Text>
    </View>
);
