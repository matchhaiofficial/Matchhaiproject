function callbackScheme(value: string) {
  const match = String(value || "").trim().match(/^([a-z][a-z0-9+.-]*):\/\//i);
  return match?.[1].toLowerCase() || "";
}

export function resolveDiditCallbackUrl(input: {
  configuredCallbackUrl: string;
  defaultAppScheme: string;
  allowedCallbackSchemes?: string;
  requestedCallbackScheme?: string;
}) {
  const defaultScheme = String(input.defaultAppScheme || "matchhai").trim().toLowerCase();
  const configuredCallbackUrl = String(input.configuredCallbackUrl || "").trim();
  const configuredScheme = callbackScheme(configuredCallbackUrl);
  const allowedSchemes = new Set([
    defaultScheme,
    configuredScheme,
    ...String(input.allowedCallbackSchemes || "")
      .split(/[,\s]+/)
      .map((scheme) => scheme.trim().toLowerCase())
      .filter(Boolean),
  ]);
  const requested = String(input.requestedCallbackScheme || "").trim().toLowerCase();

  if (!requested) {
    return configuredCallbackUrl.includes("/auth/verification-required")
      ? defaultScheme + "://"
      : configuredCallbackUrl;
  }
  if (!/^[a-z][a-z0-9+.-]*$/.test(requested) || !allowedSchemes.has(requested)) {
    throw new Error("Didit callback scheme is unavailable.");
  }
  return requested + "://";
}
