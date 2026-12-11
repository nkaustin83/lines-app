import { eveChannel } from "eve/channels/eve";
import { localDev, vercelOidc } from "eve/channels/auth";

// eve's own chat. Deployed, it lets in no one's browser.
export default eveChannel({
  auth: [
    // The admin's own Vercel project, such as eve's command line signed in to it.
    vercelOidc(),
    // Open on localhost for `eve dev` and the REPL; ignored in production.
    localDev(),
  ],
});
