function isRoomMember(room: any, uid: string) {
  return (Array.isArray(room.playerUids) && room.playerUids.map(String).includes(uid))
    || (Array.isArray(room.players) && room.players.some((player: any) => String(player?.uid || "") === uid));
}

function slotMemberUid(slot: any) {
  return String(slot?.uid || slot?.user?.uid || "").trim();
}

/**
 * Explicit Team A assignments are authoritative. Legacy rooms without an
 * assignment may infer the host only when Team A membership is not represented
 * by slots and the host is still in the room. An explicit empty Team A slot
 * list means there is no operational Team A captain.
 */
export function getTeamACaptainUid(room: any): string {
  if (room?.captainUidA) return String(room.captainUidA);
  const hostUid = String(room?.hostUid || "");
  if (!hostUid || !isRoomMember(room, hostUid)) return "";
  if (Array.isArray(room.slotsA)) {
    return room.slotsA.some((slot: any) => slotMemberUid(slot) === hostUid && slot.status !== "open") ? hostUid : "";
  }
  const host = (room.players || []).find((player: any) => String(player?.uid || "") === hostUid);
  const side = String(host?.team || host?.side || "").toUpperCase();
  return side === "B" || side === "TEAM B" ? "" : hostUid;
}
