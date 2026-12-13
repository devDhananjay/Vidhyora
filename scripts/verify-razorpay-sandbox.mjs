/**
 * Validates separately provisioned Test Mode configuration without printing values.
 * Pass --verify-access for a read-only Test Mode API call.
 */
const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, NEXT_PUBLIC_RAZORPAY_KEY_ID, RAZORPAY_WEBHOOK_SECRET } = process.env;

if (!RAZORPAY_KEY_ID?.startsWith("rzp_test_") || !RAZORPAY_KEY_SECRET?.trim()) {
  console.error("Razorpay Test Mode key ID and secret are required. The sandbox check accepts Test Mode keys only.");
  process.exitCode = 1;
} else if (NEXT_PUBLIC_RAZORPAY_KEY_ID && NEXT_PUBLIC_RAZORPAY_KEY_ID !== RAZORPAY_KEY_ID) {
  console.error("The public checkout key must match the configured Test Mode key ID.");
  process.exitCode = 1;
} else if (!RAZORPAY_WEBHOOK_SECRET?.trim()) {
  console.error("A Test Mode webhook signing secret is required for webhook acceptance.");
  process.exitCode = 1;
} else {
  console.log("Razorpay Test Mode configuration is present.");
  if (process.argv.includes("--verify-access")) {
    try {
      const authorization = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
      const response = await fetch("https://api.razorpay.com/v1/orders?count=1", {
        headers: { Authorization: `Basic ${authorization}` },
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      console.log(`Razorpay Test Mode access check returned HTTP ${response.status}.`);
      if (!response.ok) process.exitCode = 1;
    } catch {
      console.error("Razorpay Test Mode endpoint could not be reached.");
      process.exitCode = 1;
    }
  }
}
