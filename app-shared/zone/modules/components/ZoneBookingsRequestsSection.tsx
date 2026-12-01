import React from "react";
import { ActivityIndicator, Dimensions, FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon } from "../../../../src/components/AppIcon";
import {
  AppDrawer,
  AppModalBody,
  AppModalFooter,
  AppModalHeader,
} from "../../../../src/components/AppModalPrimitives";
import { AppButton } from "../../../../src/components/AppPrimitives";
import { Matchroom } from "../../../../src/services/convex/matchService";
import { COLORS } from "../../../../src/theme";
import {
  type ZoneBookingQueueItem,
} from "../../../../src/services/convex/zoneAdminBookingService";
import MatchroomCard from "../../../matchrooms/components/MatchroomCard";
import styles from "../bookings.styles";
import { formatVenueClock, formatVenueDeadline } from "../../../../src/utils/matchroomTime";

type ProcessingAction = "accept" | "reject" | "counter" | null;
const DRAWER_WIDTH = Math.min(420, Math.round(Dimensions.get("window").width * 0.94));

type FilterOption = { key: string; label: string };
type FilterGroup = {
  key: string;
  label: string;
  options: readonly FilterOption[];
  value: string;
  onSelect: (value: string) => void;
};

function FilterChipGroup({ label, options, value, onSelect }: FilterGroup) {
  return (
    <>
      <Text style={styles.filterSectionLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {options.map((option) => (
          <Pressable
            key={option.key}
            onPress={() => onSelect(option.key)}
            style={[styles.filterChip, value === option.key && styles.filterChipActive]}
          >
            <Text
              style={[styles.filterChipText, value === option.key && styles.filterChipTextActive]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </>
  );
}

type Props = {
  mode?: "requests" | "pending";
  loadingQueue: boolean;
  showFilters: boolean;
  onToggleFilters: () => void;
  filterGroups: FilterGroup[];
  searchQuery: string;
  activeFilterCount: number;
  onSearchQueryChange: (query: string) => void;
  onResetFilters: () => void;
  filteredQueue: ZoneBookingQueueItem[];
  loadingMore?: boolean;
  onLoadMore?: () => void;
  pendingOffers?: any[];
  selectedRequestId: string | null;
  processingAction: ProcessingAction;
  onSelectRequest: (requestId: string | null) => void;
  onOpenCounterModal: (item?: ZoneBookingQueueItem) => void;
  onAccept: (item?: ZoneBookingQueueItem) => void;
  onReject: () => void;
  buildRequestMatchroom: (item: ZoneBookingQueueItem) => Matchroom;
};

const RequestRow = React.memo(function RequestRow({
  item,
  mode,
  selected,
  offer,
  processingAction,
  onSelectRequest,
  onOpenCounterModal,
  onAccept,
  onReject,
  buildRequestMatchroom,
}: {
  item: ZoneBookingQueueItem;
  mode: "requests" | "pending";
  selected: boolean;
  offer: any;
  processingAction: ProcessingAction;
  onSelectRequest: (requestId: string | null) => void;
  onOpenCounterModal: (item?: ZoneBookingQueueItem) => void;
  onAccept: (item?: ZoneBookingQueueItem) => void;
  onReject: () => void;
  buildRequestMatchroom: (item: ZoneBookingQueueItem) => Matchroom;
}) {
  const integrated = selected || (mode === "pending" && !!offer);

  return (
    <View style={integrated ? styles.requestExpandedCard : undefined}>
      <MatchroomCard
        room={buildRequestMatchroom(item)}
        // The request card selects this exact queue record. Accept stays in the
        // dedicated action row below so the card cannot submit a second path.
        onAcceptPress={undefined}
        onPress={() => onSelectRequest(selected ? null : item.id)}
        acceptLabel={undefined}
        containerStyle={integrated ? styles.requestEmbeddedMatchroomCard : undefined}
      />
      {mode === "pending" && offer ? (
        <View style={styles.pendingOfferPanel}>
          <Text style={styles.pendingOfferTitle}>Waiting for response</Text>
          <Text style={styles.pendingOfferText}>
            Original: {item.preferredTime ? formatVenueClock(item.preferredTime) : "Requested time"}
          </Text>
          <Text style={styles.pendingOfferText}>
            Suggested: {formatVenueClock(offer.scheduleOptions?.[0]?.time || offer.proposedTime || "") || "Time pending"}
            {offer.scheduleOptions?.[0]?.endTime ? ` – ${formatVenueClock(offer.scheduleOptions[0].endTime)}` : ""}
          </Text>
          {offer.expiresAt ? (
            <Text style={styles.pendingOfferExpiry}>
            Expires {formatVenueDeadline(Number(offer.expiresAt))}
            </Text>
          ) : null}
        </View>
      ) : null}
      {selected && mode === "requests" ? (
        <View style={styles.inlineActionsCard}>
          <View style={styles.actionsRow}>
            <Pressable
              style={[styles.actionButton, styles.counterButton]}
              onPress={() => onOpenCounterModal(item)}
              disabled={processingAction !== null}
            >
              <AppIcon name="edit" size="sm" color="#FFF" />
              <Text numberOfLines={1} style={styles.actionText}>
                Alternative
              </Text>
            </Pressable>
            <Pressable
              style={[styles.actionButton, styles.acceptButton]}
              onPress={() => onAccept()}
              disabled={processingAction !== null}
            >
              {processingAction === "accept" ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <AppIcon name="check" size="sm" color="#FFF" />
                  <Text numberOfLines={1} style={styles.actionText}>
                    Accept
                  </Text>
                </>
              )}
            </Pressable>
            <Pressable
              style={[styles.actionButton, styles.rejectButton]}
              onPress={onReject}
              disabled={processingAction !== null}
            >
              {processingAction === "reject" ? (
                <ActivityIndicator size="small" color="#FFF" />
              ) : (
                <>
                  <AppIcon name="close" size="sm" color="#FFF" />
                  <Text numberOfLines={1} style={styles.actionText}>
                    Reject
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
});

export function ZoneBookingsRequestsSection({
  mode = "requests",
  loadingQueue,
  showFilters,
  onToggleFilters,
  filterGroups,
  searchQuery,
  activeFilterCount,
  onSearchQueryChange,
  onResetFilters,
  filteredQueue,
  loadingMore = false,
  onLoadMore,
  pendingOffers = [],
  selectedRequestId,
  processingAction,
  onSelectRequest,
  onOpenCounterModal,
  onAccept,
  onReject,
  buildRequestMatchroom,
}: Props) {
  const insets = useSafeAreaInsets();
  const offerByRequestId = new Map(pendingOffers.map((offer) => [String(offer.requestId), offer]));

  const header = (
    <>
      {mode === "requests" ? (
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <AppIcon name="search" size={20} color={COLORS.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search requests..."
              placeholderTextColor={COLORS.muted}
              value={searchQuery}
              onChangeText={onSearchQueryChange}
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => onSearchQueryChange("")} hitSlop={8}>
                <AppIcon name="close" size={18} color={COLORS.muted} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={onToggleFilters}
            style={({ pressed }) => [
              styles.filterButton,
              pressed && styles.filterButtonPressed,
            ]}
          >
            <AppIcon name="filters" size={22} color={COLORS.text} />
            {activeFilterCount > 0 ? (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>
                  {activeFilterCount > 9 ? "9+" : activeFilterCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      ) : null}

      <AppDrawer visible={showFilters} onClose={onToggleFilters} drawerStyle={[styles.filterDrawer, { width: DRAWER_WIDTH }]}>
        <View style={[styles.filterDrawerContent, { paddingTop: Math.max(insets.top, 16) }]}>
          <AppModalHeader title="Filters" subtitle="Requests" onClose={onToggleFilters} compact />
          <AppModalBody scroll contentContainerStyle={styles.filtersDrawerBody}>
            <View style={styles.filtersWrap}>
              {filterGroups.map((group) => (
                <FilterChipGroup
                  key={group.key}
                  label={group.label}
                  options={group.options}
                  value={group.value}
                  onSelect={group.onSelect}
                />
              ))}
            </View>
          </AppModalBody>
          <AppModalFooter style={styles.filterDrawerFooter}>
            <View style={{ flexDirection: "row", gap: 12 }}>
              <AppButton
                variant="ghost"
                disabled={activeFilterCount === 0}
                style={{ flex: 1 }}
                onPress={onResetFilters}
              >
                Reset
              </AppButton>
              <AppButton style={{ flex: 1 }} onPress={onToggleFilters}>
                Done
              </AppButton>
            </View>
          </AppModalFooter>
        </View>
      </AppDrawer>
    </>
  );

  return (
    <FlatList
      data={loadingQueue ? [] : filteredQueue}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews
      initialNumToRender={8}
      windowSize={11}
      keyboardShouldPersistTaps="handled"
      extraData={`${selectedRequestId ?? ""}|${processingAction ?? ""}`}
      ListHeaderComponent={header}
      ListEmptyComponent={
        loadingQueue ? (
          <ActivityIndicator size="small" color={COLORS.accent} />
        ) : (
          <View style={styles.emptyStateCard}>
            <Text style={styles.emptyStateTitle}>
              {mode === "pending" ? "No pending alternatives" : "No requests found"}
            </Text>
            <Text style={styles.emptyText}>
              {mode === "pending"
                ? "Alternative time requests waiting for captain response will appear here."
                : "No requests found for selected filters."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        loadingMore ? (
          <View style={styles.listFooterLoader}>
            <ActivityIndicator size="small" color={COLORS.accent} />
          </View>
        ) : null
      }
      onEndReached={onLoadMore}
      onEndReachedThreshold={0.4}
      renderItem={({ item }) => (
        <RequestRow
          item={item}
          mode={mode}
          selected={selectedRequestId === item.id}
          offer={offerByRequestId.get(String(item.id))}
          processingAction={processingAction}
          onSelectRequest={onSelectRequest}
          onOpenCounterModal={onOpenCounterModal}
          onAccept={onAccept}
          onReject={onReject}
          buildRequestMatchroom={buildRequestMatchroom}
        />
      )}
    />
  );
}
