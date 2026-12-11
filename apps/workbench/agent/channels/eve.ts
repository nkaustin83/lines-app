import { localDev } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

// On Nate's machine only. localDev() admits a caller only while this is an `eve dev` server, and only from this machine.
// No other entry: a copy served anywhere else admits no one, so no hosted page can start a model call through it.
export default eveChannel({
  auth: [localDev()],
});
