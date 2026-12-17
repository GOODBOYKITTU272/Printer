import { NextResponse } from "next/server";
import { z } from "zod";
import {
  EMP_COOKIE_NAME,
  EMPLOYEE_COOKIE_OPTIONS,
  hashOtp,
  signEmployeeCookie,
  timingSafeEqualStr,
} from "@/lib/auth";
import { getRoleCapabilities } from "@/lib/permissions";
import {
  findLatestUnusedOtp,
  incrementOtpAttempt,
  markOtpUsed,
} from "@/lib/db";
import { findActiveEmployee, normalizeEmail } from "@/lib/sheets";

const VerifyOtpSchema = z.object({
  email: z.string().email(),
  otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = VerifyOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a valid email and 6-digit OTP." },
        { status: 400 }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const employee = await findActiveEmployee(email);
    if (!employee) {
      return NextResponse.json(
        { error: "Employee email is inactive or unauthorized." },
        { status: 403 }
      );
    }

    const challenge = await findLatestUnusedOtp(email);
    if (!challenge) {
      return NextResponse.json(
        { error: "No active OTP found. Tap Send OTP first." },
        { status: 400 }
      );
    }

    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { error: "OTP has expired. Request a new code." },
        { status: 400 }
      );
    }

    if (challenge.attempts >= 5) {
      return NextResponse.json(
        { error: "Too many wrong attempts. Request a new OTP." },
        { status: 429 }
      );
    }

    const expectedHash = hashOtp(email, parsed.data.otp);
    if (!timingSafeEqualStr(expectedHash, challenge.otp_hash)) {
      await incrementOtpAttempt(challenge.id, challenge.attempts + 1);
      return NextResponse.json(
        { error: "Incorrect verification code." },
        { status: 400 }
      );
    }

    await markOtpUsed(challenge.id);

    const token = await signEmployeeCookie(email);
    const caps = getRoleCapabilities(employee.role);
    const res = NextResponse.json({
      authenticated: true,
      email: employee.email,
      name: employee.name,
      employeeId: employee.employeeId,
      role: employee.role,
      designation: employee.designation,
      shift: employee.shift,
      unlimitedPrinting: caps.unlimitedPrinting,
      canAccessAdmin: caps.canAccessAdmin,
      canAccessOperator: caps.canSubmitChecklist,
    });
    res.cookies.set(EMP_COOKIE_NAME, token, EMPLOYEE_COOKIE_OPTIONS);
    return res;
  } catch (err) {
    console.error("POST /api/auth/verify-otp error:", err);
    return NextResponse.json(
      { error: "OTP verification failed." },
      { status: 500 }
    );
  }
}
