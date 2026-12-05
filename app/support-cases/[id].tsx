import React, { useState } from "react";
import { ActivityIndicator, Image, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import Screen from "../../src/components/Screen";
import AppHeader from "../../src/components/AppHeader";
import { AppButton } from "../../src/components/AppPrimitives";
import { useToast } from "../../src/hooks/useToast";
import { COLORS, SPACING } from "../../src/theme";
import { uploadBookingSupportEvidence } from "../../src/services/convex/storageService";

export default function BookingSupportCaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const [message, setMessage] = useState("");
  const [sendingInformation, setSendingInformation] = useState(false);
  const [addingEvidence, setAddingEvidence] = useState(false);
  const caseId = String(id || "") as Id<"supportTickets">;
  const item = useQuery(api.support.getMyBookingSupportCase, id ? { ticketId: caseId } : "skip");
  const addInformation = useMutation(api.support.addBookingSupportInformation);
  const addEvidence = async () => {
    if (!item || item.evidence.length >= 3 || addingEvidence) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      showToast({ title: "Photo access needed", message: "Allow photo library access to attach optional evidence.", type: "warning" });
      return;
    }
    const selection = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 3 - item.evidence.length, quality: 0.8 });
    if (selection.canceled) return;
    setAddingEvidence(true);
    let added = 0;
    let failed = false;
    try {
      for (const asset of selection.assets) {
        const mimeType = String(asset.mimeType || "").toLowerCase();
        if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)
          || !asset.width || !asset.height || asset.width > 4096 || asset.height > 4096 || asset.width * asset.height > 16_777_216) {
          failed = true;
          continue;
        }
        const response = await fetch(asset.uri);
        const blob = await response.blob();
        if (!response.ok || blob.size <= 0 || blob.size > 5 * 1024 * 1024) {
          failed = true;
          continue;
        }
        await uploadBookingSupportEvidence({ ticketId: caseId, uri: asset.uri, mimeType, size: blob.size });
        added += 1;
      }
      showToast({ title: added ? "Evidence added" : "No images added", message: failed ? "Some images could not be attached. You can retry with a supported image." : `${added} image${added === 1 ? "" : "s"} added to the case.`, type: failed ? "warning" : added ? "success" : "error" });
    } catch (error: any) {
      showToast({ title: "Image upload failed", message: error?.message || "You can retry from this case.", type: "error" });
    } finally { setAddingEvidence(false); }
  };
  const submit = async () => {
    if (sendingInformation || !message.trim()) return;
    setSendingInformation(true);
    try { await addInformation({ ticketId: caseId, message }); setMessage(""); showToast({ title: "Added", message: "Your information was added to the case.", type: "success" }); }
    catch (error: any) { showToast({ title: "Unable to add information", message: error?.message || "Please try again.", type: "error" }); }
    finally { setSendingInformation(false); }
  };
  return <Screen>
    <AppHeader title="Support Case" onBack={() => router.back()} />
    {item === undefined ? <ActivityIndicator color={COLORS.accent} /> : !item ? <Text style={{ color: COLORS.textSecondary, padding: SPACING.lg }}>Support case not found.</Text> : <ScrollView contentContainerStyle={{ padding: SPACING.lg, gap: 14 }}>
      <View style={{ padding: 16, borderRadius: 16, backgroundColor: COLORS.surface }}>
        <Text style={{ color: COLORS.text, fontWeight: "700" }}>{item.reference} · {String(item.status).replaceAll("_", " ")}</Text>
        <Text style={{ color: COLORS.textSecondary, marginTop: 8 }}>{item.issueSummary}</Text>
      </View>
      {item.events.map((event: any, index: number) => <View key={`${event.createdAt}-${index}`} style={{ padding: 14, borderRadius: 14, backgroundColor: COLORS.surface }}>
        <Text style={{ color: COLORS.textSecondary, fontSize: 12 }}>{event.eventType.replaceAll("_", " ")}</Text>
        <Text style={{ color: COLORS.text, marginTop: 5 }}>{event.message}</Text>
      </View>)}
      <View style={{ padding: 16, borderRadius: 16, backgroundColor: COLORS.surface, gap: 10 }}>
        <Text style={{ color: COLORS.text, fontWeight: "700" }}>Supporting images</Text>
        <Text style={{ color: COLORS.textSecondary }}>Only you and authorized Matchhai Super Admins can view these images.</Text>
        {item.evidence.map((file: any, index: number) => <View key={`${file.createdAt}-${index}`} style={{ gap: 6 }}>
          {file.url ? <Image source={{ uri: file.url }} resizeMode="contain" style={{ width: "100%", height: 220, borderRadius: 12, backgroundColor: COLORS.backgroundDark }} /> : <Text style={{ color: COLORS.textSecondary }}>Image removed after the case retention period. Case metadata remains available.</Text>}
          <Text style={{ color: COLORS.textSecondary, fontSize: 12 }}>{file.width} × {file.height} · {(file.size / (1024 * 1024)).toFixed(1)} MB</Text>
        </View>)}
        {item.evidence.length < 3 ? <AppButton variant="secondary" size="lg" onPress={addEvidence} disabled={addingEvidence} loading={addingEvidence}>Add Photos or Screenshots</AppButton> : null}
      </View>
      <TextInput value={message} onChangeText={setMessage} editable={!sendingInformation} multiline maxLength={2000} placeholder="Add information to your case" placeholderTextColor={COLORS.textSecondary} style={{ minHeight: 100, color: COLORS.text, backgroundColor: COLORS.surface, borderRadius: 14, padding: 14, textAlignVertical: "top" }} />
      <AppButton variant="primary" size="lg" onPress={submit} disabled={!message.trim() || sendingInformation} loading={sendingInformation}>Add information</AppButton>
    </ScrollView>}
  </Screen>;
}
