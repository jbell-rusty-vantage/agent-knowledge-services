import { defineSandbox } from "eve/sandbox";
import { researchEnvironment } from "../../../lib/sandbox-env";

export const environment = researchEnvironment();
export default defineSandbox(() => environment.open({ resources: { vcpus: 2 } }));
