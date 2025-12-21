import type { ApiMiddleware } from 'motia'
import { ZodError } from 'zod'

/**
 * Core middleware for API steps
 * Provides error handling for validation and runtime errors
 */
export const coreMiddleware: ApiMiddleware = async (req, ctx, next) => {
    const { logger } = ctx

    try {
        return await next()
    } catch (error: any) {
        // Handle Zod validation errors
        if (error instanceof ZodError) {
            logger.error('Validation error', {
                error,
                stack: error.stack,
                errors: error.errors,
            })

            return {
                status: 400,
                body: {
                    error: 'Invalid request body',
                    data: error.errors,
                },
            }
        }

        // Handle all other errors
        logger.error('Error while performing request', {
            error,
            body: req.body,
            stack: error.stack,
        })

        return {
            status: 500,
            body: { error: 'Internal Server Error' },
        }
    }
}
