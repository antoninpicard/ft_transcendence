import { z } from 'zod';

export const friendRequestBody = z.object({ userId: z.uuid().toLowerCase() });

export const userIdParams = z.object({ userId: z.uuid().toLowerCase() });

export const searchQuery = z.object({ q: z.string().trim().min(1).max(32) });
