import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/node_modules/", "**/dist/", "**/coverage/", "**/migrations/"],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
    },
  },
  {
    files: ["apps/web/src/client/**", "apps/screen/src/client/**", "apps/game/src/client/**"],
    languageOptions: { globals: globals.browser },
  },
  {
    // Names and messages come from members: they reach the game's page through ui/html.ts, which escapes them.
    files: ["apps/game/src/client/**"],
    ignores: ["apps/game/src/client/ui/html.ts", "**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        ...["innerHTML", "outerHTML", "insertAdjacentHTML", "setHTMLUnsafe", "createContextualFragment", "parseFromString", "srcdoc", "write", "writeln"].map((property) => ({
          property,
          message: "Use html and put (ui/html.ts).",
        })),
      ],
      "no-restricted-syntax": ["error", { selector: "NewExpression[callee.name='Html']", message: "Only html (ui/html.ts) makes markup." }],
    },
  },
  {
    files: ["**/*.js"],
    ...tseslint.configs.disableTypeChecked,
  },
);
