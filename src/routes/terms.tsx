import { PRODUCT_NAME } from "@/shared/branding";
import { createFileRoute } from "@tanstack/react-router";
import text from "@/client/features/legal/terms.md?raw";
import { LegalPage } from "@/client/features/legal/LegalPage";
import { pageHead } from "@/client/lib/pageHead";

export const Route = createFileRoute("/terms")({
  head: () =>
    pageHead(
      "Terms",
      `The terms for using ${PRODUCT_NAME}: your account, plans, credits and payment, refunds, fair use, site audits, AI features and ending your account.`,
      { publicPath: "/terms" },
    ),
  component: () => <LegalPage title="Terms" text={text} />,
});
