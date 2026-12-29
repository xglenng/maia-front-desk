import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/packages/db/src";
import { cookieName, sameOrigin } from "@/packages/auth/server";
import { digest, hashPassword, token } from "@/packages/auth/crypto";
import { normalizePhone } from "@/packages/consent/normalize-phone";
import { isSignupRateLimited } from "@/packages/auth/signup-rate-limit";

import { industry, suggestedStaffTerm } from '@/packages/onboarding/industry';
import {isPlanId} from '@/packages/billing/plans';
import {requestStudioEmailVerification} from '@/packages/auth/email-verification.server';

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function validTimezone(value: string) {
  if (value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const duplicateAccountResponse = () => NextResponse.json(
  { error: "An account with these details already exists." },
  { status: 409 }
);

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403 }
    );
  }

  let client;

  try {
    if (await isSignupRateLimited(req)) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Please check your signup information." }, { status: 400 });
    }

    const selectedIndustry = industry.optional().safeParse(body.industry);
    if (!selectedIndustry.success) {
      return NextResponse.json({ error: 'Choose a business industry.' }, { status: 400 });
    }

    const studioName =
      typeof body.studioName === "string" ? body.studioName.trim() : "";

    const ownerName =
      typeof body.ownerName === "string" ? body.ownerName.trim() : "";

    const artistName =
      typeof body.artistName === "string" ? body.artistName.trim() : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string" ? body.password : "";

    const timezone =
      typeof body.timezone === "string" && body.timezone.trim()
        ? body.timezone.trim()
        : "America/Denver";

    if (
      studioName.length < 2 ||
      studioName.length > 120 ||
      ownerName.length < 2 ||
      ownerName.length > 120 ||
      artistName.length < 2 ||
      artistName.length > 120 ||
      email.length < 3 ||
      email.length > 254 ||
      !email.includes("@") ||
      password.length < 10 ||
      password.length > 128 ||
      (body.timezone !== undefined && typeof body.timezone !== "string") ||
      !validTimezone(timezone)
    ) {
      return NextResponse.json(
        { error: "Please check your signup information." },
        { status: 400 }
      );
    }

    let contactPhone: string | undefined;
    if (body.contactPhone !== undefined) {
      try {
        if (typeof body.contactPhone !== "string" || body.contactPhone.length > 40) throw new Error();
        const rawPhone = body.contactPhone.trim();
        if (rawPhone) {
          if (!/^\+?[\d(). -]+$/.test(rawPhone)) throw new Error();
          contactPhone = normalizePhone(rawPhone);
        }
      } catch {
        return NextResponse.json({ error: "Enter a valid business contact phone number." }, { status: 400 });
      }
    }

    const baseSlug = slugify(studioName);

    if (!baseSlug) {
      return NextResponse.json(
        { error: "Please enter a valid studio name." },
        { status: 400 }
      );
    }

    client = await pool.connect();
    await client.query("BEGIN");

    // Serialize matching signup identities even before the unique index is
    // deployed. The index remains necessary for writes outside this route.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`signup-email:${email}`]);
    const existingIdentity = await client.query(
      "SELECT id FROM users WHERE lower(btrim(email))=$1 LIMIT 1",
      [email]
    );
    if (existingIdentity.rowCount) {
      await client.query("ROLLBACK");
      return duplicateAccountResponse();
    }

    // Owners may independently choose the same studio name. Serialize slug
    // allocation so both signups succeed with distinct public URLs.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`signup-slug:${baseSlug}`]);

    // Generate a unique organization slug.
    let slug = baseSlug;
    let suffix = 1;

    let organization;
    while (true) {
      const organizationResult = await client.query(
        `INSERT INTO organizations(name, slug, timezone, public_name, welcome_pending)
         VALUES($1, $2, $3, $1, true)
         ON CONFLICT (slug) DO NOTHING
         RETURNING id, name, slug`,
        [studioName, slug, timezone]
      );
      if (organizationResult.rowCount) {
        organization = organizationResult.rows[0];
        break;
      }
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }

    if (selectedIndustry.data) {
      const industries = [selectedIndustry.data];
      await client.query('UPDATE organizations SET industries=$2::jsonb, staff_term=$3 WHERE id=$1', [
        organization.id, JSON.stringify(industries), suggestedStaffTerm(industries)
      ]);
    }

    if (body.publishContact === true) {
      await client.query("UPDATE organizations SET public_email=$2, public_phone=$3 WHERE id=$1",
        [organization.id, email, contactPhone ?? null]);
    }

    if (contactPhone) {
      await client.query(
        `INSERT INTO compliance_profiles (organization_id, business_name, business_address, contact_email, website_url, contact_phone)
         VALUES ($1, $2, '', $3, '', $4)`,
        [organization.id, studioName, email, contactPhone]
      );
    }

    // Public operating hours are separate from provider availability.
    await client.query(`
      WITH location AS (
        INSERT INTO studio_locations (organization_id, name, timezone, is_primary, business_hours_configured)
        VALUES ($1, $2, $3, true, true)
        RETURNING id
      )
      INSERT INTO studio_business_hours (organization_id, location_id, day_of_week, start_minute, end_minute)
      SELECT $1, location.id, day, 480, 1020 FROM location CROSS JOIN generate_series(0, 6) AS weekdays(day)
    `, [organization.id, studioName, timezone]);

    const userResult = await client.query(
      `INSERT INTO users(organization_id, email, name, role)
       VALUES($1, $2, $3, 'OWNER')
       RETURNING id`,
      [organization.id, email, ownerName]
    );

    const user = userResult.rows[0];

    await client.query(
      `INSERT INTO auth_credentials(user_id, password_hash, active)
       VALUES($1, $2, true)`,
      [user.id, hashPassword(password)]
    );

    const artistResult = await client.query(
      `INSERT INTO artists(
         organization_id,
         user_id,
         display_name,
         ai_mode
       )
       VALUES($1, $2, $3, 'DRAFT')
       RETURNING id, display_name`,
      [organization.id, user.id, artistName]
    );

    const artist = artistResult.rows[0];

    await client.query(`INSERT INTO studio_email_verifications(organization_id,owner_id,email) VALUES($1,$2,$3)`,[organization.id,user.id,email]);

    const selectedPlan=isPlanId(body.plan)?body.plan:'starter';
    await client.query('INSERT INTO studio_trials(organization_id,owner_id,plan_id,ai_addon) VALUES($1,$2,$3,$4)',[organization.id,user.id,selectedPlan,body.aiAddon===true&&selectedPlan!=='premium']);

    const rawToken = token();

    await client.query(
      `INSERT INTO auth_sessions(token_hash, user_id, expires_at)
       VALUES($1, $2, now() + interval '7 days')`,
      [digest(rawToken), user.id]
    );

    await client.query("SAVEPOINT welcome_email");
    try {
      await client.query(
        `INSERT INTO owner_welcome_emails(organization_id, owner_id)
         VALUES($1, $2) ON CONFLICT (organization_id) DO NOTHING`,
        [organization.id, user.id]
      );
      await client.query("RELEASE SAVEPOINT welcome_email");
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT welcome_email");
      await client.query("RELEASE SAVEPOINT welcome_email");
      console.error("Welcome email could not be queued", { errorType: error instanceof Error ? error.name : "UnknownError" });
    }

    await client.query("COMMIT");

    // Sending failure never loses the new account; the owner can resend after signing in.
    try { await requestStudioEmailVerification(organization.id,user.id,{plan:typeof body.plan==='string'?body.plan:undefined,aiAddon:body.aiAddon===true}); }
    catch { console.error('Studio verification email could not be requested'); }

    const response = NextResponse.json(
      {
        ok: true,
        emailVerificationRequired: true,
        organizationId: organization.id,
        organizationSlug: organization.slug,
        artistId: artist.id
      },
      { status: 201 }
    );

    response.cookies.set(cookieName, rawToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 604800
    });

    return response;
  } catch (error: unknown) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {}
    }

    const code = error && typeof error === "object" && "code" in error ? String(error.code) : undefined;
    if (code === "23505") {
      return duplicateAccountResponse();
    }

    if (error instanceof SyntaxError) return NextResponse.json({ error: "Please check your signup information." }, { status: 400 });
    console.error("Signup failed", { errorType: error instanceof Error ? error.name : "UnknownError", code });

    return NextResponse.json(
      { error: "Unable to create studio." },
      { status: 500 }
    );
  } finally {
    client?.release();
  }
}
