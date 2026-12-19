import { loadDotEnv, readConfig } from "./config.js";
import { createServer } from "./index.js";

loadDotEnv();
const server = await createServer(readConfig());
await server.app.listen({ host: server.config.bindHost, port: server.config.port });
