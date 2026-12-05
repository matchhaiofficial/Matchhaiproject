import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import AppHeader from "../../../src/components/AppHeader";
import { AdminInfoLine } from "../../../src/components/AdminSurface";
import Screen from "../../../src/components/Screen";
import { useToast } from "../../../src/hooks/useToast";
import {
  addSupportTicketInternalNote,
  assignSupportTicket,
  getSupportTicketById,
  processAccountDeletion,
  replyToSupportTicketUser,
  resolveSupportTicket,
  subscribeSupportTicketById,
  type SuperAdminSupportTicket,
  type SuperAdminSupportTicketStatus,
  updateSupportTicketStatus,
  updateBookingSupportCase,
} from "../../../src/services/convex/superAdminService";
import { COLORS, FONTS, RADII, SPACING } from "../../../src/theme";
import { formatVenueTimestamp } from "../../../src/utils/matchroomTime";

function formatDate(value?: number) {
  if (!value) return "N/A";
  return formatVenueTimestamp(value);
}

function formatValue(value?: string | null) {
  return String(value || "N/A").replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function statusLabel(status?: SuperAdminSupportTicketStatus) {
  if (status === "in_review") return "In Review";
  if (status === "resolved") return "Resolved";
  return "Open";
}

function MetadataBlock({ title, rows }: { title: string; rows?: Array<Record<string, unknown>> }) {
  if (!rows?.length) return null;
  return (
    <View style={styles.metadataBlock}>
      <Text style={styles.contextLabel}>{title}</Text>
      {rows.map((row, index) => (
        <View key={`${title}-${index}`} style={styles.metadataItem}>
          {Object.entries(row).map(([key, value]) => (
            value === undefined || value === null || value === "" ? null : (
              <Text key={key} style={styles.metadataText}>
                {formatValue(key)}: {String(value)}
              </Text>
            )
          ))}
        </View>
      ))}
    </View>
  );
}

export default function SuperAdminSupportTicketDetail() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const ticketId = String(params.id || "");
  const { showToast } = useToast();
  const [ticketState, setTicketState] = useState<{
    ticketId: string;
    value: SuperAdminSupportTicket | null;
  }>({ ticketId, value: null });
  const ticketStateRef = useRef(ticketState);
  const activeTicketIdRef = useRef(ticketId);
  activeTicketIdRef.current = ticketId;
  const ticket = ticketState.ticketId === ticketId ? ticketState.value : null;
  const [loading, setLoading] = useState(true);
  const [busyStatus, setBusyStatus] = useState<SuperAdminSupportTicketStatus | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [resolutionText, setResolutionText] = useState("");
  const [refundAmountText, setRefundAmountText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [liveUpdateWarning, setLiveUpdateWarning] = useState<string | null>(null);

  const setTicketForId = (requestedTicketId: string, value: SuperAdminSupportTicket | null) => {
    if (activeTicketIdRef.current !== requestedTicketId) return;
    const nextState = { ticketId: requestedTicketId, value };
    ticketStateRef.current = nextState;
    setTicketState(nextState);
  };

  const loadTicket = async () => {
    const requestedTicketId = ticketId;
    if (!requestedTicketId) {
      setError("Support ticket not found.");
      setLoading(false);
      return;
    }

    const hadCachedTicket = ticketStateRef.current.ticketId === requestedTicketId
      && Boolean(ticketStateRef.current.value);
    if (!hadCachedTicket) setLoading(true);

    try {
      const result = await getSupportTicketById(requestedTicketId);
      if (activeTicketIdRef.current !== requestedTicketId) return;

      if (result.ok) {
        setTicketForId(requestedTicketId, result.data);
        setError(result.data ? null : "Support ticket not found.");
        if (result.data) setLiveUpdateWarning(null);
      } else if (
        ticketStateRef.current.ticketId === requestedTicketId
        && ticketStateRef.current.value
      ) {
        setLiveUpdateWarning(`${result.message} Saved ticket data remains visible.`);
      } else {
        setError(result.message);
      }
    } catch {
      if (activeTicketIdRef.current !== requestedTicketId) return;
      const message = "Support ticket could not be refreshed.";
      if (
        ticketStateRef.current.ticketId === requestedTicketId
        && ticketStateRef.current.value
      ) {
        setLiveUpdateWarning(`${message} Saved ticket data remains visible.`);
      } else {
        setError(message);
      }
    } finally {
      if (activeTicketIdRef.current === requestedTicketId && !hadCachedTicket) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadTicket();
  }, [ticketId]);

  useEffect(() => {
    if (!ticketId) return;
    return subscribeSupportTicketById(
      ticketId,
      (nextTicket) => {
        if (activeTicketIdRef.current !== ticketId) return;
        setTicketForId(ticketId, nextTicket);
        setError(nextTicket ? null : "Support ticket not found.");
        setLiveUpdateWarning(null);
        setLoading(false);
      },
      () => {
        if (activeTicketIdRef.current !== ticketId) return;
        setLiveUpdateWarning("Live updates are temporarily unavailable. Saved ticket data remains visible.");
      },
    );
  }, [ticketId]);

  const updateStatus = async (status: SuperAdminSupportTicketStatus) => {
    if (!ticket) return;
    setBusyStatus(status);
    const result = await updateSupportTicketStatus(ticket.id, status);
    setBusyStatus(null);
    if (result.ok) {
      showToast({ type: "success", title: "Ticket updated", message: `Marked ${statusLabel(status)}.` });
      await loadTicket();
    } else {
      showToast({ type: "error", title: "Update failed", message: result.message });
    }
  };

  const submitInternalNote = async () => {
    if (!ticket || !noteText.trim()) return;
    setBusyAction("note");
    const result = await addSupportTicketInternalNote(ticket.id, noteText.trim());
    setBusyAction(null);
    if (result.ok) {
      setNoteText("");
      showToast({ type: "success", title: "Note added", message: "Internal note saved." });
      await loadTicket();
    } else {
      showToast({ type: "error", title: "Note failed", message: result.message });
    }
  };

  const submitReply = async () => {
    if (!ticket || !replyText.trim()) return;
    setBusyAction("reply");
    const result = await replyToSupportTicketUser(ticket.id, replyText.trim());
    setBusyAction(null);
    if (result.ok) {
      setReplyText("");
      showToast({ type: "success", title: "Reply sent", message: "The user will see this in Help & Support." });
      await loadTicket();
    } else {
      showToast({ type: "error", title: "Reply failed", message: result.message });
    }
  };

  const assignToMe = async () => {
    if (!ticket) return;
    setBusyAction("assign");
    const result = await assignSupportTicket(ticket.id);
    setBusyAction(null);
    if (result.ok) {
      showToast({ type: "success", title: "Assigned", message: "Ticket assigned to you." });
      await loadTicket();
    } else {
      showToast({ type: "error", title: "Assign failed", message: result.message });
    }
  };

  const submitResolution = async () => {
    if (!ticket || !resolutionText.trim()) return;
    setBusyAction("resolve");
    const result = await resolveSupportTicket(ticket.id, resolutionText.trim());
    setBusyAction(null);
    if (result.ok) {
      setResolutionText("");
      showToast({ type: "success", title: "Ticket resolved", message: "Resolution summary saved." });
      await loadTicket();
    } else {
      showToast({ type: "error", title: "Resolve failed", message: result.message });
    }
  };

  const bookingCaseAction = async (action: "begin_investigation" | "request_information" | "record_venue_response" | "resolve_no_refund" | "reject" | "financial_review" | "approve_refund" | "execute_refund" | "preservation_hold" | "preservation_release") => {
    if (!ticket || !resolutionText.trim()) {
      showToast({ type: "warning", title: "Reason required", message: "Add a reason or update in the case action field first." });
      return;
    }
    setBusyAction(action);
    const result = await updateBookingSupportCase(ticket.id, action, resolutionText.trim(), action === "approve_refund" ? Number(refundAmountText) : undefined);
    setBusyAction(null);
    if (result.ok) {
      setResolutionText("");
      if (action === "approve_refund") setRefundAmountText("");
      showToast({ type: "success", title: "Case updated", message: "The Booking Support case was updated." });
      await loadTicket();
    } else showToast({ type: "error", title: "Case update failed", message: result.message });
  };

  const processDeletion = () => {
    if (!ticket) return;
    Alert.alert(
      "Process Account Deletion",
      `This will anonymize ${ticket.userDisplayName || "the user"}'s personal data (name, photo, phone) and suspend their account. Financial and KYC records are retained for legal compliance. This cannot be undone.\n\nProceed?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: async () => {
            setBusyAction("delete");
            const result = await processAccountDeletion(ticket.id);
            setBusyAction(null);
            if (result.ok) {
              showToast({ type: "success", title: "Deletion scheduled", message: result.message || "The ticket will resolve after anonymization completes." });
              await loadTicket();
            } else {
              showToast({ type: "error", title: "Deletion failed", message: result.message });
            }
          },
        },
      ],
    );
  };

  const knownDetails = useMemo(() => {
    const details = ticket?.metadataSummary?.knownNonSensitiveDetails || {};
    return Object.entries(details).filter(([, value]) => value !== undefined && value !== null && value !== "");
  }, [ticket]);

  return (
    <Screen style={styles.screen} scroll={false} keyboardAvoiding>
      <AppHeader title="Support Ticket" onBack={() => router.back()} inlineTitle />

      {loading || ticketState.ticketId !== ticketId ? (
        <View style={styles.loaderWrap}><ActivityIndicator color={COLORS.accent} /></View>
      ) : error || !ticket ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>{error || "Support ticket not found."}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {liveUpdateWarning ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh support ticket"
              onPress={() => {
                setLiveUpdateWarning(null);
                void loadTicket();
              }}
            >
              <Text style={styles.liveUpdateWarning}>{liveUpdateWarning} Tap to refresh.</Text>
            </Pressable>
          ) : null}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.titleWrap}>
                <Text style={styles.reference}>{ticket.reference}</Text>
                <Text style={styles.issueSummary}>{ticket.issueSummary}</Text>
              </View>
              <View style={styles.statusPill}>
                <Text style={styles.statusText}>{statusLabel(ticket.status)}</Text>
              </View>
            </View>
            <AdminInfoLine label="User" value={ticket.userDisplayName || "Unknown user"} />
            {ticket.userEmail ? <AdminInfoLine label="Email" value={ticket.userEmail} /> : null}
            <AdminInfoLine label="User role" value={formatValue(ticket.userRole)} />
            <AdminInfoLine label="Category" value={formatValue(ticket.category)} />
            {ticket.subcategory ? <AdminInfoLine label="Subcategory" value={formatValue(ticket.subcategory)} /> : null}
            {ticket.intent ? <AdminInfoLine label="AI intent" value={formatValue(ticket.intent)} /> : null}
            {ticket.priority ? <AdminInfoLine label="Priority" value={formatValue(ticket.priority)} /> : null}
            <AdminInfoLine label="Source" value={formatValue(ticket.source)} />
            <AdminInfoLine label="Email status" value={formatValue(ticket.metadataSummary?.emailStatus || "not_configured")} />
            {ticket.assignedAdminName ? <AdminInfoLine label="Assigned admin" value={ticket.assignedAdminName} /> : null}
            {ticket.lastAdminResponseAt ? <AdminInfoLine label="Last admin reply" value={formatDate(ticket.lastAdminResponseAt)} /> : null}
            {ticket.lastUserResponseAt ? <AdminInfoLine label="Last user response" value={formatDate(ticket.lastUserResponseAt)} /> : null}
            {ticket.resolutionSummary ? <AdminInfoLine label="Resolution" value={ticket.resolutionSummary} /> : null}
            {ticket.accountDeletionJob ? <AdminInfoLine label="Deletion status" value={formatValue(ticket.accountDeletionJob.status)} /> : null}
            {ticket.accountDeletionJob ? <AdminInfoLine label="Deletion stage" value={formatValue(ticket.accountDeletionJob.stage)} /> : null}
            {ticket.accountDeletionJob?.error ? <AdminInfoLine label="Deletion issue" value={ticket.accountDeletionJob.error} /> : null}
            <AdminInfoLine label="Created" value={formatDate(ticket.createdAt)} />
            <AdminInfoLine label="Updated" value={formatDate(ticket.updatedAt)} />
          </View>

          {(ticket.suggestedAdminAction || ticket.relatedMatchroomId || ticket.relatedPaymentId || ticket.relatedBookingId || ticket.relatedZoneId || ticket.metadataSummary?.aiSummary) ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>AI Triage</Text>
              {ticket.metadataSummary?.aiSummary ? <AdminInfoLine label="Summary" value={String(ticket.metadataSummary.aiSummary)} /> : null}
              {ticket.suggestedAdminAction ? <AdminInfoLine label="Suggested action" value={ticket.suggestedAdminAction} /> : null}
              {ticket.relatedMatchroomId ? <AdminInfoLine label="Matchroom ID" value={ticket.relatedMatchroomId} /> : null}
              {ticket.relatedPaymentId ? <AdminInfoLine label="Payment ID" value={ticket.relatedPaymentId} /> : null}
              {ticket.relatedBookingId ? <AdminInfoLine label="Booking ID" value={ticket.relatedBookingId} /> : null}
              {ticket.relatedTeamId ? <AdminInfoLine label="Team ID" value={ticket.relatedTeamId} /> : null}
              {ticket.relatedZoneId ? <AdminInfoLine label="Zone ID" value={ticket.relatedZoneId} /> : null}
              {ticket.internalTags?.length ? <AdminInfoLine label="Internal tags" value={ticket.internalTags.join(", ")} /> : null}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Conversation Excerpt</Text>
            <Text style={styles.helperText}>Rendered as stored after support-chat redaction.</Text>
            {(ticket.conversationMessages?.length ? ticket.conversationMessages : ticket.conversationExcerpt)?.length ? (
              (ticket.conversationMessages?.length ? ticket.conversationMessages : ticket.conversationExcerpt || []).map((message: any, index) => (
                <View key={`${message.role}-${index}`} style={styles.messageRow}>
                  <Text style={styles.messageRole}>{message.role === "user" ? "User" : message.role === "admin" ? "Admin Reply" : "Support"}</Text>
                  <Text style={styles.messageText}>{message.text}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>No conversation excerpt available.</Text>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Safe Context</Text>
            {knownDetails.length ? (
              <View style={styles.metadataItem}>
                {knownDetails.map(([key, value]) => (
                  <Text key={key} style={styles.metadataText}>{formatValue(key)}: {String(value)}</Text>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>No extra issue details captured.</Text>
            )}
            {ticket.metadataSummary?.user ? (
              <View style={styles.metadataBlock}>
                <Text style={styles.contextLabel}>User Summary</Text>
                {Object.entries(ticket.metadataSummary.user).map(([key, value]) => (
                  value === undefined || value === null || value === "" ? null : (
                    <Text key={key} style={styles.metadataText}>{formatValue(key)}: {String(value)}</Text>
                  )
                ))}
              </View>
            ) : null}
            <MetadataBlock title="Recent Payments" rows={ticket.metadataSummary?.recentPayments} />
            <MetadataBlock title="Recent Matchrooms" rows={ticket.metadataSummary?.recentMatchrooms} />
            <MetadataBlock title="Zones" rows={ticket.metadataSummary?.zones} />
            <MetadataBlock title="Recent Reports" rows={ticket.metadataSummary?.recentReports} />
          </View>

          {ticket.caseType === "booking_support" ? <View style={styles.card}>
            <Text style={styles.sectionTitle}>Booking Support Investigation</Text>
            <AdminInfoLine label="Case status" value={formatValue(ticket.bookingCaseStatus)} />
            <AdminInfoLine label="Complaint category" value={formatValue(ticket.bookingCaseCategory)} />
            <AdminInfoLine label="Intake closes" value={formatDate(ticket.bookingCaseWindowEndsAt)} />
            <AdminInfoLine label="Evidence preservation hold" value={ticket.bookingCasePreservationHold?.active ? `Active · ${formatDate(ticket.bookingCasePreservationHold.placedAt)}` : "Not active"} />
            {ticket.bookingCaseContribution ? <AdminInfoLine label="Attributed participant contribution" value={`${ticket.bookingCaseContribution.amount} ${ticket.bookingCaseContribution.currency} · ${ticket.bookingCaseContribution.heldStatus}`} /> : null}
            <Text style={styles.contextLabel}>Case timeline</Text>
            {ticket.bookingEvents?.map((event) => <View key={event.id} style={styles.metadataItem}>
              <Text style={styles.metadataText}>{formatDate(event.createdAt)} · {event.visibility === "internal" ? "Internal" : "User visible"} · {formatValue(event.eventType)}</Text>
              <Text style={styles.messageText}>{event.message}</Text>
            </View>)}
            <Text style={styles.contextLabel}>Private supporting evidence</Text>
            {ticket.bookingEvidence?.length ? ticket.bookingEvidence.map((file, index) => <View key={`${file.createdAt}-${index}`} style={styles.metadataItem}>
              {file.url ? <Image source={{ uri: file.url }} resizeMode="contain" style={{ width: "100%", height: 260, borderRadius: 12, backgroundColor: COLORS.backgroundDark }} /> : <Text style={styles.emptyText}>Image bytes were removed after the 90-day case retention period.</Text>}
              <Text style={styles.metadataText}>{file.mimeType} · {file.width} × {file.height} · {(file.size / (1024 * 1024)).toFixed(1)} MB</Text>
            </View>) : <Text style={styles.emptyText}>No supporting images were submitted.</Text>}
            <View style={styles.inputGroup}>
              <Text style={styles.contextLabel}>Private internal note</Text>
              <TextInput value={noteText} onChangeText={setNoteText} placeholder="Add an admin only note" placeholderTextColor={COLORS.textSecondary} multiline style={styles.textArea} />
              <Pressable style={[styles.secondaryButton, !noteText.trim() && styles.disabledButton]} onPress={submitInternalNote} disabled={!noteText.trim() || busyAction !== null}>
                {busyAction === "note" ? <ActivityIndicator color={COLORS.text} /> : <Text style={styles.secondaryButtonText}>Add Internal Note</Text>}
              </Pressable>
            </View>
            {ticket.internalNotes?.map((note) => <View key={note.id} style={styles.metadataItem}>
              <Text style={styles.metadataText}>Internal note · {formatDate(note.createdAt)}</Text>
              <Text style={styles.messageText}>{note.text}</Text>
            </View>)}
            <Text style={styles.helperText}>Manual refunds require an individually attributed captured booking contribution. After payout, execution requires exact payout and commission evidence and sufficient venue funds; venue recovery and player credit are atomic. Otherwise the case moves to financial review without money movement. Approval and execution are separate audited actions.</Text>
            <View style={styles.inputGroup}>
              <Text style={styles.contextLabel}>Reason / update</Text>
              <TextInput value={resolutionText} onChangeText={setResolutionText} placeholder="Document investigation reason, venue response, or decision basis" placeholderTextColor={COLORS.textSecondary} multiline style={styles.textArea} />
            </View>
            {ticket.bookingCaseStatus !== "refund_approved" ? <View style={styles.inputGroup}>
              <Text style={styles.contextLabel}>Manual refund amount (PKR)</Text>
              <TextInput value={refundAmountText} onChangeText={setRefundAmountText} keyboardType="numeric" placeholder="Positive amount within attributed contribution" placeholderTextColor={COLORS.textSecondary} style={styles.textArea} />
            </View> : null}
            {([
              ["begin_investigation", "Begin Investigation"], ["request_information", "Request More Information"],
              ["record_venue_response", "Record Venue Response (Internal)"], ["resolve_no_refund", "Resolve: No Refund"],
              ["financial_review", "Send to Financial Review"], ["reject", "Reject Case"],
              ...(ticket.bookingCasePreservationHold?.active ? [["preservation_release", "Release Evidence Preservation Hold"] as const] : [["preservation_hold", "Place Evidence Preservation Hold"] as const]),
              ...(ticket.bookingCaseStatus === "refund_approved" ? [["execute_refund", "Execute Approved Refund"] as const] : [["approve_refund", "Approve Manual Refund"] as const]),
            ] as const).map(([action, label]) => <Pressable key={action} style={[styles.secondaryButton, (!resolutionText.trim() || busyAction !== null || (action === "approve_refund" && (!Number.isSafeInteger(Number(refundAmountText)) || Number(refundAmountText) <= 0))) && styles.disabledButton]} onPress={() => bookingCaseAction(action)} disabled={!resolutionText.trim() || busyAction !== null || (action === "approve_refund" && (!Number.isSafeInteger(Number(refundAmountText)) || Number(refundAmountText) <= 0))}>
              {busyAction === action ? <ActivityIndicator color={COLORS.text} /> : <Text style={styles.secondaryButtonText}>{label}</Text>}
            </Pressable>)}
          </View> : null}

          {ticket.caseType !== "booking_support" ? <View style={styles.card}>
            <Text style={styles.sectionTitle}>Ticket Actions</Text>
            <Text style={styles.helperText}>Replies are sent into the user's Help & Support conversation. Internal notes stay admin-only.</Text>
            {!ticket.assignedAdminId ? (
              <Pressable style={styles.secondaryButton} onPress={assignToMe} disabled={busyAction !== null || busyStatus !== null}>
                {busyAction === "assign" ? <ActivityIndicator color={COLORS.text} /> : <Text style={styles.secondaryButtonText}>Assign To Me</Text>}
              </Pressable>
            ) : null}

            {ticket.conversationId ? (
              <View style={styles.inputGroup}>
                <Text style={styles.contextLabel}>Reply to user</Text>
                <TextInput
                  value={replyText}
                  onChangeText={setReplyText}
                  placeholder="Write a user-facing support reply"
                  placeholderTextColor={COLORS.textSecondary}
                  multiline
                  style={styles.textArea}
                />
                <Pressable style={[styles.primaryButton, !replyText.trim() && styles.disabledButton]} onPress={submitReply} disabled={!replyText.trim() || busyAction !== null || busyStatus !== null}>
                  {busyAction === "reply" ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Send Reply</Text>}
                </Pressable>
              </View>
            ) : (
              <View style={styles.inputGroup}>
                <Text style={styles.contextLabel}>Reply to user</Text>
                <Text style={styles.helperText}>This ticket has no linked support conversation. Use internal notes or resolve the ticket directly.</Text>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.contextLabel}>Internal note</Text>
              <TextInput
                value={noteText}
                onChangeText={setNoteText}
                placeholder="Add an admin-only note"
                placeholderTextColor={COLORS.textSecondary}
                multiline
                style={styles.textArea}
              />
              <Pressable style={[styles.secondaryButton, !noteText.trim() && styles.disabledButton]} onPress={submitInternalNote} disabled={!noteText.trim() || busyAction !== null || busyStatus !== null}>
                {busyAction === "note" ? <ActivityIndicator color={COLORS.text} /> : <Text style={styles.secondaryButtonText}>Add Note</Text>}
              </Pressable>
            </View>

            {ticket.internalNotes?.length ? (
              <View style={styles.metadataBlock}>
                <Text style={styles.contextLabel}>Internal Notes</Text>
                {ticket.internalNotes.map((note) => (
                  <View key={note.id} style={styles.metadataItem}>
                    <Text style={styles.metadataText}>{formatDate(note.createdAt)}</Text>
                    <Text style={styles.messageText}>{note.text}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={styles.contextLabel}>Resolution summary</Text>
              <TextInput
                value={resolutionText}
                onChangeText={setResolutionText}
                placeholder="Summarize how this ticket was resolved"
                placeholderTextColor={COLORS.textSecondary}
                multiline
                style={styles.textArea}
              />
              <Pressable style={[styles.primaryButton, !resolutionText.trim() && styles.disabledButton]} onPress={submitResolution} disabled={!resolutionText.trim() || busyAction !== null || busyStatus !== null}>
                {busyAction === "resolve" ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Resolve With Summary</Text>}
              </Pressable>
            </View>

            {ticket.category === "account_deletion" && ticket.status !== "resolved" ? (
              <View style={styles.inputGroup}>
                <Text style={[styles.contextLabel, { color: COLORS.error }]}>Account Deletion</Text>
                <Text style={styles.helperText}>
                  Anonymizes the user's profile and linked identity fields, removes active access, and revokes sessions. Financial, KYC, and historical message content are retained. Safety blockers are shown here and can be retried after resolution.
                </Text>
                <Pressable
                  style={[styles.dangerButton, (busyAction !== null || busyStatus !== null) && styles.disabledButton]}
                  onPress={processDeletion}
                  disabled={busyAction !== null || busyStatus !== null}
                >
                  {busyAction === "delete" ? <ActivityIndicator color="#fff" /> : <Text style={styles.dangerButtonText}>{ticket.accountDeletionJob?.status === "blocked" || ticket.accountDeletionJob?.status === "failed" ? "Retry Account Deletion" : "Process Account Deletion"}</Text>}
                </Pressable>
              </View>
            ) : null}

            <View style={styles.actionRow}>
              {ticket.status !== "in_review" ? (
                <Pressable style={styles.secondaryButton} onPress={() => updateStatus("in_review")} disabled={busyStatus !== null}>
                  {busyStatus === "in_review" ? <ActivityIndicator color={COLORS.text} /> : <Text style={styles.secondaryButtonText}>Mark In Review</Text>}
                </Pressable>
              ) : null}
              {ticket.status !== "resolved" ? (
                <Pressable style={styles.primaryButton} onPress={() => updateStatus("resolved")} disabled={busyStatus !== null}>
                  {busyStatus === "resolved" ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Mark Resolved</Text>}
                </Pressable>
              ) : null}
              {ticket.status !== "open" ? (
                <Pressable style={styles.secondaryButton} onPress={() => updateStatus("open")} disabled={busyStatus !== null}>
                  {busyStatus === "open" ? <ActivityIndicator color={COLORS.text} /> : <Text style={styles.secondaryButtonText}>Reopen</Text>}
                </Pressable>
              ) : null}
            </View>
          </View> : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.backgroundDark },
  loaderWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: SPACING.xl },
  emptyTitle: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 18, textAlign: "center" },
  emptyText: { color: COLORS.textSecondary, fontFamily: FONTS.martelRegular, fontSize: 13, lineHeight: 20 },
  content: { paddingBottom: SPACING.xxl, gap: SPACING.md },
  card: { backgroundColor: COLORS.cardDark, borderRadius: RADII.xl, borderWidth: 1, borderColor: COLORS.cardBorder, padding: SPACING.lg, gap: SPACING.sm },
  rowBetween: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: SPACING.md },
  titleWrap: { flex: 1, minWidth: 0 },
  reference: { color: COLORS.accent, fontFamily: FONTS.interSemiBold, fontSize: 12 },
  issueSummary: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 18, lineHeight: 24, marginTop: 4 },
  statusPill: { paddingHorizontal: SPACING.sm, paddingVertical: 6, borderRadius: RADII.pill, borderWidth: 1, borderColor: COLORS.overlayMedium, backgroundColor: COLORS.overlayLight },
  statusText: { color: COLORS.text, fontFamily: FONTS.interSemiBold, fontSize: 11 },
  sectionTitle: { color: COLORS.text, fontFamily: FONTS.heading, fontSize: 16 },
  helperText: { color: COLORS.textSecondary, fontFamily: FONTS.martelRegular, fontSize: 13, lineHeight: 20 },
  liveUpdateWarning: { color: COLORS.warning, fontFamily: FONTS.interMedium, fontSize: 12, lineHeight: 18 },
  messageRow: { gap: 4, paddingVertical: SPACING.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.cardBorder },
  messageRole: { color: COLORS.accent, fontFamily: FONTS.interSemiBold, fontSize: 12 },
  messageText: { color: COLORS.text, fontFamily: FONTS.martelRegular, fontSize: 14, lineHeight: 22 },
  metadataBlock: { gap: 6, marginTop: SPACING.sm },
  metadataItem: { borderWidth: 1, borderColor: COLORS.cardBorder, borderRadius: RADII.lg, backgroundColor: COLORS.overlayLight, padding: SPACING.md, gap: 4 },
  contextLabel: { color: COLORS.text, fontFamily: FONTS.interSemiBold, fontSize: 13 },
  metadataText: { color: COLORS.textSecondary, fontFamily: FONTS.martelRegular, fontSize: 13, lineHeight: 20 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm, marginTop: SPACING.sm },
  inputGroup: { gap: SPACING.sm, marginTop: SPACING.md },
  textArea: {
    minHeight: 96,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    backgroundColor: COLORS.overlayLight,
    color: COLORS.text,
    fontFamily: FONTS.body,
    fontSize: 14,
    padding: SPACING.md,
    textAlignVertical: "top",
  },
  primaryButton: { minHeight: 44, minWidth: 124, paddingHorizontal: SPACING.lg, borderRadius: RADII.lg, backgroundColor: COLORS.accent, alignItems: "center", justifyContent: "center" },
  primaryButtonText: { color: "#fff", fontFamily: FONTS.interSemiBold, fontSize: 14 },
  secondaryButton: { minHeight: 44, minWidth: 124, paddingHorizontal: SPACING.lg, borderRadius: RADII.lg, borderWidth: 1, borderColor: COLORS.cardBorder, backgroundColor: COLORS.overlayLight, alignItems: "center", justifyContent: "center" },
  secondaryButtonText: { color: COLORS.text, fontFamily: FONTS.interSemiBold, fontSize: 14 },
  disabledButton: { opacity: 0.45 },
  dangerButton: { minHeight: 44, paddingHorizontal: SPACING.lg, borderRadius: RADII.lg, backgroundColor: COLORS.error, alignItems: "center", justifyContent: "center" },
  dangerButtonText: { color: "#fff", fontFamily: FONTS.interSemiBold, fontSize: 14 },
});
