import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

export const hasPayFastSubmissionAuditEvents = internalQuery({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const evidence = await Promise.all([
      ctx.db.query("paymentEvents").withIndex("by_kind_and_createdAt", (q) =>
        q.eq("kind", "payfast_token_request_claimed")).first(),
      ctx.db.query("paymentEvents").withIndex("by_kind_and_createdAt", (q) =>
        q.eq("kind", "payfast_token_issued")).first(),
      ctx.db.query("paymentEvents").withIndex("by_kind_and_createdAt", (q) =>
        q.eq("kind", "payfast_token_issued_withheld_for_review")).first(),
      ctx.db.query("paymentEvents").withIndex("by_kind_and_createdAt", (q) =>
        q.eq("kind", "payfast_token_outcome_unknown")).first(),
    ]);
    return evidence.some(Boolean);
  },
});

export const hasPayFastSubmissionAuditEventsReference = makeFunctionReference<"query", Record<string, never>, boolean>(
  "payfastSubmissionEvidence:hasPayFastSubmissionAuditEvents",
) as unknown as FunctionReference<"query", "internal", Record<string, never>, boolean>;
