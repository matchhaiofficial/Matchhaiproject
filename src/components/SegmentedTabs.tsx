import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { COLORS, FONTS, RADII, SHADOWS, SPACING, TEXT_SIZES } from '../theme';

export type SegmentedTabItem<T extends string> = {
    key: T;
    label: string;
    badge?: number | string;
    disabled?: boolean;
};

type SegmentedTabsProps<T extends string> = {
    items: SegmentedTabItem<T>[];
    value: T;
    onChange: (value: T) => void;
    style?: StyleProp<ViewStyle>;
    itemTextStyle?: StyleProp<TextStyle>;
    compact?: boolean;
    fullWidth?: boolean;
    scrollable?: boolean;
};

export default function SegmentedTabs<T extends string>({
    items,
    value,
    onChange,
    style,
    itemTextStyle,
    compact = false,
    fullWidth = true,
    scrollable = false,
}: SegmentedTabsProps<T>) {
    const scrollRef = useRef<ScrollView>(null);
    const scrollOffset = useRef(0);
    const layouts = useRef<Record<string, { x: number; width: number }>>({});
    const [viewportWidth, setViewportWidth] = useState(0);
    const [layoutVersion, setLayoutVersion] = useState(0);

    useEffect(() => {
        if (!scrollable || !viewportWidth) return;
        const layout = layouts.current[value];
        if (!layout) return;
        const visibleLeft = scrollOffset.current + 4;
        const visibleRight = scrollOffset.current + viewportWidth - 4;
        if (layout.x < visibleLeft) {
            const nextOffset = Math.max(0, layout.x - 4);
            scrollOffset.current = nextOffset;
            scrollRef.current?.scrollTo({ x: nextOffset, animated: true });
        } else if (layout.x + layout.width > visibleRight) {
            const nextOffset = Math.max(0, layout.x + layout.width - viewportWidth + 4);
            scrollOffset.current = nextOffset;
            scrollRef.current?.scrollTo({ x: nextOffset, animated: true });
        }
    }, [layoutVersion, scrollable, value, viewportWidth]);

    const tabs = items.map((item) => {
        const active = item.key === value;
        const disabled = Boolean(item.disabled);
        return (
            <Pressable
                key={item.key}
                onLayout={(event) => {
                    const { x, width } = event.nativeEvent.layout;
                    layouts.current[item.key] = { x, width };
                    setLayoutVersion((current) => current + 1);
                }}
                onPress={() => !disabled && onChange(item.key)}
                style={({ pressed }) => [
                    styles.item,
                    compact && styles.itemCompact,
                    scrollable && styles.itemScrollable,
                    active && styles.itemActive,
                    disabled && styles.itemDisabled,
                    pressed && !active && !disabled && styles.itemPressed,
                ]}
            >
                <Text style={[styles.itemText, itemTextStyle, active && styles.itemTextActive, disabled && styles.itemTextDisabled]} numberOfLines={1} ellipsizeMode="tail" allowFontScaling={false}>
                    {item.label}
                </Text>
                {item.badge !== undefined && item.badge !== '' && (
                    <View style={[styles.badge, active && styles.badgeActive, disabled && styles.badgeDisabled]}>
                        <Text style={[styles.badgeText, active && styles.badgeTextActive, disabled && styles.badgeTextDisabled]} numberOfLines={1} allowFontScaling={false}>
                            {item.badge}
                        </Text>
                    </View>
                )}
            </Pressable>
        );
    });

    if (!scrollable) {
        return <View style={[styles.container, fullWidth && styles.fullWidth, style]}>{tabs}</View>;
    }

    return (
        <View style={[styles.container, style]} onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}>
            <ScrollView
                ref={scrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.x; }}
                style={styles.scrollView}
                contentContainerStyle={[styles.scrollContent, compact && styles.containerCompact]}
            >
                {tabs}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',
        backgroundColor: COLORS.background,
        borderRadius: RADII.xl,
        padding: 3,
        borderWidth: 1,
        borderColor: COLORS.divider,
    },
    scrollView: {
        flex: 1,
        minWidth: 0,
    },
    scrollContent: {
        flexDirection: 'row',
        alignItems: 'stretch',
        gap: SPACING.xs,
        padding: 3,
    },
    containerCompact: {
        padding: 3,
    },
    fullWidth: {
        alignSelf: 'stretch',
    },
    item: {
        flex: 1,
        minHeight: 40,
        paddingVertical: 8,
        borderRadius: RADII.lg,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 2,
    },
    itemScrollable: {
        flex: 0,
        paddingHorizontal: 10,
        minWidth: 78,
    },
    itemCompact: {
        minHeight: 36,
        paddingVertical: 6,
    },
    itemActive: {
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: COLORS.accent,
        ...SHADOWS.cardSoft,
    },
    itemDisabled: {
        opacity: 0.5,
    },
    itemPressed: {
        backgroundColor: COLORS.overlayLight,
    },
    itemText: {
        color: COLORS.textSecondary,
        fontFamily: FONTS.clean,
        fontSize: 12, // Slightly smaller for more horizontal room
        fontWeight: '600',
        letterSpacing: 0.3, // Better legibility
        flexShrink: 1, // Prevent pushing badges out
    },
    itemTextActive: {
        color: COLORS.text,
    },
    itemTextDisabled: {
        color: COLORS.textSecondary,
    },
    badge: {
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: RADII.pill,
        backgroundColor: COLORS.cardDark,
        borderWidth: 1,
        borderColor: COLORS.divider,
        minWidth: 18, // Ensure circularity for single digits
        justifyContent: 'center',
        alignItems: 'center',
    },
    badgeActive: {
        backgroundColor: COLORS.accent + '22',
        borderColor: COLORS.accent + '66',
    },
    badgeDisabled: {
        opacity: 0.7,
    },
    badgeText: {
        color: COLORS.textSecondary,
        fontFamily: FONTS.heading,
        fontSize: 10, // Slightly smaller
        fontWeight: '600', // Less bulky
    },
    badgeTextActive: {
        color: '#FFF',
    },
    badgeTextDisabled: {
        color: COLORS.muted,
    },
});
