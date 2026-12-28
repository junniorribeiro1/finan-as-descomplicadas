import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/importar-dados")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
  component: () => null,
});
