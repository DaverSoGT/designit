/** Records every path the command opens for reading, by wrapping the real `node:fs/promises`. */
export const opened = {
  paths: [] as string[],
  before: undefined as ((path: string) => Promise<void>) | undefined,
};

type Fs = typeof import("node:fs/promises");

export function wrapFs(actual: Fs): Fs {
  return {
    ...actual,
    open: (async (...args: Parameters<Fs["open"]>) => {
      await opened.before?.(String(args[0]));
      opened.paths.push(String(args[0]));
      return actual.open(...args);
    }) as Fs["open"],
    readFile: ((...args: Parameters<Fs["readFile"]>) => {
      opened.paths.push(String(args[0]));
      return actual.readFile(...args);
    }) as Fs["readFile"],
  };
}
