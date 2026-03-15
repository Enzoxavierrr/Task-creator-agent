import { promises as fs } from "node:fs";
import path from "node:path";

const KEY_FILES = [
  "package.json",
  "tsconfig.json",
  "README.md",
  "pyproject.toml",
  "requirements.txt",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "Dockerfile"
];

const PREFERRED_DIRS = ["src", "app", "server", "api", "services", "lib", "docs", "test", "tests"];

function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength)}\n... (truncado)`;
}

async function exists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readIfExists(filePath: string, maxLength: number): Promise<string | null> {
  if (!(await exists(filePath))) {
    return null;
  }

  const content = await fs.readFile(filePath, "utf8");
  return truncate(content, maxLength);
}

async function listTopLevel(rootPath: string): Promise<string[]> {
  const entries = await fs.readdir(rootPath, { withFileTypes: true });
  return entries
    .map((entry) => `${entry.name}${entry.isDirectory() ? "/" : ""}`)
    .sort((a, b) => a.localeCompare(b))
    .slice(0, 50);
}

async function listPreferredDirs(rootPath: string): Promise<string[]> {
  const result: string[] = [];

  for (const directoryName of PREFERRED_DIRS) {
    const directoryPath = path.join(rootPath, directoryName);
    if (!(await exists(directoryPath))) {
      continue;
    }

    try {
      const children = await fs.readdir(directoryPath, { withFileTypes: true });
      const normalized = children
        .map((child) => `${directoryName}/${child.name}${child.isDirectory() ? "/" : ""}`)
        .sort((a, b) => a.localeCompare(b))
        .slice(0, 25);
      result.push(...normalized);
    } catch {
      continue;
    }
  }

  return result.slice(0, 120);
}

export interface RepositoryAnalysisInput {
  projectRootPath: string;
}

export async function analyzeRepositoryContext(input: RepositoryAnalysisInput): Promise<string> {
  const rootPath = path.resolve(input.projectRootPath);

  if (!(await exists(rootPath))) {
    return "Análise local indisponível: diretório do projeto não encontrado.";
  }

  const topLevel = await listTopLevel(rootPath);
  const preferredEntries = await listPreferredDirs(rootPath);

  const keyFileBlocks: string[] = [];
  for (const filename of KEY_FILES) {
    const absoluteFilePath = path.join(rootPath, filename);
    const content = await readIfExists(absoluteFilePath, 1200);
    if (!content) {
      continue;
    }

    keyFileBlocks.push(`### ${filename}\n${content}`);
  }

  return [
    `Root analisado: ${rootPath}`,
    "",
    "Top-level entries:",
    topLevel.length > 0 ? topLevel.map((item) => `- ${item}`).join("\n") : "- (vazio)",
    "",
    "Entradas relevantes (pastas comuns):",
    preferredEntries.length > 0 ? preferredEntries.map((item) => `- ${item}`).join("\n") : "- (não encontradas)",
    "",
    "Arquivos-chave (amostra):",
    keyFileBlocks.length > 0 ? keyFileBlocks.join("\n\n") : "Nenhum arquivo-chave encontrado."
  ].join("\n");
}
