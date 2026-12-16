import { COMPANY_NAME, PRODUCT_NAME } from "@/shared/branding";
import { createFileRoute } from "@tanstack/react-router";
import text from "@/client/features/legal/privacy.md?raw";
import { LegalPage } from "@/client/features/legal/LegalPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead(
      "Privacy Policy",
      `What ${COMPANY_NAME} collects when you use ${PRODUCT_NAME}, how we use it, who receives it, how long we keep it, and your choices and rights.`,
      { publicPath: "/privacy" },
    ),
  component: () => <LegalPage title="Privacy Policy" text={text} />,
});
