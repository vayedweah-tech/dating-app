import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Blocks banned and suspended users at login.
 * Throwing in authorize() surfaces the message as signIn's error result.
 */
function assertAccountActive(user: User): void {
  if (user.role === "BANNED") {
    throw new Error("Your account has been permanently banned.");
  }
  if (user.suspendedUntil && user.suspendedUntil > new Date()) {
    const until = user.suspendedUntil.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    throw new Error(`Your account is suspended until ${until}.`);
  }
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      id: "whatsapp-otp",
      name: "WhatsApp OTP",
      credentials: {
        phoneNumber: { label: "Phone", type: "text" },
        authToken: { label: "Auth Token", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.phoneNumber || !credentials?.authToken) {
          return null;
        }

        const phoneNumber = credentials.phoneNumber.replace(/\D/g, "");

        const otpRecord = await prisma.whatsappOtp.findFirst({
          where: {
            phoneNumber,
            authToken: credentials.authToken,
            used: true,
            expiresAt: { gt: new Date(Date.now() - 5 * 60 * 1000) },
          },
          orderBy: { createdAt: "desc" },
        });

        if (!otpRecord) return null;

        const user = await prisma.user.findUnique({
          where: { whatsappNumber: phoneNumber },
        });

        if (!user) return null;

        assertAccountActive(user);

        return {
          id: user.id,
          whatsappNumber: user.whatsappNumber,
          role: user.role,
          verifiedStatus: user.verifiedStatus,
        };
      },
    }),
    CredentialsProvider({
      id: "email-password",
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase() },
        });

        if (!user?.passwordHash) return null;

        const valid = await bcrypt.compare(
          credentials.password,
          user.passwordHash
        );
        if (!valid) return null;

        assertAccountActive(user);

        return {
          id: user.id,
          email: user.email,
          whatsappNumber: user.whatsappNumber,
          role: user.role,
          verifiedStatus: user.verifiedStatus,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.verifiedStatus = user.verifiedStatus;
        token.whatsappNumber = user.whatsappNumber;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.verifiedStatus = token.verifiedStatus as string;
        session.user.whatsappNumber = token.whatsappNumber as string;
      }
      return session;
    },
  },
};
