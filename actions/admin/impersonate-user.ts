"use server";

import type { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { AuthError, requireAdmin } from "@/lib/auth-helpers";
import { isSuperAdmin } from "@/lib/roles";
import prisma from "@/lib/prisma";
import type { ActionResult } from "@/lib/utils";
import {
  createImpersonationToken,
  createRestoreAdminToken,
} from "@/lib/auth/impersonation-token";
import { dashboardPath } from "@/lib/roles";

function canImpersonateTarget(
  actorRole: UserRole,
  targetRole: UserRole,
): boolean {
  if (isSuperAdmin(actorRole)) return true;
  return targetRole === "CUSTOMER" || targetRole === "SELLER";
}

export async function createImpersonationLink(
  userId: string,
): Promise<ActionResult<{ url: string; redirectTo: string }>> {
  try {
    const session = await requireAdmin();

    if (session.impersonator) {
      return {
        success: false,
        error: "Exit the current login-as session first",
      };
    }

    if (session.user.id === userId) {
      return { success: false, error: "You are already this user" };
    }

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!target) {
      return { success: false, error: "User not found" };
    }

    if (!target.isActive) {
      return { success: false, error: "Cannot login as a disabled account" };
    }

    if (!canImpersonateTarget(session.user.role, target.role)) {
      return {
        success: false,
        error: "You do not have permission to login as this user",
      };
    }

    const token = createImpersonationToken({
      adminId: session.user.id,
      adminRole: session.user.role,
      adminName: session.user.name,
      adminEmail: session.user.email,
      targetUserId: target.id,
    });

    const redirectTo = dashboardPath(target.role);
    const url = `/auth/impersonate?token=${encodeURIComponent(token)}&next=${encodeURIComponent(redirectTo)}`;

    console.info(
      `[impersonate:link] admin=${session.user.id} (${session.user.email}) → user=${target.id} (${target.email})`,
    );

    return { success: true, data: { url, redirectTo } };
  } catch (error) {
    console.error("createImpersonationLink error:", error);
    if (error instanceof AuthError) {
      return { success: false, error: "Admin access required" };
    }
    return { success: false, error: "Failed to start login-as user" };
  }
}

export async function createExitImpersonationLink(): Promise<
  ActionResult<{ url: string }>
> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Not signed in" };
    }
    if (!session.impersonator) {
      return { success: false, error: "You are not viewing as another user" };
    }

    const token = createRestoreAdminToken(session.impersonator.id);
    const next = "/admin/users";
    const url = `/auth/impersonate?token=${encodeURIComponent(token)}&next=${encodeURIComponent(next)}`;

    console.info(
      `[impersonate:exit-link] restore admin=${session.impersonator.id} from user=${session.user.id}`,
    );

    return { success: true, data: { url } };
  } catch (error) {
    console.error("createExitImpersonationLink error:", error);
    return { success: false, error: "Failed to exit login-as session" };
  }
}
