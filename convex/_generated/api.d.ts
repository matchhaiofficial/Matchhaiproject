/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accountDeletion from "../accountDeletion.js";
import type * as accountStatusPolicy from "../accountStatusPolicy.js";
import type * as admin from "../admin.js";
import type * as adminKycPolicy from "../adminKycPolicy.js";
import type * as appLinks from "../appLinks.js";
import type * as auth from "../auth.js";
import type * as authz from "../authz.js";
import type * as bookingConflicts from "../bookingConflicts.js";
import type * as bookingSupportEvidenceValidation from "../bookingSupportEvidenceValidation.js";
import type * as bookingSupportRetention from "../bookingSupportRetention.js";
import type * as bookings from "../bookings.js";
import type * as branchOperatingHours from "../branchOperatingHours.js";
import type * as chat from "../chat.js";
import type * as chatAuth from "../chatAuth.js";
import type * as chatIdentity from "../chatIdentity.js";
import type * as chatListHelpers from "../chatListHelpers.js";
import type * as crons from "../crons.js";
import type * as dashboard from "../dashboard.js";
import type * as demoSeed from "../demoSeed.js";
import type * as devCleanup from "../devCleanup.js";
import type * as devQa from "../devQa.js";
import type * as devReset from "../devReset.js";
import type * as devTeamSeed from "../devTeamSeed.js";
import type * as diditCallback from "../diditCallback.js";
import type * as discover from "../discover.js";
import type * as easypaisa from "../easypaisa.js";
import type * as easypaisaCheckoutPurpose from "../easypaisaCheckoutPurpose.js";
import type * as easypaisaConfig from "../easypaisaConfig.js";
import type * as easypaisaEvidence from "../easypaisaEvidence.js";
import type * as easypaisaNode from "../easypaisaNode.js";
import type * as easypaisaRest from "../easypaisaRest.js";
import type * as externalApis from "../externalApis.js";
import type * as founderLocalQaSeed from "../founderLocalQaSeed.js";
import type * as friendChat from "../friendChat.js";
import type * as fullDataReset from "../fullDataReset.js";
import type * as gameAvailabilityPolicy from "../gameAvailabilityPolicy.js";
import type * as http from "../http.js";
import type * as karachiDateTime from "../karachiDateTime.js";
import type * as kyc from "../kyc.js";
import type * as kycGate from "../kycGate.js";
import type * as kycNotifications from "../kycNotifications.js";
import type * as legacyCompatibility from "../legacyCompatibility.js";
import type * as legacyPaymentFunding from "../legacyPaymentFunding.js";
import type * as maintenanceDue from "../maintenanceDue.js";
import type * as matchmakingEligibility from "../matchmakingEligibility.js";
import type * as matchroomBroadcast from "../matchroomBroadcast.js";
import type * as matchroomCaptain from "../matchroomCaptain.js";
import type * as matchroomLifecycle from "../matchroomLifecycle.js";
import type * as matchroomMembers from "../matchroomMembers.js";
import type * as matchroomPricing from "../matchroomPricing.js";
import type * as matchrooms from "../matchrooms.js";
import type * as migrations from "../migrations.js";
import type * as notifications from "../notifications.js";
import type * as payfastBrowser from "../payfastBrowser.js";
import type * as payfastCheckoutConfiguration from "../payfastCheckoutConfiguration.js";
import type * as payfastHostedToken from "../payfastHostedToken.js";
import type * as payfastIpn from "../payfastIpn.js";
import type * as payfastIpnVerifier from "../payfastIpnVerifier.js";
import type * as payfastOrderDate from "../payfastOrderDate.js";
import type * as payfastPilot from "../payfastPilot.js";
import type * as payfastSandboxMerchant from "../payfastSandboxMerchant.js";
import type * as payfastSubmissionEvidence from "../payfastSubmissionEvidence.js";
import type * as payfastTokenAction from "../payfastTokenAction.js";
import type * as paymentDiagnosticProjection from "../paymentDiagnosticProjection.js";
import type * as paymentModel from "../paymentModel.js";
import type * as payments from "../payments.js";
import type * as permanentDevSeed from "../permanentDevSeed.js";
import type * as phoneOtp from "../phoneOtp.js";
import type * as posthog from "../posthog.js";
import type * as presence from "../presence.js";
import type * as productionAcceptanceZones from "../productionAcceptanceZones.js";
import type * as protectedDataReset from "../protectedDataReset.js";
import type * as psnTokenCache from "../psnTokenCache.js";
import type * as pushDeliveryPolicy from "../pushDeliveryPolicy.js";
import type * as pushNotifications from "../pushNotifications.js";
import type * as pushNotificationsActions from "../pushNotificationsActions.js";
import type * as qaControlSeed from "../qaControlSeed.js";
import type * as qaStatefulIdentity from "../qaStatefulIdentity.js";
import type * as qaStatefulSeed from "../qaStatefulSeed.js";
import type * as qaVerificationPolicy from "../qaVerificationPolicy.js";
import type * as ratingEngine from "../ratingEngine.js";
import type * as registrationPhone from "../registrationPhone.js";
import type * as reports from "../reports.js";
import type * as resourceCapacity from "../resourceCapacity.js";
import type * as revenueAccounting from "../revenueAccounting.js";
import type * as revenueReconciliation from "../revenueReconciliation.js";
import type * as runtimeEnv from "../runtimeEnv.js";
import type * as scheduleIndexMigration from "../scheduleIndexMigration.js";
import type * as schedulingSafety from "../schedulingSafety.js";
import type * as social from "../social.js";
import type * as storage from "../storage.js";
import type * as superAdminAccess from "../superAdminAccess.js";
import type * as superAdminAudit from "../superAdminAudit.js";
import type * as support from "../support.js";
import type * as supportEmail from "../supportEmail.js";
import type * as supportKnowledge from "../supportKnowledge.js";
import type * as teamChallengeChat from "../teamChallengeChat.js";
import type * as teamChallenges from "../teamChallenges.js";
import type * as teamChat from "../teamChat.js";
import type * as teams from "../teams.js";
import type * as timing from "../timing.js";
import type * as userBlockPolicy from "../userBlockPolicy.js";
import type * as userVisibility from "../userVisibility.js";
import type * as users from "../users.js";
import type * as wallet from "../wallet.js";
import type * as walletMoney from "../walletMoney.js";
import type * as withdrawalNotifications from "../withdrawalNotifications.js";
import type * as zoneAdminBooking from "../zoneAdminBooking.js";
import type * as zoneAdminResources from "../zoneAdminResources.js";
import type * as zoneAudit from "../zoneAudit.js";
import type * as zoneBranchMigration from "../zoneBranchMigration.js";
import type * as zonePilot from "../zonePilot.js";
import type * as zoneWallet from "../zoneWallet.js";
import type * as zoneWithdrawals from "../zoneWithdrawals.js";
import type * as zones from "../zones.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accountDeletion: typeof accountDeletion;
  accountStatusPolicy: typeof accountStatusPolicy;
  admin: typeof admin;
  adminKycPolicy: typeof adminKycPolicy;
  appLinks: typeof appLinks;
  auth: typeof auth;
  authz: typeof authz;
  bookingConflicts: typeof bookingConflicts;
  bookingSupportEvidenceValidation: typeof bookingSupportEvidenceValidation;
  bookingSupportRetention: typeof bookingSupportRetention;
  bookings: typeof bookings;
  branchOperatingHours: typeof branchOperatingHours;
  chat: typeof chat;
  chatAuth: typeof chatAuth;
  chatIdentity: typeof chatIdentity;
  chatListHelpers: typeof chatListHelpers;
  crons: typeof crons;
  dashboard: typeof dashboard;
  demoSeed: typeof demoSeed;
  devCleanup: typeof devCleanup;
  devQa: typeof devQa;
  devReset: typeof devReset;
  devTeamSeed: typeof devTeamSeed;
  diditCallback: typeof diditCallback;
  discover: typeof discover;
  easypaisa: typeof easypaisa;
  easypaisaCheckoutPurpose: typeof easypaisaCheckoutPurpose;
  easypaisaConfig: typeof easypaisaConfig;
  easypaisaEvidence: typeof easypaisaEvidence;
  easypaisaNode: typeof easypaisaNode;
  easypaisaRest: typeof easypaisaRest;
  externalApis: typeof externalApis;
  founderLocalQaSeed: typeof founderLocalQaSeed;
  friendChat: typeof friendChat;
  fullDataReset: typeof fullDataReset;
  gameAvailabilityPolicy: typeof gameAvailabilityPolicy;
  http: typeof http;
  karachiDateTime: typeof karachiDateTime;
  kyc: typeof kyc;
  kycGate: typeof kycGate;
  kycNotifications: typeof kycNotifications;
  legacyCompatibility: typeof legacyCompatibility;
  legacyPaymentFunding: typeof legacyPaymentFunding;
  maintenanceDue: typeof maintenanceDue;
  matchmakingEligibility: typeof matchmakingEligibility;
  matchroomBroadcast: typeof matchroomBroadcast;
  matchroomCaptain: typeof matchroomCaptain;
  matchroomLifecycle: typeof matchroomLifecycle;
  matchroomMembers: typeof matchroomMembers;
  matchroomPricing: typeof matchroomPricing;
  matchrooms: typeof matchrooms;
  migrations: typeof migrations;
  notifications: typeof notifications;
  payfastBrowser: typeof payfastBrowser;
  payfastCheckoutConfiguration: typeof payfastCheckoutConfiguration;
  payfastHostedToken: typeof payfastHostedToken;
  payfastIpn: typeof payfastIpn;
  payfastIpnVerifier: typeof payfastIpnVerifier;
  payfastOrderDate: typeof payfastOrderDate;
  payfastPilot: typeof payfastPilot;
  payfastSandboxMerchant: typeof payfastSandboxMerchant;
  payfastSubmissionEvidence: typeof payfastSubmissionEvidence;
  payfastTokenAction: typeof payfastTokenAction;
  paymentDiagnosticProjection: typeof paymentDiagnosticProjection;
  paymentModel: typeof paymentModel;
  payments: typeof payments;
  permanentDevSeed: typeof permanentDevSeed;
  phoneOtp: typeof phoneOtp;
  posthog: typeof posthog;
  presence: typeof presence;
  productionAcceptanceZones: typeof productionAcceptanceZones;
  protectedDataReset: typeof protectedDataReset;
  psnTokenCache: typeof psnTokenCache;
  pushDeliveryPolicy: typeof pushDeliveryPolicy;
  pushNotifications: typeof pushNotifications;
  pushNotificationsActions: typeof pushNotificationsActions;
  qaControlSeed: typeof qaControlSeed;
  qaStatefulIdentity: typeof qaStatefulIdentity;
  qaStatefulSeed: typeof qaStatefulSeed;
  qaVerificationPolicy: typeof qaVerificationPolicy;
  ratingEngine: typeof ratingEngine;
  registrationPhone: typeof registrationPhone;
  reports: typeof reports;
  resourceCapacity: typeof resourceCapacity;
  revenueAccounting: typeof revenueAccounting;
  revenueReconciliation: typeof revenueReconciliation;
  runtimeEnv: typeof runtimeEnv;
  scheduleIndexMigration: typeof scheduleIndexMigration;
  schedulingSafety: typeof schedulingSafety;
  social: typeof social;
  storage: typeof storage;
  superAdminAccess: typeof superAdminAccess;
  superAdminAudit: typeof superAdminAudit;
  support: typeof support;
  supportEmail: typeof supportEmail;
  supportKnowledge: typeof supportKnowledge;
  teamChallengeChat: typeof teamChallengeChat;
  teamChallenges: typeof teamChallenges;
  teamChat: typeof teamChat;
  teams: typeof teams;
  timing: typeof timing;
  userBlockPolicy: typeof userBlockPolicy;
  userVisibility: typeof userVisibility;
  users: typeof users;
  wallet: typeof wallet;
  walletMoney: typeof walletMoney;
  withdrawalNotifications: typeof withdrawalNotifications;
  zoneAdminBooking: typeof zoneAdminBooking;
  zoneAdminResources: typeof zoneAdminResources;
  zoneAudit: typeof zoneAudit;
  zoneBranchMigration: typeof zoneBranchMigration;
  zonePilot: typeof zonePilot;
  zoneWallet: typeof zoneWallet;
  zoneWithdrawals: typeof zoneWithdrawals;
  zones: typeof zones;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
  migrations: import("@convex-dev/migrations/_generated/component.js").ComponentApi<"migrations">;
};
