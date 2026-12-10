export type RealtimeActivity = {
  messages: string[];
  tasks: string[];
};

export type RealtimeSnapshot = RealtimeActivity & {
  lastSeenAt: number;
};

export function countNewRealtimeActivity(
  previous: RealtimeSnapshot | null,
  current: RealtimeActivity,
) {
  if (!previous) return { messageCount: 0, taskCount: 0 };

  const seenMessages = new Set(previous.messages);
  const seenTasks = new Set(previous.tasks);
  return {
    messageCount: current.messages.filter((id) => !seenMessages.has(id)).length,
    taskCount: current.tasks.filter((id) => !seenTasks.has(id)).length,
  };
}

export function createRealtimeSnapshot(
  activity: RealtimeActivity,
  lastSeenAt = Date.now(),
): RealtimeSnapshot {
  return {
    messages: [...new Set(activity.messages)].slice(-200),
    tasks: [...new Set(activity.tasks)].slice(-200),
    lastSeenAt,
  };
}
