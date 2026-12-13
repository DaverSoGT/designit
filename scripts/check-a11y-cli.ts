// The standalone entry of `npm run check:a11y` (tsx scripts/check-a11y-cli.ts).
// It lives apart from check-a11y.ts so that nothing the bundled `designit`
// command imports can start a check on its own: whatever the bundle is named,
// designit.js only runs the command, never this file's code.
import { run } from "./check-a11y";

// Like console, ignore write errors (a reader that closed the pipe early
// must not change the check's own exit code).
for (const stream of [process.stdout, process.stderr])
  stream.on("error", () => undefined);
void run(process.argv.slice(2), process, { script: "check-a11y-cli.ts" }).then(
  (code) => {
    process.exitCode = code;
    const leave = () => process.exit(code);
    process.stderr.write("", () => process.stdout.write("", leave));
  },
);
