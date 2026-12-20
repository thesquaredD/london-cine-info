import { test, expect } from "@playwright/test";

test("signed-out readers can read how to delete an account and sign in back to it", async ({
  page,
}, info) => {
  const email = `delete-return-${info.project.name}-${Date.now()}@example.com`;
  // Keep this test's sign-in request out of the shared per-address limit other specs use.
  await page.setExtraHTTPHeaders({ "CF-Connecting-IP": email });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/account#delete");
  const guest = page.getByRole("article", { name: "Sign in", exact: true });
  const help = guest.getByRole("region", { name: "Delete your account", exact: true });
  await expect(help).toBeFocused();
  await expect(help).toBeInViewport();
  await expect(help).toContainText("Sign in above with the link we email you");
  await expect(help).toContainText("same account");
  await expect(help.getByRole("listitem")).toHaveCount(5);
  await expect(help.getByRole("link", { name: "How long information stays" })).toHaveAttribute(
    "href",
    "/privacy#retention",
  );
  await expect(help.getByRole("link", { name: /@/ })).toHaveAttribute("href", /^mailto:/);
  const width = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(width.scroll, JSON.stringify(width)).toBeLessThanOrEqual(width.client);
  await page.screenshot({ path: info.outputPath(`delete-signed-out-${info.project.name}.png`) });

  await guest.getByLabel("Email", { exact: true }).fill(email);
  const sent = page.waitForResponse((response) => response.url().endsWith("/api/auth/request"));
  await guest.getByRole("button", { name: "Send sign-in link" }).click();
  const response = await sent;
  expect(response.ok()).toBe(true);
  const { link } = await response.json();
  await page.goto(link);
  await page.getByRole("button", { name: "Confirm sign-in" }).click();
  await expect(page).toHaveURL("/account#delete");
  const account = page.getByRole("article", { name: "Account", exact: true });
  await expect(account.getByText(`Signed in as ${email}`)).toBeVisible();
  const deletion = account.getByRole("region", { name: "Delete account", exact: true });
  await expect(deletion).toBeFocused();
  await expect(deletion).toBeInViewport();
  await expect(deletion.getByRole("button", { name: "Delete account…" })).toBeVisible();
  await expect(account.getByRole("region", { name: "Delete your account" })).toHaveCount(0);

  // The return is used once: a later sign-in lands on the watchlist as before.
  expect(
    await page.evaluate(() => localStorage.getItem("readograph.sign-in-return.v1")),
  ).toBeNull();
  expect(errors).toEqual([]);
});
