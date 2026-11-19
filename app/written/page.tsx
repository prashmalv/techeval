import { redirect } from "next/navigation";

/**
 * A link that lost its token (cut off by line-wrapping or a partial copy) lands
 * here. Send the candidate to the portal, where every round scheduled for their
 * email is listed, instead of a bare 404.
 */
export default function IncompleteLinkPage() {
  redirect(`/login?callbackUrl=${encodeURIComponent("/candidate/dashboard")}`);
}
