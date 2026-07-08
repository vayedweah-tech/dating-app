/**
 * End-to-end auth flow smoke test (run with: npx tsx scripts/test-auth.ts)
 */
import { prisma } from "../lib/prisma";
import { generateOtpCode, generateAuthToken, getOtpExpiry } from "../lib/otp";
import { normalizePhoneNumber } from "../lib/rate-limit";
import { whatsappService } from "../services/whatsapp";
import { isAtLeast18, parseDob } from "../lib/age";

const TEST_PHONE = "15558887777";

async function main() {
  console.log("=== Kindred Auth Flow Test ===\n");

  const phoneNumber = normalizePhoneNumber(TEST_PHONE);
  const code = generateOtpCode();

  const otp = await prisma.whatsappOtp.create({
    data: { phoneNumber, code, expiresAt: getOtpExpiry(10) },
  });
  console.log("✓ OTP record created:", otp.id);

  const sendResult = await whatsappService.sendOtp({ phoneNumber, code });
  console.log("✓ WhatsApp sendOtp (stubbed):", sendResult);

  const otpRecord = await prisma.whatsappOtp.findFirst({
    where: { phoneNumber, code, used: false, expiresAt: { gt: new Date() } },
  });
  if (!otpRecord) throw new Error("OTP not found");
  console.log("✓ OTP validated from DB");

  const dob = parseDob("2000-01-01")!;
  if (!isAtLeast18(dob)) throw new Error("Age gate failed");

  await prisma.user.deleteMany({ where: { whatsappNumber: phoneNumber } });

  const user = await prisma.user.create({
    data: {
      whatsappNumber: phoneNumber,
      dob,
      gender: "MALE",
      genderPreference: "EVERYONE",
    },
  });
  console.log("✓ User created:", user.id);

  const authToken = generateAuthToken();
  await prisma.whatsappOtp.update({
    where: { id: otpRecord.id },
    data: { used: true, authToken, expiresAt: new Date(Date.now() + 5 * 60 * 1000) },
  });
  console.log("✓ Auth token issued");

  const sessionUser = await prisma.user.findUnique({
    where: { whatsappNumber: phoneNumber },
  });
  if (!sessionUser) throw new Error("User not found after create");
  console.log("✓ Session user lookup OK");

  const interestCount = await prisma.interest.count();
  console.log(`✓ Seed data: ${interestCount} interests in DB`);

  const admin = await prisma.user.findUnique({
    where: { email: "admin@kindred.dev" },
    include: { profile: true },
  });
  console.log(`✓ Admin user: ${admin?.email}, role=${admin?.role}, hasProfile=${!!admin?.profile}`);

  await prisma.user.delete({ where: { id: user.id } });
  console.log("✓ Test user cleaned up");

  console.log("\n=== All auth flow checks passed ===");
}

main()
  .catch((e) => {
    console.error("\n✗ Test failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
