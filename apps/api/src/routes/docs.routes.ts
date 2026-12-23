import { Router, type NextFunction, type Request, type Response } from "express";
import swaggerUi from "swagger-ui-express";

export function createDocsRouter(getSpec: () => Record<string, unknown>): Router {
  const router = Router();

  router.get("/openapi.json", (_req: Request, res: Response) => {
    res.status(200).json(getSpec());
  });

  router.use(
    "/docs",
    (_req: Request, res: Response, next: NextFunction) => {
      // Relax CSP specifically for Swagger UI assets while keeping Helmet strict across API routes
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:;",
      );
      next();
    },
    swaggerUi.serve,
    (req: Request, res: Response, next: NextFunction) => {
      const handler = swaggerUi.setup(getSpec(), {
        explorer: true,
        customSiteTitle: "LifeOS API v1 Docs",
      });
      handler(req, res, next);
    },
  );

  return router;
}
