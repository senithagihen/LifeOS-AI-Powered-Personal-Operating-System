import "dotenv/config";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pino from "pino";
import { APP_NAME, HealthStatusSchema } from "@lifeos/shared";

const logger = pino({ name: "lifeos-api" });
const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  const payload = HealthStatusSchema.parse({
    status: "ok",
    service: `${APP_NAME}-api`,
    timestamp: new Date().toISOString(),
  });
  res.status(200).json(payload);
});

const port = Number(process.env.PORT ?? 4000);

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    logger.info({ port }, "LifeOS API skeleton listening");
  });
}

export { app };
