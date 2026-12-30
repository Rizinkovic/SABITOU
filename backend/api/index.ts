import { createApp } from '../src/app.js';
import { createContext } from '../src/context.js';

// Vercel entry point. Nothing outside this file and vercel.json depends on the host.
export default createApp(createContext().ctx);
