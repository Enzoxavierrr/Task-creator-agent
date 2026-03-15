import { FeatureContext } from "../domain/task";

export function buildDecomposePrompt(context: FeatureContext): string {
  return `Você é um Tech Lead sênior.
Recebeu um contexto de produto e deve quebrar em tarefas técnicas pequenas, independentes e acionáveis.

Regras obrigatórias:
1) Gere no máximo ${context.options.max_tasks} tarefas.
2) Cada tarefa deve conter: title, summary, description, implementation_steps, acceptance_criteria, priority, estimate_points, dependencies, labels, suggested_assignee, type.
3) Use linguagem ${context.options.language}.
4) Evite tarefas vagas como "fazer backend".
5) Priorize entregas incrementais e testáveis.
6) Retorne SOMENTE JSON válido.
7) O JSON final deve ter formato: { "tasks": [ ... ] }.
8) implementation_steps deve ter de 4 a 8 passos objetivos, em ordem de execução, com verbo no infinitivo no início de cada passo.
9) description deve ser técnica e conter escopo, abordagem e pontos de atenção (riscos/edge cases).
10) acceptance_criteria deve ser verificável e mensurável (evite critérios subjetivos).
11) NÃO gere tarefas que já existam (comparar semanticamente com issues já criadas).

Formato recomendado por task:
- title: curto e específico (resultado técnico claro)
- summary: contexto de negócio/técnico em 1-2 frases
- description: texto técnico estruturado (escopo + abordagem + riscos)
- implementation_steps: array ordenado de passos práticos
- acceptance_criteria: checklist verificável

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
${context.readme_content}

Análise estrutural do repositório local:
${context.repository_analysis}

Issues já existentes (não duplicar):
${context.existing_issue_titles.length > 0 ? context.existing_issue_titles.map((title) => `- ${title}`).join("\n") : "- Nenhuma issue existente carregada"}`;
}
