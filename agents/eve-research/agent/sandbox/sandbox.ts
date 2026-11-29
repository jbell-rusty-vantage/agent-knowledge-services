import { openOptions } from "../lib/contract-sandbox";
import { defineSandbox } from "eve/sandbox";
import { researchEnvironment } from "../lib/sandbox-env";

export const environment = researchEnvironment();
export default defineSandbox(async ({ session }) => environment.open(await openOptions(session, "lead")));
