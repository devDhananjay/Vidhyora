import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { authConfig, googleProvider } from "@/lib/auth.config";
import {
  hashOtp,
  normalizeIndianPhone,
  phoneAccountEmail,
  phoneLocalDigits,
} from "@/lib/sms/send-sms";
import { verifyImpersonationToken } from "@/lib/auth/impersonation-token";
import { PHONE_OTP_TEMPORARILY_DISABLED } from "@/lib/auth/otp-config";
import { isPlatformAdmin, isSuperAdmin } from "@/lib/roles";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const phoneOtpSchema = z.object({
  phone: z.string().min(10),
  otp: z.string().min(4).max(8),
});

const MAX_OTP_ATTEMPTS = 5;

async function loadUserForToken(user: {
  id?: string | null;
  email?: string | null;
  role?: UserRole;
}) {
  if (user.id) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, role: true, isActive: true },
    });
    if (dbUser) return dbUser;
  }

  if (user.email) {
    const dbUser = await prisma.user.findUnique({
      where: { email: user.email.toLowerCase() },
      select: { id: true, role: true, isActive: true },
    });
    if (dbUser) return dbUser;
  }

  return null;
}

async function authorizePhoneOtp(credentials: unknown) {
  if (PHONE_OTP_TEMPORARILY_DISABLED) return null;
  const parsed = phoneOtpSchema.safeParse(credentials);
  if (!parsed.success) return null;

  const e164 =
    normalizeIndianPhone(parsed.data.phone) ||
    (parsed.data.phone.startsWith("+") ? parsed.data.phone : null);
  if (!e164) return null;

  const code = parsed.data.otp.trim();
  const challenge = await prisma.phoneOtpChallenge.findFirst({
    where: {
      phone: e164,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge) return null;
  if (challenge.attempts >= MAX_OTP_ATTEMPTS) return null;

  const integrations = await import("@/lib/content/integrations-settings")
    .then((m) => m.getIntegrationsSettings())
    .catch(() => null);
  const allowDevBypass =
    process.env.NODE_ENV !== "production" &&
    (process.env.OTP_DEV_BYPASS === "1" || Boolean(integrations?.otpDevBypass));

  const ok = challenge.codeHash === hashOtp(code) || (allowDevBypass && code === "000000");

  if (!ok) {
    await prisma.phoneOtpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    return null;
  }

  await prisma.phoneOtpChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  const email = phoneAccountEmail(e164);
  const local = phoneLocalDigits(e164);

  let user = await prisma.user.findFirst({
    where: {
      OR: [{ phone: local }, { phone: e164 }, { email }],
    },
  });

  if (!user) {
    user = await prisma.user.create({
      data: {
        email,
        phone: local,
        name: `User ${local.slice(-4)}`,
        role: "CUSTOMER",
        emailVerified: new Date(),
        isActive: true,
      },
    });
  } else if (user.isActive === false) {
    return null;
  } else if (!user.phone) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { phone: local },
    });
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    role: user.role,
  };
}

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  providers: [
    googleProvider(),
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
        });

        if (!user?.passwordHash) return null;
        if (user.isActive === false) return null;

        const valid = await bcrypt.compare(
          parsed.data.password,
          user.passwordHash,
        );
        if (!valid) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
        };
      },
    }),
    Credentials({
      id: "phone-otp",
      name: "Phone OTP",
      credentials: {
        phone: { label: "Phone", type: "text" },
        otp: { label: "OTP", type: "text" },
      },
      authorize: authorizePhoneOtp,
    }),
    Credentials({
      id: "impersonate",
      name: "Admin impersonation",
      credentials: {
        token: { label: "Token", type: "text" },
      },
      async authorize(credentials) {
        const token =
          typeof credentials?.token === "string" ? credentials.token : "";
        const payload = verifyImpersonationToken(token);
        if (!payload) return null;

        if (payload.kind === "restore") {
          const admin = await prisma.user.findUnique({
            where: { id: payload.adminId },
            select: {
              id: true,
              email: true,
              name: true,
              image: true,
              role: true,
              isActive: true,
            },
          });
          if (!admin?.isActive || !isPlatformAdmin(admin.role)) return null;
          return {
            id: admin.id,
            email: admin.email,
            name: admin.name,
            image: admin.image,
            role: admin.role,
          };
        }

        const [admin, target] = await Promise.all([
          prisma.user.findUnique({
            where: { id: payload.adminId },
            select: {
              id: true,
              email: true,
              name: true,
              role: true,
              isActive: true,
            },
          }),
          prisma.user.findUnique({
            where: { id: payload.targetUserId },
            select: {
              id: true,
              email: true,
              name: true,
              image: true,
              role: true,
              isActive: true,
            },
          }),
        ]);

        if (!admin?.isActive || !isPlatformAdmin(admin.role)) return null;
        if (!target?.isActive) return null;
        if (admin.id === target.id) return null;
        if (
          !isSuperAdmin(admin.role) &&
          target.role !== "CUSTOMER" &&
          target.role !== "SELLER"
        ) {
          return null;
        }

        return {
          id: target.id,
          email: target.email,
          name: target.name,
          image: target.image,
          role: target.role,
          impersonatorId: admin.id,
          impersonatorRole: admin.role,
          impersonatorName: admin.name,
          impersonatorEmail: admin.email,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ user, account, profile }) {
      if (!user.email) return false;

      if (account?.provider === "google") {
        const verified = (profile as { email_verified?: boolean } | undefined)
          ?.email_verified;
        if (verified !== true) {
          return "/login?error=unverified_google_email";
        }
      }

      const email = user.email.toLowerCase();
      const dbUser = await prisma.user.findUnique({
        where: { email },
        select: { isActive: true, emailVerified: true },
      });

      if (dbUser && dbUser.isActive === false) {
        return "/login?error=inactive";
      }

      if (account?.provider === "google" && dbUser && !dbUser.emailVerified) {
        await prisma.user.update({
          where: { email },
          data: { emailVerified: new Date() },
        });
      }

      return true;
    },
    async jwt({ token, user }) {
      if (user) {
        const dbUser = await loadUserForToken(user);
        if (!dbUser || dbUser.isActive === false) {
          token.inactive = true;
          token.id = "";
          return token;
        }
        token.inactive = false;
        token.id = dbUser.id;
        token.role = dbUser.role;
        if (user.name !== undefined) token.name = user.name;
        if (user.email) token.email = user.email;
        if (user.image !== undefined) token.picture = user.image;

        if (user.impersonatorId && user.impersonatorRole) {
          token.impersonatorId = user.impersonatorId;
          token.impersonatorRole = user.impersonatorRole;
          token.impersonatorName = user.impersonatorName ?? null;
          token.impersonatorEmail = user.impersonatorEmail ?? null;
        } else {
          delete token.impersonatorId;
          delete token.impersonatorRole;
          delete token.impersonatorName;
          delete token.impersonatorEmail;
        }
      } else if (token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id },
          select: { role: true, isActive: true },
        });
        if (!dbUser || dbUser.isActive === false) {
          token.inactive = true;
          token.id = "";
          delete token.impersonatorId;
          delete token.impersonatorRole;
          delete token.impersonatorName;
          delete token.impersonatorEmail;
          return token;
        }
        token.inactive = false;
        token.role = dbUser.role;
      }

      return token;
    },
    async session({ session, token }) {
      if (token.inactive || !token.id) {
        delete (session as { user?: unknown }).user;
        delete session.impersonator;
        return session;
      }
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as UserRole;
        if (typeof token.name === "string" || token.name === null) {
          session.user.name = token.name;
        }
        if (typeof token.email === "string") {
          session.user.email = token.email;
        }
        if (token.impersonatorId && token.impersonatorRole) {
          session.impersonator = {
            id: token.impersonatorId,
            role: token.impersonatorRole,
            name: token.impersonatorName ?? null,
            email: token.impersonatorEmail ?? null,
          };
        } else {
          delete session.impersonator;
        }
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.email) return;
      try {
        const { sendWelcomeEmail } = await import("@/lib/email/send-welcome");
        await sendWelcomeEmail(user.email, user.name);
      } catch (welcomeError) {
        console.error("Welcome email failed:", welcomeError);
      }
    },
  },
});
