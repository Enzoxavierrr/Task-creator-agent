export const ALLOWED_PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const ALLOWED_ESTIMATE_POINTS = [1, 2, 3, 5, 8, 13] as const;

export type TaskPriority = (typeof ALLOWED_PRIORITIES)[number];
export type EstimatePoints = (typeof ALLOWED_ESTIMATE_POINTS)[number];

export interface GeneratedTask {
  title: string;
  summary: string;
  description: string;
  implementation_steps: string[];
  acceptance_criteria: string[];
  priority: TaskPriority;
  estimate_points: EstimatePoints;
  dependencies: string[];
  labels: string[];
  suggested_assignee: string | null;
  type: "task" | "bug" | "chore" | "spike";
}

export interface FeatureContext {
  project_name?: string;
  feature_description: string;
  repository: string;
  readme_content: string;
  repository_analysis: string;
  existing_issue_titles: string[];
  context: {
    stack: string[];
    constraints: string[];
    deadline?: string;
    mvp_scope: string;
    out_of_scope: string;
    priority_focus: "backend" | "frontend" | "infra" | "fullstack";
  };
  options: {
    max_tasks: number;
    language: string;
    create_subtasks_style: boolean;
  };
}
