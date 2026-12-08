import { expect, test } from "@playwright/test";

test("theme follows the system and saves overrides across login and reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const html = page.locator("html");
  const theme = page.getByRole("combobox", { name: "Tema", exact: true });
  const loginSurface = page.locator(".login-content");

  await expect(theme).toHaveValue("system");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveCSS("color-scheme", "dark");
  const darkLogin = await loginSurface.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  await page.screenshot({ path: test.info().outputPath("login-dark.png"), fullPage: true });

  await theme.selectOption("light");
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(loginSurface).not.toHaveCSS("background-color", darkLogin);
  await page.reload();
  await expect(theme).toHaveValue("light");
  await expect(html).toHaveAttribute("data-theme", "light");

  await theme.selectOption("system");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "light");

  await theme.selectOption("dark");
  await page.getByLabel("E-mail", { exact: true }).fill("owner@example.invalid");
  await page.getByLabel("Senha", { exact: true }).fill("Synthetic-Password-123!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Visão geral", exact: true })).toBeVisible();
  await expect(theme).toHaveValue("dark");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(theme).toHaveValue("dark");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Novo lançamento", exact: true })).toBeEnabled();
  await page.getByLabel("Período", { exact: true }).fill("2026-10");
  await expect(page.locator(".loading-indicator")).toBeHidden();
  await page.screenshot({ path: test.info().outputPath("dashboard-dark.png"), fullPage: true });

  const panelSurface = await page
    .locator(".people-summary")
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(theme).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: test.info().outputPath("dashboard-dark-mobile.png") });
  await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCSS("background-color", panelSurface);
  await page.screenshot({ path: test.info().outputPath("form-dark-mobile.png") });
});
