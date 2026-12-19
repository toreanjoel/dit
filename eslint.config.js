import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**", "**/node_modules/**", "android/**", ".nullrouter/**",
      // The card program template: fixed text run on the card, copied from the spec.
      "packages/compiler/template.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);