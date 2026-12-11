import { clerkSetup } from "@clerk/testing/playwright";
import { test as setup } from "@playwright/test";
import { missing, providerConfigured, providerName } from "./provider";
import { seedTestUser } from "./test-user";

setup.describe.configure({ mode: "serial" });

setup("prepare the provider: at Clerk, get a Testing Token and seed the test user", async () => {
  setup.skip(!providerConfigured, `No ${providerName} provider configured: set ${missing.join(", ")}`);
  // The Udibo tenant's application and test user are set up once, by hand (see the README).
  if (providerName !== "clerk") return;
  await clerkSetup();
  await seedTestUser();
});
