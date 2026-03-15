import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { CreateIssuesFromFeatureFlow } from "../orchestrator/createIssuesFromFeatureFlow";
import { getGitHubIssueServiceFromEnv, GitHubIssueService } from "../services/githubIssueService";
import { getLLMServiceFromEnv } from "../services/llmService";
import { TaskValidationService } from "../services/taskValidationService";
import { logger } from "../utils/logger";

type ArgsMap = Record<string, string | boolean>;

function parseArgs(argv: string[]): ArgsMap {
  const args: ArgsMap = {};

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      continue;
    }

    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
      continue;
    }

    args[key] = next;
    i += 1;
  }

  return args;
}

function getRequiredString(args: ArgsMap, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Parâmetro obrigatório ausente: --${key}`);
  }
  return value.trim();
}

function getOptionalString(args: ArgsMap, key: string): string | undefined {
  const value = args[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }
  return value.trim();
}

function getBoolean(args: ArgsMap, key: string, fallback: boolean): boolean {
  const value = args[key];
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value !== "string") {
    return fallback;
  }

  return ["true", "1", "yes", "y", "sim", "s"].includes(value.toLowerCase());
}

function getStringList(args: ArgsMap, key: string): string[] {
  const value = args[key];
  if (typeof value !== "string") {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function getPriorityFocus(args: ArgsMap): "backend" | "frontend" | "infra" | "fullstack" {
  const value = getOptionalString(args, "priority-focus")?.toLowerCase();
  if (value === "backend" || value === "frontend" || value === "infra" || value === "fullstack") {
    return value;
  }
  return "fullstack";
}

async function askMaxTasksIfNeeded(args: ArgsMap): Promise<number> {
  const existingValue = getOptionalString(args, "max-tasks");
  if (existingValue) {
    const parsed = Number(existingValue);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed);
    }
    throw new Error("Parâmetro --max-tasks inválido. Informe um número inteiro positivo.");
  }

  const rl = createInterface({ input, output });
  try {
    const answer = await rl.question("Quantas tasks você quer criar? ");
    const parsed = Number(answer.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error("Quantidade de tasks inválida. Informe um número inteiro positivo.");
    }
    return Math.floor(parsed);
  } finally {
    rl.close();
  }
}

function printUsage(): void {
  console.log(`
Uso:
  npm run dev -- \
    --repo owner/repo \
    --feature "Descrição da feature" \
    --mvp-scope "Escopo MVP" \
    --out-of-scope "Fora de escopo" \
    --priority-focus fullstack \
    [--readme README.md] \
    [--project-root .] \
    [--readme-url https://raw.githubusercontent.com/owner/repo/main/README.md] \
    [--stack "Node.js,TypeScript"] \
    [--constraints "LGPD,orçamento"] \
    [--deadline 2026-04-30] \
    [--github-project-id PVT_xxx] \
    [--github-project-number 3 --github-project-owner owner --github-project-owner-type organization] \
    [--max-tasks 12] \
    [--language pt-BR] \
    [--dry-run true] \
    [--approve false]

Notas:
  - Por padrão o fluxo roda em dry-run.
  - Para publicar issues, use --dry-run false --approve true.
  - Se --max-tasks não for informado, a CLI pergunta interativamente.
`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || args.h) {
    printUsage();
    return;
  }

  const dryRun = getBoolean(args, "dry-run", true);
  const approve = getBoolean(args, "approve", false);

  if (!dryRun && !approve) {
    throw new Error("Para criar issues reais, confirme com --approve true.");
  }

  const repository = getRequiredString(args, "repo");
  const featureDescription = getRequiredString(args, "feature");
  const mvpScope = getRequiredString(args, "mvp-scope");
  const outOfScope = getRequiredString(args, "out-of-scope");
  const maxTasks = await askMaxTasksIfNeeded(args);

  let githubService: GitHubIssueService | undefined;
  try {
    githubService = getGitHubIssueServiceFromEnv();
  } catch (error) {
    if (!dryRun) {
      throw error;
    }
    logger.warn("GITHUB_TOKEN não definido para dry-run. O agente seguirá sem validação remota de issues existentes.");
  }

  const flow = new CreateIssuesFromFeatureFlow(getLLMServiceFromEnv(), new TaskValidationService(), githubService);

  const result = await flow.run({
    repository,
    featureDescription,
    readmePath: getOptionalString(args, "readme") ?? "README.md",
    readmeUrl: getOptionalString(args, "readme-url"),
    projectName: getOptionalString(args, "project-name"),
    projectRootPath: getOptionalString(args, "project-root") ?? ".",
    stack: getStringList(args, "stack"),
    constraints: getStringList(args, "constraints"),
    deadline: getOptionalString(args, "deadline"),
    githubProjectId: getOptionalString(args, "github-project-id"),
    githubProjectNumber: getOptionalString(args, "github-project-number")
      ? Number(getOptionalString(args, "github-project-number"))
      : undefined,
    githubProjectOwner: getOptionalString(args, "github-project-owner"),
    githubProjectOwnerType:
      getOptionalString(args, "github-project-owner-type") === "user"
        ? "user"
        : getOptionalString(args, "github-project-owner-type") === "organization"
          ? "organization"
          : undefined,
    maxTasks,
    language: getOptionalString(args, "language") ?? "pt-BR",
    createSubtasksStyle: getBoolean(args, "subtasks", true),
    mvpScope,
    outOfScope,
    priorityFocus: getPriorityFocus(args),
    dryRun
  });

  logger.info("Execução concluída", {
    repository: result.repository,
    tasksGenerated: result.tasksGenerated,
    duplicatedTasksSkipped: result.duplicatedTasksSkipped,
    issuesCreated: result.issuesCreated.length,
    failures: result.failures.length,
    dryRun: result.dryRun
  });

  if (result.dryRun) {
    if (result.duplicatedTasksSkipped > 0) {
      console.log(`\nTasks duplicadas removidas por comparação com issues existentes: ${result.duplicatedTasksSkipped}`);
      result.duplicatedTaskTitles.forEach((title) => {
        console.log(`- ${title}`);
      });
    }

    console.log("\nPrévia de tasks (dry-run):");
    result.previewTasks.forEach((task, index) => {
      console.log(`${index + 1}. ${task.title} [${task.priority}]`);
    });
    return;
  }

  if (result.issuesCreated.length > 0) {
    console.log("\nIssues criadas:");
    result.issuesCreated.forEach((issue) => {
      const projectInfo = issue.addedToProject ? " [adicionada ao Project]" : "";
      console.log(`- #${issue.issueNumber} ${issue.title}: ${issue.url}${projectInfo}`);
    });
  }

  if (result.failures.length > 0) {
    console.log("\nFalhas:");
    result.failures.forEach((failure) => {
      console.log(`- ${failure.taskTitle}: ${failure.reason}`);
    });
  }

  if (result.duplicatedTasksSkipped > 0) {
    console.log(`\nTasks não criadas por duplicidade: ${result.duplicatedTasksSkipped}`);
    result.duplicatedTaskTitles.forEach((title) => {
      console.log(`- ${title}`);
    });
  }
}

main().catch((error) => {
  logger.error("Execução falhou", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
