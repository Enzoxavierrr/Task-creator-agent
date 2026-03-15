# Task Creator Agent

Agente de IA para ler um README de projeto, quebrar requisitos em tasks técnicas e criar issues automaticamente no GitHub (com suporte a GitHub Project V2/Kanban).

## Por que TypeScript?

Escolhemos TypeScript por quatro motivos principais:

1. Segurança de tipos para payloads de APIs (LLM e GitHub).
2. Menos erros em runtime quando o projeto cresce.
3. Excelente experiência para CLI + backend Node.js.
4. Facilidade de manutenção e expansão futura (features, flags, integrações).

Resumo: para um produto que orquestra APIs e automações de engenharia, TypeScript dá velocidade com robustez.

## Arquitetura

Fluxo principal:

1. Entrada pela CLI (`src/app/main.ts`).
2. Orquestrador (`src/orchestrator/createIssuesFromFeatureFlow.ts`) coordena tudo.
3. Serviço de contexto (`src/services/repositoryContextService.ts`) analisa a estrutura do projeto local e arquivos-chave.
4. Serviço de LLM (`src/services/llmService.ts`) gera tarefas em JSON.
5. Serviço de GitHub também busca issues existentes para anti-duplicidade (`src/services/githubIssueService.ts`).
6. Validação/normalização (`src/services/taskValidationService.ts` + `src/utils/schema.ts`).
7. Publicação de issues e inclusão no kanban (`src/services/githubIssueService.ts`).

Cada task inclui `implementation_steps` (passo a passo em ordem de execução) e esse roteiro é publicado no corpo da issue.

Estrutura:

```text
task-creator-agent/
  src/
    app/
    domain/
    orchestrator/
    prompts/
    services/
    utils/
```

## Requisitos

- Node.js 18+
- GitHub token com permissões adequadas
- Opcional: Ollama local para usar LLM sem custo de API

## Instalação

```bash
npm install
```

## Onde adicionar as keys

As chaves ficam no arquivo `.env` na raiz do projeto.

1. Copie `.env.example` para `.env`.
2. Preencha as variáveis conforme seu cenário.

### Exemplo `.env` para uso local grátis (Ollama)

```env
LLM_API_KEY=
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=deepseek-r1:1.5b
LLM_TEMPERATURE=0.2

GITHUB_TOKEN=seu_token_aqui
GITHUB_API_BASE_URL=https://api.github.com
```

## Configuração do Ollama (sem pagar API)

```bash
brew install ollama
OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 ollama serve 
ollama pull deepseek-r1:1.5b
```

## Como usar

### 1) Gerar prévia (dry-run)

Não cria issues no GitHub. Gera apenas a prévia local (`.task-agent-preview.json`).

```bash
npm run dev -- \
  --repo owner/repo \
  --readme-url "https://raw.githubusercontent.com/owner/repo/main/README.md" \
  --project-root "/caminho/do/projeto" \
  --feature "Quebre o projeto em tasks técnicas pequenas" \
  --mvp-scope "Escopo do MVP" \
  --out-of-scope "Fora de escopo" \
  --priority-focus backend \
  --max-tasks 10 \
  --dry-run true
```

### 2) Publicar issues no GitHub

```bash
npm run dev -- \
  --repo owner/repo \
  --readme-url "https://raw.githubusercontent.com/owner/repo/main/README.md" \
  --feature "Quebre o projeto em tasks técnicas pequenas" \
  --mvp-scope "Escopo do MVP" \
  --out-of-scope "Fora de escopo" \
  --priority-focus backend \
  --max-tasks 10 \
  --dry-run false \
  --approve true
```

### 3) Publicar issues + adicionar no Kanban (Project V2)

Opção A (por ID do Project):

```bash
npm run dev -- \
  --repo owner/repo \
  --readme-url "https://raw.githubusercontent.com/owner/repo/main/README.md" \
  --feature "Quebre o projeto em tasks técnicas pequenas" \
  --mvp-scope "Escopo do MVP" \
  --out-of-scope "Fora de escopo" \
  --priority-focus backend \
  --dry-run false \
  --approve true \
  --github-project-id PVT_xxxxxxxxx
```

Opção B (por número + owner):

```bash
npm run dev -- \
  --repo owner/repo \
  --readme-url "https://raw.githubusercontent.com/owner/repo/main/README.md" \
  --feature "Quebre o projeto em tasks técnicas pequenas" \
  --mvp-scope "Escopo do MVP" \
  --out-of-scope "Fora de escopo" \
  --priority-focus backend \
  --dry-run false \
  --approve true \
  --github-project-number 1 \
  --github-project-owner owner \
  --github-project-owner-type user
```

## Permissões necessárias do token GitHub

- Para criar issues:
  - `Issues: Read and write`
- Para adicionar no Project V2:
  - `Projects: Read and write`

## Principais comandos

- Build:

```bash
npm run build
```

- Rodar CLI:

```bash
npm run dev -- --help
```

## Flags principais da CLI

- `--repo` (obrigatório): `owner/repo`
- `--feature` (obrigatório)
- `--mvp-scope` (obrigatório)
- `--out-of-scope` (obrigatório)
- `--priority-focus`: `backend|frontend|infra|fullstack`
- `--readme`: caminho local do README (default `README.md`)
- `--readme-url`: URL remota do README (prioridade sobre `--readme`)
- `--project-root`: caminho do projeto local para análise estrutural (default `.`)
- `--max-tasks`: quantidade máxima de tasks (se não informado, a CLI pergunta)
- `--dry-run`: `true|false` (default `true`)
- `--approve`: obrigatório com `--dry-run false`
- `--github-project-id`: ID do Project V2
- `--github-project-number`: número do Project V2
- `--github-project-owner`: owner do project
- `--github-project-owner-type`: `user|organization`

## Qualidade das tasks geradas

- O agente exige `implementation_steps` por task (4 a 8 passos objetivos).
- Se o LLM retornar task incompleta, o validador injeta um passo a passo padrão para evitar issue vaga.
- O body da issue no GitHub exibe esse roteiro em seção dedicada para orientar execução.
- O agente analisa o projeto local (estrutura + arquivos-chave) para ganhar contexto antes de gerar tasks.
- O agente lê issues já existentes (quando há `GITHUB_TOKEN`) e remove tasks duplicadas antes do `dry-run` e da criação real.

## Troubleshooting rápido

- `http://localhost:11434/v1` retornar `404` é normal no Ollama.
- Teste o Ollama com:

```bash
curl -sS http://localhost:11434/api/tags
```

- Se travar no Mac, use modelo menor (`deepseek-r1:1.5b`) e mantenha:

```bash
OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 ollama serve
```

## Segurança

- Nunca commite `.env`.
- Mantenha apenas `.env.example` no repositório.
- Revogue tokens vazados e gere novos imediatamente.
