import { management } from "./api.ts";
const { server, stop } = management();
const port = Number(process.env.LAB_UI_PORT ?? 4173);
server.on("error", () => {
  console.error("Cannot start local UI. Check LAB_UI_PORT.");
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log("AML Agent Lab • http://127.0.0.1:" + (server.address() as { port: number }).port),
);
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
