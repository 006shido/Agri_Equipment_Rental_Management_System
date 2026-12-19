import {createApp} from './app.js';
const port=Number(process.env.PORT)||3001;
const host=process.env.HOST||'127.0.0.1';
const app=createApp();
app.set('trust proxy','loopback');
app.listen(port,host,()=>console.log(`AgriRent API: http://${host}:${port}`));
