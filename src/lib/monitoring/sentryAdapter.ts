/**
 * Provider-agnostic Sentry adapter.
 *
 * This module exposes the shape the monitoring core expects without eagerly
 * loading `@sentry/react-native`. Native builds include the SDK and Expo plugin;
 * runtime reporting remains disabled until a DSN is configured.
 *
 * Behaviour:
 *  - The SDK and Expo config plugin are part of native builds. Reporting stays
 *    disabled without a DSN.
 *  - The native module is loaded lazily so tests and non-native runtimes safely
 *    use Logger.
 *
 * Nothing in here imports Sentry at module load time, so the bundle stays
 * clean and the app never crashes when the SDK is absent.
 */

import { hashId, redact } from "./redact";
import type { MonitorContext, MonitorLevel, MonitorUser } from "./types";

export interface MonitoringAdapter {
  readonly name: string;
  captureException(error: unknown, context?: MonitorContext): void;
  captureMessage(message: string, level: MonitorLevel, context?: MonitorContext): void;
  addBreadcrumb(breadcrumb: {
    category: string;
    message: string;
    level: MonitorLevel;
    data?: Record<string, unknown>;
  }): void;
  setUser(user: MonitorUser | null): void;
}

type SentryConfig = {
  dsn: string;
  environment: string;
  /** 0..1 sample rate for traces; conservative default. */
  tracesSampleRate?: number;
};

function scrubSentryText(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]")
    .replace(/(?:\+?92[\s-]?|0)?3[0-9]{2}[\s-]?[0-9]{3}[\s-]?[0-9]{4}/g, "[redacted-phone]")
    .replace(/\b\d{5}[-\s]?\d{7}[-\s]?\d\b/g, "[redacted-cnic]")
    .replace(/\b(?:\d[ -]?){13,19}\b/g, "[redacted-card]")
    .replace(/\b(otp|pin|password|token|secret|authorization)\s*[:=]\s*(?:bearer\s+)?[^\s,;]+/gi, "$1=[redacted]")
    .replace(/\bbearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redacted]")
    .slice(0, 256);
}

function scrubSentryValue(value: unknown, depth = 0): unknown {
  if (depth > 8 || value == null || typeof value !== "object") return scrubSentryText(value);
  if (Array.isArray(value)) return value.slice(0, 25).map((item) => scrubSentryValue(item, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 40).map(([key, item]) => [key, scrubSentryValue(item, depth + 1)]));
}

/**
 * Attempt to construct a Sentry-backed adapter. Returns `null` when the SDK is
 * not installed or initialisation fails — callers MUST handle null.
 */
export function createSentryAdapter(config: SentryConfig): MonitoringAdapter | null {
  let Sentry: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
    Sentry = require("@sentry/react-native");
  } catch {
    // Package not installed — opt-in. Caller falls back to Logger.
    return null;
  }

  if (!Sentry || typeof Sentry.init !== "function") {
    return null;
  }

  try {
    Sentry.init({
      dsn: config.dsn,
      environment: config.environment,
      tracesSampleRate: config.tracesSampleRate ?? 0.1,
      // We do our own redaction before anything reaches Sentry; disable
      // automatic PII collection as defence in depth.
      sendDefaultPii: false,
      beforeSend(event: any) {
        if (event.message) event.message = scrubSentryText(event.message);
        for (const exception of event.exception?.values ?? []) {
          if (exception.value) exception.value = scrubSentryText(exception.value);
        }
        // Request URLs and payloads can contain private identifiers or tokens.
        delete event.request;
        for (const key of ["extra", "contexts", "tags", "breadcrumbs"]) {
          if (event[key]) event[key] = scrubSentryValue(redact(event[key]));
        }
        return event;
      },
      beforeBreadcrumb(breadcrumb: unknown) {
        return scrubSentryValue(redact(breadcrumb)) as any;
      },
    });
  } catch {
    return null;
  }

  const toSentryLevel = (level: MonitorLevel): string => {
    switch (level) {
      case "fatal":
        return "fatal";
      case "error":
        return "error";
      case "warning":
        return "warning";
      case "debug":
        return "debug";
      case "info":
      default:
        return "info";
    }
  };

  return {
    name: "sentry",
    captureException(error, context) {
      try {
        Sentry.captureException(error, context ? { extra: context } : undefined);
      } catch {
        /* never throw from monitoring */
      }
    },
    captureMessage(message, level, context) {
      try {
        Sentry.captureMessage(message, {
          level: toSentryLevel(level),
          extra: context,
        });
      } catch {
        /* noop */
      }
    },
    addBreadcrumb(breadcrumb) {
      try {
        Sentry.addBreadcrumb({
          category: breadcrumb.category,
          message: breadcrumb.message,
          level: toSentryLevel(breadcrumb.level),
          data: breadcrumb.data,
        });
      } catch {
        /* noop */
      }
    },
    setUser(user) {
      try {
        Sentry.setUser(user ? { id: hashId(user.id) } : null);
      } catch {
        /* noop */
      }
    },
  };
}
