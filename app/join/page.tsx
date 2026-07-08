import { redirect } from "next/navigation";

/**
 * Referral landing page: kindred.app/join?ref=<code> — forwards the code
 * to the login/signup flow, which attaches it to the new account.
 */
export default function JoinPage({
  searchParams,
}: {
  searchParams: { ref?: string };
}) {
  const ref = searchParams.ref?.trim();
  redirect(ref ? `/login?ref=${encodeURIComponent(ref)}` : "/login");
}
