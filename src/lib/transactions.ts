import { NextResponse } from "next/server";

const RETRYABLE_SQLSTATES = new Set(["P2034", "40001", "40P01"]);
const UNIQUE_SQLSTATES = new Set(["P2002", "23505"]);

function inspectErrorTree(
  error: unknown,
  matcher: (node: Record<string, unknown>) => boolean,
  visited: Set<object> = new Set()
): boolean {
  if (!error || typeof error !== "object") return false;
  if (visited.has(error)) return false;
  visited.add(error);

  const obj = error as Record<string, unknown>;
  if (matcher(obj)) return true;

  if (obj.cause && inspectErrorTree(obj.cause, matcher, visited)) {
    return true;
  }

  if (obj.meta && typeof obj.meta === "object") {
    const meta = obj.meta as Record<string, unknown>;
    if (inspectErrorTree(meta, matcher, visited)) {
      return true;
    }
    if (
      meta.driverAdapterError &&
      inspectErrorTree(meta.driverAdapterError, matcher, visited)
    ) {
      return true;
    }
  }

  if (
    obj.driverAdapterError &&
    inspectErrorTree(obj.driverAdapterError, matcher, visited)
  ) {
    return true;
  }

  return false;
}

export function extractSqlState(error: unknown): string | undefined {
  let found: string | undefined;
  inspectErrorTree(error, (node) => {
    if (typeof node.code === "string" && node.code.length > 0) {
      found = node.code;
      return true;
    }
    if (typeof node.originalCode === "string" && node.originalCode.length > 0) {
      found = node.originalCode;
      return true;
    }
    return false;
  });
  return found;
}

export function isRetryableTransactionError(error: unknown): boolean {
  return inspectErrorTree(error, (node) => {
    if (typeof node.code === "string" && RETRYABLE_SQLSTATES.has(node.code)) {
      return true;
    }
    if (
      typeof node.originalCode === "string" &&
      RETRYABLE_SQLSTATES.has(node.originalCode)
    ) {
      return true;
    }
    if (node.kind === "TransactionWriteConflict") {
      return true;
    }
    return false;
  });
}

export function isUniqueConstraintError(error: unknown): boolean {
  return inspectErrorTree(error, (node) => {
    if (typeof node.code === "string" && UNIQUE_SQLSTATES.has(node.code)) {
      return true;
    }
    if (
      typeof node.originalCode === "string" &&
      UNIQUE_SQLSTATES.has(node.originalCode)
    ) {
      return true;
    }
    if (node.kind === "UniqueConstraintViolation") {
      return true;
    }
    return false;
  });
}

export async function runWithTransactionRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 4
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryableTransactionError(error) || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = 20 * attempt + Math.floor(Math.random() * 20);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function jobCardInvoicedConflictResponse(activeInvoice: {
  invoiceNumber: string;
  status: string;
}) {
  return NextResponse.json(
    {
      success: false,
      code: "JOB_CARD_INVOICED",
      message: `Job card is locked because active invoice ${activeInvoice.invoiceNumber} (${activeInvoice.status}) exists. Cancel or fully refund the invoice first before modifying this job card.`,
    },
    { status: 409 }
  );
}
