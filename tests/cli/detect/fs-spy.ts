/** Records every path the command opens for reading, by wrapping the real `node:fs/promises`. */
export const opened = { paths: [] as string[] };

type Fs = typeof import("node:fs/promises");

export function wrapFs(actual: Fs): Fs {
  return {
    ...actual,
    open: ((...args: Parameters<Fs["open"]>) => {
      opened.paths.push(String(args[0]));
      return actual.open(...args);
    }) as Fs["open"],
    readFile: ((...args: Parameters<Fs["readFile"]>) => {
      opened.paths.push(String(args[0]));
      return actual.readFile(...args);
    }) as Fs["readFile"],
  };
}
