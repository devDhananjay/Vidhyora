"use server";

import { requireAuthOrRedirect } from "@/lib/auth-helpers";
import { syncInsiderMembership } from "@/lib/loyalty/insider-club";
import { revalidatePath } from "next/cache";

export async function changeInsiderMembership(form: FormData) {
  const session = await requireAuthOrRedirect("/account/insider");
  const intent = form.get("intent");
  if (intent !== "join" && intent !== "leave") return;
  await syncInsiderMembership(session.user.id, intent === "join" ? { join: true } : { leave: true });
  revalidatePath("/account/insider");
}
