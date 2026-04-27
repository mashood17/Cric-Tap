import { Router } from "express";
import { createMatch, getMatch, getMatchBySlug } from "../controllers/match.controller.js";

const router = Router();

router.post("/",              createMatch);
router.get("/:matchId",      getMatch);
router.get("/slug/:slug",    getMatchBySlug);

export default router;