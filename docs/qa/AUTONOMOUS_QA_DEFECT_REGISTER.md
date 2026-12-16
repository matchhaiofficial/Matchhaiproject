# Autonomous QA Defect Register

**Updated:** 2026-12-17

| ID | Defect / issue | Status | Evidence / next step |
|---|---|---|---|
| QA-REG-OTP-01 | Registration OTP reported temporary unavailable | Root cause identified; provider-blocked | One authorized VeevoTech request returned LOW_BALANCE. App request and selected Mobilink route reached provider. Founder must replenish balance and confirm sender authorization before another send. |
| QA-MR-HOURS-01 | Matchroom create rejected venue operating hours as invalid | Source fix verified | Branch-hours helper, seeded schedule, and editor tests pass. Live production retest waits for an identified venue branch; production DB was empty. |
| QA-PF-DEPLOY-01 | PayFast sandbox tests targeted obsolete Convex host | Fixed | Candidate guards and fixtures now use the active isolated hip-newt-300 deployment. Production PayFast gates remain off. |
| QA-SUPPORT-IDX-01 | Support case query used an index name absent from schema | Fixed | Query now uses the schema’s exact index identifier; support regression coverage passes. |
| QA-DIDIT-ROUTE-01 | Standalone QA app had a different scheme from fixed Didit callback | Fixed in candidate | Server accepts only configured schemes; production allows matchhai and matchhai-qa. Seven callback tests pass. |
| QA-ADMIN-ID-01 | Production Super Admin env pointed at demo QA identity | Fixed | Both production email settings now use documented ovais@matchhai.com; public store profile untouched. |
| QA-PROD-DEPLOY-01 | Permanent production deployment had zero functions | Pending authorized deploy | Convex dry-run selected and validated graceful-ant-859; deployment is the next step after final typecheck. |
| QA-APK-PROD-01 | Existing QA APK targets development | Pending | New internal EAS profile targets graceful-ant-859; final signed APK build and bundle inspection pending deployment. |
| QA-PROVIDERS-01 | Other provider credentials not live-verified | Open / bounded | Didit session, Resend send, gaming API calls, and push were not initiated. Verify read-only provider auth where available after deployment. |
