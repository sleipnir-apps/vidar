import { VidarClient } from "./client";
import { loadEnv } from "./env";
import { startHttp, startStdio } from "./server";

const env = loadEnv();
const client = new VidarClient(env.VIDAR_API_URL, env.VIDAR_API_TOKEN);

if (process.argv.includes("--stdio")) {
  await startStdio(client);
  console.error("Serveur MCP Vidar démarré sur stdio.");
} else {
  startHttp(client, {
    host: env.MCP_HTTP_HOST,
    port: env.MCP_HTTP_PORT,
    authToken: env.MCP_AUTH_TOKEN,
  });
  console.error(
    `Serveur MCP Vidar démarré sur http://${env.MCP_HTTP_HOST}:${env.MCP_HTTP_PORT}/mcp (API : ${env.VIDAR_API_URL}).`
  );
}
