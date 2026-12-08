import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registrationReadiness, type A2pRegistrationInput } from "../a2p";
import { assertCampaignPublicUrls, campaignPreview } from "../campaign";
import { createCampaign } from "@integrations/twilio-compliance";
import { sendSms, twilioMessageStatusCallbackUrl } from "@integrations/twilio";
import { normalizeTwilioMessageStatus, shouldApplyTwilioMessageStatus, STATUS_CALLBACK_LOOKUP_DELAYS_MS } from "@integrations/twilio-message-status";
import { isInboundPhoneRoutable } from "@integrations/twilio-routing";

test("registration readiness identifies missing campaign data", () => {
  const result = registrationReadiness({ businessName: "Studio", subscriberOptIn: false });
  assert.equal(result.ready, false);
  assert.ok(result.missing.includes("Published Privacy Policy"));
  assert.ok(result.missing.includes("At least two sample messages"));
  assert.ok(result.missing.includes("Subscriber opt-in confirmation"));
});

test("registration readiness accepts a complete profile", () => {
  const value = "configured";
  const result = registrationReadiness({
    businessName: value, businessAddress: value, websiteUrl: value, contactEmail: value,
    privacyPolicyUrl: value, termsUrl: value, legalPagesAcceptedAt: new Date(), businessType: value,
    businessRegistrationNumberEncrypted: value, contactFirstName: value, contactLastName: value,
    contactPhone: value, representativeBusinessTitle: value, representativeJobPosition: value,
    addressLine1: value, city: value, region: value, postalCode: value,
    industry: value, campaignUseCase: value, campaignDescription: value,
    messageFlow: value, sampleMessages: ["one", "two"], optInKeywords: ["START"],
    helpMessage: value, optOutMessage: value, subscriberOptIn: true, consentFormReady: true
  });
  assert.equal(result.ready, true);
  assert.deepEqual(result.missing, []);
});

test("campaign preview preserves saved standard copy and generates per-mode consent defaults", () => {
  const profile = {
    businessName: "Maia Test Tattoo", campaignDescription: "Saved description for this studio.",
    sampleMessages: ["Saved sample one.", "Saved sample two."], campaignUseCase: "CUSTOMER_CARE",
    hasEmbeddedLinks: false, hasEmbeddedPhoneNumbers: true, contactEmail: "support@example.com", contactPhone: "+15555550100",
    websiteUrl: "https://studio.example.com", privacyPolicyUrl: "https://studio.example.com/privacy",
    termsUrl: "https://studio.example.com/terms"
  };
  const hosted = campaignPreview(profile, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/studio/artist" });
  assert.equal(hosted.description, profile.campaignDescription);
  assert.deepEqual(hosted.samples, profile.sampleMessages);
  assert.deepEqual(hosted.optInKeywords, ["START", "UNSTOP"]);
  assert.equal(hosted.optInKeywords.includes("YES"), false);
  const generated = campaignPreview({ ...profile, campaignDescription: null, sampleMessages: null }, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/studio/artist" });
  assert.match(generated.description, /checked box records consent; a second YES reply is not required/i);
  assert.equal(generated.samples.length, 2);
  assert.match(generated.samples[0], /Reply STOP to opt out or HELP for help/);
  assert.match(hosted.messageFlow, /no second YES reply is required/i);
  assert.match(hosted.messageFlow, /support@example\.com/);
  assert.doesNotMatch(hosted.messageFlow, /Disable or match Twilio's automatic HELP reply/);
  assert.equal(hosted.hasEmbeddedLinks, false);
  assert.equal(hosted.hasEmbeddedPhone, true);
  assert.match(hosted.helpMessage, /support@example.com/);
  const phoneHelp = campaignPreview({ ...profile, contactEmail: null, websiteUrl: null }, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/studio/artist" });
  assert.match(phoneHelp.helpMessage, /\+15555550100/);
  assert.equal(phoneHelp.hasEmbeddedPhone, true);
  const websiteHelp = campaignPreview({ ...profile, contactEmail: null }, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/studio/artist" });
  assert.match(websiteHelp.helpMessage, /https:\/\/studio\.example\.com/);
  assert.equal(websiteHelp.hasEmbeddedLinks, true);

  const inbound = campaignPreview(profile, { mode: "INBOUND_SMS_CONFIRMATION", publicUrl: "https://studio.example.com/contact" });
  assert.match(inbound.description, /does not treat the initial inbound message as subscription consent/i);
  assert.match(inbound.samples[0], /Reply YES/);
  assert.deepEqual(inbound.optInKeywords, ["YES", "START", "UNSTOP"]);
  assert.equal(inbound.hasEmbeddedLinks, true);
  assert.match(inbound.messageFlow, /https:\/\/studio\.example\.com\/contact/);
  assert.match(inbound.messageFlow, /support@example\.com/);
  assert.doesNotMatch(inbound.messageFlow, /Disable or match Twilio's automatic HELP reply/);
});

test("hosted campaign readiness uses effective preview when legacy campaign columns are blank or stale", () => {
  const profile: A2pRegistrationInput = {
    businessName: "Maia Test Tattoo", businessAddress: "1 Main St, Anytown, CA 90000",
    websiteUrl: "https://studio.example.com", contactEmail: "support@example.com",
    privacyPolicyUrl: "https://studio.example.com/privacy", termsUrl: "https://studio.example.com/terms",
    legalPagesAcceptedAt: new Date(), businessType: "LLC", businessRegistrationNumberEncrypted: "encrypted-ein",
    contactFirstName: "Maia", contactLastName: "Owner", contactPhone: "+15555550100",
    representativeBusinessTitle: "Owner", representativeJobPosition: "Other", addressLine1: "1 Main St",
    city: "Anytown", region: "CA", postalCode: "90000", industry: "CONSUMER",
    campaignUseCase: null, campaignDescription: null, messageFlow: null, sampleMessages: [],
    optInKeywords: ["START", "YES"], helpMessage: null, optOutMessage: "Old custom STOP reply",
    subscriberOptIn: true
  };
  const preview = campaignPreview({
    businessName: profile.businessName!, campaignDescription: profile.campaignDescription,
    sampleMessages: profile.sampleMessages, campaignUseCase: profile.campaignUseCase,
    contactEmail: profile.contactEmail, contactPhone: profile.contactPhone, websiteUrl: profile.websiteUrl,
    privacyPolicyUrl: profile.privacyPolicyUrl, termsUrl: profile.termsUrl,
  }, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/maia-test-tattoo/atest" });
  const readiness = registrationReadiness(profile, preview, true);
  assert.equal(readiness.ready, true);
  assert.deepEqual(readiness.missing, []);
  assert.deepEqual(preview.optInKeywords, ["START", "UNSTOP"]);
  assert.doesNotMatch(preview.messageFlow, /text YES/i);
});

test("effective campaign copy does not hide missing business identity or address fields", () => {
  const profile: A2pRegistrationInput = {
    businessName: "Maia Test Tattoo", businessAddress: "", websiteUrl: "https://studio.example.com",
    contactEmail: "support@example.com", privacyPolicyUrl: "https://studio.example.com/privacy",
    termsUrl: "https://studio.example.com/terms", legalPagesAcceptedAt: new Date(), businessType: null,
    businessRegistrationNumberEncrypted: null, contactFirstName: "Maia", contactLastName: "Owner",
    contactPhone: "+15555550100", representativeBusinessTitle: null, representativeJobPosition: null,
    addressLine1: null, city: null, region: null, postalCode: null, industry: "CONSUMER",
    campaignUseCase: null, campaignDescription: null, messageFlow: null, sampleMessages: [],
    optInKeywords: [], helpMessage: null, optOutMessage: null, subscriberOptIn: true
  };
  const preview = campaignPreview({
    businessName: profile.businessName!, websiteUrl: profile.websiteUrl, contactEmail: profile.contactEmail,
    privacyPolicyUrl: profile.privacyPolicyUrl, termsUrl: profile.termsUrl,
  }, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/maia-test-tattoo/atest" });
  const readiness = registrationReadiness(profile, preview, true);
  assert.equal(readiness.ready, false);
  for (const missing of ["Business type", "EIN or business registration number", "Authorized representative title", "Authorized representative job position", "Street address", "City", "State / region", "Postal code"]) {
    assert.ok(readiness.missing.includes(missing), `${missing} remains required`);
  }
});

test("campaign submission validates every referenced URL together", () => {
  const profile = { businessName: "Studio", websiteUrl: "https://studio.example.com", privacyPolicyUrl: "https://studio.example.com/privacy", termsUrl: "https://studio.example.com/terms" };
  assert.doesNotThrow(() => assertCampaignPublicUrls(profile, "https://studio.example.com/book", "https://maia.example.com"));
  for (const value of ["http://localhost", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://192.168.1.2"]) {
    assert.throws(() => assertCampaignPublicUrls({ ...profile, websiteUrl: value }, "https://studio.example.com/book", "https://maia.example.com"));
    assert.throws(() => assertCampaignPublicUrls(profile, value, "https://maia.example.com"));
  }
  assert.throws(() => assertCampaignPublicUrls(profile, "https://studio.example.com/book", "http://localhost:3000"));
});

test("createCampaign sends the exact previewed fields and public consent URL", async t => {
  const profile = {
    businessName: "Maia Test Tattoo", campaignDescription: "Saved description for this studio.",
    sampleMessages: ["Studio’s invoice: \"Piercing & jewelry\". Reply STOP.\nPay securely.", "Sample two with HELP instructions."],
    campaignUseCase: "CUSTOMER_CARE", hasEmbeddedLinks: true, hasEmbeddedPhoneNumbers: false,
    contactEmail: "support@example.com", websiteUrl: "https://studio.example.com",
    privacyPolicyUrl: "https://studio.example.com/privacy", termsUrl: "https://studio.example.com/terms"
  };
  const preview = campaignPreview(profile, { mode: "HOSTED", publicUrl: "https://maia.example.com/book/studio/artist" });
  let requestUrl = "";
  let form = new URLSearchParams();
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal((init?.headers as Record<string,string>)["Content-Type"], "application/x-www-form-urlencoded");
    requestUrl = String(input);
    form = new URLSearchParams(String(init?.body || ""));
    return new Response(JSON.stringify({ sid: "QE_TEST" }), { status: 201, headers: { "Content-Type": "application/json" } });
  });
  await createCampaign({ accountSid: "AC_TEST", authToken: "test-token" }, {
    serviceSid: "MG_TEST", brandSid: "BN_TEST", description: preview.description,
    messageFlow: preview.messageFlow, samples: preview.samples, useCase: preview.useCase,
    hasLinks: preview.hasEmbeddedLinks, hasPhoneNumbers: preview.hasEmbeddedPhone,
    privacyUrl: preview.privacyUrl, termsUrl: preview.termsUrl
  });

  assert.equal(requestUrl, "https://messaging.twilio.com/v1/Services/MG_TEST/Compliance/Usa2p");
  const scalarFields = new URLSearchParams(form);
  scalarFields.delete("MessageSamples");
  assert.deepEqual(form.getAll("MessageSamples"), preview.samples);
  assert.equal([...form.keys()].some(key => key.startsWith("MessageSamples[")), false);
  assert.deepEqual(Object.fromEntries(scalarFields), {
    BrandRegistrationSid: "BN_TEST",
    Description: preview.description,
    MessageFlow: preview.messageFlow,
    UsAppToPersonUsecase: "CUSTOMER_CARE",
    HasEmbeddedLinks: "true",
    HasEmbeddedPhone: "false",
    PrivacyPolicyUrl: "https://studio.example.com/privacy",
    TermsAndConditionsUrl: "https://studio.example.com/terms"
  });
  assert.match(form.get("MessageFlow") || "", /https:\/\/maia\.example\.com\/book\/studio\/artist/);
});

test("outbound SMS uses its artist Messaging Service and status callback URL", async t => {
  const previousBase = process.env.TWILIO_WEBHOOK_BASE_URL;
  process.env.TWILIO_WEBHOOK_BASE_URL = "https://maia.example.com/";
  let form = new URLSearchParams();
  t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    form = new URLSearchParams(String(init?.body || ""));
    return new Response(JSON.stringify({ sid: "SM_TEST", status: "queued", to: "+15555550100", from: "+15555550199" }), { status: 201, headers: { "Content-Type": "application/json" } });
  });
  try {
    assert.equal(twilioMessageStatusCallbackUrl(), "https://maia.example.com/api/twilio/message-status");
    assert.equal(twilioMessageStatusCallbackUrl("11111111-1111-4111-8111-111111111111"), "https://maia.example.com/api/twilio/message-status?messageId=11111111-1111-4111-8111-111111111111");
    await sendSms({ accountSid: "AC_TEST", authToken: "test-token", to: "+15555550100", body: "test", messagingServiceSid: "MG_ARTIST" });
    assert.equal(form.get("MessagingServiceSid"), "MG_ARTIST");
    assert.equal(form.get("StatusCallback"), "https://maia.example.com/api/twilio/message-status");
    assert.equal(form.has("From"), false);
  } finally {
    if (previousBase === undefined) delete process.env.TWILIO_WEBHOOK_BASE_URL;
    else process.env.TWILIO_WEBHOOK_BASE_URL = previousBase;
  }
});

test("Twilio delivery states advance monotonically and terminal callbacks cannot regress", () => {
  assert.equal(normalizeTwilioMessageStatus("QUEUED"), "queued");
  assert.equal(shouldApplyTwilioMessageStatus("queued", "sent"), true);
  assert.equal(shouldApplyTwilioMessageStatus("sent", "delivered"), true);
  assert.equal(shouldApplyTwilioMessageStatus("delivered", "delivered"), false);
  assert.equal(shouldApplyTwilioMessageStatus("delivered", "sent"), false);
  assert.equal(shouldApplyTwilioMessageStatus("failed", "delivered"), false);
  assert.equal(shouldApplyTwilioMessageStatus("undelivered", "delivered"), false);
  assert.equal(shouldApplyTwilioMessageStatus("queued", "not-a-status"), false);
  assert.deepEqual(STATUS_CALLBACK_LOOKUP_DELAYS_MS, [50, 100, 200, 400]);
});

test("message status callback is signed, tenant-scoped, idempotent, and stores only status metadata", () => {
  const callback = readFileSync("app/api/twilio/message-status/route.ts", "utf8");
  assert.match(callback, /validateTwilioSignature\(/);
  assert.match(callback, /twilioAccounts\.accountSid, accountSid/);
  assert.match(callback, /c\.organization_id = \$2/);
  assert.match(callback, /account\?\.organizationId \|\| null/);
  assert.match(callback, /request\.nextUrl\.searchParams\.get\("messageId"\)/);
  assert.match(callback, /WHERE m\.id = \$1::uuid/);
  assert.match(callback, /m\.external_message_id IS NULL OR m\.external_message_id = \$3::text/);
  assert.match(callback, /status: incomingStatus/);
  assert.match(callback, /status: 202/);
  assert.match(callback, /STATUS_CALLBACK_LOOKUP_DELAYS_MS\.length \+ 1/);
  assert.match(callback, /FOR UPDATE OF m/);
  assert.match(callback, /shouldApplyTwilioMessageStatus\(/);
  assert.match(callback, /ErrorCode/);
  assert.match(callback, /deliveryUpdatedAt/);
  assert.doesNotMatch(callback, /params\.(Body|To|From)|authToken.*details/);
});

test("inbound outbound replies use the artist Messaging Service when available", () => {
  const inbound = readFileSync("app/api/twilio/inbound/route.ts", "utf8");
  assert.match(inbound, /messagingServiceSid \? \{ messagingServiceSid \} : \{ from \}/);
  assert.match(inbound, /number\.twilioMessagingServiceSid\)/);
});

test("registration API is authoritative and the client only renders its campaign preview", () => {
  const api = readFileSync("app/api/compliance/registration/route.ts", "utf8");
  const page = readFileSync("components/sms/campaign-registration.tsx", "utf8");
  const live = readFileSync("packages/compliance/live-registration.ts", "utf8");
  assert.match(api, /campaignPreview\(campaignProfile/);
  assert.match(api, /messageFlow: campaign\?\.messageFlow.*campaign \}/);
  assert.match(api, /campaignUseCase: campaign\.useCase/);
  assert.match(api, /registrationReadiness\(profile, consentForms\.rows\[0\]\?\.campaign, consentForms\.ready\)/);
  assert.match(page, /setProfile\(data\.profile\)/);
  assert.doesNotMatch(page, /campaignPreview|packages\/compliance\/campaign|packages\/consent/);
  assert.match(page, /sample1: data\.profile\.sampleMessages\?\.\[0\]/);
  assert.match(live, /campaignPreview\(profile/);
  assert.ok(live.indexOf("assertCampaignPublicUrls(profile, optInUrl, appBaseUrl())") < live.indexOf("createCampaign(resource.credentials"));
});

test("HELP is handled before AI and hosted checkbox evidence is recorded directly", () => {
  const inbound = readFileSync("app/api/twilio/inbound/route.ts", "utf8");
  const booking = readFileSync("app/api/public/booking-inquiries/route.ts", "utf8");
  assert.ok(inbound.indexOf("if (action === 'HELP')") < inbound.indexOf("const aiData = await runMaiaAgent("));
  assert.match(inbound, /helpResponse\(surface\?\.organization\.name/);
  assert.match(inbound, /source: 'INBOUND_SMS_CONFIRMATION'/);
  assert.match(inbound, /pendingSmsConfirmationMatches\(pending\.confirmation, scope\)/);
  assert.match(inbound, /OptOutType/);
  assert.match(inbound, /decision === 'SUPPRESS'\) return xmlResponse\(\)/);
  assert.match(inbound, /'apiStatus'::text, \$\{sent\.status\}::text/);
  assert.match(inbound, /twilioMessageStatusCallbackUrl\(localMessageId\)/);
  assert.match(inbound, /'AI_REPLY', number\.twilioMessagingServiceSid, aiData\.messageId\)/);
  assert.match(booking, /consented: input\.smsConsent/);
  assert.match(booking, /source: "HOSTED_WEB_FORM"/);
  assert.match(booking, /resolvePublicIntakeClient\(tx,/);
  assert.match(booking, /ipAddress: request\.headers/);
  assert.match(booking, /userAgent: request\.headers/);
  const studioSms = readFileSync("packages/integrations/studio-sms.ts", "utf8");
  assert.match(studioSms, /hasScopedSmsConsent\(scope\)/);
  assert.match(studioSms, /client\?\.smsConsentStatus!=='OPTED_OUT'/);
  assert.match(studioSms, /if\(!permitted\)throw new StudioSmsUnavailableError/);
  assert.match(studioSms, /hasInvoiceSmsPermission\(\{\.\.\.scope,invoiceId:input\.invoiceId\}\)/);
});

test("inbound routing accepts mapped pending temporary Twilio numbers without enabling outbound", () => {
  const pending = { provider: "twilio", organizationId: "org-1", artistId: "artist-1", lifecycleRole: "TEMPORARY", retireAfter: null, active: false, complianceStatus: "NOT_REGISTERED" };
  assert.equal(isInboundPhoneRoutable(pending), true);
  const sendRoute = readFileSync("app/api/twilio/send/route.ts", "utf8");
  assert.match(sendRoute, /!number\.active \|\| !\["APPROVED", "MOCK_APPROVED"\]/);
  const studioSms = readFileSync("packages/integrations/studio-sms.ts", "utf8");
  assert.match(studioSms, /!maySendStudioSms\(number\.complianceStatus\)/);
  assert.match(readFileSync("packages/integrations/studio-sms-policy.ts", "utf8"), /nodeEnvironment !== 'production'/);
});

test("inbound routing rejects unknown, unmapped, expired, and retired numbers", () => {
  assert.equal(isInboundPhoneRoutable(undefined), false);
  assert.equal(isInboundPhoneRoutable({ provider: "twilio", organizationId: "org-1", artistId: null, lifecycleRole: "TEMPORARY", retireAfter: null }), false);
  assert.equal(isInboundPhoneRoutable({ provider: "twilio", organizationId: "org-1", artistId: "artist-1", lifecycleRole: "TEMPORARY_GRACE", retireAfter: new Date("2026-10-05T00:00:00Z") }, new Date("2026-10-06T00:00:00Z")), false);
  for (const lifecycleRole of ["RETIRED", "RELEASED", "DEPROVISIONED", "UNKNOWN"]) {
    assert.equal(isInboundPhoneRoutable({ provider: "twilio", organizationId: "org-1", artistId: "artist-1", lifecycleRole, retireAfter: null }), false);
  }
});

test("mapped pending numbers reach HELP without an inbound active filter or outbound bypass", () => {
  const inbound = readFileSync("app/api/twilio/inbound/route.ts", "utf8");
  assert.match(inbound, /isInboundPhoneRoutable\(\{ provider: number\.provider/);
  assert.match(inbound, /innerJoin\(artists, and\(eq\(artists\.id, phoneNumbers\.artistId\), eq\(artists\.organizationId, phoneNumbers\.organizationId\)\)\)/);
  assert.match(inbound, /innerJoin\(organizations, eq\(organizations\.id, phoneNumbers\.organizationId\)\)/);
  const lookup = inbound.slice(inbound.indexOf("const [mapping]"), inbound.indexOf("if (!mapping)"));
  assert.doesNotMatch(lookup, /phoneNumbers\.active/);
  assert.match(inbound, /if \(action === 'HELP'\)/);
  assert.match(inbound, /await recordOutbound\(conv\.id, from, to, body/);
  assert.match(inbound, /outbound_reply_attempted/);
  assert.match(inbound, /outbound_reply_failed/);
  assert.match(inbound, /outbound_reply_succeeded/);
  const sendRoute = readFileSync("app/api/twilio/send/route.ts", "utf8");
  assert.match(sendRoute, /!number\.active \|\| !\["APPROVED", "MOCK_APPROVED"\]/);
  const studioSms = readFileSync("packages/integrations/studio-sms.ts", "utf8");
  assert.match(studioSms, /!maySendStudioSms\(number\.complianceStatus\)/);
});

test("invalid Twilio signatures are diagnosed safely and still return 403 before message processing", () => {
  const inbound = readFileSync("app/api/twilio/inbound/route.ts", "utf8");
  const handler = inbound.slice(inbound.indexOf("export async function POST"));
  const signatureBlock = handler.slice(handler.indexOf("const signature ="), handler.indexOf("// Twilio retries"));
  assert.match(signatureBlock, /const signaturePresent = Boolean\(signature\)/);
  assert.match(signatureBlock, /const signatureValid = Boolean\(signature && validateTwilioSignature\(/);
  assert.equal((signatureBlock.match(/validateTwilioSignature\(/g) || []).length, 1);
  assert.match(signatureBlock, /step|logInbound\('signature_validation'/);
  assert.match(signatureBlock, /signaturePresent,/);
  assert.match(signatureBlock, /signatureValid,/);
  assert.match(signatureBlock, /validationUrl: publicUrl/);
  assert.match(signatureBlock, /credentialSource: account \? 'subaccount' : 'parent'/);
  assert.match(signatureBlock, /accountSid: maskedAccountSid\(/);
  assert.match(signatureBlock, /reason: 'invalid_twilio_signature'/);
  assert.match(signatureBlock, /new NextResponse\('Invalid Twilio signature', \{ status: 403 \}\)/);
  assert.ok(handler.indexOf("if (!signatureValid)") < handler.indexOf("// Twilio retries"));
  assert.ok(handler.indexOf("if (!signatureValid)") < handler.indexOf("await recordInbound("));
  assert.match(signatureBlock, /logInbound\('signature_validation'/);
  assert.doesNotMatch(inbound, /persistSignatureDiagnostic|INBOUND_WEBHOOK|SIGNATURE_VALIDATION/);
  assert.match(handler, /reason: 'missing_required_fields'/);
  assert.match(handler, /logInbound\('destination_unmapped'/);
  assert.match(handler, /logInbound\('destination_not_routable'/);
  assert.match(handler, /reason: 'duplicate_message_sid'/);
});
