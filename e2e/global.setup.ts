import { clerkSetup } from "@clerk/testing/playwright";
import { test as setup } from "@playwright/test";
import { instanceConfigured } from "../playwright.config";
import { seedTestUser } from "./test-user";

setup.describe.configure({ mode: "serial" });

setup("get a Testing Token and seed the test user", async () => {
  setup.skip(!instanceConfigured, "No Clerk instance configured: set VITE_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY");
  await clerkSetup();
  await seedTestUser();
});
