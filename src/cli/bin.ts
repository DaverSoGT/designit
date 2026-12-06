import { main } from "./designit";

// Entry of the bundled `designit` command (dist-cli/designit.js). Kept apart
// from designit.ts so importing the command (tests) never runs it, and so it
// does not depend on how npm links the executable.
void main();
