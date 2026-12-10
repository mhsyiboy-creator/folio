import {
  Activity,
  Briefcase,
  CircleDot,
  FileText,
  Gift,
  Home,
  PenLine,
  ShoppingBag,
  Ticket,
  TrainFront,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  housing: Home,
  food: UtensilsCrossed,
  transport: TrainFront,
  bills: FileText,
  health: Activity,
  shopping: ShoppingBag,
  leisure: Ticket,
  pocket: Wallet,
  other: CircleDot,
  salary: Briefcase,
  freelance: PenLine,
  gift: Gift,
  "other-in": CircleDot,
};

export function CategoryIcon({ id, className }: { id: string; className?: string }) {
  const Icon = ICONS[id] ?? CircleDot;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}
