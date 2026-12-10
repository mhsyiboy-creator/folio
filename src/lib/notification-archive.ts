export const NOTIFICATION_ARCHIVE_AFTER_MS = 5 * 24 * 60 * 60 * 1000;

export type TimestampedNotification = {
  id: string;
  createdAt: number;
};

export type NotificationArchiveState<T extends TimestampedNotification> = {
  active: T[];
  archived: T[];
};

function newestFirst<T extends TimestampedNotification>(items: T[]): T[] {
  return items.sort(
    (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id),
  );
}

export function reconcileNotificationArchive<T extends TimestampedNotification>(
  current: readonly T[],
  activeHistory: readonly T[],
  archivedHistory: readonly T[],
  now = Date.now(),
): NotificationArchiveState<T> {
  const archivedById = new Map(archivedHistory.map((item) => [item.id, item]));
  const activeById = new Map(
    activeHistory
      .filter((item) => !archivedById.has(item.id))
      .map((item) => [item.id, item]),
  );

  for (const notification of current) {
    if (archivedById.has(notification.id)) continue;
    const previous = activeById.get(notification.id);
    activeById.set(notification.id, {
      ...previous,
      ...notification,
      createdAt: previous?.createdAt ?? notification.createdAt,
    });
  }

  for (const [id, notification] of activeById) {
    if (now - notification.createdAt < NOTIFICATION_ARCHIVE_AFTER_MS) continue;
    activeById.delete(id);
    archivedById.set(id, notification);
  }

  return {
    active: newestFirst([...activeById.values()]),
    archived: newestFirst([...archivedById.values()]),
  };
}
