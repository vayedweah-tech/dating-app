import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: string;
      verifiedStatus: string;
      whatsappNumber?: string;
    } & DefaultSession["user"];
  }

  interface User {
    id: string;
    role: string;
    verifiedStatus: string;
    whatsappNumber?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: string;
    verifiedStatus: string;
    whatsappNumber?: string;
  }
}

export type ApiError = {
  error: string;
  details?: unknown;
};

export type SendOtpResponse = {
  ok: boolean;
  message: string;
  stubbed?: boolean;
};

export type VerifyOtpResponse = {
  ok: boolean;
  authToken: string;
  isNewUser: boolean;
  needsOnboarding: boolean;
};
