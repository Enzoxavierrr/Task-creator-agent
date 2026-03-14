import { GeneratedTask } from "../domain/task";
import { deduplicateTasks, validateAndNormalizeTask } from "../utils/schema";

const priorityWeight: Record<GeneratedTask["priority"], number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1
};

export class TaskValidationService {
  validateAndNormalize(rawTasks: unknown[]): GeneratedTask[] {
    const normalized = rawTasks.map((task) => validateAndNormalizeTask(task));
    const deduplicated = deduplicateTasks(normalized);

    return deduplicated.sort((a, b) => {
      return priorityWeight[b.priority] - priorityWeight[a.priority];
    });
  }
}
