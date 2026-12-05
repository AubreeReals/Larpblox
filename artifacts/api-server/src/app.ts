import express, { type Express, type ErrorRequestHandler } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { authMiddleware } from "./middlewares/authMiddleware";

const app: Express = express();

// Replit terminates TLS at its proxy; respect forwarded protocol/host for auth callbacks.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ credentials: true, origin: true }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(authMiddleware);

app.use("/api", router);

// Keep API failures as JSON so the portal can show a useful message instead of
// throwing "Unexpected end of JSON input" when a route/body is missing.
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "This API endpoint was not found. Restart the API workflow if this endpoint was just added." });
});

const apiErrorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const status = typeof error?.status === "number" ? error.status : 500;
  const message = status >= 500
    ? "The API encountered an error. Check the API server logs for details."
    : (error instanceof Error ? error.message : "The request could not be processed.");
  req.log?.error({ err: error, status }, "API request failed");
  if (res.headersSent) return;
  res.status(status).json({ error: message });
};
app.use(apiErrorHandler);

export default app;
