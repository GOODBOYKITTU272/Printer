import { NextResponse } from "next/server";
import { z } from "zod";
import { generateNumericOtp, hashOtp } from "@/lib/auth";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/constants";
import { getRecentOtpTimestamps, insertOtpChallenge } from "@/lib/db";
import { sendOtpEmail } from "@/lib/email";
import {
  findActiveEmployee,
  isAllowedDomainEmail,
  normalizeEmail,
} from "@/lib/sheets";

const SendOtpSchema = z.object({
  email: z.string().email(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SendOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    if (!isAllowedDomainEmail(email)) {
      return NextResponse.json(
        { error: `Only @${ALLOWED_EMAIL_DOMAIN} email addresses are allowed.` },
        { status: 403 }
      );
    }

    const employee = await findActiveEmployee(email);
    if (!employee) {
      return NextResponse.json(
        {
          error:
            "This email is not active in the ApplyWizz Employees sheet. Contact Admin.",
        },
        { status: 403 }
      );
    }

    const thirtySecondsAgo = new Date(Date.now() - 30_000).toISOString();
    const oneHourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const recentTimestamps = await getRecentOtpTimestamps(email, oneHourAgo);

    if (recentTimestamps.length > 0) {
      if (recentTimestamps[0] > thirtySecondsAgo) {
        return NextResponse.json(
          { error: "Please wait 30 seconds before requesting another OTP." },
          { status: 429 }
        );
      }
      if (recentTimestamps.length >= 5) {
        return NextResponse.json(
          { error: "Too many OTP requests. Please try again in an hour." },
          { status: 429 }
        );
      }
    }

    const otp = generateNumericOtp();
    const otpHash = hashOtp(email, otp);
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

    await insertOtpChallenge(email, otpHash, expiresAt);
    await sendOtpEmail(email, otp);

    return NextResponse.json({
      ok: true,
      message: `Verification code sent to ${email}`,
      expiresInSeconds: 300,
    });
  } catch (err) {
    console.error("POST /api/auth/send-otp error:", err);
    return NextResponse.json(
      { error: "Failed to send OTP. Please try again." },
      { status: 500 }
    );
  }
}
