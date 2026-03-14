import { promises as fs } from "node:fs";
import path from "node:path";
import { FlowResult, TaskCreationFailure } from "../domain/issue";
import { FeatureContext, GeneratedTask } from "../domain/task";
import { GitHubIssueService } from "../services/githubIssueService";
import { LLMService } from "../services/llmService";
import { TaskValidationService } from "../services/taskValidationService";
import { logger } from "../utils/logger";

export interface CreateIssuesFlowInput {
  repository: string;
  featureDescription: string;
  readmePath?: string;
  readmeUrl?: string;
  projectName?: string;
  stack: string[];
  constraints: string[];
  deadline?: string;
  maxTasks: number;
  language: string;
  createSubtasksStyle: boolean;
  mvpScope: string;
  outOfScope: string;
  priorityFocus: "backend" | "frontend" | "infra" | "fullstack";
  githubProjectId?: string;
  githubProjectNumber?: number;
  githubProjectOwner?: string;
  githubProjectOwnerType?: "user" | "organization";
  dryRun: boolean;
}

async function readReadme(readmePath?: string, readmeUrl?: string): Promise<string> {
  if (readmeUrl) {
    try {
      const response = await fetch(readmeUrl);
      if (!response.ok) {
        throw new Error(`Falha ao baixar README remoto (${response.status}).`);
      }

      return await response.text();
    } catch (error) {
      logger.warn(`Não foi possível ler README remoto em '${readmeUrl}'.`, error);
    }
  }

  if (readmePath) {
    const absolutePath = path.resolve(readmePath);
    try {
      return await fs.readFile(absolutePath, "utf8");
    } catch {
      logger.warn(`README não encontrado em '${absolutePath}'. Seguindo com contexto vazio de README.`);
    }
  }

  return "";
}

async function savePreview(tasks: GeneratedTask[]): Promise<void> {
  const previewPath = path.resolve(".task-agent-preview.json");
  await fs.writeFile(previewPath, JSON.stringify({ generatedAt: new Date().toISOString(), tasks }, null, 2), "utf8");
  logger.info(`Prévia salva em ${previewPath}`);
}

export class CreateIssuesFromFeatureFlow {
  constructor(
    private readonly llmService: LLMService,
    private readonly taskValidationService: TaskValidationService,
    private readonly githubIssueService?: GitHubIssueService
  ) {}

  async run(input: CreateIssuesFlowInput): Promise<FlowResult> {
    const readmeContent = await readReadme(input.readmePath, input.readmeUrl);

    const context: FeatureContext = {
      project_name: input.projectName,
      feature_description: input.featureDescription,
      repository: input.repository,
      readme_content: readmeContent,
      context: {
        stack: input.stack,
        constraints: input.constraints,
        deadline: input.deadline,
        mvp_scope: input.mvpScope,
        out_of_scope: input.outOfScope,
        priority_focus: input.priorityFocus
      },
      options: {
        max_tasks: input.maxTasks,
        language: input.language,
        create_subtasks_style: input.createSubtasksStyle
      }
    };

    logger.info("Gerando tasks com LLM...");
    const rawTasks = await this.llmService.decomposeFeature(context);

    logger.info("Validando e normalizando tasks...");
    const tasks = this.taskValidationService.validateAndNormalize(rawTasks);

    if (input.dryRun) {
      await savePreview(tasks);

      return {
        repository: input.repository,
        tasksGenerated: tasks.length,
        issuesCreated: [],
        failures: [],
        dryRun: true,
        previewTasks: tasks
      };
    }

    if (!this.githubIssueService) {
      throw new Error("Serviço de GitHub não configurado para criação de issues em modo não dry-run.");
    }

    const issuesCreated: FlowResult["issuesCreated"] = [];
    const failures: TaskCreationFailure[] = [];

    let resolvedProjectId: string | undefined = input.githubProjectId;
    if (!resolvedProjectId && input.githubProjectNumber) {
      const projectOwner = input.githubProjectOwner ?? input.repository.split("/")[0];
      const projectOwnerType = input.githubProjectOwnerType ?? "organization";
      resolvedProjectId = await this.githubIssueService.resolveProjectV2Id(projectOwner, input.githubProjectNumber, projectOwnerType);
    }

    for (const task of tasks) {
      try {
        const issue = await this.githubIssueService.createIssue(input.repository, task);
        issuesCreated.push(issue);

        if (resolvedProjectId) {
          try {
            await this.githubIssueService.addIssueToProject(resolvedProjectId, issue.nodeId);
            issue.addedToProject = true;
          } catch (projectError) {
            failures.push({
              taskTitle: task.title,
              reason:
                projectError instanceof Error
                  ? `Issue criada, mas falhou ao adicionar no Project: ${projectError.message}`
                  : "Issue criada, mas falhou ao adicionar no Project."
            });
          }
        }
      } catch (error) {
        failures.push({
          taskTitle: task.title,
          reason: error instanceof Error ? error.message : "Erro desconhecido"
        });
      }
    }

    return {
      repository: input.repository,
      tasksGenerated: tasks.length,
      issuesCreated,
      failures,
      dryRun: false,
      previewTasks: tasks
    };
  }
}
