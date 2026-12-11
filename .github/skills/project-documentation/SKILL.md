---
name: project-documentation
description: Use before and after project tasks in Folio to select the right project documentation, understand the implementation from existing guidance, and keep relevant docs accurate after changes.
---

# Project Documentation

Use this skill for project work in this repository. Read documentation before implementation, then inspect the completed changes and update existing documentation when the implementation has meaningfully changed. Make routine documentation updates without asking the user.

## Documentation Inventory

These are the current project Markdown references and their roles:

| Path | Purpose |
| --- | --- |
| `AGENTS.md` | Workspace-wide operating constraints and project workflow. Read before any code or configuration changes. |
| `info_for_ai_agent.md` | Central Folio architecture guide, repository map, important implementation relationships, verified findings, and links to the focused guides. |
| `docs/finance-domain.md` | Product and route flow, finance model and schema, roles and permissions, calculations, persistence boundaries, and domain change checklist. |
| `docs/auth-and-data.md` | Authentication and verified identity boundary, database selection and migration behavior, and server-side connector constraints. |
| `docs/platform-and-testing.md` | Runtime/build/preview contracts, platform integrations, migration workflow, and test/verification commands. |
| `DOCUMENTATION_PROGRESS.md` | Documentation-baseline status and unresolved domain questions. Treat status statements as time-sensitive and reconcile them with current source before relying on them. |
| `CHANGELOG_FOR_AI.md` | AI-facing record of meaningful changes verifiable from the current workspace. Do not infer history that cannot be verified. |
| `.github/skills/project-documentation/SKILL.md` | This documentation-selection and maintenance workflow. |

Refresh this inventory when Markdown files are added, moved, or removed. Search the repository for Markdown rather than assuming this list remains exhaustive; exclude generated and dependency directories from the project-documentation inventory.

## Before Starting a Project Task

1. Read `AGENTS.md` first and follow its applicable constraints.
2. Read `info_for_ai_agent.md` to establish the project architecture and locate the relevant subsystem.
3. Select and read the focused documents needed for the task. Use the inventory above to understand each document's purpose; do not read unrelated guides merely to satisfy a checklist.
   - Finance, household UI, permissions, money, dates, or persistence: `docs/finance-domain.md`.
   - Sessions, identity, authorization, database behavior, migrations, or connectors: `docs/auth-and-data.md`.
   - Vite/TanStack runtime, preview, PWA, deployment, tests, or migration execution: `docs/platform-and-testing.md`.
   - Documentation status or prior AI-recorded changes: `DOCUMENTATION_PROGRESS.md` and `CHANGELOG_FOR_AI.md`, when relevant.
4. Follow references to additional documentation when a selected guide identifies a more specific contract. Confirm important current-state claims against implementation and tests when the task depends on them.
5. Use the documentation to form a task-specific understanding before changing code; do not treat documentation as a substitute for checking the actual implementation.

## After Completing a Project Task

1. Review the completed diff and identify behavior, architecture, schema, security, workflow, or user-facing changes that affect documented facts.
2. Decide which existing document owns each changed fact using the inventory. Update that document in place when appropriate; do not create a duplicate guide or repeat detailed documentation in this skill.
3. Keep the central guide (`info_for_ai_agent.md`) concise and update its repository map or focused-document links only when those have changed. Put domain detail in its focused guide.
4. Update `CHANGELOG_FOR_AI.md` only for meaningful changes that can be verified in the workspace. Do not invent dates, rationale, or historical details.
5. Update `DOCUMENTATION_PROGRESS.md` only when documentation work or tracked open questions actually change. Reconcile stale progress/status claims rather than preserving them as current facts.
6. Make documentation edits directly, without requesting confirmation for routine maintenance. Avoid broad rewrites; preserve existing structure, terminology, and relative-link conventions.
7. Verify each updated statement against the final implementation, migration, test, or script. Check links and cross-document claims affected by the change, and ensure the documentation neither promises behavior that is absent nor contradicts another guide.
8. If no documentation needs to change, leave the Markdown files untouched. Do not add a file simply to record that documentation was reviewed.

## Choosing Documents Quickly

- Changing an expense or allowance rule: read the central guide and finance guide; also read auth/data if server authorization or persistence changes.
- Changing login, identity, household scoping, or a connector: read the central guide and auth/data guide; read finance if household domain permissions are affected.
- Changing build, preview, PWA, migration tooling, or test commands: read the central guide and platform/testing guide; read auth/data for schema or identity effects.
- Moving routes or changing a major subsystem: update the central guide's architecture/repository map and the focused guide that owns the behavior.
