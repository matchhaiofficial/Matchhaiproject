export const MATCHMAKING_SKILL_TIERS = [
  "Beginner",
  "Casual",
  "Intermediate",
  "Advanced",
  "Pro",
  "Elite",
] as const;

function normalizeSkillGameKey(value?: string | null): string | null {
  const normalized = String(value || "").trim().toLowerCase().replace(/\s+/g, "");
  switch (normalized) {
    case "cs2": return "cs2";
    case "cs16": case "cs1.6": case "counterstrike1.6": return "cs16";
    case "valorant": return "valorant";
    case "fc25": case "fc26": return "fc26";
    case "tekken8": case "tekken": return "tekken8";
    case "futsal": return "futsal";
    case "cricket": case "indoorcricket": case "indoor_cricket": return "indoor_cricket";
    case "padel": return "padel";
    case "pickleball": return "pickleball";
    default: return normalized || null;
  }
}

export function getSkillScoreForGame(user: any, game?: string | null) {
  const gameKey = normalizeSkillGameKey(game);
  const scores = user?.skillScores || {};
  if (!gameKey) return null;
  if (gameKey === "tekken8") return scores.tekken8 || scores.tekken || null;
  if (gameKey === "fc26") return scores.fc26 || scores.fc25 || null;
  if (gameKey === "indoor_cricket") return scores.indoor_cricket || scores.cricket || null;
  return scores[gameKey] || null;
}

export function isGameEnabledForUser(user: any, game?: string | null) {
  switch (normalizeSkillGameKey(game)) {
    case "cs2": return user?.playsCs2 === true;
    case "cs16": return user?.playsCs16 === true;
    case "valorant": return user?.playsValorant === true;
    case "fc25": case "fc26": return user?.playsFc === true;
    case "tekken8": return user?.playsTekken === true;
    case "futsal": return user?.playsFutsal === true;
    case "indoor_cricket": return user?.playsIndoorCricket === true;
    case "padel": return user?.playsPadel === true;
    case "pickleball": return user?.playsPickleball === true;
    default: return true;
  }
}

export function isAutoJoinEligible(input: {
  requesterTier: string | null | undefined;
  lobbyAverageRating: number;
  requesterRating: number;
  maxRatingDifference?: number;
}): boolean {
  const { requesterTier, lobbyAverageRating, requesterRating } = input;
  const maxRatingDifference = input.maxRatingDifference ?? 10;
  const lobbyTier = lobbyAverageRating <= 30 ? "Beginner"
    : lobbyAverageRating <= 50 ? "Casual"
    : lobbyAverageRating <= 70 ? "Intermediate"
    : lobbyAverageRating <= 85 ? "Advanced"
    : lobbyAverageRating <= 95 ? "Pro" : "Elite";
  const requesterTierIndex = MATCHMAKING_SKILL_TIERS.indexOf(requesterTier as typeof MATCHMAKING_SKILL_TIERS[number]);
  const lobbyTierIndex = MATCHMAKING_SKILL_TIERS.indexOf(lobbyTier);
  return Number.isFinite(requesterRating)
    && Number.isFinite(lobbyAverageRating)
    && Math.abs(requesterRating - lobbyAverageRating) <= maxRatingDifference
    && requesterTierIndex >= 0
    && Math.abs(requesterTierIndex - lobbyTierIndex) <= 1;
}
