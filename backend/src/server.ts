import { createApp } from './app.js';
import { createContext } from './context.js';

const { ctx } = createContext();
createApp(ctx).listen(ctx.env.PORT, () => ctx.log.info({ port: ctx.env.PORT }, 'listening'));
