import { Router, type NextFunction, type Request, type Response } from "express";
import { parseAttribution, trackProductEventSafe } from "./analytics.js";
import { requireAuth } from "./guard.js";

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

export const analyticsRouter = Router();

analyticsRouter.post(
  "/landing",
  wrap(async (req, res) => {
    const attribution = parseAttribution(req.body?.attribution ?? req.body);
    await trackProductEventSafe({
      name: "landing",
      props: attribution
        ? {
            utm_source: attribution.source,
            utm_medium: attribution.medium,
            utm_campaign: attribution.campaign,
          }
        : {},
    });
    res.status(204).end();
  }),
);

analyticsRouter.post(
  "/event",
  requireAuth,
  wrap(async (req, res) => {
    const name = String(req.body?.name ?? "").trim().slice(0, 80);
    if (!name) {
      res.status(400).json({ error: "Event name is required" });
      return;
    }
    const profileHeader = Number(req.header("x-profile-id"));
    const profileId =
      Number.isInteger(profileHeader) && profileHeader > 0 ? profileHeader : null;
    const props =
      req.body?.props && typeof req.body.props === "object" && !Array.isArray(req.body.props)
        ? req.body.props
        : {};
    await trackProductEventSafe({
      userId: req.userId,
      profileId,
      name,
      props,
    });
    res.status(204).end();
  }),
);
