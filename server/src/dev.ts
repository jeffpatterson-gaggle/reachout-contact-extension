// Local development server: API + built admin console on one port.
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { app } from "./app.js";
import { config } from "./config.js";
import { migrate } from "./migrate.js";

const adminDist = path.resolve("admin/dist");
if (fs.existsSync(adminDist)) {
  app.use(express.static(adminDist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(adminDist, "index.html")));
}
await migrate();
app.listen(config.port, () => console.log(`ReachOut dev server on http://localhost:${config.port}`));
