import "dotenv/config";
import { CreateIssuesFromFeatureFlow } from "../orchestrator/createIssuesFromFeatureFlow";
import { getGitHubIssueServiceFromEnv } from "../services/githubIssueService";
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

  const githubService = dryRun ? undefined : getGitHubIssueServiceFromEnv();

  const flow = new CreateIssuesFromFeatureFlow(getLLMServiceFromEnv(), new TaskValidationService(), githubService);

  const result = await flow.run({
    repository,
    featureDescription,
    readmePath: getOptionalString(args, "readme") ?? "README.md",
    readmeUrl: getOptionalString(args, "readme-url"),
    projectName: getOptionalString(args, "project-name"),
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
    maxTasks: Number(getOptionalString(args, "max-tasks") ?? "12"),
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
    issuesCreated: result.issuesCreated.length,
    failures: result.failures.length,
    dryRun: result.dryRun
  });

  if (result.dryRun) {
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
}

main().catch((error) => {
  logger.error("Execução falhou", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
