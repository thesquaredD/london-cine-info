import { afterEach, expect, it, vi } from "vitest";
import { sendEmail, signInEmail, signInEmailHtml } from "./email";
afterEach(() => vi.unstubAllGlobals());
it("gives sign-in the same Readograph identity, working link, code and plain-text fallback", () => {
  const link = "https://readograph.com/auth/verify?token=example&next=watchlist";
  const html = signInEmailHtml(link, "123456");
  expect(html).toContain("Readograph — London cinema listings");
  expect(html).toContain(
    'href="https://readograph.com/auth/verify?token=example&amp;next=watchlist"',
  );
  expect(html).toContain("123 456");
  expect(html).toContain("15 minutes");
  expect(html).toContain("https://readograph.com/email-wordmark.png");
  expect(signInEmail(link, "123456")).toContain(link);
  expect(signInEmail(link, "123456")).toContain("123 456");
});

it("escapes HTML sign-in content and never puts an unsafe protocol in a link", () => {
  const html = signInEmailHtml("javascript:alert(1)", "<img onerror=bad>");
  expect(html).not.toContain("javascript:");
  expect(html).not.toContain("<img onerror");
  expect(html).toContain("&lt;im");
});
it("sends HTML and plain text with delivery headers", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  await sendEmail(
    "test-key",
    "from@test.invalid",
    "to@test.invalid",
    "Subject",
    "Plain",
    "batch",
    { "List-Unsubscribe": "<https://example.com/unsubscribe>" },
    "<p>HTML</p>",
  );
  const options = fetch.mock.calls[0]![1];
  expect(JSON.parse(options.body)).toEqual({
    from: "from@test.invalid",
    to: ["to@test.invalid"],
    subject: "Subject",
    text: "Plain",
    html: "<p>HTML</p>",
    headers: { "List-Unsubscribe": "<https://example.com/unsubscribe>" },
  });
  expect(options.headers["Idempotency-Key"]).toBe("batch");
});
it("keeps text-only sign-in emails compatible and rejects delivery failure", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("provider detail", { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  await expect(sendEmail("test-key", "from", "to", "Sign in", "Link", "auth")).rejects.toThrow(
    "Email delivery failed (503)",
  );
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).not.toHaveProperty("html");
});
it("reports a safe 409 category without including provider details", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          name: "invalid_idempotent_request",
          message: "private provider details",
        }),
        { status: 409 },
      ),
    ),
  );
  await expect(sendEmail("key", "from", "to", "subject", "text", "id")).rejects.toMatchObject({
    status: 409,
    code: "invalid_idempotent_request",
    message: "Email delivery failed (409)",
  });
});
