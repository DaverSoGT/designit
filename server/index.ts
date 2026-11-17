import { createService } from "./app";
import { createOpenAIProvider } from "./provider";

// Credentials remain in this process. Neither variable is exposed through Vite.
const apiKey = process.env.OPENAI_API_KEY?.trim();
const candidate = process.env.OPENAI_MODEL?.trim();
const model =
  candidate && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(candidate)
    ? candidate
    : null;
const provider =
  apiKey && model ? createOpenAIProvider({ apiKey, model }) : null;
createService({ provider, model }).listen(4318, "127.0.0.1");
