export const MATCHMAKING_SKILL_TIERS = [
  "Beginner",
  "Casual",
  "Intermediate",
  "Advanced",
  "Pro",
  "Elite",
] as const;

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
