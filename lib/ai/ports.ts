import type { StoredPlan, ValidationLogEntry } from "./types";

/** Everything the plan generator needs from the outside world. Spec 006 supplies the Supabase versions. */
export interface PlanStore {
  savePlan(plan: StoredPlan): Promise<void>;
}

export interface ValidationLog {
  record(entry: ValidationLogEntry): Promise<void>;
}

export interface ReviewQueueItem {
  planId: string;
  householdId: string;
  reason: string;
  failures: { day: number; slot: string; rules: string[] }[];
}

export interface ReviewQueue {
  enqueue(item: ReviewQueueItem): Promise<void>;
}

/** AC-AI-24: one generation per household and start date at a time. */
export interface RequestLock {
  acquire(key: string): boolean;
  release(key: string): void;
}

export interface Ports {
  store: PlanStore;
  log: ValidationLog;
  queue: ReviewQueue;
  lock: RequestLock;
  newId(): string;
}
