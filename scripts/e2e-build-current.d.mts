export function buildIsCurrent(options?: { root?: string; env?: Record<string, string | undefined> }): Promise<{ current: boolean; reason: string }>;
