type Level = "info" | "warn" | "error";

function print(level: Level, message: string, payload?: unknown): void {
  const prefix = `[${new Date().toISOString()}] [${level.toUpperCase()}]`;
  if (payload === undefined) {
    console.log(`${prefix} ${message}`);
    return;
  }

  console.log(`${prefix} ${message}`, payload);
}

export const logger = {
  info(message: string, payload?: unknown): void {
    print("info", message, payload);
  },
  warn(message: string, payload?: unknown): void {
    print("warn", message, payload);
  },
  error(message: string, payload?: unknown): void {
    print("error", message, payload);
  }
};
