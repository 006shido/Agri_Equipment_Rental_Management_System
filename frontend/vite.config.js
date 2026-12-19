import {defineConfig} from 'vite';
export default defineConfig({base:process.env.VITE_BASE_PATH||'/operations/',server:{proxy:{'/api':{target:'http://127.0.0.1:3001',changeOrigin:true,timeout:180000,proxyTimeout:180000}}}});
