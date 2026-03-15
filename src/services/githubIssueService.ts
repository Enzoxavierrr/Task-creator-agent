import { CreatedIssue } from "../domain/issue";
import { GeneratedTask } from "../domain/task";
import { withRetry } from "../utils/retry";

interface GitHubIssueServiceConfig {
  token: string;
  apiBaseUrl: string;
}

type ProjectOwnerType = "user" | "organization";

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}

export interface ExistingIssueSummary {
  number: number;
  title: string;
  state: "open" | "closed";
}

function buildIssueBody(task: GeneratedTask): string {
  const acceptance = task.acceptance_criteria.map((criterion) => `- ${criterion}`).join("\n");
  const implementationSteps = task.implementation_steps.map((step, index) => `${index + 1}. ${step}`).join("\n");
  const dependencies = task.dependencies.length > 0 ? task.dependencies.map((item) => `- ${item}`).join("\n") : "- Nenhuma";

  return `## 📌 Contexto
${task.summary}

## 🛠️ Descrição Técnica
${task.description}

## 🧭 Passo a Passo de Implementação
${implementationSteps}

## ✅ Critérios de Aceite
${acceptance}

## 🔗 Dependências
${dependencies}

## 📊 Metadados
- Prioridade: ${task.priority}
- Estimativa: ${task.estimate_points} pontos
- Tipo: ${task.type}`;
}

export class GitHubIssueService {
  constructor(private readonly config: GitHubIssueServiceConfig) {}

  private async postGraphQL<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const response = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.token}`
      },
      body: JSON.stringify({ query, variables })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Falha GraphQL (${response.status}): ${errorBody}`);
    }

    const body = (await response.json()) as GraphQLResponse<T>;
    if (body.errors && body.errors.length > 0) {
      throw new Error(`Erro GraphQL: ${body.errors.map((item) => item.message).join(" | ")}`);
    }

    if (!body.data) {
      throw new Error("Resposta GraphQL sem campo data.");
    }

    return body.data;
  }

  async resolveProjectV2Id(owner: string, projectNumber: number, ownerType: ProjectOwnerType): Promise<string> {
    const query =
      ownerType === "organization"
        ? `query($login: String!, $number: Int!) {
            organization(login: $login) {
              projectV2(number: $number) {
                id
              }
            }
          }`
        : `query($login: String!, $number: Int!) {
            user(login: $login) {
              projectV2(number: $number) {
                id
              }
            }
          }`;

    const data = await this.postGraphQL<{
      organization?: { projectV2?: { id?: string } | null } | null;
      user?: { projectV2?: { id?: string } | null } | null;
    }>(query, {
      login: owner,
      number: projectNumber
    });

    const projectId = ownerType === "organization" ? data.organization?.projectV2?.id : data.user?.projectV2?.id;

    if (!projectId) {
      throw new Error(`Não foi possível resolver Project V2 para ${ownerType} '${owner}' número ${projectNumber}.`);
    }

    return projectId;
  }

  async addIssueToProject(projectId: string, issueNodeId: string): Promise<void> {
    const mutation = `mutation($projectId: ID!, $contentId: ID!) {
      addProjectV2ItemById(input: {projectId: $projectId, contentId: $contentId}) {
        item {
          id
        }
      }
    }`;

    await withRetry(
      async () => {
        await this.postGraphQL(mutation, {
          projectId,
          contentId: issueNodeId
        });
      },
      {
        retries: 2,
        baseDelayMs: 500,
        maxDelayMs: 2000
      }
    );
  }

  async createIssue(repository: string, task: GeneratedTask): Promise<CreatedIssue> {
    const [owner, repo] = repository.split("/");

    if (!owner || !repo) {
      throw new Error(`Repositório inválido: '${repository}'. Use formato owner/repo.`);
    }

    const result = await withRetry(
      async () => {
        const response = await fetch(`${this.config.apiBaseUrl}/repos/${owner}/${repo}/issues`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${this.config.token}`,
            Accept: "application/vnd.github+json"
          },
          body: JSON.stringify({
            title: task.title,
            body: buildIssueBody(task),
            labels: task.labels
          })
        });

        if (!response.ok) {
          const errorBody = await response.text();
          throw new Error(`Falha ao criar issue (${response.status}): ${errorBody}`);
        }

        return (await response.json()) as { number: number; html_url: string; title: string; node_id: string };
      },
      {
        retries: 2,
        baseDelayMs: 600,
        maxDelayMs: 2500
      }
    );

    return {
      issueNumber: result.number,
      title: result.title,
      url: result.html_url,
      nodeId: result.node_id,
      addedToProject: false
    };
  }

  async listIssues(repository: string, state: "open" | "all" = "open", perPage = 100): Promise<ExistingIssueSummary[]> {
    const [owner, repo] = repository.split("/");

    if (!owner || !repo) {
      throw new Error(`Repositório inválido: '${repository}'. Use formato owner/repo.`);
    }

    const response = await withRetry(
      async () => {
        const url = new URL(`${this.config.apiBaseUrl}/repos/${owner}/${repo}/issues`);
        url.searchParams.set("state", state);
        url.searchParams.set("per_page", String(perPage));
        url.searchParams.set("sort", "updated");
        url.searchParams.set("direction", "desc");

        const result = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${this.config.token}`,
            Accept: "application/vnd.github+json"
          }
        });

        if (!result.ok) {
          const errorBody = await result.text();
          throw new Error(`Falha ao listar issues (${result.status}): ${errorBody}`);
        }

        return (await result.json()) as Array<{
          number: number;
          title: string;
          state: "open" | "closed";
          pull_request?: unknown;
        }>;
      },
      {
        retries: 2,
        baseDelayMs: 500,
        maxDelayMs: 2000
      }
    );

    return response
      .filter((issue) => issue.pull_request === undefined)
      .map((issue) => ({
        number: issue.number,
        title: issue.title,
        state: issue.state
      }));
  }
}

export function getGitHubIssueServiceFromEnv(): GitHubIssueService {
  const token = process.env.GITHUB_TOKEN;
  const apiBaseUrl = process.env.GITHUB_API_BASE_URL ?? "https://api.github.com";

  if (!token) {
    throw new Error("Variável GITHUB_TOKEN não definida.");
  }

  return new GitHubIssueService({ token, apiBaseUrl });
}
