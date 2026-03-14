import { FeatureContext } from "../domain/task";

export function buildDecomposePrompt(context: FeatureContext): string {
  return `Você é um Tech Lead sênior.
Recebeu um contexto de produto e deve quebrar em tarefas técnicas pequenas, independentes e acionáveis.

Regras obrigatórias:
1) Gere no máximo ${context.options.max_tasks} tarefas.
2) Cada tarefa deve conter: title, summary, description, acceptance_criteria, priority, estimate_points, dependencies, labels, suggested_assignee, type.
3) Use linguagem ${context.options.language}.
4) Evite tarefas vagas como "fazer backend".
5) Priorize entregas incrementais e testáveis.
6) Retorne SOMENTE JSON válido.
7) O JSON final deve ter formato: { "tasks": [ ... ] }.

Contexto consolidado:
- Projeto: ${context.project_name ?? "não informado"}
- Repositório: ${context.repository}
- Feature: ${context.feature_description}
- MVP scope: ${context.context.mvp_scope}
- Out of scope: ${context.context.out_of_scope}
- Prioridade de foco: ${context.context.priority_focus}
- Prazo: ${context.context.deadline ?? "não informado"}
- Stack: ${context.context.stack.join(", ") || "não informado"}
- Restrições: ${context.context.constraints.join(", ") || "não informado"}

README do projeto:
${context.readme_content}`;
}
