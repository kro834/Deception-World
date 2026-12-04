import { createFileRoute, redirect } from "@tanstack/react-router";

// The page's old address (owner, 2026-12-03: テロボロスサーガ was renamed
// 仮面ライダーレクソナンスサーガ エスクエーサー, at a new address). A server request
// gets the permanent 308 from vite.config.ts routeRules first; this covers a
// navigation inside the app, and keeps the query and the #hash as the 308 does.
export const Route = createFileRoute("/teloboros-saga")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/rexonance-saga-s-quasar",
      hash: location.hash || undefined,
      replace: true,
      statusCode: 308,
      search: location.search,
    });
  },
});
