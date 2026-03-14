import { ALLOWED_ESTIMATE_POINTS, ALLOWED_PRIORITIES, GeneratedTask, TaskPriority } from "../domain/task";

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizePriority(value: unknown): TaskPriority {
  if (typeof value !== "string") {
    return "medium";
  }

  const lowered = value.toLowerCase();
  if ((ALLOWED_PRIORITIES as readonly string[]).includes(lowered)) {
    return lowered as TaskPriority;
  }

  return "medium";
}

function normalizeEstimate(value: unknown): (typeof ALLOWED_ESTIMATE_POINTS)[number] {
  if (typeof value === "number" && (ALLOWED_ESTIMATE_POINTS as readonly number[]).includes(value)) {
    return value as (typeof ALLOWED_ESTIMATE_POINTS)[number];
  }
  return 3;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isNonEmptyString).map((item) => item.trim());
}

export function validateAndNormalizeTask(input: unknown): GeneratedTask {
  if (typeof input !== "object" || input === null) {
    throw new Error("Task inválida: objeto esperado.");
  }

  const record = input as Record<string, unknown>;

  if (!isNonEmptyString(record.title)) {
    throw new Error("Task inválida: campo 'title' obrigatório.");
  }

  const safeSummary = isNonEmptyString(record.summary)
    ? record.summary.trim()
    : `Implementar a tarefa '${record.title.trim()}' com escopo técnico claro.`;

  const safeDescription = isNonEmptyString(record.description)
    ? record.description.trim()
    : `Executar a implementação da tarefa '${record.title.trim()}' considerando padrões do projeto e validação básica.`;

  const acceptanceCriteria = normalizeStringArray(record.acceptance_criteria);
  const safeAcceptanceCriteria =
    acceptanceCriteria.length > 0
      ? acceptanceCriteria
      : ["Implementação concluída e validada com teste manual básico do fluxo."];

  const labels = normalizeStringArray(record.labels);

  const taskType = isNonEmptyString(record.type) ? record.type.toLowerCase() : "task";
  const normalizedType = ["task", "bug", "chore", "spike"].includes(taskType) ? taskType : "task";

  return {
    title: record.title.trim(),
    summary: safeSummary,
    description: safeDescription,
    acceptance_criteria: safeAcceptanceCriteria,
    priority: normalizePriority(record.priority),
    estimate_points: normalizeEstimate(record.estimate_points),
    dependencies: normalizeStringArray(record.dependencies),
    labels,
    suggested_assignee: isNonEmptyString(record.suggested_assignee) ? record.suggested_assignee.trim() : null,
    type: normalizedType as "task" | "bug" | "chore" | "spike"
  };
}

export function deduplicateTasks(tasks: GeneratedTask[]): GeneratedTask[] {
  const seen = new Set<string>();
  const result: GeneratedTask[] = [];

  for (const task of tasks) {
    const key = task.title.trim().toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(task);
  }

  return result;
}
