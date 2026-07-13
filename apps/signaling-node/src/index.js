import { loadConfig } from "./config.js";
import { createSignalingServer } from "./server.js";

const config = loadConfig();
const { server } = createSignalingServer(config);

server.listen(config.port, "0.0.0.0", () => {
  console.log(`LocalDrop signaling listening on http://localhost:${config.port}`);
});
