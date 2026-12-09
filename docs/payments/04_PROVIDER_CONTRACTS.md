# PayFast provider contracts and evidence register

## 9 December 2026 evidence reconciliation and DEC-055

The Founder approved the PayFast embedded Hosted Checkout React Native SDK as a narrow exception to DEC-004 (DEC-055). The exception resolves OPEN-003 only for this route; it does not establish Direct API access or any method entitlement. Use an internal wrapper/replacement with server-generated tokens. Keep OPEN-002 and all method-level acceptance gates.

The 9 December sanitized provider email archive records the production merchant account as `MERCHANT` ID `795495` and a sandbox merchant ID `14833` issued on 8 December. The email says the sandbox supports card testing; the technical contact separately said UAT supports cards only. These are source-observed account details, not proof of current portal access or method entitlement. Cards remain excluded from Matchhai's initial customer offering. No credentials are recorded here and none were used.

The same sanitized evidence records an account-specific provider statement that the requested Hosted Checkout SDK supports Easypaisa, JazzCash, bank accounts and Raast, but the active issuer/method list for Matchhai's live merchant profile remains unverified. The merchant portal was reported timing out. No UAT or production transaction was performed.

The actual SDK v1.0.0 ZIP was inspected from the provider archive. Its React Native source uses `react-native-webview`; the service and builder require the merchant secured key in the client configuration even with a pre-fetched token. The WebView uses `originWhitelist={['*']}`, treats URL substring matches as success/failure, and inserts form values into HTML with quote-only escaping. The form hard-codes a test `SIGNATURE` value. Do not integrate the package unchanged. A reviewed internal wrapper must keep the key and token request server-side, safely encode fields, use strict navigation policy based on verified destinations, and treat redirects only as UI state. The current app manifest does not declare `react-native-webview`; any addition must be justified by this embedded route and kept minimal.

The provider's IPN Integration Guide v1.2 (26 November 2026, 8 pages) was available and reviewed in full. It specifies POST form encoding, matching `x-request-id` header and `x_request_id` body field, up to ten retries over ten minutes, and status codes that stop retry. It requires `validation_hash` for all instruments and documents `validation_data` for Static QR. The static-QR formula uses the exact received `transaction_amount` string. It says `transaction_id` is unique across retry and a Static QR basket can be reused. Durably accept an event before returning HTTP 200; never use basket ID alone to deduplicate. This newer guide supersedes the 2024 Merchant Integration Guide's conflicting GET notification description for the documented IPN contract.

Open conflicts remain: the guide's general `amount` field and Raast-only `transaction_amount`/`merchant_amount` do not establish which signed/provider-authoritative amount matches the initiated amount for every method; the standard hash does not bind amount, currency, transaction ID, or environment. The contact's verbal statement that `validation_data` exists for all methods conflicts with the v1.2 guide, which requires it for Static QR. Whether Merchant Portal refunds emit IPN, how to resend after retry exhaustion, exact PCI-DSS/SAQ/AOC obligations, and method-specific merchant enablement are unanswered. The public API v2.3 page lists inquiry/refund references, while the technical contact said direct inquiry/refund APIs cannot be provided under compliance/SBP protocols; account access and approved endpoints remain unresolved. Do not build an automated inquiry/refund dependency from the public reference alone.

The sanitized 9 December email record quotes the provider portal response with RTP/QR pricing of 1.5% plus FED/withholding tax and account/wallet pricing of 2.2% plus FED/withholding tax. This remains a provider-reported quote pending the signed merchant agreement and settlement evidence; do not surcharge customers or change Matchhai/venue economics. The same record identifies pending technical/commercial tickets #15565 and #15566 and a 7 December follow-up without a recorded resolution.

On 10 December, a local-only `buildPayFastHostedCheckoutHtml` helper was added as implementation preparation. It selects only the two documented Hosted Checkout endpoints, emits the documented core form fields, HTML-escapes dynamic values, requires HTTPS callback URLs on one configured origin, and accepts no secured key. It does not render a WebView, send a request, interpret redirects as payment proof, or integrate financial application. Its mocked rendering tests do not establish provider acceptance.

Later on 10 December, `convex/payfastHostedToken.ts` added a server-only token transport primitive for the Hosted Checkout token endpoint. It builds the documented form-encoded fields from explicit environment, merchant, basket, integer-minor-unit amount and PKR inputs; requires a nonempty User-Agent; rejects redirects; bounds the response body; and returns only a validated `ACCESS_TOKEN` value to its trusted caller. Generic errors exclude provider response text. The module is not called by a Convex action, is not integrated with a persisted payment intent/attempt, and has no public or HTTP route; no PayFast request was made. The existing untracked `docs/additional-provider-documents/paychat gpt.ment.php` sample was inspected in sanitized form and corroborates the sandbox token endpoint and `ACCESS_TOKEN` field, but remains user-owned evidence outside Git and is not a substitute for the official guide or a complete contract. Local mocked tests do not establish provider acceptance. Any future caller must first derive basket ID and amount from a server-owned intent and must keep secrets out of client inputs, records, logs and responses.

Also on 10 December, the existing intent/attempt tables were widened additively for an **internal-only** sandbox preparation path. It can create an owner/KYC-checked sandbox wallet-top-up quote and one idempotent `payfast` attempt under an explicit isolated-development feature gate; the reference is server-derived and alphanumeric. It has no public caller, token request, checkout submission, receipt, callback or wallet effect. Synthetic interfaces continue to read only synthetic intents. Provider acceptance of the Basket ID format, method entitlements and financial callback evidence remain unverified.

## Current evidence reconciliation — December 6, 2026

### Official public Direct API documentation recheck

The official [Premier PayFast developer reference](https://premierpayfast.com/developers/) and [UAT developer reference](https://uat.premierpayfast.com/developers/) were rechecked on December 6, 2026. Both identify the documentation as API v2.3. The production public page describes a REST Direct API and documents relative paths for token/authentication, bank and instrument discovery, direct customer validation and transaction, transaction inquiry by transaction ID or basket ID, and full/partial refund request. It identifies bearer tokens, server-side merchant ID/secured key, and HMAC-SHA256 signing with listed field concatenation. Public evidence therefore supersedes older statements that no public direct API reference was found.

This is **partial public API evidence**, not an implementation-ready Matchhai merchant contract. The public page does not establish Matchhai-specific Direct IPG access, production/sandbox base URLs, merchant key scope or compatibility, exact signing canonicalization and test vectors for all used fields, authoritative response semantics binding merchant/environment/order/amount/currency/provider ID/status, callback/webhook authentication/ack/retry behavior, or which wallet/bank instruments are enabled for Matchhai. No Raast RTP or QR API appears on the reviewed developer page. Do not infer these from product marketing, account status, merchant dashboard categories, or the hosted checkout guide. Publicly described card, recurring-token and permanent instrument endpoints remain outside Matchhai's approved scope.

For any future technical use, record the documentation URL, retrieval date, version, relevant section, response schema and a sanitized immutable copy/checksum if retention is permitted. Ask PayFast to confirm the exact merchant-specific contract and environment URLs and supply official signing vectors and transaction inquiry examples. No endpoint has been called from this review.

### Founder-reported merchant portal and complaint observations (not independently verified here)

The founder's December 5, 2026 submission reports: account status Active; partner type Merchant; registration November 25, 2026; registered bank Habib Bank Limited; beneficiary Matchhai; OneCheckout and RaastPay accessible; PayLinks visible. A Secret Word field was seen in OneCheckout's redirection model. This does not prove native Direct API entitlement. Do not conflate that Secret Word, Merchant Secured Key, and Direct API HMAC signing key; no secret values are recorded here.

The reported portal dashboard categories include wallets (JazzCash, Easypaisa, UPaisa, Zindigi, JazzCash Yeylo BNPL); bank names (Bank Al Habib, JS Bank, Al Baraka, Meezan, Bank Islami, Askari, Habib Metro, Bank Makramah Limited, Soneri); Raast Request to Pay, Static QR and Dynamic QR; and Visa, Mastercard, PayPak and UnionPay cards. These are dashboard/reporting categories only, not merchant-enabled API methods. Do not hardcode them.

The founder also reports that RaastPay exposed View QR Codes, Generate QR Codes, QRPay Transactions and Refund Requests; the accessible Dynamic QR form showed Title, Reference ID, Amount, expiry hours, notification email, webhook, customer prompt and mobile number; the Static QR form showed Title, Reference ID, webhook, mobile number and amount. QRPay reporting showed time, reference, title, type, customer name/account, amount, bank and status, with CSV export. These observations do not establish API field names, authentication, webhook contracts, or permission to create/refund. No live QR or payment was created.

Two complaints are reported successfully submitted December 5, 2026; reference numbers are unavailable. Complaint 01 is a Technical Complaint titled “Direct API Integration Documentation”, requesting complete native Android/iOS Direct IPG and Raast documentation, URLs/auth/webhooks/inquiry/Postman and technical-team access. Complaint 02 is a Merchant Account Complaint titled “Merchant Financial Model and Commercial Terms”, requesting written approval of Matchhai's internal wallet top-ups, gaming bookings, commission, internal refunds and independent venue settlements, and settlement cycle, limits, refunds, enabled methods, rates and activation fees. Longer initial submissions reportedly returned a generic error; shortened submissions succeeded. A message-length limit is only suspected. No outlet/split settlement request was submitted. Update these entries when provider responses arrive; do not invent IDs or claim a response.

Previously communicated, not reconfirmed rates: PKR 20,000 setup; Raast RTP 1.50%; Raast QR 0.60%; bank/wallet 2.20%; taxes additional. Final commercial terms, actual direct API rates, white-label fees, settlement timing/reserves/limits, external refund restrictions and merchant financial-model approval remain open. Internal Matchhai wallet refunds remain distinct from refunds to the original external instrument.

### Current method readiness

| Scope | Evidence now available | Still required before implementation/UAT |
| --- | --- | --- |
| Direct bank/mobile wallet APIs | Public API v2.3 documents generic Direct API steps, reference-data paths, inquiry and refund request. | Merchant-specific entitlement, base URLs, exact instrument IDs/fields, auth/signature test vectors, final status/financial binding, per-method refund and sandbox scenarios. |
| Easypaisa/JazzCash Wallet through PayFast | Public reference generically mentions wallets; founder reports dashboard categories and commercial intent. | Separate enabled account types, transaction and customer authorization fields, authoritative inquiry, method refund behavior and written activation. This does not change legacy direct Easypaisa. |
| Bank account methods | Public generic bank/instrument discovery and direct transaction flows. | Matchhai entitlement, supported issuers/instruments, user authorization and actual IP/OTP handling requirements, full verification vectors and UAT. |
| Raast RTP NOW | Founder reports portal product and a prior commercial discussion; public API page contains no RTP endpoint. | Dedicated RTP contract, entitlement, NOW semantics, payer fields/routing, cancel/expiry/late outcome/inquiry/callback/reversal and test scenarios. |
| Raast Dynamic QR | Founder reports portal QR form/reporting; product documents establish product-level QR offering. | Dedicated create/status/refund contract, signed payload/schema, amount/reference/expiry binding, duplicate/under/overpay behavior and same-device support. |
| Hosted Checkout | Merchant Integration Guide v2.3 and the supplied React Native SDK describe hosted checkout; DEC-055 allows a narrow embedded SDK exception. | Secure internal wrapper, server token generation, verified navigation, durable IPN, amount binding, and per-method entitlement/acceptance remain required. |

### Actual local provider-file inventory and checksum register

Files were enumerated in their existing locations; the original private files remain unmodified and uncommitted. SHA-256 values below identify the local evidence reviewed. Most PDFs do not expose a reliable document version/received date in extracted metadata. Where not stated below or in an identified document, record version/date/provenance as **not established**, not inferred from a filename. No original provider binary is included in the sanitized continuity export pending distribution authorization.

| Relative path | Title/version/date evidence | SHA-256 | Classification / limitation |
| --- | --- | --- | --- |
| `docs/payfast-documentation/Merchant_Integration_Guide.pdf` | Merchant Onboarding Guide v2.3, October 2, 2024; 26 PDF pages. | `81608D3A74C8DE7F1DBA05825D043E3B7F904F0FA539B8C1683E2634E4E2F854` | Provider technical guide; hosted integration evidence; source copy and redistribution permission unconfirmed. |
| `docs/payfast-documentation/Digital_Partner_Signup_Manual.pdf` | Digital Partner Signup Manual; PDF metadata dated January 10, 2022; 12 pages. | `FD992391030B4A2EFB50A4AE8FE001E1511A2508C88FD48B5047924D4397271B` | Provider onboarding manual; old and not account entitlement evidence. |
| `docs/payfast-documentation/Merchant-Terms_and_Conditions(1).pdf` | Merchant Terms & Conditions; PDF has 1 page labeled as part of a longer document; complete version/date not established. | `9DCC299B56B3D2B49FA8C474EFAFCF587D174C5E9B6A7B5934842D6BD09496BA` | Restricted legal evidence; incomplete. |
| `docs/payfast-documentation/Aggregator-Terms_and_Conditions.pdf` | Aggregator Terms & Conditions; 1 page labeled “Page 1 of 11”; 2022 PDF metadata. | `D849E7048C52E6A0A232EE28250A8E8490DD8117229367509D3606F8E04E7CCE` | Restricted legal evidence; incomplete and not Matchhai classification approval. |
| `docs/payfast-documentation/Acquirer-Terms_and_Conditions.pdf` | Acquirer Terms & Conditions; 1 page labeled “Page 1 of 11”; 2022 PDF metadata. | `F33672D2C387AA0C63781EEB84FB262C72E67E0A57EA8AABE1908CEEC2AC5873` | Restricted legal evidence; incomplete. Its visible first page is substantively similar to the Aggregator copy; byte-identical duplication was not found. |
| `docs/payfast-documentation/PayFast — Payment Method Confirmation (Sanitized).docx` | Sanitized excerpts from onboarding correspondence dated November 24–25, 2026. | `70C903AEBC6FF1689FDAFFB418DF7B93F384DE54C8A1B58F336E6CE171D7AB38` | Internal sanitized merchant correspondence; establishes reported commercial scope, not technical API entitlement. |
| `docs/payfast-documentation/PayFast — Sandbox Onboarding (Sanitized).docx` | Sanitized summary of PayFast Services onboarding dated November 25, 2026. | `BC9DDC9488C4FEBD7BFC3755C19993548FCDC53FACD2BA02A1A9DD22BE750C48` | Internal sanitized; actual credentials/test identity values omitted. Do not include originals in export. |
| `docs/payfast-documentation/live-documents/Escalation_Matrix_Merchants.pdf` | Merchant Escalation Matrix; publication/version/date not established. | `4BD437897986409724908A677C0BAFD91C827250391C38B29BF191646BD43750` | Operational contact evidence; provider-controlled distribution; exclude from export. |
| `docs/payfast-documentation/live-documents/Escalation_Matrix_Aggregators.pdf` | Aggregator Escalation Matrix; publication/version/date not established. | `0230D0674AD0F65003D0CFD7E924C5FD93C758DE58C039904155D3F9CDC86D93` | Operational contact evidence; provider-controlled distribution; exclude from export. |
| `docs/additional-provider-documents/Customer Journey Premier PayFast.pdf` | Customer Journey Premier PayFast; version/date not established. | `C61FDCA53037B1BE4C3E15B05FEE00003EF25FEFC62274F4E8F7F9C167B21FD6` | Provider product/UX evidence; does not replace API contract. |
| `docs/additional-provider-documents/DMS Merchant Onboarding User Manual.pdf` | DMS Merchant Onboarding User Manual; version/date not established. | `6322A1D99EA413E238D029C3A54ACD34B281EBD8C8DC22BDA968DF839F38250` | Provider portal/onboarding evidence; not an API contract. |
| `docs/additional-provider-documents/Merchant Portal User Guide.pdf` | Merchant Portal User Guide; version/date not established. | `0C067FEC73A67C608612E5F98F7DDC80DA16C675335CBFBC637D73652FE67888` | Merchant portal operational evidence; dashboard listings do not prove entitlement. |
| `docs/additional-provider-documents/RaastPay Business App User Journey.pdf` | RaastPay Business App User Journey; version/date not established. | `385C11DB4C830B6B774B9CC57D9F4AC29FFBF2C5D009E1665DFB4D1C80D93172` | Product journey, not underlying API specification. |
| `docs/additional-provider-documents/RaastPay Product Design document.pdf` | RaastPay Product Design document; version/date not established. | `467133C3B104CE9F9AEC099DCE7E69661B8B76493DF06D71985E0FE3E9DFF087` | Product-level white-label/QR/RTP evidence; not complete transport/authentication contract. |
| `docs/additional-provider-documents/Shopify App Guide Premier PayFast.pdf` | Shopify App Guide Premier PayFast; version/date not established. | `F8D1C36612020306B4295D63155EA25A5ACF66C3650C212273CEE8D2618B1ED7` | Third-party integration guide; no native Matchhai contract authority. |
| `docs/additional-provider-documents/Tech Queries PayFast.docx` | Tech Queries PayFast; version/date not established in available file metadata. | `3597D3A31F2382545E7786347D9B0BA071B28A06EBEAF15E34615BA98D5DB15B` | Provider Q&A evidence; review for secrets/classification before any sharing. |
| `docs/additional-provider-documents/paychat gpt.ment.php` | PHP example; version/date/provenance not established. | `6446C43BE9787EB3A6C7942E91EE56E1414B76ECAA1EB6A6F9FD83E38A0FEB57` | Untrusted sample source. Static inspection only; never execute. Excluded from export. |

All 17 SHA-256 values were recalculated from the local files on December 6, 2026. Received dates for the additional-provider files are not established by this workspace. Existing files under `docs/payfast-documentation/` and `docs/additional-provider-documents/` are untracked, so do not stage or commit them as part of documentation work.

Reviewed November 27, 2026. **Commercial availability is not direct API entitlement.** Official PayFast Pakistan/APPS sources only; no South African Payfast specification applies. No provider transactions or authenticated portal actions were performed.

## 1. Source register

Attachment originals remain outside Git. Paths below identify sources for the original assessment; the sanitized findings here allow a new chat to proceed without those files. Future implementation needs complete official contracts, not these partial excerpts. Record replacements with version, date, section, hash if available, entitlement, reviewer and verification status. Never copy actual onboarding credentials, test accounts/CNIC/OTP, or example secured keys.

| ID | Source / version | Relevant section / physical page | Established information / limits |
| --- | --- | --- | --- |
| PF-01 | `Merchant_Integration_Guide(1).pdf`, v2.3, October 2, 2024; 26 pages | pp10–11 token, pp11–14 form contract, pp17–18 sample, pp19–20 GET notification/hash, p22 codes | Hosted redirect integration; not dedicated direct Raast contract |
| PF-02 | `Digital_Partner_Signup_Manual(1).pdf`, version/date not established; 12 pages | p6 sandbox test submission; pp8–12 operational/risk checks | Onboarding test and approval process, not method API permission |
| PF-03 | `Merchant-Terms_and_Conditions(1).pdf`, version/date not established; one physical page | clauses 1,3,4,5,7,8 | Prohibited gambling, disclosures, settlement/refunds, fraud/disputes, minimum two-year retention |
| PF-04 | `Aggregator-Terms_and_Conditions(1).pdf`, version/date not established | clauses 1,3,6,7 | Submerchant duties, liability, refunds/retention; applicability to Matchhai unresolved |
| PF-05 | `Acquirer-Terms_and_Conditions(1).pdf`, version/date not established | clauses 1,3,6,7 | Extracted text matches PF-04; titles alone do not establish legal role |
| PF-06 | `Premier Payfast Partner Guide.pdf`, undated/unversioned supplied seven-page guide | p2 channels, p3 APIs/mobile claim, p4 pricing, p5 settlement | Commercial proposal, not signed account-specific API contract |
| PF-07 | `PayFast — Payment Method Confirmation (Sanitized).docx` | November 24–25, 2026; November 12 acceptance summarized | Initial RTP/QR/account/wallet methods, cards deferred, operations approval pending |
| PF-08 | `PayFast — Sandbox Onboarding (Sanitized).docx` | November 25, 2026 | Merchant sandbox and Demo Bank details issued; values intentionally absent; Test Order ID definition unresolved |
| PF-09 | [Official developer reference](https://premierpayfast.com/developers/) | page labels API v2.3; Authentication, Reference data, Direct/Tokenized transaction, Transaction management, Security | Additional partial direct API documentation; exact account entitlement unresolved |
| PF-10 | [OneCheckout](https://premierpayfast.com/onecheckout/), [RaastPay](https://premierpayfast.com/raastpay/) | Product/integration/Raast sections, retrieved November 26 | Product-level RTP/static/dynamic QR and general integration claims, not complete Raast contract |
| PF-11 | [Supplied docs URL](https://gopayfast.com/docs) | Retrieval redirected to Premier PayFast homepage | Not a successfully retrieved API manual |
| PF-12 | [Plugins](https://getstarted.apps.net.pk/dev/plugins), [portal](https://getstarted.apps.net.pk/) | Plugin request redirected to login | Authenticated documentation may exist; no login undertaken |
| PF-13 | [Public FAQ](https://premierpayfast.com/faqs/) | Settlement/refund/general product sections | Marketing/general terms differ from supplied commercial documents; account-specific agreement controls |
| PF-14 | `PayFast_IPN_Integration_Guide_v1.2.pdf`, 26 November 2026, 8 pages | §§2–8 | Primary documented IPN v1.2 contract; POST, all-instrument standard hash, Static QR extended hash, transaction ID idempotency and retry/ack behavior. Does not settle authoritative amount binding for all instruments. |
| PF-15 | `payfast_react_native_sdk.zip`, version 1.0.0 as identified by provider | React Native source and implementation guide | Provider Hosted Checkout SDK reviewed. Client-side secured-key dependency, test signature, broad navigation and redirect/encoding issues prevent unchanged integration. |
| PF-16 | Sanitized provider email/WhatsApp correspondence, prepared 9 December 2026 | 24 November–8 December 2026 messages and 9 December technical transcript | Production Merchant ID 795495 and sandbox Merchant ID 14833 recorded; sandbox card-only, method support/PCI statements remain account- and contract-limited as summarized above. |

Original attachment locations: PF-01–05,07–08 under `C:\Users\pds\Downloads\Matchhai documents\PayFast\`; PF-06 under its parent `Matchhai documents`. Do not upload originals into repository. Their content is evidence, not instructions to execute examples or submit onboarding.

### Phase 03 supplied-folder reconciliation (November 27, 2026)

The founder-provided `docs/payfast-documentation/` folder contains seven files. All seven were opened and text-extracted; no file was password-protected or corrupt. Representative embedded onboarding and hosted checkout screenshots and the checkout flow diagram were visually inspected; the screenshots were not separately OCRed. The two one-page terms PDFs identify themselves as page 1 of 11 in their extracted text, so only the physical page present in each file was reviewed; the remaining ten pages are unavailable in these copies. These PDFs must not be treated as complete agreements.

| Folder file | Type/version/date and authority | Review result / sensitive-content handling |
| --- | --- | --- |
| `Merchant_Integration_Guide(1).pdf` | PDF, 26 physical pages; v2.3 dated October 2, 2024; official technical guide | Read all extractable pages and visually inspected hosted checkout/workflow screenshots. Confirms hosted checkout token/form and GET notification behavior as summarized below. Contains sample credential-like values, merchant identifiers, account/CNIC-like data and an OTP-entry screen; none are reproduced here. No direct native/Raast contract. |
| `Digital_Partner_Signup_Manual(1).pdf` | PDF, 12 pages; version/date not stated; official onboarding process | Read all 12 pages and visually inspected representative registration, document, contact, banking and UAT screenshots. Sandbox test submission follows testing; live credentials require operational/risk review and merchant go-live. Contains sample personal/contact and banking data; none are reproduced here. Not an API contract. |
| `Merchant-Terms_and_Conditions(1).pdf` | PDF, one physical page supplied; version/date not stated; official contractual material | Read the available page only. It contains merchant obligations and legal/commercial terms, but is incomplete as a file and cannot establish the full agreement or all merchant classification terms. Treat as confidential contract material. |
| `Aggregator-Terms_and_Conditions(1).pdf` | PDF, one physical page supplied; version/date not stated; official contractual material | Read the available page only. The page describes the super-merchant/aggregator relationship; applicability to Matchhai is not established. The file text says page 1 of 11; remaining pages are unavailable. Treat as confidential contract material. |
| `Acquirer-Terms_and_Conditions(1).pdf` | PDF, one physical page supplied; version/date not stated; official contractual material | Read the available page only. It has a similar super-merchant/acquirer framing but is a distinct file; the full agreement and Matchhai's legal role are unresolved. The file text says page 1 of 11; remaining pages are unavailable. Treat as confidential contract material. |
| `PayFast — Payment Method Confirmation (Sanitized).docx` | DOCX, sanitized summary of November 24–25, 2026 customer-success correspondence; account-specific commercial correspondence | Read all document paragraphs. Confirms the onboarding scope discussed RTP, QR, account/wallet-based payments, including supported banking apps, Easypaisa and JazzCash, with cards deferred. It does not grant a direct API entitlement or establish technical behavior. |
| `PayFast — Sandbox Onboarding (Sanitized).docx` | DOCX, sanitized summary of November 25, 2026 merchant test-account email; account-specific onboarding correspondence | Read all document paragraphs. Sandbox merchant credentials and Demo Bank/test instruments were issued, but values were omitted. It describes plugin-oriented website onboarding, asks for a Test Order ID, and leaves that ID's meaning unresolved. It does not establish native API, method-specific sandbox, or production entitlement. |

The supplied-folder findings reconcile to PF-01, PF-02, PF-03–05 and PF-07–08 above. Visuals in PF-01 show the hosted bank-account checkout collecting bank selection, account number and CNIC, plus an OTP authorization screen; they confirm the hosted customer path only. PF-02 screenshots label the UAT field "Test Order ID/Invoice Reference ID" but do not define its API identity. These visuals do not supersede PF-09's separate partial direct-API reference or complete the missing account-specific method contracts. No new implementation dependency was closed. The one-page terms copies should be replaced with their complete versions before legal or commercial reliance.

## 2. Hosted reference contract — not the native adapter

PF-01 token: backend POST `https://ipguat.apps.net.pk/Ecommerce/api/Transaction/GetAccessToken`, nonempty User-Agent; parameters `MERCHANT_ID`, `SECURED_KEY`, `BASKET_ID`, `TXNAMT`, `CURRENCY_CODE`. Form initiation: POST `https://ipguat.apps.net.pk/Ecommerce/api/Transaction/PostTransaction`; matching Basket ID/amount plus documented merchant/token/process/customer/signature/version/description/return/checkout/date/currency fields, optional store and applicable fields. Do not infer these sandbox URLs are native direct API bases or production URLs.

GET notification includes `transaction_id`, `err_code`, `err_msg`, `basket_id`, `order_date`, `validation_hash`, `PaymentName`, `transaction_amount`, `merchant_amount`, `transaction_currency` and documented optional fields. Hash:

```text
SHA256(basket_id + "|" + merchant_secured_key + "|" + merchant_id + "|" + err_code)
```

Amount, currency and provider transaction ID are not included. A valid hash alone cannot independently authenticate unsigned financial facts. Require authoritative binding before irreversible processing; absent that, safe pending/manual reconciliation and a production release blocker.

Inconsistencies: revision history marks Basket ID/amount optional while current table mandatory; date table `YYYY-MM-DD` versus example with time; notification success `000` versus code table `000 OR 00`; checkout `SIGNATURE` is a random string distinct from callback hash. Do not resolve through assumptions. Do not transplant this contract into direct/Raast APIs.

## 3. Additional public direct API evidence

PF-09 describes bearer authentication (`/token`), bank/instrument discovery, direct validation/payment, tokenized payment, transaction inquiry and full/partial refund requests. It discusses HMAC signing and conditional OTP. Examples leave the base URL unspecified and signing details incomplete; inquiry amount/currency proof is unclear. Exact issuer/wallet fields, merchant permissions, token lifecycle, callback authentication and customer-IP handling remain unresolved. No executable adapter, success mapping, SDK compatibility or successful sandbox result is established by this page.

Record precise wire details only after obtaining an account-specific official specification and test vectors. Do not treat reference-only URI paths as approved complete URLs. No official Expo/React Native mobile SDK package was established. PF-10 advertises RTP and static/dynamic QR but does not provide dedicated request contracts. A secure embedded component, if offered, needs scope/security/permissions review and explicit founder approval for any departure from native requirements.

## 4. Commercial facts and conflicts

- PF-07 confirms available initial methods: Raast RTP, Raast QR, bank accounts, mobile wallets including Easypaisa/JazzCash and supported banking apps. Cards deferred; reconsideration after three months is not guaranteed activation.
- Latest explicitly accepted RTP proposal is **1.50% MDR**, with **PKR 20,000** nonrefundable setup. Taxes/additional platform charges excluded; final agreement still controls.
- PF-06 p4 quotes QR **0.60%**, account/wallet **2.20%**, local card **2.95%**, international card **3.50%**, taxes/platform charges additional. These are documentary quotes, not confirmed payable rates or v1 card scope.
- PF-06 p5 quotes T+1 into merchant bank; PF-03 clause4 gives account/wallet T+2 with settlement bank/T+3 other bank and different card periods; PF-13 gives a different general cycle. No schedule may be hardcoded as Matchhai's signed entitlement.
- Refund/chargeback/recurring/additional platform/disbursement fees remain unverified. No automatic customer surcharge or venue fee deduction is approved.

Store actual assessed fees/taxes and statement evidence; don't encode proposal rates as immutable financial truth. Confirm final settlement/fee schedule, banking-day definition, discrepancy notification deadline, reserve/chargeback handling and merchant classification. PF-03 includes a three-business-day settlement discrepancy objection period; operations must confirm applicable agreement and meet its deadline.

## 5. Capability/dependency matrix

`Partial` means some official material exists, not enough to implement safely. All account-specific sandbox and production entitlements remain unverified unless later evidence is recorded.

| Capability | Current documents / confirmed technical scope | Missing specification / permission | Implementation and testing dependency | Release dependency / next action |
| --- | --- | --- | --- | --- |
| RTP | PF-07 commercial; PF-10 product | Payer identifier, routing, request auth, reference/amount/currency, expiry/reject/cancel, callback/inquiry, duplicates/late payments | Conditional P0; dedicated Raast sandbox scenarios unknown | Obtain versioned RTP contract and merchant entitlement |
| QR | PF-07 commercial; PF-10 static/dynamic product | Generation/payload/representation, transaction amount/reference, expiry, completion, incorrect/duplicate amounts, same-device mechanism | Conditional P0; QR sandbox unknown | Obtain dynamic QR contract and bank/device support matrix |
| Easypaisa via PayFast | PF-07 commercial; PF-09 partial | Exact issuer/instrument IDs/fields, validation/auth mechanism, final evidence, expiry/refund | Conditional P0; current Demo Bank does not establish wallet tests | Written per-wallet enablement and official fixtures |
| JazzCash via PayFast | Same source classes, separately reviewed | Same categories, not assumed identical to Easypaisa | Conditional P0, separate method scenarios | Written method contract/permission |
| Bank accounts | PF-07, PF-09 partial discovery/direct family | Banks, exact fields/CNIC necessity, bank-specific auth, return, IP treatment | Conditional P0; Demo Bank direct-product eligibility unknown | Verify discovery mappings and approved authorization |
| Authoritative inquiry | PF-09 partial | Independent amount/currency/merchant/receipt/final status binding and status semantics | Blocks verified receipts and real sandbox application | No irreversible credit until full binding established |
| Callback | PF-01 hosted only; no approved direct/Raast contract | Event schema/auth/replay/retry/ack/registration/allowlisting | Mock intake possible; connected workflow conditional | Official callback or approved bounded inquiry alternative |
| Full/partial refund | PF-09 partial; PF-03 contractual obligation | Eligible methods, entitlement, limits/idempotency, status proof, fees | Design manual workflow now; real automation/scenarios conditional | Provider confirmation before completed status |
| Reversal/void/cancel | Card-oriented references do not establish initial methods | Instrument-specific behavior, windows, event evidence | Conditional; never assume hold release equals gateway void | Obtain approved lifecycle contract |
| Settlement report | PF-03/06 commercial | API/file/portal format, receipt/fee/tax/refund adjustments, bank matching | Manual evidence design independent; actual format needed for import | Signed terms and operational matching procedure |
| Zone split/payout | No established product contract | Merchant classification, payout product/permissions/accounting | Not assumed or required to replace current process | Preserve manual withdrawal/payout infrastructure |
| Mobile SDK/component | General SDK claims | Official package/version, native support, security scope, account authorization | No package install on marketing claim | Official mobile artifact + founder review if UX changes |

## 6. Provider clarification request package

Prepare an evidence request; sending mail/messages is not implicitly authorized. Request:

1. Exact sandbox/production bases, API version, complete field and response definitions, examples and test vectors.
2. Merchant credentials' direct API entitlements; separate Raast/wallet/bank credentials or onboarding product if necessary.
3. HMAC key issuance, canonical field order, encoding, separators, normalization and digest format; don't assume hosted secured key reuse.
4. Token expiry/reuse/refresh/scope and customer-IP acquisition accepted for native Convex clients.
5. Official bank/instrument discovery mappings; method-specific minimal fields and approved authorization.
6. RTP/QR dedicated APIs; dynamic/static rules, expiry, customer rejection/cancellation, late payment, same-device QR/app switching/import.
7. Authoritative inquiry binding merchant/environment/Basket ID/provider transaction/amount/currency/final result.
8. Callback event schema/authentication/replay/retry/ack behavior, endpoint registration, domain/IP allowlisting and fixed-egress needs.
9. Idempotency, reference uniqueness and recovery after accepted-but-timed-out initiation; rate limits/cutoffs.
10. Refund/partial refund/reversal/void methods, permissions, status evidence, fees, limits and dispute procedures.
11. Settlement statement/report format, schedule, fees/taxes/reserves/adjustments; no inferred zone payout.
12. Demo Bank compatibility with direct API; separate official wallet/Raast scenarios and native UAT acceptance.
13. Whether Test Order ID is Basket ID or provider transaction ID and what evidence must accompany it.
14. Explicit wallet/top-up/third-party venue/commission/withdrawal model approval and classification; disclosure is not approval.

## 7. Evidence gate for each connected method

Before implementation of a real transport, record official source/version/section, full approved base and contract, merchant permission, sandbox instrument/scenarios, signing/auth vectors and financial verification mechanism. Before activation, add passing sandbox/native/concurrency results and provider acceptance. Unsupported fields/codes remain unknown; do not silently broaden parsers to guessed variants. Provider nonresponse blocks only that workstream.

Hosted-only alternative requires explicit founder approval with affected methods, reason native cannot be met, missing product access, official SDK/component alternatives, compliance/security implications and engineering effort. An onboarding-only hosted test is a separate exception and cannot enable a hosted fallback in production.

### Phase 03 readiness decision

The folder confirms only the existing PF-01 hosted web contract and the account onboarding context already represented by PF-07/PF-08. It does not close a native direct transport for any initial method. The hosted notification hash binds Basket ID, merchant key/ID and error code, but not amount, currency or provider transaction ID; it cannot alone authorize financial application. The guide's current parameter table and examples also differ on required/optional Basket ID and amount, order-date format, and success-code spelling. Do not resolve those differences by assumption.

The hosted sandbox endpoint and sample values are not production configuration, and the presence of sandbox merchant credentials does not establish direct API entitlement. No token expiry/refresh contract, method-specific transaction inquiry, direct callback authentication/acknowledgment, method-specific refund/reversal, settlement file/API, or native SDK was established by the supplied folder. PF-09 remains partial reference material as previously recorded. Method-level status is therefore: RTP, QR, bank account, Easypaisa via PayFast, and JazzCash via PayFast are commercially/account-onboarding supported but technically incomplete for approved native integration; direct method implementation and verification remain blocked. The legacy direct Easypaisa M01 callback is a separate provider contract and remains unresolved.
