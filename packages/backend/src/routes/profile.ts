import { Router } from 'express';
import { updateProfile } from '../controllers/profileController.js';
import { authenticate } from '../middleware/auth.js';

export const profileRouter = Router();

profileRouter.patch('/', authenticate, updateProfile);
