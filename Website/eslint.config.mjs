import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // FYP-III pages written before linting was added. Remove a page from the list once it is cleaned up.
  {
    files: [
      "src/app/admin/analytics/page.tsx",
      "src/app/admin/announcements/page.tsx",
      "src/app/admin/complaints/page.tsx",
      "src/app/admin/page.tsx",
      "src/app/admin/shipments/page.tsx",
      "src/app/fleet/assignments/page.tsx",
      "src/app/fleet/bids/page.tsx",
      "src/app/fleet/drivers/page.tsx",
      "src/app/fleet/live-map/page.tsx",
      "src/app/fleet/page.tsx",
      "src/app/fleet/payments/page.tsx",
      "src/app/fleet/vehicles/page.tsx",
    ],
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "react-hooks/immutability": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/exhaustive-deps": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
