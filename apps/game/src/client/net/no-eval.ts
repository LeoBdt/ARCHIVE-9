import { z } from "zod";

// zod tries to write code on the fly to go faster, which the site's Content-Security-Policy forbids.
// Imported before any schema: each one looks at this when it is made.
z.config({ jitless: true });
