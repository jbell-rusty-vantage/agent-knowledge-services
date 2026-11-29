import { defineSandbox } from "eve/sandbox";
import { VercelSandbox } from "eve/sandbox/vercel";
import { openOptions } from "../../lib/contract-sandbox";

export const environment = VercelSandbox.environment();
export default defineSandbox(async ({ session }) => environment.open(await openOptions(session, "agent_2")));
