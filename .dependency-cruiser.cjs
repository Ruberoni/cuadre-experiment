/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies are not allowed.",
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: "shared-kernel-zero-external-deps",
      severity: "error",
      comment: "ADR-002: packages/shared-kernel must have zero external imports.",
      from: {
        path: "^packages/shared-kernel/src/",
        pathNot: "\\.test\\.ts$",
      },
      to: {
        pathNot: "^packages/shared-kernel/src/",
      },
    },
    {
      name: "no-external-module-internals",
      severity: "error",
      comment: "ADR-001: Code outside a module may only import its index.ts public API.",
      from: {
        path: "^apps/api/src/",
        pathNot: "^apps/api/src/modules/",
      },
      to: {
        path: "^apps/api/src/modules/[^/]+/.+",
        pathNot: "^apps/api/src/modules/[^/]+/index\\.ts$",
      },
    },
    {
      name: "no-cross-module-internals",
      severity: "error",
      comment: "ADR-001: A module may only import another module through its index.ts.",
      from: {
        path: "^apps/api/src/modules/([^/]+)/",
      },
      to: {
        path: "^apps/api/src/modules/",
        pathNot: ["^apps/api/src/modules/$1/", "^apps/api/src/modules/[^/]+/index\\.ts$"],
      },
    },
    {
      name: "domain-purity",
      severity: "error",
      comment:
        "ADR-001: domain/ must never import infrastructure/, http/, application/, or I/O libraries.",
      from: {
        path: "^apps/api/src/modules/[^/]+/domain/",
        pathNot: "\\.test\\.ts$",
      },
      to: {
        path: [
          "^apps/api/src/modules/[^/]+/(infrastructure|http|application)/",
          "^apps/api/src/(db|auth|http)/",
          "node_modules/(drizzle-orm|hono|@hono|pg|better-auth)",
        ],
      },
    },
    {
      name: "domain-no-node-builtins",
      severity: "error",
      comment: "ADR-001: domain/ must not import Node.js core I/O modules.",
      from: {
        path: "^apps/api/src/modules/[^/]+/domain/",
        pathNot: "\\.test\\.ts$",
      },
      to: {
        dependencyTypes: ["core"],
      },
    },
    {
      name: "ui-primitives-stay-generic",
      severity: "error",
      comment:
        "ADR-015: UI primitives, lib, hooks, and styles must never import screens or features.",
      from: {
        path: "^apps/web/src/(components/ui|lib|hooks|styles)/",
      },
      to: {
        path: "^apps/web/src/(routes|features|screens)/",
      },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.base.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["module", "main", "types", "typings"],
    },
    reporterOptions: {
      text: {
        highlightFocused: true,
      },
    },
  },
};
