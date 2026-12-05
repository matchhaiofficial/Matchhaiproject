# PayFast provider documentation review

**Review date:** 2026-11-27 (Asia/Karachi)
**Workspace/branch:** `D:\matchhai_payfast` / `feature/payfast-gateway-migration`
**Classification:** Evidence review only. Provider attachments were not executed or uploaded. The folder remains untracked and unchanged.

## Executive finding

The seven files in `docs/payfast-documentation/` were all readable by text extraction. The 2024 Merchant Integration Guide v2.3 documents PayFast hosted web checkout: sandbox access-token issuance, form-post redirection, and a GET notification/hash. It is not a complete contract for the approved native Matchhai interface or for dedicated Raast APIs. The two sanitized emails confirm an initial commercial method scope and that sandbox credentials/test instruments were issued; they do not prove direct API entitlement, individual method permissions, or successful UAT.

No supplied document describes the separate legacy direct Easypaisa IPN contract. Therefore no M01 source change is supported. Existing M02 synthetic/core and M03 native mock top-up code was inspected; no independent source gap was established. No application source change was made. M04 readiness is partial at the product/onboarding level and blocked for approved native method transport and financial verification.

## Inventory and review limits

| Exact relative path | Type, version/date, source class | Scope and review result | Security/sensitivity and limitation |
| --- | --- | --- | --- |
| `docs/payfast-documentation/Merchant_Integration_Guide(1).pdf` | PDF, 26 pages, v2.3 dated 2024-10-02; official technical guide | Pages 1–26 text-extracted; hosted checkout/workflow screenshots visually inspected. Hosted checkout flow, token endpoint/parameters, form-post fields, hosted GET/IPN notification fields and hash, sample code, error-code table. Screenshots show hosted bank selection, account/CNIC entry and OTP authorization. | Contains sample credential-like values, merchant identifiers and account/CNIC-like demo values; none are quoted. Sandbox-only URL appears in examples; no production base, token TTL/refresh, direct Raast contract, inquiry, or complete authenticated receipt binding. |
| `docs/payfast-documentation/Digital_Partner_Signup_Manual(1).pdf` | PDF, 12 pages, version/date unavailable; official onboarding manual | Pages 1–12 text-extracted; representative registration, document, contact, bank and UAT screenshots visually inspected. Merchant/aggregator/acquirer application, document checks, sandbox request/test transaction, UAT submission, operational/risk review, and live-credential go-live process. The UAT screenshot labels a field “Test Order ID/Invoice Reference ID” without defining provider ID mapping. | Contains sample personal/contact and banking data; none are quoted. Process evidence only; no transaction API contract or proof of Matchhai approval. |
| `docs/payfast-documentation/Merchant-Terms_and_Conditions(1).pdf` | PDF, one physical page supplied, version/date unavailable; official contractual document | The available page was extracted and reviewed. It sets out merchant obligations and refers to further clauses. | The page identifies itself as page 1 of 11; remaining ten pages are absent. Treat as incomplete/confidential contract material; do not rely on it as full terms or complete merchant classification approval. |
| `docs/payfast-documentation/Aggregator-Terms_and_Conditions(1).pdf` | PDF, one physical page supplied, version/date unavailable; official contractual document | The available page was extracted and reviewed. It describes an APPS/super-merchant relationship and due diligence duties. | The page identifies itself as page 1 of 11; remaining ten pages are absent. Matchhai's aggregator/super-merchant role is not established. Treat as incomplete/confidential. |
| `docs/payfast-documentation/Acquirer-Terms_and_Conditions(1).pdf` | PDF, one physical page supplied, version/date unavailable; official contractual document | The available page was extracted and reviewed. Its framing is similar to, but not byte-identical with, the aggregator terms file. | The page identifies itself as page 1 of 11; remaining ten pages are absent. Matchhai's acquirer role is not established. Treat as incomplete/confidential. |
| `docs/payfast-documentation/PayFast — Payment Method Confirmation (Sanitized).docx` | DOCX, sanitized summary of PayFast Customer Success correspondence dated 2026-11-24 to 2026-11-25; official account-specific commercial correspondence | All paragraphs read. The initial onboarding scope discussed RTP, Raast QR, account/wallet methods, supported banking apps, Easypaisa and JazzCash; cards were deferred. The email summary says the application was under Operations review. | Sanitized; no secrets or personal identifiers. Commercial/method availability is not a direct API contract, final signed fee schedule, or proof of final approval. |
| `docs/payfast-documentation/PayFast — Sandbox Onboarding (Sanitized).docx` | DOCX, sanitized summary of PayFast Services email dated 2026-11-25; official account-specific onboarding correspondence | All paragraphs read. Sandbox merchant credentials and Demo Bank/test instruments were issued (values omitted); the described onboarding path is website/plugin oriented and requests a Test Order ID submission. | Sanitized; credential/test values omitted. Whether Test Order ID means Basket ID, invoice reference or provider transaction ID remains unresolved. Does not establish native/direct API entitlement, per-method sandbox availability, or production access. |

**Totals:** 7 files discovered; 7 text-extracted and reviewed; 0 inaccessible/corrupt/password-protected; 3 physically incomplete/limited PDFs (the three terms files: two explicitly say page 1 of 11; the merchant terms copy contains one page but no complete agreement). Representative embedded onboarding and hosted checkout screenshots and the checkout flow diagram were visually inspected; screenshots were not separately OCRed. No script, sample request, transaction, portal action, or external upload was performed.

The two sanitized DOCX files are summaries/correspondence, not provider API specifications. PDFs were inspected by page extraction and representative images were visually reviewed. The guide and onboarding screenshots include sample credential-like, personal/contact and bank/CNIC values; all such values are intentionally excluded from this report and all Git changes.

## Reconciliation with the canonical register

The folder files map to existing evidence PF-01, PF-02, PF-03–05, and PF-07–08 in [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md). They do not replace or expand the separate partial developer reference PF-09. The main newly actionable document-integrity finding is that all three supplied terms files are incomplete physical copies; the other important clarification is that the sandbox email describes plugin-oriented onboarding and leaves Test Order ID semantics open. No new complete native technical contract or implementation dependency was established.

### Confirmed from the technical guide (PF-01)

- A hosted-checkout access token is requested server-side using merchant and transaction fields; the guide provides a sandbox URL and requires a nonempty User-Agent.
- The customer is redirected through PayFast's hosted checkout using a form POST. The guide describes generic bank, card, and wallet instruments, but provides no dedicated native API flow for each initial method.
- Visuals show the hosted account flow asks the customer for a selected bank, bank account number and CNIC, then requests an OTP. These are hosted-screen examples, not approved native app requirements or proof every issuer/method uses identical fields.
- The hosted notification is a GET with transaction/status/order and additional amount/currency fields. Its documented SHA-256 validation string binds Basket ID, merchant secured key, merchant ID, and error code only. It does **not** bind amount, currency, or provider transaction ID, so that hash alone cannot authorize financial application.
- There is no documented token expiry/refresh policy, direct method inquiry contract, dedicated Raast API, callback retry/ack policy for native/direct APIs, or production base URL in this guide.

### Conflicts and limitations

- The guide's revision history describes Basket ID and amount as optional in an earlier token table, while its current table calls them mandatory.
- The order-date field description gives `YYYY-MM-DD`; sample code sends a timestamp.
- The narrative/sample treats `000` as success, while the error table lists `000 OR 00`.
- The form's `SIGNATURE` is described as a random string and is separate from the notification validation hash. It is not evidence of a complete cryptographic request-signing contract.
- The provider contract register already flags these differences. This review does not choose an interpretation.
- The one-page terms PDFs cannot establish all legal terms, Matchhai's classification, or an exception/approval for its business and money-flow model. Complete versions and written classification approval remain necessary.

## Dependency and task assessment

| Requirement | Evidence result | Affected task/status | Decision |
| --- | --- | --- | --- |
| Legacy direct Easypaisa callback ordering, references, URL lookup, acknowledgment/retry | No legacy Easypaisa technical document in the folder. PayFast hosted IPN is a different integration. | PAY-005/PAY-018, M01 IN_PROGRESS; narrow callback change remains BLOCKED | No code change. Preserve direct Easypaisa behavior and the existing unresolved dependency. |
| Provider-neutral service, schema compatibility, configuration and synthetic receipt/application | PayFast-specific fields add no safe provider-neutral gap; existing core was reviewed. | PAY-003/004/006/008/019, M02 IN_PROGRESS | No speculative fields/tables or transport. Deployed/old-client/usage/security acceptance remains pending. |
| Native mock wallet top-up interface | Player wallet mounts `NativePaymentPanel`; amount quote, synthetic initiation, owned reactive status, cancel/recover, bounded history and test-only labeling are present. | PAY-007/009, M03 IN_PROGRESS | No missing approved source requirement identified. Native/manual, reopen/accessibility and broad acceptance remain pending. |
| Actual PayFast methods and evidence | Hosted reference and commercial onboarding evidence are partial; no complete method-specific native contract. | PAY-002, PAY-012/012A–E, PAY-013, PAY-020; M04 BLOCKED | Do not implement/activate transport or mark method acceptance. Obtain direct API and account entitlement evidence. |

No acceptance case was removed, consolidated, waived, or marked passed. The original 162 general plus 50 payment-method cases (212 total) remain intact.

## M04 readiness matrix

Readiness terms: **technical** means the documented wire behavior is complete enough for the approved native implementation; **verification** means the authorized sandbox case can prove provider outcomes and full financial facts; **release** additionally requires entitlement, operational/legal approval, manual/native acceptance, security review and settlement/reconciliation controls. Marketing and correspondence may establish product intent without satisfying any of these technical gates.

| Capability | Official evidence and current contract | Merchant permission / sandbox prerequisites | Implementation readiness | Verification / release readiness and next action |
| --- | --- | --- | --- | --- |
| Raast RTP | Commercial scope in sanitized email; product-level material in PF-10; no dedicated request/response contract in folder | Onboarding scope discussed; separate direct API permission and RTP test fixture unconfirmed | **Blocked** for native transport | **Blocked.** Obtain payer/routing fields, initiation/auth, expiry/rejection/cancel, status inquiry, callback and receipt-binding fixtures. |
| Raast QR | Commercial scope and product-level dynamic/static QR claims; no payload/generation/completion API contract in folder | Per-method sandbox and customer device/bank support unconfirmed | **Blocked** for native QR | **Blocked.** Obtain dynamic QR payload, amount/reference binding, expiry, duplicate/under/overpayment and same-device instructions. Static QR is not an assumed fallback. |
| Bank account payments | Generic hosted guide includes bank instruments; sanitized email confirms account-based commercial scope; no native/direct method contract | Demo Bank test instrument is mentioned; direct API entitlement/compatibility is not established | **Blocked** for native transport | **Blocked.** Obtain bank discovery, method fields, authentication/customer authorization, inquiry and issuer-specific UAT. |
| Easypaisa through PayFast | Commercial wallet availability; no wallet-specific contract in supplied technical guide | Onboarding scope includes it; account-specific wallet sandbox entitlement/scenario unconfirmed | **Blocked** for native transport | **Blocked.** Obtain wallet method identifier, fields, authorization, status/inquiry, callback, expiry/refund and sandbox vectors. Does not alter direct legacy Easypaisa behavior. |
| JazzCash through PayFast | Commercial wallet availability; no JazzCash-specific contract | Onboarding scope includes it; separate wallet sandbox entitlement/scenario unconfirmed | **Blocked** for native transport | **Blocked.** Obtain its own full contract and test vectors; do not infer equivalence with Easypaisa. |
| Authentication/token | Hosted sandbox token request and its fields are documented in PF-01. PF-09 separately gives partial direct bearer/HMAC reference; details incomplete. | Sandbox credentials issued; production credentials/direct API authorization unconfirmed | **Partial for hosted checkout only; blocked for native direct API** | **Blocked.** Obtain approved base URLs, token lifecycle, signing vectors, scope and environment/merchant binding. |
| Transaction inquiry/status | No complete method-specific inquiry contract in supplied folder; PF-09 reference remains partial | No authoritative inquiry sandbox fixture confirmed | **Blocked** | **Blocked.** Must prove merchant/environment/order/provider ID/amount/currency/final status independently before financial application. |
| Callback processing | Hosted GET/IPN fields and limited hash in PF-01 | Hosted checkout URL is documented; native/direct callback registration and entitlement are not | **Partial for hosted notification; blocked for native/direct callback** | **Blocked** for financial verification. Obtain event authentication, replay, retries, acknowledgment, binding fields and tests. Hash alone omits financial facts. |
| Refunds / partial refunds | PF-09 mentions full/partial request paths; complete terms/API semantics absent | Entitlement, method eligibility, limits and status proof unconfirmed | **Partial reference only; blocked for actual execution** | **Blocked.** Obtain idempotency, lifecycle/status, fees, limits and sandbox cases; keep internal refunds distinct. |
| Reversals / voids / cancellations | No complete initial-method contract in folder | Permission/window/eligibility unconfirmed | **Blocked** | **Blocked.** Obtain per-method windows and authoritative terminal outcomes. A local cancellation is not a provider reversal. |
| Reconciliation | No technical report/file/API contract; terms copies incomplete | Merchant reporting access and dispute workflow unconfirmed | **Blocked for provider automation** | Manual design only. Obtain statement format, identifiers, fee/tax/refund adjustment and discrepancy rules. |
| Settlement reporting | Commercial terms/proposal summaries conflict on timing and fees; complete signed terms absent | Matchhai-specific schedule, reserves, fee schedule and merchant classification unconfirmed | **Partial commercial evidence; blocked technically** | **Blocked.** Obtain complete signed agreement, final schedule, report format and bank-matching process; do not hardcode proposed rates/timing. |

### What can move forward

- The hosted checkout contract can be implemented only if the founder explicitly approves that architecture exception; it does not satisfy the currently approved native flow and this phase did not start it.
- M01 remains dependent on authoritative **legacy Easypaisa** callback evidence; none was found here.
- M02's existing synthetic/provider-neutral implementation remains usable for local development. No real-provider capability can be inferred from it.
- A later M05 review may safely continue source-backed, provider-independent domain mapping and synthetic-only test preparation under existing gates. Do not activate real-money domain journeys or broaden financial behavior until the M03 mock slice is accepted and provider receipt verification/requirements for any real method are complete.

## Recommended evidence request

Use the clarification package in [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md): complete terms PDFs, written Matchhai business/classification approval, versioned method-specific native API references and sandbox scenarios, direct API entitlement, signature/token vectors, authoritative inquiry/callback binding, refund/reversal rules, final settlement schedule/report, and Test Order ID definition. Do not send messages from this review; no external communication was authorized.
# Provider evidence update — December 6, 2026

This update supersedes the public-reference completeness statements in the November 27 review below. The current local merchant/provider evidence is inventoried in [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md); its source files remain untracked/private and are not exported.

## Newly rechecked official public developer references

Reviewed [Premier PayFast production developer docs](https://premierpayfast.com/developers/) and [UAT developer docs](https://uat.premierpayfast.com/developers/) on 2026-12-06. Both identify API v2.3. Public text now documents:

- Token and refresh-token operations, plus bank/instrument discovery.
- Direct transaction sequence `/token` → `/customer/validate` → `/transaction` → `/transaction/{id}`; inquiry by basket ID is also described.
- Wallet/account/card general flows, with issuer/customer fields and conditional HMAC-SHA256 signatures. The page lists field concatenation for several endpoints but supplies no complete test-vector suite proving the exact canonical representation for Matchhai's selected method.
- Full/partial refund request path and a transaction response/status-code reference.

The page does not provide Raast RTP or QR endpoints and does not establish Matchhai-specific access. It does not provide an approved Matchhai sandbox/live base URL, merchant key provisioning/compatibility, a complete end-to-end set of signing vectors, callback/webhook authentication and retry/ack rules, or explicit final transaction evidence that independently binds all required Matchhai financial facts. Treat it as material public API documentation, not an account-specific contract or entitlement. Obtain PayFast's written confirmation and complete controlled sandbox scenarios before implementing it. Do not adapt the hosted Merchant Integration Guide hash/callback to this Direct API.

The page's card, saved-instrument, recurring and 3-D Secure features exceed Matchhai's approved scope. Do not implement or expose them. The public FAQ/marketing claims about methods, refund timings, or T+2 settlements do not supersede signed merchant terms or the founder's scope; treat them as unapproved public claims until the provider confirms Matchhai-specific commercial terms.

## Current reported onboarding and outstanding complaints

The December 5 portal state and two successfully submitted complaints are founder-reported; the workspace contains no portal capture, complaint IDs, or provider reply. Keep this evidence labeled reported, not independently verified. Complaint 01 requested Direct IPG/Raast native integration contracts. Complaint 02 requested approval of the Matchhai financial model and final commercial/settlement terms. See exact summarized request scope in [04_PROVIDER_CONTRACTS.md](04_PROVIDER_CONTRACTS.md). Do not contact the provider or invent complaint references.

## Current readiness decision

Public Direct API endpoint descriptions reduce the missing-documentation gap but do not resolve PAY-002, M04, PAY-012/012A–E, PAY-013, or PAY-020. These remain blocked on the missing contract and merchant-level authorization evidence. PayFast has not been called; no actual payment, callback, refund, settlement, QR, or provider acceptance was performed. Method lists visible in a reported portal are not merchant entitlements.

The report below is a historical local evidence review as of November 27, 2026. Its original findings about the 2024 hosted integration guide remain relevant; statements that no public Direct API technical reference was available are superseded by the current API v2.3 page.
