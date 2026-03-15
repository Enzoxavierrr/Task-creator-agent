import { GeneratedTask } from "./task";

export interface CreatedIssue {
  issueNumber: number;
  title: string;
  url: string;
  nodeId: string;
  addedToProject: boolean;
}

export interface TaskCreationFailure {
  taskTitle: string;
  reason: string;
}

export interface FlowResult {
  repository: string;
  tasksGenerated: number;
  duplicatedTasksSkipped: number;
  duplicatedTaskTitles: string[];
  issuesCreated: CreatedIssue[];
  failures: TaskCreationFailure[];
  dryRun: boolean;
  previewTasks: GeneratedTask[];
}
