import { Prisma } from "@prisma/client";

/**
 * Returns true if the error is due to a newly added table/column not yet pushed to PostgreSQL.
 */
export function isMissingSchemaObjectError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2021" || error.code === "P2022";
  }
  if (error instanceof Error) {
    return (
      error.message.includes("does not exist") ||
      error.message.includes("relation") && error.message.includes("not exist")
    );
  }
  return false;
}

/**
 * Executes a Prisma query on additive tables and returns fallback if not yet migrated.
 */
export async function safeSchemaQuery<T>(
  fn: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (isMissingSchemaObjectError(error)) {
      return fallback;
    }
    throw error;
  }
}
