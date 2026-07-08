import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;

    if (path === "/login" && token) {
      return NextResponse.redirect(new URL("/", req.url));
    }

    if (path.startsWith("/admin") && token?.role !== "ADMIN") {
      return NextResponse.redirect(new URL("/", req.url));
    }

    if (path === "/onboarding" && token?.verifiedStatus === "VERIFIED") {
      return NextResponse.redirect(new URL("/discover", req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        const path = req.nextUrl.pathname;

        if (path === "/login") return true;
        // Referral landing page redirects into /login
        if (path === "/join") return true;
        if (path.startsWith("/api/auth")) return true;
        // Webhooks are authenticated via signature, not session
        if (path.startsWith("/api/webhooks")) return true;
        // Health check must be reachable by load balancers
        if (path === "/api/health") return true;
        // PWA assets must load without a session
        if (path === "/manifest.json" || path === "/sw.js") return true;

        if (path === "/onboarding") return !!token;

        return !!token;
      },
    },
  }
);

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
