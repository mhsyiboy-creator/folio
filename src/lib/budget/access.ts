import type { Generation, Role } from "./model";

export function canManageChecklistAssignments(member: { role: Role; isAdmin: boolean }) {
  return member.role === "parent" || member.isAdmin;
}

export function canAssignChecklistTask(
  member: { role: Role; isAdmin: boolean },
  targetMemberId: string,
  ownMemberId: string,
) {
  return canManageChecklistAssignments(member) || targetMemberId === ownMemberId;
}

export function canRequestPocketMoney(member: {
  role: Role;
  generation: Generation;
  isAdmin: boolean;
}) {
  return member.generation === "child" && member.role !== "parent" && !member.isAdmin;
}
