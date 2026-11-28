#!/usr/bin/env node
/** Prints nginx `add_header` lines for the web image from the same source as the Vite build (apps/web/security-headers.mjs). */
import { securityHeaders } from '../apps/web/security-headers.mjs';

const apiOrigin = process.argv[2] ?? process.env.ZEMA_API_ORIGIN ?? '';
for (const [k, v] of Object.entries(securityHeaders(apiOrigin))) console.log(`add_header ${k} "${v}" always;`);
