import { isAutoJoinEligible } from "../../convex/matchmakingEligibility";

describe("approved matchmaking auto-join rule", () => {
  it("accepts a 10 point inclusive rating difference and an adjacent tier", () => {
    expect(isAutoJoinEligible({ requesterTier: "Casual", requesterRating: 45, lobbyAverageRating: 35 })).toBe(true);
    expect(isAutoJoinEligible({ requesterTier: "Beginner", requesterRating: 35, lobbyAverageRating: 45 })).toBe(true);
  });

  it("requires both conditions and sends an unknown tier to approval", () => {
    expect(isAutoJoinEligible({ requesterTier: "Advanced", requesterRating: 45, lobbyAverageRating: 35 })).toBe(false);
    expect(isAutoJoinEligible({ requesterTier: "Casual", requesterRating: 45.01, lobbyAverageRating: 35 })).toBe(false);
    expect(isAutoJoinEligible({ requesterTier: undefined, requesterRating: 35, lobbyAverageRating: 35 })).toBe(false);
  });

  it("derives the lobby tier from the live average across tier boundaries", () => {
    expect(isAutoJoinEligible({ requesterTier: "Intermediate", requesterRating: 51, lobbyAverageRating: 50 })).toBe(true);
    expect(isAutoJoinEligible({ requesterTier: "Pro", requesterRating: 50.99, lobbyAverageRating: 50 })).toBe(false);
  });
});
