export function removePricingRuleFromList<T extends { id: string }>(rules: T[], ruleId: string): T[] {
  return rules.filter((rule) => rule.id !== ruleId);
}
