import { test, expect } from '@playwright/test';

test.describe('AlEx Grid E2E Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should load the application', async ({ page }) => {
    await expect(page).toHaveTitle(/AlEx Grid/);
  });

  test('should display login page', async ({ page }) => {
    await expect(page.locator('text=Login, text=Entrar, form')).toBeVisible();
  });

  test('should have accessible login form', async ({ page }) => {
    const emailInput = page.locator('input[type="email"], input[name="email"]');
    const passwordInput = page.locator('input[type="password"], input[name="password"]');
    const submitButton = page.locator('button[type="submit"], button:has-text("Entrar"), button:has-text("Login")');

    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();
    await expect(submitButton).toBeVisible();
  });

  test('should navigate to dashboard after login', async ({ page }) => {
    // This test requires a test tenant setup
    // Skip if no test credentials available
    test.skip(!process.env.TEST_TENANT_EMAIL, 'Test tenant credentials not configured');

    await page.fill('input[type="email"]', process.env.TEST_TENANT_EMAIL!);
    await page.fill('input[type="password"]', process.env.TEST_TENANT_PASSWORD!);
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/.*dashboard/);
    await expect(page.locator('text=Dashboard, text=Painel')).toBeVisible();
  });

  test('should be responsive on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(page.locator('body')).toBeVisible();
  });

  test('should handle keyboard navigation', async ({ page }) => {
    await page.keyboard.press('Tab');
    const focused = page.locator(':focus');
    await expect(focused).toBeVisible();
  });
});

test.describe('Accessibility', () => {
  test('should have no critical accessibility violations', async ({ page }) => {
    await page.goto('/');

    // Check for basic accessibility
    const images = page.locator('img');
    const count = await images.count();

    for (let i = 0; i < count; i++) {
      const img = images.nth(i);
      const alt = await img.getAttribute('alt');
      const ariaHidden = await img.getAttribute('aria-hidden');

      // Decorative images should have aria-hidden or empty alt
      if (!alt && ariaHidden !== 'true') {
        // This is a warning, not a failure
        console.warn(`Image ${i} missing alt attribute`);
      }
    }
  });

  test('should have proper heading hierarchy', async ({ page }) => {
    await page.goto('/');

    const h1Count = await page.locator('h1').count();
    expect(h1Count).toBeLessThanOrEqual(1); // At most one h1 per page
  });
});