/** The command line of `designit detect`: its usage text and arguments. */

export const DETECT_USAGE = "designit detect [--root <dir>]";

/** Raised for bad arguments; the command line reports it with exit code 2. */
export class DetectUsageError extends Error {}

export function parseDetectArguments(args: string[]): { root?: string } {
  const [flag, value, ...extra] = args;
  if (flag === undefined) return {};
  if (flag !== "--root" || !value || value.startsWith("--") || extra.length)
    throw new DetectUsageError(DETECT_USAGE);
  return { root: value };
}
