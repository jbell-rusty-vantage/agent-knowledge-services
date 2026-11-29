import { eveChannel } from "eve/channels/eve";
import { localDev, vercelOidc } from "eve/channels/auth";
import { missionTokenAuth } from "../lib/auth";

// The standard /eve/v1 session API: mission token for service callers, Vercel OIDC for our own
// deployments and CLI, local development without auth.
export default eveChannel({
  auth: [missionTokenAuth, vercelOidc(), localDev()],
  turnPolicy: "queue",
});
