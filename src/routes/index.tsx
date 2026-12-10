import { createFileRoute } from "@tanstack/react-router";
import { FolioScreen } from "@/components/folio/app";

export const Route = createFileRoute("/")({ component: FolioScreen });
