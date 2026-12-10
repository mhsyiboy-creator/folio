import { createFileRoute } from "@tanstack/react-router";
import { PanelRoute } from "@/components/folio/panel";

export const Route = createFileRoute("/panel")({ component: PanelRoute });
