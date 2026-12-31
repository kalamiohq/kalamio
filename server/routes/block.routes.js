import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { apiLimiter } from '../middleware/rateLimiter.js';
import asyncHandler from '../middleware/asyncHandler.js';
import validate from '../middleware/validate.js';
import { blockTargetSchema } from '../validators/schemas.js';
import { blockUser, unblockUser, getBlockedUsers, getBlockedUsersCount, isBlocked } from '../controllers/block.controller.js';

const router = Router();

router.post('/block-user', apiLimiter, verifyJWT, validate(blockTargetSchema), asyncHandler(blockUser));
router.post('/unblock-user', apiLimiter, verifyJWT, validate(blockTargetSchema), asyncHandler(unblockUser));
router.post('/blocked-users', verifyJWT, asyncHandler(getBlockedUsers));
router.post('/blocked-users-count', verifyJWT, asyncHandler(getBlockedUsersCount));
router.post('/is-blocked', apiLimiter, verifyJWT, validate(blockTargetSchema), asyncHandler(isBlocked));

export default router;
