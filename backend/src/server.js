import {createApp} from './app.js';
const port=Number(process.env.PORT)||3001;
const host=process.env.HOST||'127.0.0.1';
const app=createApp();
app.set('trust proxy','loopback');
const server=app.listen(port,host);
server.on('listening',()=>console.log(`AgriRent API: http://${host}:${port}`));
server.on('error',error=>{console.error('API startup failed ('+(error.code||'listen_error')+'). Check the configured host and port.');process.exitCode=1});
